// Профили гостей Guezus: список песен по секретному коду, без почты и пароля. Код и есть вход, поэтому храним только его отпечаток.
// Содержимое проверяет игра. Ни коды, ни содержимое в журнал не пишем.
import { Visits } from './visits.js';

const CODE = /^[A-HJ-NP-Z2-9]{10}$/;
const PER_MINUTE = 30;
const NEW_PER_DAY = 20; // с одного адреса
const MAX_DATA = 300 * 1024; // байт
const MAX_TOTAL = 500 * 1024 * 1024; // бесплатное место общее с таблицей рекордов, всё занимать нельзя
const DAY = 86_400_000;
const KEPT_DAYS = 400;

const sha256 = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Durable Object: все профили в одной базе, отдельной от рекордов. */
export class Profiles {
  constructor(state) {
    this.sql = state.storage.sql;
    this.visits = new Visits(PER_MINUTE);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, data TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, used INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idle ON profiles (used);
      CREATE TABLE IF NOT EXISTS births (day INTEGER NOT NULL, address TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, address));
      CREATE TABLE IF NOT EXISTS salts (day INTEGER PRIMARY KEY, salt TEXT NOT NULL);`);
  }

  one(query, ...values) {
    return this.sql.exec(query, ...values).toArray()[0];
  }

  /** Раз в сутки: забытые профили и вчерашние счётчики. */
  clean(day) {
    if (this.day === day) return;
    this.day = day;
    this.sql.exec('DELETE FROM profiles WHERE used < ?', Date.now() - KEPT_DAYS * DAY);
    this.sql.exec('DELETE FROM births WHERE day < ?', day);
    this.sql.exec('DELETE FROM salts WHERE day < ?', day);
    this.sql.exec('INSERT INTO salts VALUES (?, ?) ON CONFLICT (day) DO NOTHING', day, crypto.randomUUID());
  }

  async fetch(request) {
    const reply = (body, status = 200) => Response.json(body, { status });
    const address = request.headers.get('X-Address') ?? '';
    if (this.visits.isBusy(address)) return reply({ error: 'busy' }, 429);
    const body = await request.json().catch(() => null);
    if (typeof body?.code !== 'string' || !CODE.test(body.code)) return reply({ error: 'badRequest' }, 400);
    const day = Math.floor(Date.now() / DAY);
    this.clean(day);
    const id = await sha256(`profile:${body.code}`);
    const action = new URL(request.url).pathname;
    if (action === '/profiles/save') {
      const { data } = body;
      if (typeof data !== 'object' || !data || Array.isArray(data)) return reply({ error: 'badRequest' }, 400);
      const text = JSON.stringify(data);
      const size = new TextEncoder().encode(text).length;
      if (size > MAX_DATA) return reply({ error: 'tooBig' }, 413);
      // Соль меняется каждые сутки, поэтому по базе не узнать, кто и откуда заходил раньше.
      const visitor = await sha256(this.one('SELECT salt FROM salts WHERE day = ?', day).salt + address);
      return this.save(id, text, size, day, visitor, reply);
    }
    if (action === '/profiles/load') {
      const found = this.one('SELECT data, at, used FROM profiles WHERE id = ?', id);
      if (!found) return reply({ error: 'noProfile' }, 404);
      if (Date.now() - found.used > DAY) this.sql.exec('UPDATE profiles SET used = ? WHERE id = ?', Date.now(), id);
      return new Response(`{"data":${found.data},"at":${found.at}}`, { headers: { 'Content-Type': 'application/json' } });
    }
    if (action === '/profiles/forget') {
      this.sql.exec('DELETE FROM profiles WHERE id = ?', id);
      return reply({});
    }
    return reply({ error: 'badRequest' }, 404);
  }

  save(id, text, size, day, visitor, reply) {
    const known = this.one('SELECT size FROM profiles WHERE id = ?', id);
    const total = this.one('SELECT COALESCE(SUM(size), 0) AS n FROM profiles').n;
    if (size > (known?.size ?? 0) && total - (known?.size ?? 0) + size > MAX_TOTAL) return reply({ error: 'full' }, 507);
    if (!known) {
      if ((this.one('SELECT n FROM births WHERE day = ? AND address = ?', day, visitor)?.n ?? 0) >= NEW_PER_DAY) return reply({ error: 'tooMany' }, 429);
      this.sql.exec('INSERT INTO births VALUES (?, ?, 1) ON CONFLICT (day, address) DO UPDATE SET n = n + 1', day, visitor);
    }
    const at = Date.now();
    this.sql.exec('INSERT INTO profiles VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data, size = excluded.size, at = excluded.at, used = excluded.used', id, text, size, at, at);
    return reply({ at });
  }
}
