// Правила: комната, выбор игр, раунды и очки. Работает во вкладке ведущего, сети и экранов не касается.

export const MODES = ['shot', 'zoom', 'pixels', 'hours'];
export const SOURCES = ['ours', 'hits', 'world'];
export const ROUNDS = [5, 10, 15, 20];
export const SECONDS = [10, 20, 30];
export const MAX_PLAYERS = 8;
export const SPRITES = 12;
const MAX_GAMES = 5000;
const MIN_GAMES = 4;
const MIN_OWNERS = 3; // вдвоём «Кто наиграл больше» решается без догадок
const MAX_POINTS = 100; // за мгновенный ответ, к концу раунда падает до нуля
const MULTIPLIERS = [1, 1.3, 1.6, 2]; // за первый верный ответ подряд, второй, третий, четвёртый и дальше
const FAMOUS = 400;
const RIVALS = 6; // в харде неверные варианты берутся из стольких самых похожих игр

const randomInt = (n) => Math.floor(Math.random() * n);

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const multiplier = (streak) => MULTIPLIERS[Math.min(streak, MULTIPLIERS.length) - 1] ?? 1;

/** Название без значков, регистра и слов об издании: переиздание той же игры не должно быть вторым вариантом. */
export const plainName = (name) => name.toLowerCase()
  .replace(/[™®©]/g, '')
  .replace(/\b(the|game of the year|goty|definitive|enhanced|special|complete|ultimate|deluxe|legendary|anniversary|remastered|remaster|director'?s cut|edition|redux|classic|legacy|demo|beta)\b/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || name.toLowerCase();

export function sanitizeGames(raw) {
  const games = new Map();
  for (const item of Array.isArray(raw) ? raw.slice(0, MAX_GAMES) : []) {
    if (!Array.isArray(item)) continue;
    const [id, name, minutes] = item;
    if (!Number.isInteger(id) || id <= 0 || typeof name !== 'string' || !name.trim()) continue;
    games.set(id, { id, name: name.trim().slice(0, 150), minutes: Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0 });
  }
  return games;
}

/** Аватарка: номер монстрика или картинка с серверов Steam. Чужие адреса не пропускаем. */
export function sanitizeAvatar(raw) {
  if (Number.isInteger(raw) && raw >= 0 && raw < SPRITES) return raw;
  return typeof raw === 'string' && raw.length < 300 && /^https:\/\/avatars\.([\w-]+\.)?steamstatic\.com\/[\w./-]+$/.test(raw) ? raw : null;
}

const newStats = () => ({ right: 0, streak: 0, best: 0, ms: 0, marks: [], move: 0 });

export class Room {
  /** details: {hits(), world(), games(ids)} из steam.js */
  constructor(code, details, { loadMs = 7000, revealMs = 8000, solo = false } = {}) {
    Object.assign(this, { code, details, loadMs, revealMs, solo });
    this.players = new Map();
    this.hostId = null;
    this.settings = { mode: 'shot', source: 'ours', hard: false, rounds: 10, seconds: 20 };
    this.phase = 'lobby';
    this.used = new Set();
    this.round = null;
    this.n = 0;
    this.notice = null; // {key, n}: каждый игрок видит текст на своём языке
    this.gameId = 0;
    this.history = [];
  }

  // ---------- игроки ----------

  join({ id, name, send }) {
    let p = this.players.get(id);
    if (p) {
      p.name = name || p.name;
      if (p.send && p.send !== send) p.send({ type: 'replaced' });
    } else {
      if (this.online().length >= MAX_PLAYERS) return null;
      p = { id, publicId: Math.random().toString(36).slice(2, 10), name: name || '?', games: new Map(), avatar: null, score: 0, stats: newStats() };
      const taken = new Set([...this.players.values()].map((q) => q.color));
      p.color = [...Array(MAX_PLAYERS).keys()].find((c) => !taken.has(c)) ?? 0;
      this.players.set(id, p);
    }
    p.send = send;
    this.pickHost();
    this.broadcast();
    return p;
  }

  leave(id, send) {
    const p = this.players.get(id);
    if (!p || p.send !== send) return;
    p.send = null;
    if (this.phase === 'lobby') this.players.delete(id);
    this.pickHost();
    this.checkReady();
    this.checkAnswers();
    this.broadcast();
  }

  online() {
    return [...this.players.values()].filter((p) => p.send);
  }

  pickHost() {
    if (!this.players.get(this.hostId)?.send) this.hostId = this.online()[0]?.id ?? this.hostId;
  }

  close() {
    this.closed = true;
    this.gameId++;
    clearTimeout(this.timer);
  }

  // ---------- команды ----------

  handle(id, msg) {
    const p = this.players.get(id);
    if (!p) return;
    const host = id === this.hostId;
    switch (msg.type) {
      case 'library':
        p.games = sanitizeGames(msg.games);
        p.avatar = sanitizeAvatar(msg.avatar);
        this.notice = null;
        break;
      case 'settings':
        if (!host || this.phase !== 'lobby') return;
        if (MODES.includes(msg.mode) && !(this.solo && msg.mode === 'hours')) this.settings.mode = msg.mode;
        if (SOURCES.includes(msg.source)) this.settings.source = msg.source;
        if (typeof msg.hard === 'boolean') this.settings.hard = msg.hard;
        if (ROUNDS.includes(msg.rounds)) this.settings.rounds = msg.rounds;
        if (SECONDS.includes(msg.seconds)) this.settings.seconds = msg.seconds;
        this.notice = null;
        break;
      case 'start':
        if (host && ['lobby', 'final'].includes(this.phase)) this.start();
        return;
      case 'lobby':
        if (host) this.toLobby();
        return;
      case 'ready':
        if (this.phase === 'loading' && msg.n === this.n) {
          this.round?.ready.add(id);
          this.checkReady();
        }
        return;
      case 'next': // одному незачем ждать, пока все посмотрят ответ
        if (this.solo && this.phase === 'reveal' && msg.n === this.n) this.nextRound();
        return;
      case 'answer':
        this.answer(p, msg);
        return;
      default:
        return;
    }
    this.broadcast();
  }

  toLobby(notice = null) {
    this.gameId++;
    clearTimeout(this.timer);
    this.phase = 'lobby';
    this.round = null;
    this.notice = notice;
    for (const p of [...this.players.values()]) if (!p.send) this.players.delete(p.id);
    this.pickHost();
    this.broadcast();
  }

  async start() {
    const gameId = ++this.gameId;
    clearTimeout(this.timer);
    this.phase = 'loading';
    this.round = null;
    this.n = 0;
    this.history = [];
    this.notice = null;
    for (const p of this.players.values()) Object.assign(p, { score: 0, gained: 0, stats: newStats() });
    this.broadcast();
    const failed = await this.prepare().catch((e) => {
      console.warn('prepare', e);
      return { key: 'noPictures' };
    });
    if (gameId !== this.gameId) return;
    if (failed) this.toLobby(failed);
    else this.nextRound();
  }

  // ---------- выбор игр ----------

  /** Собирает раунды на всю игру. Возвращает причину, если играть не во что. */
  async prepare() {
    const { mode, source, rounds } = this.settings;
    // Готовые описания: из них же берутся неверные варианты, если своих игр мало.
    const bank = source === 'world' && mode !== 'hours' ? await this.details.world() : await this.details.hits().catch(() => []);
    const pool = new Map();
    this.contenders = this.online().filter((p) => p.games.size);
    if (mode === 'hours' || source === 'ours') {
      for (const p of this.contenders) {
        for (const { id, name, minutes } of p.games.values()) {
          if (!pool.has(id)) pool.set(id, { id, name, owners: [] });
          pool.get(id).owners.push({ id: p.id, minutes });
        }
      }
    } else for (const { id, name } of bank) pool.set(id, { id, name, owners: [] });

    if (mode === 'hours' && this.contenders.length < MIN_OWNERS) return { key: 'needOwners', n: MIN_OWNERS };
    if (mode === 'hours') for (const [id, g] of pool) if (!g.owners.some((o) => o.minutes)) pool.delete(id);
    if (pool.size < MIN_GAMES) return { key: mode === 'hours' ? 'needHours' : 'needGames', n: MIN_GAMES };

    this.bank = new Map(bank.map((g) => [g.id, g]));
    const famous = new Set(bank.slice(0, FAMOUS).map((g) => g.id)); // список начинается с самых известных
    this.spare = new Map(); // все загруженные описания: из них берутся неверные варианты
    let chosen = await this.choose(pool, famous, rounds);
    if (chosen.length < Math.min(rounds, pool.size) && this.used.size) {
      this.used.clear(); // всё уже показывали, начинаем пул заново
      const repeat = new Set(chosen.map((g) => g.id));
      const more = await this.choose(new Map([...pool].filter(([id]) => !repeat.has(id))), famous, rounds - chosen.length);
      chosen = [...chosen, ...more];
    }
    this.queue = chosen.map((g) => (mode === 'hours' ? this.hoursRound(g) : this.pictureRound(g, bank))).filter(Boolean);
    if (!this.queue.length) return { key: 'noPictures' };
    return null;
  }

  /** До count игр с описаниями. Среди библиотек встречаются программы и удалённые игры, поэтому берём с запасом. */
  async choose(pool, famous, count) {
    const order = this.order(pool, famous);
    const names = new Set();
    const chosen = [];
    for (let at = 0; at < order.length && chosen.length < count && at < 200; at += 50) {
      const batch = order.slice(at, at + 50);
      const missing = batch.filter(({ id }) => !this.bank.has(id)).map(({ id }) => id);
      const loaded = new Map((missing.length ? await this.details.games(missing) : []).map((g) => [g.id, g]));
      for (const { id } of batch) {
        const g = this.bank.get(id) ?? loaded.get(id);
        if (!g) continue;
        this.spare.set(g.id, g);
        const plain = plainName(g.name);
        if (names.has(plain) || chosen.length >= count) continue;
        names.add(plain);
        this.used.add(g.id);
        chosen.push({ ...g, owners: pool.get(g.id).owners });
      }
    }
    return chosen;
  }

  /** Очередь по игрокам по кругу, чтобы тысяча чужих игр не вытеснила твои двадцать. Узнаваемые игры чаще оказываются впереди. */
  order(pool, famous) {
    const lists = new Map();
    for (const g of pool.values()) {
      if (this.used.has(g.id)) continue;
      const played = g.owners.filter((o) => o.minutes >= 60).length;
      const weight = 1 + 4 * Math.max(0, g.owners.length - 1) + 3 * played + (famous.has(g.id) ? 4 : 0);
      const item = { id: g.id, rank: Math.random() ** (1 / weight) };
      for (const key of g.owners.length ? g.owners.map((o) => o.id) : ['']) lists.set(key, [...(lists.get(key) ?? []), item]);
    }
    const queues = shuffle([...lists.values()].map((list) => list.sort((a, b) => a.rank - b.rank)));
    const seen = new Set();
    const order = [];
    while (queues.length) {
      const queue = queues.shift();
      let item = queue.pop();
      while (item && seen.has(item.id)) item = queue.pop();
      if (!item) continue;
      seen.add(item.id);
      order.push(item);
      queues.push(queue);
    }
    return order;
  }

  /** Три неверных варианта: в обычной игре случайные, в харде самые похожие по меткам Steam. */
  rivals(answer, bank) {
    const taken = [plainName(answer.name)];
    const picked = [];
    const own = [...this.spare.values()];
    const candidates = this.settings.hard
      ? [...own, ...bank].map((g) => ({ g, score: likeness(answer, g) })).sort((a, b) => b.score - a.score).map(({ g }) => g)
      : [...shuffle(own), ...shuffle(bank)];
    for (const g of candidates) {
      const plain = plainName(g.name);
      // В обычной игре «Portal» рядом с «Portal 2» был бы подвохом, хард на то и хард.
      const clash = taken.some((t) => t === plain || (!this.settings.hard && (t.includes(plain) || plain.includes(t))));
      if (g.id === answer.id || clash) continue;
      taken.push(plain);
      picked.push(g);
      if (picked.length === (this.settings.hard ? RIVALS : 3)) break;
    }
    return shuffle(picked).slice(0, 3);
  }

  pictureRound(game, bank) {
    const wrong = this.rivals(game, bank);
    if (wrong.length < 3) return null;
    const options = shuffle([game, ...wrong]);
    const image = this.settings.mode === 'pixels' ? game.cover : game.shots[randomInt(game.shots.length)];
    return this.makeRound(game, options.map((g) => ({ title: g.name })), [options.indexOf(game)], image);
  }

  hoursRound(game) {
    const minutes = new Map(game.owners.map((o) => [o.id, o.minutes]));
    const most = Math.max(...minutes.values());
    const options = this.contenders.map((p) => ({ title: p.name, player: p.publicId }));
    const correct = this.contenders.flatMap((p, i) => (minutes.get(p.id) === most ? [i] : []));
    return this.makeRound(game, options, correct, game.cover, this.contenders.map((p) => minutes.get(p.id) ?? null));
  }

  makeRound(game, options, correct, image, minutes = null) {
    const owners = [...game.owners].sort((a, b) => b.minutes - a.minutes).map((o) => ({ name: this.players.get(o.id)?.name, minutes: o.minutes }));
    return {
      answer: { id: game.id, title: game.name, cover: game.cover, url: game.url ?? null },
      owners,
      image,
      focus: [15 + randomInt(71), 15 + randomInt(71)], // точка, из которой отдаляется «Зум», в процентах
      options,
      correct,
      minutes,
      ready: new Set(),
      answers: new Map(),
    };
  }

  // ---------- ход раунда ----------

  nextRound() {
    clearTimeout(this.timer);
    this.round = this.queue.shift() ?? null;
    if (this.n >= this.settings.rounds || !this.round) {
      if (this.n < this.settings.rounds) this.notice = { key: 'shortGame' };
      this.phase = 'final';
      this.round = null;
      this.broadcast();
      return;
    }
    this.phase = 'loading';
    this.n++;
    this.broadcast();
    this.after(this.loadMs, () => this.play());
    this.checkReady();
  }

  after(ms, fn) {
    clearTimeout(this.timer);
    if (!this.closed) this.timer = setTimeout(fn, ms);
  }

  checkReady() {
    if (this.phase !== 'loading' || !this.round) return;
    if (this.online().every((p) => this.round.ready.has(p.id))) this.play();
  }

  play() {
    if (this.phase !== 'loading' || !this.round) return;
    this.phase = 'play';
    this.startedAt = Date.now();
    this.after(this.settings.seconds * 1000, () => this.reveal());
    this.broadcast();
  }

  answer(p, { n, choice }) {
    if (this.phase !== 'play' || n !== this.n || this.round.answers.has(p.id)) return;
    if (!Number.isInteger(choice) || choice < 0 || choice >= this.round.options.length) return;
    const total = this.settings.seconds * 1000;
    const ms = Math.min(total, Date.now() - this.startedAt);
    const right = this.round.correct.includes(choice);
    this.round.answers.set(p.id, { choice, right, ms, points: right ? Math.round(MAX_POINTS * (1 - ms / total)) : 0 });
    this.broadcast();
    this.checkAnswers();
  }

  checkAnswers() {
    if (this.phase !== 'play') return;
    const online = this.online();
    if (online.length && online.every((p) => this.round.answers.has(p.id))) this.reveal();
  }

  reveal() {
    if (this.phase !== 'play') return;
    this.phase = 'reveal';
    const { answers, answer } = this.round;
    const before = this.places();
    for (const p of this.players.values()) this.settle(p, answers.get(p.id));
    const after = this.places();
    for (const p of this.players.values()) p.stats.move = this.n > 1 ? before.get(p.id) - after.get(p.id) : 0;
    this.history.push({ ...answer, right: [...answers.values()].filter((a) => a.right).length });
    this.after(this.revealMs, () => this.nextRound());
    this.broadcast();
  }

  /** Очки раунда: 0–100 за скорость, умноженные на серию верных ответов. */
  settle(p, a) {
    const s = p.stats;
    s.streak = a?.right ? s.streak + 1 : 0;
    p.base = a?.points ?? 0;
    p.multiplier = multiplier(s.streak);
    p.gained = Math.round(p.base * p.multiplier);
    p.score += p.gained;
    while (s.marks.length < this.n - 1) s.marks.push('none'); // вошёл посреди игры
    s.marks.push(a?.right ? 'right' : a ? 'wrong' : 'none');
    s.best = Math.max(s.best, s.streak);
    if (a?.right) {
      s.right++;
      s.ms += a.ms;
    }
  }

  places() {
    const scores = [...this.players.values()].map((p) => p.score);
    return new Map([...this.players.values()].map((p) => [p.id, 1 + scores.filter((s) => s > p.score).length]));
  }

  // ---------- что видит игрок ----------

  view(p) {
    const r = this.round;
    const open = this.phase === 'reveal';
    const places = this.places();
    const hours = this.settings.mode === 'hours';
    return {
      type: 'state',
      code: this.code,
      solo: this.solo,
      phase: this.phase,
      settings: this.settings,
      notice: this.notice,
      me: p.publicId,
      isHost: p.id === this.hostId,
      n: this.n,
      players: [...this.players.values()].map((q) => ({
        id: q.publicId,
        name: q.name,
        color: q.color,
        place: places.get(q.id),
        host: q.id === this.hostId,
        online: Boolean(q.send),
        games: q.games.size,
        avatar: q.avatar,
        score: q.score,
        answered: r?.answers.has(q.id) ?? false,
        gained: open ? q.gained : null,
        base: open ? q.base : null,
        multiplier: open ? q.multiplier : null,
        next: multiplier(q.stats.streak + 1), // множитель следующего верного ответа
        ms: open ? (r.answers.get(q.id)?.ms ?? null) : null,
        stats: {
          right: q.stats.right,
          total: q.stats.marks.length,
          best: q.stats.best,
          avgMs: q.stats.right ? Math.round(q.stats.ms / q.stats.right) : null,
          marks: q.stats.marks,
          move: open ? q.stats.move : 0,
        },
      })),
      round: r && {
        image: r.image,
        kind: this.settings.mode,
        focus: r.focus,
        // В «Кто наиграл больше» угадывают игрока, поэтому сама игра видна сразу.
        about: hours && this.phase !== 'loading' ? r.answer : null,
        options: this.phase === 'loading' ? null : r.options,
        mine: r.answers.get(p.id)?.choice ?? null,
        leftMs: this.phase === 'play' ? Math.max(0, this.settings.seconds * 1000 - (Date.now() - this.startedAt)) : 0,
        correct: open ? r.correct : null,
        answer: open ? r.answer : null,
        minutes: open ? r.minutes : null,
        owners: open && !hours ? r.owners : null,
        picks: open ? r.options.map((_, i) => [...r.answers].filter(([, a]) => a.choice === i).map(([id]) => this.players.get(id)?.publicId)) : null,
      },
      history: this.phase === 'final' ? this.history : null,
    };
  }

  broadcast() {
    for (const p of this.online()) p.send(this.view(p));
  }
}

/** Похожесть по меткам Steam: метки идут от главных к второстепенным, поэтому первые весят больше. */
export function likeness(a, b) {
  return a.tags.reduce((sum, tag, i) => {
    const j = b.tags.indexOf(tag);
    return j < 0 ? sum : sum + 1 / (1 + i) + 1 / (1 + j);
  }, 0);
}
