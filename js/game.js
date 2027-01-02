// Правила: комната, выбор игр, раунды и очки. Работает во вкладке ведущего, сети и экранов не касается.

import { turnsFor } from './board.js';
import { Campaign } from './campaign.js';
import { canon, givesAway, isRight, plainName, sameSeries } from './names.js';

const PICTURES = ['shot', 'zoom', 'pixels'];
const RIVALRY = ['hours', 'trophies']; // угадывают не игру, а игрока
export const SOLO_MODES = [...PICTURES, 'clues'];
export const FIELD = 'conquest'; // «Захват»: партия на поле, вопросы в ней из режимов SOLO_MODES вперемешку
export const MODES = [...SOLO_MODES, ...RIVALRY, FIELD];
export const isRivalry = (mode) => RIVALRY.includes(mode);
export const SOURCES = ['ours', 'hits', 'world'];
export const ROUNDS = [5, 10, 15, 20];
export const SECONDS = [15, 30, 45];
export const HEARTS = [3, 5, 7, 10];
export const TEAMS = { 2: 4, 3: 5, 4: 7 }; // число команд «Захвата» и сколько для них нужно игроков
export const MAX_PLAYERS = 8;
export const SPRITES = 12;
const MAX_GAMES = 5000;
const MIN_GAMES = 4;
const PLAYED = 60; // минут: меньше этого игра почти не знакома
const MIN_OWNERS = 3; // вдвоём «Кто наиграл больше» и «У кого больше ачивок» решаются без догадок
const CLUES = 3; // ачивок на раунд
export const PACES = ['rounds', 'endless', 'calm']; // игра одному: по раундам, на время до трёх потерь, без таймера с подсказкой за ошибку
export const ARTS = ['mix', 'shots', 'covers']; // что показывать в игре без таймера
export const CALM_TRIES = 4; // и попыток, и ступеней подсказки
const CALM_POINTS = [100, 75, 50, 25]; // без таймера очки зависят от попытки
export const TILES = 12; // на столько кусочков делится картинка, 4 на 3
const PROBE = 150; // у скольких игр за раз спрашиваем открытые ачивки
const MAX_POINTS = 100; // за мгновенный ответ, к концу раунда падает до нуля
const MULTIPLIERS = [1, 1.3, 1.6, 2]; // за первый верный ответ подряд, второй, третий, четвёртый и дальше
const FAMOUS = 400;
const duelRounds = (hearts) => Math.max(30, hearts * 5); // предел дуэли: если все угадывают, сердечки не тают
const ENDLESS_HEARTS = 3;
const RUN_MISSES = ENDLESS_HEARTS; // в рекорд из комнаты идут очки до этой ошибки, как в соло «На вылет»
const REFILL = 20; // бесконечная игра: порция игр про запас
const LOW = 10; // столько игр впереди, когда пора за следующей порцией
const TRIES = 3; // попыток ввести название за раунд
const TYPING_MS = 3000; // столько времени на ввод названия не отнимает очков
const FIELD_SECONDS = 15; // вопросов в «Захвате» в несколько раз больше, поэтому они короче
const FIELD_REVEAL = 4500;
const SPARES = 12; // дополнительных вопросов про запас
const HOST_BACK_MS = 20_000; // столько вернувшийся ведущий ждёт остальных
const SPARED = 3; // столько раундов за игру обрыв связи не отнимает сердечек: без предела дуэль с ушедшим тянулась бы до конца
const MAX_NAMES = 4000; // подсказок на всю игру: больше незачем гонять по сети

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

const sanitizeSteam = (raw) => (typeof raw === 'string' && /^7656119\d{10}$/.test(raw) ? raw : null);

const newStats = () => ({ right: 0, streak: 0, best: 0, ms: 0, marks: [], move: 0, run: { score: 0, rounds: 0, misses: 0 } });

