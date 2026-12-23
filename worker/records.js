// Онлайн-таблица рекордов игры одному, общая для Gamezus и Guezus. Хранит имя, аватарку и лучшие очки.
// Очки считает браузер игрока, поэтому сервер проверяет только, возможны ли они по правилам.
import { Visits } from './visits.js';

export const GAMES = {
  gamezus: {
    // режим : игры : хард : без таймера и картинки, либо раунды и секунды
    board: /^(shot|zoom|pixels|clues):(ours|hits|world):(hard)?:(calm:(mix|shots|covers)?|(5|10|15|20|endless):(15|30|45))$/,
    avatar: (raw) => isSprite(raw, 12) || (typeof raw === 'string' && raw.length < 200 && /^https:\/\/avatars\.([\w-]+\.)?steamstatic\.com\/[\w./-]+$/.test(raw)),
  },
  guezus: {
    board: /^((liked|similar|notes|artists|backwards|cover)(-hard|-typed)?|typed|popular|voice):(5|10|15|20|endless):(10|20|30)$|^higher:endless:(10|20|30)$/,
    avatar: (raw) => isSprite(raw, 13),
    photo: (raw) => typeof raw === 'string' && /^https:\/\/i\.scdn\.co\/image\/[0-9a-f]{20,80}$/.test(raw),
  },
};
const isSprite = (raw, count) => Number.isInteger(raw) && raw >= 0 && raw < count;

const POINTS = [100, 130, 160, 200]; // самое большее за верный ответ подряд, дальше всегда по 200
const OPEN_ROUNDS = 100; // бесконечная игра без числа раундов: так приходят рекорды, набранные до таблицы
const MAX_ROUNDS = 2000;
const MAX_RECORDS = 40;
const SHOWN = 50;
const MAX_BOARDS = 100; // столько досок можно слить в один список
const KEPT = 1000; // строк на доску
const PER_MINUTE = 60;

const bonus = (board) => (/^\w+-typed:/.test(board) ? 6 / 5 : 1); // в Guezus ответ «По памяти» приносит в 1,2 раза больше, браузер присылает уже умноженное
/** В Gamezus «Хард» умножает счёт «На вылет». Хранятся обычные очки, поэтому множитель получили и рекорды, набранные до него. */
const withBonus = (board, score) => (/^\w+:\w+:hard:endless:/.test(board) ? Math.round((score * 6) / 5) : score);

export const maxScore = (rounds) => POINTS.slice(0, rounds).reduce((a, b) => a + b, 0) + Math.max(0, rounds - POINTS.length) * POINTS.at(-1);

function isPlausible(game, { board, score, rounds } = {}) {
  if (typeof board !== 'string' || !GAMES[game].board.test(board) || !Number.isInteger(score) || score < 1) return false;
  const fixed = Number(/:(5|10|15|20):/.exec(board)?.[1]);
  const played = fixed || (Number.isInteger(rounds) && rounds > 0 ? Math.min(rounds, MAX_ROUNDS) : OPEN_ROUNDS);
  return score <= Math.ceil(maxScore(played) * bonus(board));
}

/** Невидимые знаки и знаки смены направления письма в именах ломают таблицу. */
export const cleanName = (raw) => (typeof raw === 'string' ? [...raw.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 20).join('') : '');