export class Room {
  /** details из steam.js: hits(), world(), games(ids), series(ids), awards(ids), progress(steam, ids) */
  constructor(code, details, { loadMs = 7000, revealMs = 8000, holdMs = 6000, fieldTimes = {}, solo = false } = {}) {
    Object.assign(this, { code, details, loadMs, revealMs, holdMs, fieldTimes, solo });
    this.players = new Map();
    this.hostId = null;
    this.settings = { mode: 'shot', source: 'ours', played: false, hard: false, duel: false, endless: false, calm: false, art: 'mix', rounds: 10, hearts: 3, seconds: 30, teams: 0 };
    this.phase = 'lobby';
    this.used = new Set();
    this.round = null;
    this.n = 0;
    this.notice = null; // {key, n}: каждый игрок видит текст на своём языке
    this.gameId = 0;
    this.names = []; // подсказки к вводу
    this.fighters = null; // участники, пока идёт дуэль или бесконечная игра
    this.campaign = null; // партия «Захвата»
    this.history = [];
    this.elapsed = 0; // сколько раунда прошло до того, как у ведущего обновилась страница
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
      this.toSmallest(p);
    }
    p.send = send;
    this.pickHost();
    this.resume();
    this.sendNames(p); // вошёл посреди игры или вернулся после обрыва
    this.broadcast();
    return p;
  }

  /** dropped: связь пропала, а не игрок вышел. Его недолго ждут, чтобы обновление страницы не стоило раунда. */
  leave(id, send, { dropped = false } = {}) {
    const p = this.players.get(id);
    if (!p || p.send !== send) return;
    p.send = null;
    p.heldUntil = dropped ? Date.now() + this.holdMs : 0;
    if (dropped) setTimeout(() => {
      if (this.closed) return;
      this.campaign?.check();
      this.checkReady();
      this.checkAnswers();
    }, this.holdMs + 10);
    if (this.phase === 'lobby') this.players.delete(id);
    this.pickHost();
    this.checkReady();
    this.checkAnswers();
    this.campaign?.check();
    this.broadcast();
  }

  online() {
    return [...this.players.values()].filter((p) => p.send);
  }

  /** Кого ждёт раунд: тех, кто на связи, и тех, кто только что пропал. */
  awaited() {
    return [...this.players.values()].filter((p) => p.send || p.heldUntil > Date.now());
  }

  pickHost() {
    if (!this.players.get(this.hostId)?.send) this.hostId = this.online()[0]?.id ?? this.hostId;
  }

  /** Кто отвечает: в дуэли только те, у кого остались сердечки. Выбывшие и вошедшие посреди неё смотрят. */
  plays(p) {
    if (this.campaign) return this.campaign.answers(p.id);
    return !this.fighters || p.hearts > 0;
  }

  alive() {
    return this.fighters.filter((p) => p.hearts > 0);
  }

  close() {
    this.closed = true;
    this.gameId++;
    clearTimeout(this.timer);
  }

  // ---------- возвращение ведущего ----------

  /** Всё, из чего restore соберёт комнату в обновлённой вкладке. Библиотеки игроки пришлют снова сами. */
  snapshot() {
    const { code, settings, n, history, names, hostId } = this;
    const pack = (r) => r && { ...r, ready: [], answers: [...r.answers], misses: [...r.misses] };
    const preparing = this.phase === 'loading' && !this.round && !this.campaign;
    const phase = preparing ? 'lobby' : this.phase;
    return {
      code, settings, n, history, names, hostId, phase,
      elapsed: this.phase === 'play' ? Date.now() - this.startedAt : this.elapsed,
      used: [...this.used],
      fighters: preparing ? null : this.fighters?.map((p) => p.id) ?? null,
      round: pack(this.round),
      campaign: this.campaign?.data ?? null,
      spares: this.campaign ? this.spares.map(pack) : [],
      queue: this.campaign || ['loading', 'play', 'reveal'].includes(phase) ? this.queue.map(pack) : [],
      players: phase === 'lobby' ? [] : [...this.players.values()].map(({ send, games, heldUntil, ...p }) => ({ ...p, here: Boolean(send) || heldUntil > Date.now() })),
    };
  }

  static restore(snap, details, options) {
    const room = new Room(snap.code, details, options);
    const unpack = (r) => r && { ...r, ready: new Set(), answers: new Map(r.answers), misses: new Map(r.misses) };
    const { settings, n, history, names, hostId, phase, elapsed } = snap;
    Object.assign(room, { settings, n, history, names, hostId, phase, elapsed, used: new Set(snap.used), round: unpack(snap.round), queue: snap.queue.map(unpack), series: new Map() });
    for (const { here, ...p } of snap.players) {
      // Infinity в JSON превращается в null
      room.players.set(p.id, { ...p, outAt: p.outAt ?? Infinity, games: new Map(), send: null, heldUntil: here ? Date.now() + HOST_BACK_MS : 0 });
    }
    room.fighters = snap.fighters?.map((id) => room.players.get(id)) ?? null;
    if (room.round && !isRivalry(settings.mode)) room.learnSeries([room.round, ...room.queue].map((r) => r.answer));
    if (snap.campaign) {
      room.campaign = Campaign.restore(room, snap.campaign, room.fieldTimes);
      room.spares = snap.spares.map(unpack);
    }
    if (phase === 'reveal') room.after(room.revealMs, () => room.nextRound());
    else if (room.campaign && !room.round && phase !== 'final') { // шаг на поле начнётся заново, когда все вернутся
      room.phase = 'loading';
      room.returning = true;
      room.after(HOST_BACK_MS, () => room.nextRound());
    }
    else if (room.round) {
      room.phase = 'loading';
      room.after(HOST_BACK_MS, () => room.play());
    }
    return room;
  }

  /** Все, кто был в партии «Захвата», вернулись после обновления страницы ведущего. */
  resume() {
    if (!this.returning || !this.awaited().every((p) => p.send)) return;
    this.returning = false;
    this.after(500, () => this.nextRound());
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
        p.steam = sanitizeSteam(msg.steam); // знает только ведущий: по номеру он спрашивает ачивки
        this.notice = null;
        break;
      case 'settings':
        if (!host || this.phase !== 'lobby') return;
        if (MODES.includes(msg.mode) && !(this.solo && !SOLO_MODES.includes(msg.mode))) this.setMode(msg.mode);
        if (SOURCES.includes(msg.source)) this.settings.source = msg.source;
        if (typeof msg.played === 'boolean') this.settings.played = msg.played;
        if (typeof msg.hard === 'boolean') this.settings.hard = msg.hard;
        if (typeof msg.duel === 'boolean' && !this.solo) this.settings.duel = msg.duel;
        if (PACES.includes(msg.pace) && this.solo) {
          this.settings.calm = msg.pace === 'calm';
          this.settings.endless = msg.pace !== 'rounds'; // без таймера играют тоже до трёх потерь
        }
        if ((msg.teams === 0 || TEAMS[msg.teams]) && msg.teams !== this.settings.teams) this.deal(msg.teams);
        if (ARTS.includes(msg.art)) this.settings.art = msg.art;
        if (ROUNDS.includes(msg.rounds)) this.settings.rounds = msg.rounds;
        if (HEARTS.includes(msg.hearts)) this.settings.hearts = msg.hearts;
        if (SECONDS.includes(msg.seconds)) this.settings.seconds = msg.seconds;
        this.notice = null;
        break;
      case 'team': { // ведущий переводит любого, остальные только себя
        const q = [...this.players.values()].find((x) => x.publicId === msg.id);
        if (!q || !(host || q === p) || this.phase !== 'lobby' || !this.settings.teams) return;
        q.team = (q.team + 1) % this.settings.teams;
        this.notice = null;
        break;
      }
      case 'tap':
        this.campaign?.tap(p, msg.key);
        return;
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

  // ---------- «Захват» ----------

  /** Секунды в «Захвате» свои. После него возвращаются прежние. */
  setMode(mode) {
    const { settings } = this;
    if (mode === FIELD && settings.mode !== FIELD) {
      this.usualSeconds = settings.seconds;
      settings.seconds = FIELD_SECONDS;
    } else if (mode !== FIELD && settings.mode === FIELD) settings.seconds = this.usualSeconds ?? 30;
    settings.mode = mode;
  }

  /** Раздаёт игроков по командам поровну. */
  deal(teams) {
    this.settings.teams = teams;
    [...this.players.values()].forEach((p, i) => (p.team = teams ? i % teams : null));
  }

  toSmallest(p) {
    const { teams } = this.settings;
    const size = (n) => this.online().filter((q) => q !== p && q.team === n).length;
    p.team = teams ? [...Array(teams).keys()].sort((a, b) => size(a) - size(b) || a - b)[0] : null;
  }

  inTeams() {
    return this.settings.mode === FIELD && this.settings.teams > 0;
  }

  /** Почему поле ещё не начать, или null. */
  fieldProblem() {
    const { teams } = this.settings;
    const online = this.online();
    if (online.length < (TEAMS[teams] ?? 2)) return { key: 'needPlayers', n: TEAMS[teams] ?? 2 };
    if (!teams) return null;
    const sizes = [...Array(teams).keys()].map((n) => online.filter((p) => p.team === n).length);
    return Math.max(...sizes) - Math.min(...sizes) > 1 ? { key: 'unevenTeams' } : null;
  }

  /** Вопросы на всю партию: за ход по игре из библиотеки каждого. У кого своих игр мало, за того вопрос из готового списка. */
  async prepareField(pool, all, bank, famous) {
    const seats = this.online();
    const problem = this.fieldProblem();
    if (problem) return problem;
    const turns = turnsFor(seats.length);
    const own = this.settings.source === 'ours';
    const played = this.onlyPlayed();
    const unplayed = new Set(all.filter((g) => own && !pool.has(g.id)).map((g) => g.id)); // отобранные не должны вернуться из хитов
    const common = own ? new Map(bank.filter((g) => !unplayed.has(g.id)).map((g) => [g.id, { id: g.id, name: g.name, owners: pool.get(g.id)?.owners ?? [] }])) : pool;
    const chosen = [];
    const pick = async (from, count) => {
      const taken = new Set(chosen.map((g) => plainName(g.name)));
      const free = () => new Map([...from].filter(([, g]) => !taken.has(plainName(g.name))));
      let found = await this.choose(free(), famous, count);
      for (const keep of [0.5, 0]) { // остальное уже показывали в прошлых партиях
        if (found.length >= count) break;
        this.forget(from, found.length + Math.floor(from.size * keep));
        for (const g of found) taken.add(plainName(g.name));
        found = [...found, ...await this.choose(free(), famous, count - found.length)];
      }
      chosen.push(...found);
      return found;
    };
    const lists = [];
    for (const p of seats) {
      const mine = own ? await pick(new Map([...pool].filter(([, g]) => g.owners.some((o) => o.id === p.id && (!played || o.minutes >= PLAYED)))), turns) : [];
      lists.push([...mine, ...await pick(common, turns - mine.length)]);
    }
    if (lists.some((list) => list.length < turns)) return { key: 'noPictures' };
    this.moreSpares = async () => this.spares.push(...await this.fieldRounds(await pick(common, SPARES)));
    this.spares = [];
    await this.moreSpares();
    const rounds = await Promise.all(lists.map((list) => this.fieldRounds(shuffle(list))));
    this.queue = Array.from({ length: turns }, (_, i) => shuffle(rounds.map((list) => list[i]))).flat();
    this.names = nameList([...chosen, ...bank, ...all]);
    this.series = new Map();
    this.learnSeries(chosen);
    const teams = this.inTeams() ? Object.fromEntries(seats.map((p) => [p.id, p.team])) : null;
    this.campaign = new Campaign(this, { seats: seats.map((p) => p.id), shuffle, teams }, this.fieldTimes);
    this.campaign.settle();
    return null;
  }

  /** Вопросы разных видов вперемешку. Ачивки спрашиваем, только если они у игры есть и не выдают название. */
  async fieldRounds(games) {
    const awards = await this.details.awards(games.filter((g) => g.id > 0).map((g) => g.id)).catch(() => new Map());
    return games.map((g) => {
      const clues = cluesOf(awards, g);
      const kinds = clues.length < CLUES ? PICTURES : SOLO_MODES;
      const kind = kinds[randomInt(kinds.length)];
      const round = kind === 'clues' ? this.cluesRound({ ...g, clues: shuffle(clues).slice(0, CLUES) })
        : this.makeRound(g, kind === 'pixels' ? g.cover : g.shots[randomInt(g.shots.length)], { cover: kind === 'pixels' });
      return { ...round, kind };
    });
  }

  /** Дополнительный вопрос не должен помогать никому из бьющихся: игра есть у всех них или ни у кого. */
  async takeSpare(ids) {
    const { gameId } = this;
    if (this.spares.length < 3) await this.moreSpares?.().catch((e) => console.warn('spares', e));
    if (gameId !== this.gameId) return null;
    const having = (r) => ids.filter((id) => this.players.get(id)?.games.has(r.answer.id)).length;
    const fair = this.spares.findIndex((r) => [0, ids.length].includes(having(r)));
    return this.spares.splice(Math.max(0, fair), 1)[0] ?? null;
  }

  finish(notice = null) {
    if (notice) this.notice = notice;
    this.phase = 'final';
    this.round = null;
    this.broadcast();
  }

  toLobby(notice = null) {
    this.campaign = null;
    this.gameId++;
    clearTimeout(this.timer);
    this.phase = 'lobby';
    this.round = null;
    this.names = [];
    this.fighters = null;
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
    this.names = [];
    this.notice = null;
    this.campaign = null;
    const { endless } = this.settings;
    const duel = this.settings.duel && this.settings.mode !== FIELD;
    const hearts = endless ? ENDLESS_HEARTS : this.settings.hearts;
    this.fighters = duel || endless ? this.online() : null;
    for (const p of this.players.values()) Object.assign(p, { score: 0, gained: 0, stats: newStats(), hearts: this.fighters?.includes(p) ? hearts : null, hurt: false, outAt: Infinity, spared: 0 });
    this.broadcast();
    const failed = await this.prepare().catch((e) => {
      console.warn('prepare', e);
      return { key: 'noPictures' };
    });
    if (gameId !== this.gameId) return;
    if (failed) this.toLobby(failed);
    else {
      for (const p of this.online()) this.sendNames(p);
      this.nextRound();
    }
  }

  sendNames(p) {
    if (this.names.length) p.send({ type: 'names', names: this.names });
  }

  // ---------- выбор игр ----------

  /** Отбор «от 1 ч» работает только с библиотеками: у готовых списков времени нет. */
  onlyPlayed() {
    const { played, source, mode } = this.settings;
    return played && (source === 'ours' || isRivalry(mode));
  }

  /** Собирает раунды на всю игру. Возвращает причину, если играть не во что. */
  async prepare() {
    const { mode, source, endless } = this.settings;
    const duel = this.fighters && !endless;
    const rounds = this.fighters ? duelRounds(this.settings.hearts) : this.settings.rounds;
    if (duel && this.fighters.length < 2) return { key: 'needRival' };
    // Готовые описания: их названия попадают и в подсказки, чтобы маленькая библиотека не выдавала ответ.
    const rivalry = isRivalry(mode);
    const bank = source === 'world' && !rivalry ? await this.details.world() : await this.details.hits().catch(() => []);
    const pool = new Map();
    this.contenders = this.online().filter((p) => p.games.size);
    this.progress = null;
    if (rivalry || source === 'ours') {
      for (const p of this.contenders) {
        for (const { id, name, minutes } of p.games.values()) {
          if (!pool.has(id)) pool.set(id, { id, name, owners: [] });
          pool.get(id).owners.push({ id: p.id, minutes });
        }
      }
    } else for (const { id, name } of bank) pool.set(id, { id, name, owners: [] });

    const all = [...pool.values()]; // в подсказках остаются все игры, иначе отбор сузил бы ответ
    if (this.onlyPlayed()) for (const [id, g] of pool) if (!g.owners.some((o) => o.minutes >= PLAYED)) pool.delete(id);
    if (mode === FIELD) {
      this.bank = new Map(bank.map((g) => [g.id, g]));
      return this.prepareField(pool, all, bank, new Set(bank.slice(0, FAMOUS).map((g) => g.id)));
    }
    if (rivalry && this.contenders.length < MIN_OWNERS) return { key: 'needOwners', n: MIN_OWNERS };
    if (rivalry) for (const [id, g] of pool) if (!g.owners.some((o) => o.minutes)) pool.delete(id);
    if (mode === 'clues') for (const id of pool.keys()) if (id < 0) pool.delete(id); // у игр не из Steam ачивок нет
    if (pool.size < MIN_GAMES && this.onlyPlayed()) return { key: 'needPlayed' };
    if (pool.size < MIN_GAMES) return { key: mode === 'hours' ? 'needHours' : 'needGames', n: MIN_GAMES };

    this.bank = new Map(bank.map((g) => [g.id, g]));
    const famous = new Set(bank.slice(0, FAMOUS).map((g) => g.id)); // список начинается с самых известных
    if (mode === 'trophies') {
      await this.countAwards(pool, famous, rounds);
      if (this.contenders.length < MIN_OWNERS) return { key: 'needAwards', n: MIN_OWNERS };
    }
    const pick = (count, ahead) => (mode === 'clues' ? this.takeWithClues(pool, famous, count, ahead) : this.take(pool, famous, count, ahead));
    const toRound = { hours: (g) => this.hoursRound(g), trophies: (g) => this.trophiesRound(g), clues: (g) => this.cluesRound(g) }[mode] ?? ((g) => this.pictureRound(g));
    const chosen = await pick(rounds);
    this.queue = chosen.map(toRound);
    if (!this.queue.length) return { key: mode === 'clues' ? 'noClues' : 'noPictures' };
    if (!rivalry) {
      this.names = nameList([...chosen, ...bank, ...all]);
      const { gameId } = this;
      this.series = new Map();
      this.learnSeries(chosen);
      this.low = Math.min(LOW, Math.floor(pool.size / 3)); // иначе маленькая библиотека вся стоит в очереди и идёт по одному и тому же кругу
      if (endless) this.more = async () => {
        const ahead = [this.round, ...this.queue].filter(Boolean).map((r) => r.answer);
        const next = await pick(Math.min(REFILL, Math.ceil(pool.size / 2)), ahead);
        if (gameId !== this.gameId) return;
        this.names = nameList([...ahead.map((g) => ({ name: g.title })), ...next, ...this.names.map((name) => ({ name }))]);
        for (const p of this.online()) this.sendNames(p);
        this.queue.push(...next.map(toRound));
        this.learnSeries(next);
      };
    }
    return null;
  }

  /** Серии приходят, пока показывается картинка: игру они не задерживают. */
  learnSeries(games) {
    const { series } = this;
    this.details.series?.(games.map((g) => g.id)).then((found) => found.forEach((s, id) => series.set(id, s))).catch((e) => console.warn('series', e));
  }

  /** До count игр в случайном порядке. Сначала те, которых ещё не было, потом показанные давнее всего, но не игры из ahead. */
  async take(pool, famous, count, ahead = []) {
    const free = (busy) => new Map([...pool].filter(([id]) => !busy.some((g) => g.id === id)));
    const chosen = await this.choose(free(ahead), famous, count);
    for (const keep of [0.5, 0]) {
      const missing = Math.min(count, pool.size) - chosen.length;
      if (missing <= 0 || !this.used.size) break;
      this.forget(pool, Math.min(chosen.length + Math.floor(pool.size * keep), pool.size - missing));
      chosen.push(...await this.choose(free([...chosen, ...ahead]), famous, missing));
    }
    const mixed = shuffle(chosen);
    for (const { id } of mixed) { // used хранит порядок показа
      this.used.delete(id);
      this.used.add(id);
    }
    return mixed;
  }

  /** Разрешает снова показывать игры из pool, кроме последних keep: повтор сразу после ответа ничего не стоит угадать. */
  forget(pool, keep) {
    const shown = [...this.used].filter((id) => pool.has(id));
    for (const id of shown.slice(0, Math.max(0, shown.length - keep))) this.used.delete(id);
  }

  /** Как take, но только игры, у которых есть понятные ачивки, не выдающие название. */
  async takeWithClues(pool, famous, count, ahead = []) {
    const needed = this.settings.calm ? CALM_TRIES : CLUES;
    const chosen = [];
    for (let tries = 0; tries < 4 && chosen.length < count; tries++) {
      const batch = await this.take(pool, famous, Math.ceil((count - chosen.length) * 1.5), [...ahead, ...chosen]);
      const awards = await this.details.awards(batch.map((g) => g.id));
      for (const g of batch) {
        const clues = cluesOf(awards, g);
        if (clues.length < needed) pool.delete(g.id); // второй раз не спрашиваем
        if (clues.length < needed || chosen.some((c) => c.id === g.id)) continue;
        if (chosen.length < count) chosen.push({ ...g, clues: shuffle(clues).slice(0, needed) });
        else this.used.delete(g.id); // пригодится в следующей игре
      }
    }
    return chosen;
  }

  /** Оставляет в pool игры, где кто-то открыл ачивки, а в contenders тех, чьи ачивки Steam показывает. */
  async countAwards(pool, famous, rounds) {
    let ids = this.order(pool, famous).slice(0, PROBE).map((g) => g.id);
    if (ids.length < Math.min(rounds, pool.size)) {
      this.used.clear();
      ids = this.order(pool, famous).slice(0, PROBE).map((g) => g.id);
    }
    const found = await Promise.all(this.contenders.map((p) => (p.steam ? this.details.progress(p.steam, ids) : new Map())));
    this.progress = new Map(this.contenders.map((p, i) => [p.id, found[i]]));
    this.contenders = this.contenders.filter((p) => this.progress.get(p.id).size);
    const asked = new Set(ids);
    for (const id of pool.keys()) if (!asked.has(id) || !this.contenders.some((p) => this.progress.get(p.id).get(id)?.[0])) pool.delete(id);
  }

  /** Бесконечная игра подбирает следующие игры заранее. */
  refill() {
    this.refilling ??= this.more().catch((e) => console.warn('refill', e)).finally(() => (this.refilling = null));
    return this.refilling;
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
        const plain = plainName(g.name);
        if (names.has(plain) || chosen.length >= count) continue;
        names.add(plain);
        this.used.add(g.id);
        chosen.push({ ...g, owners: pool.get(g.id).owners });
      }
    }
    return chosen;
  }

  /** По чьим спискам делить игры: по библиотекам, а где угадывают игрока, по верному ответу, чтобы он не был почти всегда один и тот же. */
  sidesOf(g) {
    const { mode } = this.settings;
    const values = mode === 'hours' ? g.owners.map((o) => o.minutes)
      : mode === 'trophies' && this.progress ? g.owners.map((o) => this.progress.get(o.id)?.get(g.id)?.[0] ?? 0) : null;
    const best = values && Math.max(...values);
    return g.owners.filter((o, i) => (values ? values[i] === best : !this.onlyPlayed() || o.minutes >= PLAYED)).map((o) => o.id);
  }

  /**
   * Игры берутся из списков игроков примерно поровну, чтобы тысяча чужих не вытеснила твои двадцать. Точного равенства нет:
   * иначе по прошлым раундам можно вычислить, чья игра последняя. Узнаваемые игры чаще оказываются впереди.
   */
  order(pool, famous) {
    const lists = new Map();
    for (const g of pool.values()) {
      if (this.used.has(g.id)) continue;
      const played = g.owners.filter((o) => o.minutes >= PLAYED).length;
      const weight = 1 + 4 * Math.max(0, g.owners.length - 1) + 3 * played + (famous.has(g.id) ? 4 : 0);
      const item = { id: g.id, rank: Math.random() ** (1 / weight) };
      for (const key of g.owners.length ? this.sidesOf(g) : ['']) {
        if (!lists.has(key)) lists.set(key, []);
        lists.get(key).push(item);
      }
    }
    const queues = [...lists.values()].map((list) => ({ list: list.sort((a, b) => a.rank - b.rank), taken: 0 }));
    const seen = new Set();
    const order = [];
    while (queues.length) {
      const least = Math.min(...queues.map((q) => q.taken));
      const chances = queues.map((q) => 0.5 ** (q.taken - least)); // чем больше уже взяли, тем реже берём ещё
      let at = Math.random() * chances.reduce((a, b) => a + b, 0);
      const queue = queues[Math.max(0, chances.findIndex((c) => (at -= c) < 0))];
      let item = queue.list.pop();
      while (item && seen.has(item.id)) item = queue.list.pop();
      if (!item) {
        queues.splice(queues.indexOf(queue), 1);
        continue;
      }
      queue.taken++;
      seen.add(item.id);
      order.push(item);
    }
    return order;
  }

  pictureRound(game) {
    const { mode, calm, art } = this.settings;
    const cover = calm ? art === 'covers' || (art === 'mix' && Math.random() < 0.5) : mode === 'pixels';
    return this.makeRound(game, cover ? game.cover : game.shots[randomInt(game.shots.length)], { cover });
  }

  hoursRound(game) {
    const minutes = new Map(game.owners.map((o) => [o.id, o.minutes]));
    return this.rivalryRound(game, (p) => minutes.get(p.id));
  }

  trophiesRound(game) {
    const owners = new Set(game.owners.map((o) => o.id));
    const total = Math.max(...this.contenders.map((p) => this.progress.get(p.id).get(game.id)?.[1] ?? 0));
    return this.rivalryRound(game, (p) => (owners.has(p.id) ? this.progress.get(p.id).get(game.id)?.[0] ?? 0 : undefined), total);
  }

  /** Кто из игроков впереди. valueOf(p): минуты или ачивки, undefined, если игры у него нет. */
  rivalryRound(game, valueOf, total = null) {
    const values = this.contenders.map((p) => valueOf(p) ?? null);
    const most = Math.max(...values.filter((v) => v !== null));
    const options = this.contenders.map((p) => ({ title: p.name, player: p.publicId }));
    const correct = values.flatMap((v, i) => (v === most ? [i] : []));
    return this.makeRound(game, game.cover, { options, correct, values, total });
  }

  cluesRound(game) {
    return this.makeRound(game, game.clues[0][0], { clues: game.clues });
  }

  /** options, correct и values есть только там, где угадывают игрока: в остальных режимах название вводят. */
  makeRound(game, image, { options = null, correct = null, values = null, total = null, clues = null, cover = false } = {}) {
    const owners = [...game.owners].sort((a, b) => b.minutes - a.minutes).map((o) => ({ id: this.players.get(o.id)?.publicId, name: this.players.get(o.id)?.name, minutes: o.minutes }));
    return {
      answer: { id: game.id, title: game.name, cover: game.cover, url: game.url ?? null },
      owners,
      image,
      focus: [15 + randomInt(71), 15 + randomInt(71)], // точка, из которой отдаляется «Зум», в процентах
      options,
      correct,
      values,
      total,
      clues,
      cover,
      tiles: this.settings.calm ? shuffle([...Array(TILES).keys()]) : null, // в каком порядке открываются кусочки
      ready: new Set(),
      answers: new Map(), // окончательные ответы
      misses: new Map(), // id: неверные попытки ввода
    };
  }

  // ---------- ход раунда ----------

  async nextRound() {
    clearTimeout(this.timer);
    this.returning = false;
    if (this.campaign) {
      await this.nextFieldRound();
      return;
    }
    const { duel, endless, rounds } = this.settings;
    const over = endless ? !this.alive().length : duel ? this.alive().length < 2 || this.n >= duelRounds(this.settings.hearts) : this.n >= rounds;
    if (endless && !over && this.queue.length < (this.low ?? LOW)) {
      const { gameId } = this;
      const refill = this.refill();
      if (!this.queue.length) {
        this.phase = 'loading';
        this.round = null;
        this.broadcast();
        await refill;
        if (gameId !== this.gameId) return;
      }
    }
    this.round = over ? null : this.queue.shift() ?? null;
    if (!this.round) {
      if (!over && !duel) this.notice = { key: 'shortGame' };
      this.finish();
      return;
    }
    this.open();
  }

  /** «Захват»: шаг на поле или следующий вопрос. */
  async nextFieldRound() {
    const { campaign, gameId } = this;
    if (campaign.advance()) return;
    const round = campaign.isExtra ? await this.takeSpare(campaign.fighters()) : this.queue.shift();
    if (gameId !== this.gameId) return;
    if (round) {
      this.round = round;
      this.open();
    } else if (campaign.isExtra) campaign.giveUp();
    else this.finish({ key: 'shortGame' });
  }

  open() {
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
    if (this.awaited().every((p) => this.round.ready.has(p.id))) this.play();
  }

  play() {
    if (this.phase !== 'loading' || !this.round) return;
    this.phase = 'play';
    this.startedAt = Date.now() - this.elapsed;
    if (!this.settings.calm) this.after(this.settings.seconds * 1000 - this.elapsed, () => this.reveal());
    else clearTimeout(this.timer);
    this.elapsed = 0;
    this.broadcast();
    this.checkAnswers(); // после возвращения ведущего все уже могли ответить
  }

  /** Ответ: номер игрока или введённое название игры. */
  answer(p, { n, choice, text, skip }) {
    if (this.phase !== 'play' || n !== this.n || this.round.answers.has(p.id) || !this.plays(p)) return;
    const { options, correct, answer } = this.round;
    const earlier = this.round.misses.get(p.id) ?? [];
    if (this.settings.calm) {
      this.calmAnswer(p, text, skip === true, earlier);
      return;
    }
    if (skip === true && !options) { // «Не знаю»: остальным незачем ждать
      this.round.answers.set(p.id, { said: earlier.at(-1)?.said ?? null, right: false, ms: Date.now() - this.startedAt, points: 0 });
      this.broadcast();
      this.checkAnswers();
      return;
    }
    if (options ? !Number.isInteger(choice) || choice < 0 || choice >= options.length : typeof text !== 'string' || !text.trim()) return;
    const total = this.settings.seconds * 1000;
    const ms = Math.min(total, Date.now() - this.startedAt);
    const said = options ? choice : text.trim().slice(0, 150);
    const right = options ? correct.includes(choice) : isRight(said, answer.title, { strict: !this.settings.hard, names: this.names });
    const free = options ? 0 : TYPING_MS;
    const spent = Math.max(0, ms - free) / (total - free);
    const result = { said, right, ms, points: right ? Math.round(MAX_POINTS * (1 - spent)) : 0 };
    if (!options && !right) {
      if (earlier.some((m) => canon(m.said) === canon(said))) return; // повтор попытку не тратит
      const misses = [...earlier, { ...result, series: sameSeries(said, this.series.get(answer.id), !this.settings.hard) }];
      this.round.misses.set(p.id, misses);
      if (misses.length < TRIES) {
        if (p.send) p.send(this.view(p)); // остальным о промахе знать рано
        return;
      }
    }
    this.round.answers.set(p.id, result);
    this.broadcast();
    this.checkAnswers();
  }

  /** Без таймера: промах или просьба о подсказке тратит попытку и открывает картинку дальше. */
  calmAnswer(p, text, skip, earlier) {
    if (!skip && (typeof text !== 'string' || !text.trim())) return;
    const { answers, misses, answer } = this.round;
    const said = skip ? null : text.trim().slice(0, 150);
    const strict = !this.settings.hard;
    const right = !skip && isRight(said, answer.title, { strict, names: this.names });
    if (!skip && !right && earlier.some((m) => m.said !== null && canon(m.said) === canon(said))) return; // повтор попытку не тратит
    const result = { said, right, ms: Date.now() - this.startedAt, points: right ? CALM_POINTS[earlier.length] : 0 };
    if (!right) {
      const list = [...earlier, { ...result, series: skip ? null : sameSeries(said, this.series.get(answer.id), strict) }];
      misses.set(p.id, list);
      if (list.length < CALM_TRIES) {
        p.send?.(this.view(p));
        return;
      }
      result.said = list.findLast((m) => m.said !== null)?.said ?? null;
    }
    answers.set(p.id, result);
    this.checkAnswers();
  }

  checkAnswers() {
    if (this.phase !== 'play') return;
    const awaited = this.awaited().filter((p) => this.plays(p));
    if (awaited.length && awaited.every((p) => this.round.answers.has(p.id))) this.reveal();
  }

  reveal() {
    if (this.phase !== 'play') return;
    this.phase = 'reveal';
    const { answers, misses, answer } = this.round;
    for (const [id, list] of misses) if (!answers.has(id)) answers.set(id, list.at(-1)); // время вышло раньше попыток
    const before = this.places();
    for (const p of this.players.values()) {
      if (this.plays(p)) this.settle(p, answers.get(p.id));
      else p.gained = p.base = 0;
    }
    this.campaign?.scored(new Set([...answers].filter(([, a]) => a.right).map(([id]) => id)));
    if (this.fighters) this.strike(answers);
    const after = this.places();
    for (const p of this.players.values()) p.stats.move = this.n > 1 ? before.get(p.id) - after.get(p.id) : 0;
    this.history.push({ ...answer, right: [...answers.values()].filter((a) => a.right).length });
    if (!this.settings.calm) this.after(this.campaign ? Math.min(this.revealMs, FIELD_REVEAL) : this.revealMs, () => this.nextRound()); // без таймера дальше ведёт сам игрок
    this.broadcast();
  }

  /** Кто не угадал, теряет сердечко. Пропавшему несколько раундов прощается. В дуэли, если так вылетели бы все, кто на связи, последние сердечки остаются при них. */
  strike(answers) {
    const alive = this.alive();
    const present = alive.filter((p) => p.send || answers.has(p.id));
    const safe = this.settings.duel && present.length && present.every((p) => p.hearts === 1 && !answers.get(p.id)?.right);
    for (const p of this.fighters) {
      const spare = !present.includes(p) && p.spared < SPARED;
      if (spare && p.hearts > 0) p.spared++;
      p.hurt = !safe && !spare && alive.includes(p) && !answers.get(p.id)?.right;
      if (p.hurt && --p.hearts === 0) p.outAt = this.n;
    }
  }

  /** Очки раунда: 0–100 за скорость, умноженные на серию верных ответов. */
  settle(p, a) {
    const s = p.stats;
    s.streak = a?.right ? s.streak + 1 : 0;
    p.base = a?.points ?? 0;
    p.multiplier = multiplier(s.streak);
    p.gained = Math.round(p.base * p.multiplier);
    if (this.campaign) p.gained = 0; // там очки даёт земля
    p.score += p.gained;
    if (s.run.misses < RUN_MISSES) {
      s.run.score += p.gained;
      s.run.rounds++;
      if (!a?.right) s.run.misses++;
    }
    while (s.marks.length < this.n - 1) s.marks.push('none'); // вошёл посреди игры
    s.marks.push(a?.right ? 'right' : (a?.said ?? null) !== null ? 'wrong' : 'none');
    s.best = Math.max(s.best, s.streak);
    if (a?.right) {
      s.right++;
      s.ms += a.ms;
    }
  }

  places() {
    if (this.campaign) return this.campaign.places();
    const all = [...this.players.values()];
    // В дуэли место решают сердечки, у выбывших порядок вылета, потом очки.
    const above = (a, b) => (this.fighters && ((a.hearts ?? -1) - (b.hearts ?? -1) || (a.hearts === 0 && a.outAt - b.outAt))) || a.score - b.score;
    return new Map(all.map((p) => [p.id, 1 + all.filter((q) => above(q, p) > 0).length]));
  }

  // ---------- что видит игрок ----------

  view(p) {
    const r = this.round;
    const open = this.phase === 'reveal';
    const places = this.places();
    const rivalry = isRivalry(this.settings.mode);
    const inTeams = this.inTeams();
    return {
      type: 'state',
      code: this.code,
      solo: this.solo,
      phase: this.phase,
      settings: this.settings,
      notice: this.notice,
      me: p.publicId,
      isHost: p.id === this.hostId,
      run: { score: p.stats.run.score, rounds: p.stats.run.rounds }, // свой счёт для рекорда
      n: this.n,
      players: [...this.players.values()].map((q) => ({
        id: q.publicId,
        name: q.name,
        color: inTeams ? q.team : q.color, // в командной игре цвет общий
        team: inTeams ? q.team : null,
        place: places.get(q.id),
        host: q.id === this.hostId,
        online: Boolean(q.send),
        games: q.games.size,
        avatar: q.avatar,
        score: q.score,
        hearts: q.hearts ?? null, // null: не участвует в дуэли
        hurt: open && q.hurt,
        answered: r?.answers.has(q.id) ?? false,
        gained: open ? q.gained : null,
        base: open ? q.base : null,
        multiplier: open ? q.multiplier : null,
        next: this.campaign ? 1 : multiplier(q.stats.streak + 1), // множитель следующего верного ответа
        ms: open ? (r.answers.get(q.id)?.ms ?? null) : null,
        said: open && !rivalry ? [...new Set([...(r.misses.get(q.id) ?? []), r.answers.get(q.id)].map((a) => a?.said).filter(Boolean))] : [], // все попытки, последняя решающая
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
        kind: r.kind ?? this.settings.mode,
        letters: this.campaign && this.phase === 'play' ? opening(r.answer.title, this.campaign.letters(p.id)) : '', // что подсказал маяк
        focus: r.focus,
        clues: r.clues,
        cover: r.cover,
        tiles: r.tiles,
        // Когда угадывают игрока, сама игра видна сразу.
        about: rivalry && this.phase !== 'loading' ? r.answer : null,
        options: this.phase === 'loading' ? null : r.options,
        mine: r.answers.get(p.id)?.said ?? null,
        done: r.answers.has(p.id),
        misses: (r.misses.get(p.id) ?? []).map((m) => ({ text: m.said, series: m.series })),
        triesLeft: (this.settings.calm ? CALM_TRIES : TRIES) - (r.misses.get(p.id)?.length ?? 0),
        right: open ? (r.answers.get(p.id)?.right ?? false) : null,
        leftMs: this.phase === 'play' && !this.settings.calm ? Math.max(0, this.settings.seconds * 1000 - (Date.now() - this.startedAt)) : 0,
        correct: open ? r.correct : null,
        answer: open ? r.answer : null,
        values: open ? r.values : null,
        total: open ? r.total : null,
        owners: open && !rivalry ? r.owners : null,
        picks: open && r.options ? r.options.map((_, i) => [...r.answers].filter(([, a]) => a.said === i).map(([id]) => this.players.get(id)?.publicId)) : null,
      },
      field: this.campaign?.view(p) ?? null,
      history: this.phase === 'final' ? this.history : null,
    };
  }

  broadcast() {
    for (const p of this.online()) p.send(this.view(p));
  }
}

/** Понятные ачивки игры, которые не выдают её название. */
const cluesOf = (awards, game) => (awards.get(game.id) ?? []).filter(([, texts]) => !texts.flat().some((text) => givesAway(text, game.name)));

/** Начало названия, в котором count букв или цифр. */
const opening = (title, count) => (count ? title.match(new RegExp(`^(?:[^\\p{L}\\p{N}]*[\\p{L}\\p{N}]){1,${count}}`, 'u'))?.[0] ?? '' : '');

/** Названия для подсказок: без переизданий и по алфавиту, чтобы порядок не выдавал ответы. */
function nameList(games) {
  const names = new Map();
  for (const { name } of games) {
    if (names.size >= MAX_NAMES) break;
    const key = canon(name);
    if (!names.has(key)) names.set(key, name.replace(/[™®©]/g, '').trim());
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