async function playerOf(game, key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${game}:${key}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Durable Object: одна база на обе игры. */
export class Records {
  constructor(state) {
    this.sql = state.storage.sql;
    this.visits = new Visits(PER_MINUTE);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS scores (game TEXT NOT NULL, board TEXT NOT NULL, player TEXT NOT NULL, score INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (game, board, player));
      CREATE INDEX IF NOT EXISTS ranking ON scores (game, board, score DESC, at);`);
    if (!this.sql.exec('PRAGMA table_info(players)').toArray().some((c) => c.name === 'photo')) this.sql.exec('ALTER TABLE players ADD COLUMN photo TEXT');
  }

  async fetch(request) {
    const reply = (body, status = 200) => Response.json(body, { status });
    if (this.visits.isBusy(request.headers.get('X-Address') ?? '')) return reply({ error: 'busy' }, 429);
    const body = await request.json().catch(() => null);
    const { game, key } = body ?? {};
    if (typeof game !== 'string' || !Object.hasOwn(GAMES, game)) return reply({ error: 'badRequest' }, 400);
    const hasKey = typeof key === 'string' && /^[0-9a-f]{32}$/.test(key);
    const player = hasKey ? await playerOf(game, key) : null;
    const action = new URL(request.url).pathname;
    if (action === '/records/top') {
      const boards = body.boards ?? [body.board];
      const isKnown = Array.isArray(boards) && boards.length > 0 && boards.length <= MAX_BOARDS && boards.every((b) => typeof b === 'string' && GAMES[game].board.test(b));
      return isKnown ? reply(this.top(game, boards, player)) : reply({ error: 'badRequest' }, 400);
    }
    if (!player) return reply({ error: 'badRequest' }, 400);
    if (action === '/records/save') return this.save(game, player, body) ? reply({ ok: true }) : reply({ error: 'badRequest' }, 400);
    if (action === '/records/forget') {
      this.sql.exec('DELETE FROM scores WHERE player = ?', player);
      this.sql.exec('DELETE FROM players WHERE id = ?', player);
      return reply({ ok: true });
    }
    return reply({ error: 'badRequest' }, 404);
  }

  save(game, player, { name: raw, avatar, photo, records }) {
    const name = cleanName(raw);
    if (!name || !Array.isArray(records)) return false;
    const good = records.slice(0, MAX_RECORDS).filter((r) => isPlausible(game, r ?? undefined));
    const known = this.sql.exec('SELECT id FROM players WHERE id = ?', player).toArray().length > 0;
    if (!good.length && !known) return true; // показывать пока нечего
    this.sql.exec('INSERT INTO players (id, name, avatar, photo) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar, photo = excluded.photo',
      player, name, JSON.stringify(GAMES[game].avatar(avatar) ? avatar : null), GAMES[game].photo?.(photo) ? photo : null);
    for (const { board, score } of good) {
      this.sql.exec('INSERT INTO scores VALUES (?, ?, ?, ?, ?) ON CONFLICT (game, board, player) DO UPDATE SET score = excluded.score, at = excluded.at WHERE excluded.score > score', game, board, player, score, Date.now());
      this.sql.exec('DELETE FROM scores WHERE rowid IN (SELECT rowid FROM scores WHERE game = ? AND board = ? ORDER BY score DESC, at LIMIT -1 OFFSET ?)', game, board, KEPT);
    }
    return true;
  }

  /** Доски сливаются в один список: у игрока одна строка с лучшим счётом, в board видно, где он набран. */
  top(game, wanted, player) {
    const seen = new Set();
    const list = this.sql.exec(`SELECT player, name, avatar, photo, score, board FROM scores JOIN players ON id = player
      WHERE game = ? AND board IN (SELECT value FROM json_each(?)) ORDER BY score DESC, at`, game, JSON.stringify(wanted)).toArray()
      .map((r) => ({ ...r, score: withBonus(r.board, r.score) }))
      .sort((a, b) => b.score - a.score)
      .filter((r) => !seen.has(r.player) && seen.add(r.player))
      .map((r, i) => ({ place: i + 1, name: r.name, avatar: JSON.parse(r.avatar), photo: r.photo, score: r.score, board: r.board, me: r.player === player }));
    const { me: _, ...mine } = list.find((r) => r.me) ?? {};
    const boards = this.sql.exec('SELECT board, COUNT(*) AS n FROM scores WHERE game = ? GROUP BY board', game).toArray().map((r) => [r.board, r.n]);
    return { rows: list.slice(0, SHOWN), me: mine.place ? mine : null, total: list.length, boards };
  }
}
