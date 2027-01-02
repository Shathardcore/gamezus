import { createConquest, isStep } from './conquest.js';
import { ARTS, CALM_TRIES, FIELD, HEARTS, isRivalry, MODES, PACES, ROUNDS, TILES, SOLO_MODES, SECONDS, MAX_PLAYERS, SOURCES, TEAMS } from './game.js';
import { makeIndex, suggest } from './names.js';
import { buzz, initFeel, sounds } from './feel.js';
import { LANGS, getLang, number, setLang, t } from './i18n.js';
import { guest, host, solo, VERSION } from './net.js';
import { createRecords, HARD_BONUS, RULE, tableOf, TABLES, withBonus } from './records.js';
import { createScene } from './scene.js';
import { SPRITE_COUNT, heartOutline, heartSvg, logoSvg, modeIcon, spriteSvg, stateSvg } from './sprites.js';
import { SteamError, connected, fetchLibrary, loggedInId, loginUrl } from './steam.js';

const app = document.getElementById('app');
const lostBox = document.getElementById('lost');
const toastBox = document.getElementById('toast');
const PIXELS = [18, 22, 26, 31, 36, 41, 46]; // ширина обложки в пикселях на каждом шаге «Проявки»: силуэт виден сразу, название читается к концу
const ZOOM = 7;
// Игра без таймера: что видно на каждой из четырёх попыток.
const CALM_ZOOM = [8, 5, 3, 1.7];
const CALM_PIXELS = { cover: [16, 24, 34, 48], shot: [22, 36, 56, 84] };
const CALM_TILES = [1, 3, 5, 8]; // открытых кусочков
const BLUR = 14; // ширина картинки, из которой растянут размытый фон

// ---------- мелочи ----------

/** el('p.muted', {onclick}, 'текст', узел). Текст всегда вставляется как текст, не как HTML. */
function el(spec, ...rest) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag);
  if (classes.length) node.className = classes.join(' ');
  for (const item of rest.flat()) {
    if (item === null || item === undefined || item === false) continue;
    if (item instanceof Node || typeof item !== 'object') node.append(item);
    else {
      for (const [k, v] of Object.entries(item)) {
        if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else if (typeof v === 'boolean' && k in node) node[k] = v;
        else node.setAttribute(k, v);
      }
    }
  }
  return node;
}

/** Надпись, которая занимает место самого длинного из своих переводов: при смене языка меняется только текст, соседи стоят. */
const steady = (text) => {
  const [a, b] = Object.keys(LANGS).filter((code) => code !== getLang()).map(text);
  return el('span.steady', { 'data-a': a, 'data-b': b }, el('span', text(getLang())));
};
const same = (key, values) => steady((code) => t(key, values, code));

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastBox.textContent = ''), 4500);
}

const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(`gamezus.${key}`)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(`gamezus.${key}`, JSON.stringify(value)); } catch { /* приватный режим */ }
  },
};

const randomKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

function playerId() {
  let id = null;
  try { id = sessionStorage.getItem('gamezus.player'); } catch { /* приватный режим */ }
  if (!id) {
    id = randomKey();
    try { sessionStorage.setItem('gamezus.player', id); } catch { /* приватный режим */ }
  }
  return id;
}

// Место в комнате помнят и вкладка (после обновления вернёт сама), и браузер (вкладку закрыли: на главной будет кнопка).
const SEAT_MS = 3 * 3600_000;
function tabSeat(value) {
  try {
    if (value === undefined) return JSON.parse(sessionStorage.getItem('gamezus.seat'));
    if (value) sessionStorage.setItem('gamezus.seat', JSON.stringify(value));
    else sessionStorage.removeItem('gamezus.seat');
  } catch { /* приватный режим */ }
  return null;
}
const fresh = (seat) => (seat && Date.now() - seat.at < SEAT_MS ? seat : null);
function rememberSeat(seat) {
  tabSeat(seat);
  store.set('seat', seat);
}
function forgetSeat() {
  // Другая вкладка могла занять своё место: его не трогаем.
  if (store.get('seat')?.id === playerId()) {
    store.set('seat', null);
    store.set('room', null);
  }
  tabSeat(null);
  unlock?.();
}

let unlock = null;
/** Одно место, одна вкладка. Обновлённая страница ждёт, пока браузер отпустит замок прежней. */
function lockSeat(id) {
  if (!navigator.locks || !AbortSignal.timeout) return Promise.resolve(true);
  unlock?.();
  return new Promise((resolve) => {
    navigator.locks.request(`gamezus.${id}`, { signal: AbortSignal.timeout(2000) }, () => {
      resolve(true);
      return new Promise((release) => (unlock = release));
    }).catch(() => resolve(false));
  });
}

const isMuted = () => store.get('muted') === true;
initFeel(() => !isMuted());

// ---------- связь ----------

let link = null; // {send, close}
let state = null;
let hints = []; // названия для подсказок, приходят от ведущего в начале игры
let library = store.get('library'); // {id, name, avatar, games} или null: играет без Steam

const mySprite = () => store.get('sprite') ?? 0;
const send = (msg) => link?.send(msg);
const introduce = () => send({ type: 'library', games: library?.games ?? [], avatar: library?.avatar ?? mySprite(), steam: library?.id ?? null });
const invitedTo = () => location.hash.slice(1).toUpperCase();
const setHash = (code) => history.replaceState(null, '', location.pathname + (code ? `#${code}` : ''));

/** Возвращает на прежнее место в комнате. Ведущему для этого нужен снимок игры. */
async function comeBack(seat) {
  const snap = seat.host ? store.get('room') : null;
  if (seat.host && (snap?.code !== seat.code || snap.v !== VERSION)) {
    forgetSeat();
    home();
    return;
  }
  cover(el('p.big', t('entering')));
  if (!await lockSeat(seat.id)) {
    tabSeat(null);
    if (playerId() === seat.id) sessionStorage.removeItem('gamezus.player'); // копия вкладки становится новым игроком
    home();
    toast(t('otherTab'));
    return;
  }
  try { sessionStorage.setItem('gamezus.player', seat.id); } catch { /* приватный режим */ }
  enter(seat.host ? host : guest, seat.name, seat.code, { snap, back: true });
}

/** connect: host, guest или solo из net.js. */
function enter(connect, name, code = '', { snap = null, back = false } = {}) {
  if (name) store.set('name', name);
  if (!back && connect !== solo) lockSeat(playerId());
  redraw = () => cover(el('p.big', t(connect === guest ? 'entering' : 'creating')), el('button.btn.quiet', { type: 'button', onclick: () => leave() }, t('back')));
  redraw();
  let first = true;
  link = connect({ id: playerId(), name: name || t('player'), code, snap, back }, {
    state(next, again) {
      if (next.phase === 'lobby') keepScore(); // ведущий закончил партию раньше
      state = next;
      offline(false);
      if (connect !== solo) rememberSeat({ id: playerId(), name, code: next.code, host: connect === host, at: Date.now() });
      if (again) { // после обрыва ведущий мог начать раунд заново: рисуем всё с чистого листа и снова сообщаем о готовности
        drawn = null;
        picture = null;
      }
      render();
      if (!first && !again) return;
      const newcomer = first;
      first = false;
      setHash(next.code);
      keepAwake();
      queueMicrotask(() => {
        introduce();
        if (newcomer && connect !== guest && !library && !snap) send({ type: 'settings', source: 'hits' });
      });
    },
    names: (names) => (hints = makeIndex(names)),
    save: (room) => store.set('room', { ...room, v: VERSION }), // после обновления игры старый снимок может не подойти
    lost: () => offline(true),
    error: leave,
  });
}

/** Плашка держится, пока игрок не вернётся: сама игра остаётся на экране. */
const offline = (on) => (lostBox.textContent = on ? t('reconnecting') : '');
const wake = () => document.visibilityState === 'visible' && link?.wake?.();
addEventListener('online', wake);
document.addEventListener('visibilitychange', wake);

/** Телефон ведущего не должен заснуть. Браузер снимает запрет, когда вкладку прячут, поэтому просим его снова. */
function keepAwake() {
  if (link && document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {});
}
document.addEventListener('visibilitychange', keepAwake);

function leave(text) {
  keepScore();
  document.querySelector('dialog')?.close();
  offline(false);
  if (link) forgetSeat();
  if (state?.isHost) setHash(''); // комната ведущего закрывается вместе с ним
  link?.close();
  link = null;
  state = null;
  drawn = null;
  picture = null;
  home();
  if (text) toast(text);
}

addEventListener('pagehide', () => {
  keepScore();
  link?.pause();
});
addEventListener('pageshow', (e) => e.persisted && location.reload());
addEventListener('beforeunload', (e) => {
  // Игра живёт во вкладке ведущего: если он её закроет, она закончится для всех.
  if (state?.isHost && state.players.length > 1) e.preventDefault();
});
addEventListener('hashchange', () => !link && home());

// ---------- обложка и вход ----------

let drawn = null;
let ticker;
let redraw = () => home(); // экран, который нужно нарисовать заново после смены языка

function langSwitch() {
  return el('div.seg.langs', { role: 'group', 'aria-label': t('language') }, Object.entries(LANGS).map(([id, name]) =>
    el('button', { type: 'button', lang: id, 'aria-pressed': String(id === getLang()), onclick: () => {
      if (id === getLang()) return;
      setLang(id);
      document.documentElement.lang = id;
      drawn = null;
      if (state) render();
      else redraw();
      app.querySelector(`.langs [lang=${id}]`)?.focus({ preventScroll: true });
    } }, name)));
}

function soundSwitch() {
  return el('button.btn.quiet.slim.sound', { type: 'button', 'aria-pressed': String(!isMuted()), onclick: (e) => {
    store.set('muted', !isMuted());
    e.currentTarget.setAttribute('aria-pressed', String(!isMuted()));
    sounds.press();
  } }, same('sound'));
}

/** Рисунок из sprites.js. Внутри только наши точки, чужого текста там нет. */
function drawing(spec, svg) {
  const node = el(spec, { 'aria-hidden': 'true' });
  node.innerHTML = svg;
  return node;
}

function logo() {
  const button = el('button.logo', { type: 'button', 'aria-label': `Gamezus, ${t('toHome').toLowerCase()}`, onclick: goHome });
  button.innerHTML = logoSvg();
  return button;
}

/** Логотип ведёт на главную. Идущую игру или комнату с гостями случайный клик не обрывает: сначала вопрос. */
function goHome() {
  const crowd = state?.isHost && state.players.length > 1;
  if (!state || (!crowd && ['lobby', 'final'].includes(state.phase))) {
    leave();
    return;
  }
  const box = el('dialog', { 'aria-labelledby': 'quit', onclose: () => box.remove() },
    el('p.big', { id: 'quit' }, t('quit')),
    el('p', t(crowd ? 'quitHost' : state.solo ? (isEndless() && tableNow() ? 'quitEndless' : 'quitSolo') : 'quitGuest', { code: state.code })),
    el('div.row',
      el('button.btn', { type: 'button', onclick: () => box.close() }, t('stay')),
      el('button.btn.quiet', { type: 'button', onclick: () => leave() }, t('toHome'))));
  document.body.append(box);
  box.showModal();
}

const GUEZUS = 'https://shathardcore.github.io/music-quiz/'; // вторая игра: пять щелчков по телевизору
const PARTEZUS = 'https://shathardcore.github.io/partezus/'; // третий сайт: пять щелчков по жёлтому картриджу
const backdrop = el('div.backdrop', { 'aria-hidden': 'true' }, createScene({ tv: () => location.assign(GUEZUS), cartridge: () => location.assign(PARTEZUS) }));

function cover(...content) {
  clearInterval(ticker);
  app.className = 'cover';
  app.replaceChildren(
    backdrop,
    el('header.masthead', el('div.strip', el('span', same('issue')), langSwitch()), el('h1', logo())),
    el('section.sheet', el('p.lead', same('lead')), content));
  fit();
}

// Установка приложением: новый Chrome умеет navigator.install, другие браузеры присылают событие, на iPhone это делают через меню «Поделиться».
let installEvent = null;
let installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  app.querySelector('[data-install]')?.replaceWith(installHint());
});
addEventListener('appinstalled', () => {
  installed = true;
  installEvent = null;
  app.querySelector('[data-install]')?.replaceWith(installHint());
});

function installHint() {
  return el('button', { type: 'button', 'data-install': '', hidden: installed || (!installEvent && !navigator.install && !isApple), onclick: async (e) => {
    if (navigator.install) {
      // Событие приходит не всегда, а этот вызов откроет окно установки или уже установленную игру.
      try {
        await navigator.install();
      } catch (error) {
        if (error.name === 'AbortError') return; // игрок передумал
        console.warn('install', error);
        toast(t('installFailed'));
      }
      return;
    }
    if (!installEvent) {
      toast(t('installSteps'));
      return;
    }
    const button = e.currentTarget;
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null; // одно событие работает один раз
    button.replaceWith(installHint());
  } }, same('install'));
}

const legal = () => el('p.legal', steady((code) => `${t('privacy', {}, code)} ${t('legal', {}, code)}`));

function loginScreen(error) {
  redraw = () => loginScreen(error);
  const profile = el('input', { type: 'text', placeholder: 'steamcommunity.com/id/…', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', required: true });
  const guestButton = (kind) => el(kind, { type: 'button', onclick: () => {
    store.set('guest', true);
    home();
  } }, same('playAsGuest'));
  if (!connected()) {
    cover(el('p', same('notConnected')), guestButton('button.btn'), legal());
    return;
  }
  cover(
    error && el('p.notice', { role: 'alert' }, error),
    el('button.btn', { type: 'button', onclick: () => {
      try { sessionStorage.setItem('gamezus.room', invitedTo()); } catch { /* приватный режим */ }
      location.assign(loginUrl(location.origin + location.pathname));
    } }, same('steamLogin')),
    el('form.row.join', { onsubmit: (e) => {
      e.preventDefault();
      connectProfile(profile.value.trim());
    } }, el('label.field', same('profileLink'), profile), el('button.btn.quiet', { type: 'submit' }, same('connect'))),
    guestButton('button.btn.quiet.slim'),
    installHint(), legal());
}

const LIBRARY_AGE = 24 * 60 * 60 * 1000;

/** Сыгранные семейные игры Steam может показать только в недавних, поэтому однажды увиденные не теряем. */
function keepLibrary(fresh) {
  const ids = new Set(fresh.games.map(([id]) => id));
  const seen = library?.id === fresh.id ? library.games.filter(([id, , , family]) => family && !ids.has(id)) : [];
  library = { ...fresh, games: [...fresh.games, ...seen], at: Date.now() };
  store.set('library', library);
}

/** Раз в день библиотека обновляется сама. Не вышло, играем с прежней. */
async function refreshLibrary() {
  if (!library || !connected() || Date.now() - (library.at ?? 0) < LIBRARY_AGE) return;
  const { id } = library;
  const fresh = await fetchLibrary(id).catch(() => null);
  if (!fresh || library?.id !== id) return; // за это время могли выйти
  keepLibrary(fresh);
  if (link) introduce();
  const count = app.querySelector('[data-library]');
  if (count) count.replaceChildren(same('fromSteam', { n: library.games.length }));
}

async function connectProfile(user) {
  redraw = () => cover(el('p.big', t('loadingLibrary')));
  redraw();
  try {
    keepLibrary(await fetchLibrary(user));
    if (!store.get('name')) store.set('name', library.name.slice(0, 20));
    home();
  } catch (e) {
    loginScreen(t(e instanceof SteamError ? e.message : 'steamDown'));
  }
}

function meButton() {
  const face = avatar({ name: library?.name ?? '', color: 0, avatar: library?.avatar ?? mySprite() });
  if (library) return el('span.face', face);
  return el('button.face', { type: 'button', 'aria-label': t('pickSprite'), 'aria-expanded': 'false', onclick: (e) => {
    const box = app.querySelector('.sprites');
    box.hidden = !box.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
  } }, face);
}

function spritePicker() {
  return el('div.sprites', { hidden: true, role: 'group', 'aria-label': t('pickSprite') }, Array.from({ length: SPRITE_COUNT }, (_, i) =>
    el('button', { type: 'button', 'aria-label': t('sprite', { n: i + 1 }), 'aria-pressed': String(mySprite() === i), onclick: (e) => {
      store.set('sprite', i);
      for (const b of app.querySelectorAll('.sprites button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      app.querySelector('.face').replaceChildren(avatar({ name: '', color: 0, avatar: i }));
    } }, avatar({ name: '', color: i % 8, avatar: i }))));
}

function home() {
  if (!library && !store.get('guest')) {
    loginScreen();
    return;
  }
  if (store.get('sprite') === null) store.set('sprite', Math.floor(Math.random() * SPRITE_COUNT));
  redraw = () => {
    const typed = app.querySelector('[autocomplete=nickname]')?.value; // смена языка не стирает имя
    if (typed) store.set('name', typed);
    home();
  };
  const invited = invitedTo();
  const name = el('input', { value: store.get('name') ?? '', maxlength: 20, autocomplete: 'nickname', required: true });
  const code = el('input.code', { value: invited, maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const named = (action) => () => {
    if (name.value.trim()) action(name.value.trim());
    else {
      name.focus();
      toast(t('needName'));
    }
  };
  const goJoin = named((own) => {
    if (code.value.trim().length === 5) enter(guest, own, code.value.trim().toUpperCase());
    else {
      code.focus();
      toast(t('needCode'));
    }
  });
  const goCreate = named((own) => enter(host, own));
  const submit = (action) => ({ onsubmit: (e) => {
    e.preventDefault();
    action();
  } });
  const join = el('div.row.join', el('label.field', same('roomCode'), code), el(invited ? 'button.btn' : 'button.btn.quiet', { type: invited ? 'submit' : 'button', ...(!invited && { onclick: goJoin }) }, same('join')));
  const create = el('div.row', el(invited ? 'button.btn.quiet' : 'button.btn', { type: invited ? 'button' : 'submit', ...(invited && { onclick: goCreate }) }, same('createRoom')),
    el('button.btn.quiet', { type: 'button', onclick: () => enter(solo, name.value.trim()) }, same('playSolo')));
  const seat = fresh(store.get('seat'));
  const back = seat && el('button.btn', { type: 'button', 'data-back': '', onclick: () => comeBack(seat) }, same('backToRoom', { code: seat.code }));
  const forget = () => {
    if (store.get('name') === steamName()) store.set('name', null);
    library = null;
    store.set('library', null);
    store.set('guest', null);
    store.set('steamCard', null);
    syncRecords().catch((e) => console.warn('records', e)); // имя и аватарка из Steam уходят и из таблицы
    loginScreen();
  };
  cover(
    back,
    el('form.stack', submit(invited ? goJoin : goCreate), el('div.whoami', meButton(), el('label.field', same('yourName'), name)), !library && spritePicker(), invited ? [join, create] : [create, join]),
    connected() && el('button.btn.quiet.slim', { type: 'button', 'data-top': '', onclick: () => {
      if (name.value.trim()) store.set('name', name.value.trim());
      openTop();
    } }, same('leaderboard')),
    el('div.account', library && el('p', { 'data-library': '' }, same('fromSteam', { n: library.games.length })),
      el('div.seg',
        library && el('button', { type: 'button', onclick: () => connectProfile(library.id) }, same('refresh')),
        library && el('button', { type: 'button', onclick: forget }, same('leaveSteam')),
        !library && connected() && el('button', { type: 'button', onclick: () => loginScreen() }, same('connectSteam')))),
    el('div.account', el('div.seg', installHint())));
}

// ---------- комната ----------

const modeText = (mode) => (isCalm() && mode === 'shot' ? 'tiles' : mode); // без таймера скриншот открывается по кусочкам
const aboutText = (mode) => (isCalm() ? `${modeText(mode)}Calm` : `${mode}About`);
const pace = () => (isCalm() ? 'calm' : isEndless() ? 'endless' : 'rounds');
const modeName = () => t(modeText(state.settings.mode)) + (isHard() ? `, ${t('hard').toLowerCase()}` : '') + (isDuel() ? `, ${t('duel').toLowerCase()}` : '') + (isEndless() ? `, ${t(pace()).toLowerCase()}` : '');
const isHard = () => state.settings.hard && !isRivalry(state.settings.mode);

const isField = () => state.settings.mode === FIELD;
const isDuel = () => state.settings.duel && !isField();
const isEndless = () => state.settings.endless; // только в игре одному
const isCalm = () => state.settings.calm; // без таймера, тоже только одному
const fighters = () => state.players.filter((p) => p.hearts !== null);
/** Я не отвечаю в этом раунде: выбыл раньше или вошёл посреди дуэли. */
const amWatching = () => {
  if (state.field) return conquest.isWatching();
  const me = state.players.find((p) => p.id === state.me);
  return isDuel() && !me.hearts && !me.hurt;
};

const conquest = createConquest({ app, el, avatar, send, get: () => state, bar: () => bar(), onTick: (fn) => (ticker = setInterval(fn, 100)) });

function bar() {
  const inGame = !['lobby', 'final'].includes(state.phase);
  const n = Math.max(1, state.n);
  if (inGame && state.field) return el('header.bar.at-war', logo(), conquest.counter(), conquest.goalChip(), soundSwitch());
  const open = isDuel() || isEndless() || isField(); // число раундов заранее неизвестно
  return el('header.bar',
    logo(),
    inGame ? el('span.pageno', el('span.sr', open ? t('roundN', { n }) : t('roundOf', { n, total: state.settings.rounds })), el('b', { 'aria-hidden': 'true' }, String(n)), !open && el('span', { 'aria-hidden': 'true' }, `/${state.settings.rounds}`)) : langSwitch(),
    inGame && isEndless() && heartRow(state.players[0], 3),
    inGame && el('span.modename', modeName()),
    soundSwitch());
}

function render() {
  const key = state.phase === 'lobby' ? 'lobby' : `${state.phase}:${state.n}:${Boolean(state.round)}${state.field && !state.round ? `:${state.field.turn.n}:${state.field.sharing}` : ''}`;
  const fresh = key !== drawn;
  drawn = key;
  if (fresh) {
    clearInterval(ticker);
    app.className = `page on-${state.phase}${isStep(state.phase) ? ' on-field' : ''}${state.field ? ' field-colors' : ''}`;
    if (!['play', 'reveal'].includes(state.phase)) scrollTo(0, 0);
  }
  ({ lobby, loading, play: round, reveal: round, final, intro: conquest.step, aim: conquest.step, share: conquest.step, fight: conquest.step })[state.phase](fresh);
  if (fresh) fit();
}

async function copyInvite() {
  const url = `${location.origin}${location.pathname}#${state.code}`;
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    navigator.share({ title: 'Gamezus', text: t('inviteText'), url }).catch(() => {}); // игрок закрыл меню
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t('linkCopied'));
  } catch {
    prompt(t('copyLink'), url);
  }
}

function segment(name, values, label = String) {
  return el('div.seg', { role: 'group' }, values.map((v) => el('button', { type: 'button', 'data-set': name, 'data-value': v, onclick: () => send({ type: 'settings', [name]: v }) }, label(v))));
}

const settingRow = (id, title, ...controls) => el('div.pick', { 'data-row': id }, el('span', title), el('div', controls));

function lobby(fresh) {
  if (fresh) {
    picture = null;
    app.replaceChildren(
      bar(),
      state.solo
        ? el('section.invite', el('p.big', same('solo')), connected() && el('button.btn.quiet', { type: 'button', onclick: openTop }, same('leaderboard')), el('button.btn.quiet', { type: 'button', onclick: () => leave() }, same('toHome')))
        : el('section.invite', el('div.codebox', el('span', same('roomCode')), el('p.big', state.code)), el('button.btn', { type: 'button', onclick: copyInvite }, same('invite')), el('button.btn.quiet.slim', { type: 'button', onclick: () => leave() }, same('logout'))),
      el('div.lobby',
        el('section.setup',
          state.solo && el('div.paces', el('h2', same('howToPlay')), segment('pace', PACES, same), el('div', PACES.map((id) => el('p', { 'data-about': id }, same(`${id}About`))))),
          el('h2', same('mode')),
          el('div.modes', (state.solo ? SOLO_MODES : MODES).map((id) =>
            el(`button.mode.${id}`, { type: 'button', 'data-set': 'mode', 'data-value': id, onclick: () => send({ type: 'settings', mode: id }) }, drawing('i', modeIcon(id)), el('b'), el('span')))),
          el('p.about', { 'aria-hidden': 'true' }), // на телефоне описание одно, у выбранного режима
          // Строк всегда поровну и одной высоты: что ни выбери, ничего не сдвигается.
          el('div.picks-list',
            settingRow('hard', same('difficulty'), segment('hard', [false, true], (hard) => same(hard ? 'hardAbout' : 'normal'))),
            settingRow('source', same('source'), segment('source', SOURCES.filter((id) => id !== 'world' || connected()), (id) => same(id === 'ours' && state.solo ? 'mine' : id)),
              el('button.knockout.timed', { type: 'button', role: 'switch', title: t('playedAbout'), 'aria-label': t('playedAbout'), onclick: () => {
                if (!state.settings.played) toast(t('playedAbout'));
                send({ type: 'settings', played: !state.settings.played });
              } }, drawing('i', modeIcon('hours')), el('b', same('fromHour')))),
            settingRow('length', '', segment('rounds', ROUNDS), segment('hearts', HEARTS), !state.solo && segment('teams', [0, ...Object.keys(TEAMS).map(Number)], (n) => (n ? String(n) : same('noTeams'))), state.solo
              ? el('div.seg.still', { 'data-lives': '', role: 'img', 'aria-label': '3' }, [1, 2, 3].map(() => drawing('i', heartSvg(true))))
              : el('button.knockout', { 'data-duel': '', type: 'button', role: 'switch', title: t('duelAbout'), onclick: () => send({ type: 'settings', duel: !state.settings.duel }) }, el('i', { 'aria-hidden': 'true' }), el('b', same('duel')))),
            settingRow('extra', '', segment('seconds', SECONDS), segment('art', ARTS, same), el('div.seg.still', { 'data-clues': '' }, same('onlyAchievements')))),
          el('button.btn.start', { type: 'button', 'data-start': '', onclick: () => send({ type: 'start' }) }, same('start')),
          el('p', { 'data-wait': '' }),
          el('p.notice', { role: 'alert', 'data-notice': '' })),
        el('section.crew', el('h2', same(state.solo ? 'records' : 'players')), el('ul.people', { 'data-people': '' }))));
  }
  const $ = (s) => app.querySelector(s);
  const notice = $('[data-notice]');
  const news = notice.hidden || fresh;
  notice.hidden = !state.notice;
  notice.textContent = state.notice ? t(state.notice.key, state.notice) : '';
  if (news && state.notice) notice.scrollIntoView({ block: 'nearest' });
  const rivalry = isRivalry(state.settings.mode);
  // Сравнивать можно только игры из библиотек, и вводить там нечего.
  const chosen = { ...state.settings, pace: pace(), hard: isHard(), ...(rivalry && { source: 'ours' }) };
  for (const b of app.querySelectorAll('[data-set]')) {
    const { set, value } = b.dataset;
    b.setAttribute('aria-pressed', String(String(chosen[set]) === value));
    b.disabled = !state.isHost || (rivalry && ['source', 'hard'].includes(set));
  }
  const played = $('.timed');
  const timed = chosen.source === 'ours'; // у готовых списков времени в игре нет
  played.classList.toggle('off', !timed);
  played.disabled = !state.isHost || !timed;
  played.setAttribute('aria-checked', String(timed && Boolean(state.settings.played)));
  const show = (selector, on) => ($(selector).closest('.seg').hidden = !on);
  $('[data-row=length] > span').replaceChildren(same(isField() ? 'teams' : isDuel() || isEndless() ? 'hearts' : 'rounds'));
  show('[data-set=rounds]', !isDuel() && !isEndless() && !isField());
  show('[data-set=hearts]', isDuel());
  const arty = isCalm() && state.settings.mode !== 'clues';
  $('[data-row=extra] > span').replaceChildren(same(isCalm() ? 'pictures' : 'secondsToAnswer'));
  show('[data-set=seconds]', !isCalm());
  show('[data-set=art]', arty);
  show('[data-clues]', isCalm() && !arty);
  $('.setup > .about').replaceChildren(same(aboutText(state.settings.mode)));
  if (state.solo) {
    show('[data-lives]', isEndless());
    for (const p of app.querySelectorAll('[data-about]')) p.classList.toggle('on', p.dataset.about === pace());
  } else {
    show('[data-set=teams]', isField());
    const duel = $('[data-duel]');
    duel.hidden = isField();
    duel.setAttribute('aria-checked', String(isDuel()));
    duel.disabled = !state.isHost;
    duel.firstChild.innerHTML = isDuel() ? heartSvg(true) : heartOutline;
  }
  for (const b of app.querySelectorAll('.mode')) {
    b.children[1].replaceChildren(same(modeText(b.dataset.value)));
    b.children[2].replaceChildren(same(aboutText(b.dataset.value)));
  }
  $('[data-start]').hidden = !state.isHost;
  const table = tableNow();
  const isShared = Boolean(table) && online.joined() && connected();
  if (isShared) online.seen();
  const forRecord = table ? (!isShared ? 'counted' : showsSteam() ? 'countedSteam' : 'countedTop') : state.solo ? 'notCounted' : TABLES.includes(state.settings.mode) ? 'roomNotCounted' : 'modeNotCounted';
  $('[data-wait]').replaceChildren(...[!state.isHost && el('span', same('waitStart', { name: state.players.find((p) => p.host)?.name })), el(table ? 'span.counted' : 'span', same(forRecord, RULE))].filter(Boolean));
  if (state.solo) {
    $('[data-people]').replaceChildren(...TABLES.map((id) => el('li', el('span.who', same(id)), el('b', bestIn(id) ? String(bestIn(id)) : t('none')))));
    return;
  }
  const seats = MAX_PLAYERS - state.players.length;
  $('[data-people]').replaceChildren(
    ...state.players.map((p) => el('li', avatar(p), nameLines(p, p.host && t('host'), p.games ? t('games', { n: p.games }) : t('noSteam')), teamButton(p))),
    seats > 0 ? el('li.empty', t('seats', { n: seats })) : '');
}

/** Команда в «Захвате». Нажатие переводит игрока в следующую: ведущий любого, остальные только себя. */
function teamButton(p) {
  if (p.team === null) return null;
  const name = t(`team${p.team}`);
  if (!state.isHost && p.id !== state.me) return el(`span.team.t${p.team}`, name);
  return el(`button.team.t${p.team}`, { type: 'button', 'data-team': p.id, 'aria-label': `${name}. ${t('changeTeam', { name: p.name })}`, onclick: () => send({ type: 'team', id: p.id }) }, name);
}

// Рекорды (records2: с вводом названий) свои для каждого набора настроек. Комната идёт на доски «На вылет»: там тоже считаются очки до третьей ошибки.
const recordKey = (mode) => [mode, state.settings.source, state.settings.hard ? 'hard' : '', ...(isCalm() ? ['calm', mode === 'clues' ? '' : state.settings.art] : [isEndless() || !state.solo ? 'endless' : state.settings.rounds, state.settings.seconds])].join(':');
/** Таблица, в которую пойдёт партия с нынешними настройками, или null. */
const tableNow = () => tableOf(recordKey(state.settings.mode));
const bestIn = (table) => Math.max(0, ...Object.entries(store.get('records2') ?? {}).filter(([board]) => tableOf(board) === table).map(([board, score]) => withBonus(board, score)));
/** Счёт партии для рекорда: в зачётной на «Хард» он больше. */
const total = (score) => withBonus(recordKey(state.settings.mode), score);
const bestNow = () => (tableNow() ? bestIn(tableNow()) : 0);
/** Очки для рекорда и за сколько раундов они набраны. В комнате их считает ведущий, до третьей ошибки. */
const myRun = () => (state.solo ? { score: state.players[0].score, rounds: state.players[0].stats.total } : state.run ?? { score: 0, rounds: 0 });
/** Запоминает счёт, если партия идёт в зачёт и он лучше прежнего с теми же настройками. */
function saveRecord() {
  if (!tableNow()) return;
  const board = recordKey(state.settings.mode);
  const { score, rounds } = myRun();
  store.set('lastTable', tableNow()); // с неё откроется таблица на главной
  if (score <= (store.get('records2')?.[board] ?? 0)) return;
  store.set('records2', { ...store.get('records2'), [board]: score });
  store.set('recordRounds', { ...store.get('recordRounds'), [board]: rounds });
}
/** «На вылет» и комнату можно бросить в любой момент: набранное идёт в рекорд. */
function keepScore() {
  if (!state || (state.solo && !isEndless()) || !['loading', 'play', 'reveal'].includes(state.phase)) return;
  saveRecord();
  syncRecords().catch((e) => console.warn('records', e));
}

// ---------- онлайн-таблица рекордов ----------

const online = createRecords(store, randomKey);
const steamName = () => library?.name.slice(0, 20);
const showsSteam = () => Boolean(library && store.get('steamCard') !== false); // видны, пока игрок сам не скроет
/** Так игрока видят в таблице. Кто скрыл Steam и своего имени не вписал, тот «Игрок» с номером. */
function myCard() {
  const name = store.get('name');
  if (showsSteam()) return { name: name || steamName(), avatar: library.avatar };
  if (!store.get('playerNo')) store.set('playerNo', 1000 + Math.floor(Math.random() * 9000));
  return { name: name && name !== steamName() ? name : `${t('player')} ${store.get('playerNo')}`, avatar: mySprite() };
}
const syncRecords = () => (connected() ? online.sync(myCard()) : Promise.resolve());

/** Окно с таблицей. Размер его постоянный, прокручивается только список внутри. */
function openTop() {
  let table = [state?.solo && state.settings.mode, store.get('lastTable')].find((id) => TABLES.includes(id)) ?? TABLES[0];
  let asked = 0;
  let fails = 0;
  let retry;
  const tabs = el('div.seg', { role: 'group' });
  const rule = el('p.rule', t('rule', { ...RULE, bonus: times(HARD_BONUS) }));
  const list = el('ol.tops');
  const mine = el('ol.tops.own', { hidden: true });
  const note = el('p.topnote', { role: 'status' });
  const about = el('p', { role: 'status' });
  const steam = el('button.btn.quiet.slim', { type: 'button', onclick: () => {
    store.set('steamCard', !showsSteam());
    showFoot();
    load();
  } });
  const action = el('button.btn.slim', { type: 'button', onclick: () => {
    const change = online.joined() ? online.leave() : online.join(myCard());
    showFoot();
    load(change);
  } });
  const row = (r) => {
    const [, source, hard] = r.board.split(':');
    return el(r.me ? 'li.me' : 'li', el('span.place', String(r.place)), avatar({ ...r, color: r.place % 8 }),
    el('span.who', el('span.nick', { title: r.name }, r.name), el('small', [r.me && t('you'), t(source === 'ours' ? 'ownGames' : source)].filter(Boolean).join(', '))),
      hard && el('span.hardmark', t('hard')), el('b', String(r.score)));
  };
  const say = (text) => {
    note.textContent = text;
    note.hidden = !text;
  };

  const drawTabs = () => tabs.replaceChildren(...TABLES.map((id) => el('button', { type: 'button', 'data-value': id, 'aria-pressed': String(id === table), onclick: () => {
    table = id;
    drawTabs();
    tabs.querySelector('[aria-pressed=true]').focus();
    load();
  } }, t(id))));

  /** before: что закончить до запроса. Без него сначала уходят свои новые рекорды. */
  async function load(before) {
    const turn = ++asked;
    clearTimeout(retry);
    try {
      await (before ?? syncRecords().catch((e) => console.warn('records', e)));
      const { rows, me } = await online.top(table);
      if (turn !== asked) return; // уже выбрали другое
      fails = 0;
      list.replaceChildren(...rows.map(row));
      list.scrollTop = 0;
      mine.hidden = !me || me.place <= SEEN_ROWS;
      mine.replaceChildren(...(mine.hidden ? [] : [row({ ...me, me: true })]));
      say(rows.length ? '' : t('emptyTop'));
    } catch (e) {
      console.warn('records', e);
      if (turn !== asked) return;
      list.replaceChildren();
      mine.hidden = true;
      say(t('topFailed'));
      if (box.isConnected) retry = setTimeout(() => load(online.joined() ? undefined : online.leave()), Math.min(30, 5 * 2 ** fails++) * 1000); // и удаление себя, если оно не дошло
    }
  }

  function showFoot() {
    const joined = online.joined();
    about.textContent = t(!joined ? 'outOfTop' : showsSteam() ? 'inTopSteam' : 'inTop');
    action.textContent = t(joined ? 'leaveTop' : 'joinTop');
    action.classList.toggle('quiet', joined);
    steam.hidden = !library || !joined;
    steam.textContent = t(showsSteam() ? 'hideSteam' : 'showSteam');
  }

  const box = el('dialog.top', { 'aria-labelledby': 'top', onclose: () => {
    box.remove();
    clearTimeout(retry);
    if (!online.joined()) return;
    online.seen(); // строка внизу окна прочитана, теперь рекорды можно отправлять
    syncRecords().catch((e) => console.warn('records', e));
  } },
    el('div.row', el('p.big', { id: 'top' }, t('leaderboard')), el('button.btn.quiet.slim', { type: 'button', onclick: () => box.close() }, t('close'))),
    el('div.topbar', tabs, rule),
    el('div.toplist', note, list, mine),
    el('div.row', about, el('div.row', steam, action)));
  say(t('loadingTop'));
  showFoot();
  drawTabs();
  document.body.append(box);
  box.showModal();
  load();
}
const SEEN_ROWS = 8; // своя строка ниже этой стоит ещё и под списком, чтобы её не искать

function nameLines(p, ...details) {
  const about = [p.id === state.me && t('you'), ...details].filter(Boolean).join(', ');
  return el('span.who', el('span.nick', { title: p.name }, p.name), about && el('small', about));
}

function avatar(p) {
  const face = el(`span.ava.c${p.color}`, { 'aria-hidden': 'true' });
  const letter = () => face.replaceChildren([...p.name][0]?.toUpperCase() ?? '?');
  if (typeof p.avatar === 'number') face.innerHTML = spriteSvg(p.avatar);
  else if (p.avatar) face.append(el('img', { src: p.avatar, alt: '', decoding: 'sync', referrerpolicy: 'no-referrer', onerror: letter }));
  else letter();
  return face;
}


// На телефоне клавиатура закрывает пол-экрана: пока открыт ввод, шапка прячется, а кадр ужимается под видимую часть.
const fitKeyboard = () => document.documentElement.style.setProperty('--seen', `${Math.round(visualViewport.height)}px`);
if (globalThis.visualViewport) {
  visualViewport.addEventListener('resize', fitKeyboard);
  fitKeyboard();
}
app.addEventListener('focusin', (e) => {
  if (!e.target.matches('.guess input') || !matchMedia('(pointer: coarse)').matches) return;
  app.classList.add('typing');
  scrollTo(0, 0);
});
app.addEventListener('focusout', () => {
  if (!app.classList.contains('typing')) return;
  app.classList.remove('typing');
  requestAnimationFrame(fit); // сейчас экран может быть на полпути к следующему
});

// ---------- всё на одном экране ----------

const MIN_REM = 9; // мельче не читается, тогда уж пусть прокручивается
let screenKey = '';
let gameRem = Infinity; // за партию размер только уменьшается: раунды не должны прыгать

/** Вёрстка в rem и сама растёт с окном. Если экран всё равно не помещается, уменьшаем его целиком, чтобы не прокручивать. */
function fit() {
  if (app.classList.contains('typing')) return;
  const root = document.documentElement;
  const key = `${innerWidth}x${innerHeight}`;
  const inRound = /on-(loading|play|reveal|field)/.test(app.className);
  if (!inRound || key !== screenKey) gameRem = Infinity;
  screenKey = key;
  const fits = (size) => {
    root.style.fontSize = size ? `${size}px` : '';
    const inside = [...app.querySelectorAll('.main, .photo, .results, .order, .war')]; // тут лишнее вылезает на соседей, а не вниз страницы
    return root.scrollHeight <= root.clientHeight && inside.every((box) => box.scrollHeight <= box.clientHeight + 1);
  };
  fits(0);
  const full = parseFloat(getComputedStyle(root).fontSize);
  if (gameRem >= full && fits(0)) return;
  let high = Math.min(full, gameRem);
  if (!fits(high)) {
    let low = MIN_REM;
    while (high - low > 0.1) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle;
      else high = middle;
    }
    high = low;
    fits(high);
  }
  if (inRound) gameRem = high;
}
new ResizeObserver(fit).observe(app);
addEventListener('resize', fit);
document.fonts?.ready.then(fit);
document.fonts?.addEventListener?.('loadingdone', fit); // буквы другого языка приходят отдельным файлом

// ---------- картинка раунда ----------

let picture = null; // {n, image, failed}

function loadPicture(n, url) {
  if (picture?.n === n) return;
  const image = new Image();
  const mine = { n, image, failed: false };
  picture = mine;
  image.alt = '';
  image.draggable = false;
  const ready = () => picture === mine && send({ type: 'ready', n });
  image.onload = () => image.decode().catch(() => {}).then(ready);
  image.onerror = () => {
    mine.failed = true;
    ready();
  };
  image.src = url;
}

// Меню картинки открыло бы её целиком, а в адресе виден номер игры. Поэтому до ответа меню закрыто, а нажатия картинка не ловит (style.css).
app.addEventListener('contextmenu', (e) => {
  if (state?.phase === 'play' && e.target.closest('.frame')) e.preventDefault();
});

const CLUE_TIMES = [0, 0.25, 0.5]; // доля раунда, когда открывается каждая из трёх ачивок

/** Ачивки, которые открываются по очереди. */
function clueBoard(r) {
  const total = state.settings.seconds * 1000;
  const end = performance.now() + r.leftMs;
  const lang = Object.keys(LANGS).indexOf(getLang());
  const rows = r.clues.map(([icon, texts]) => {
    const [name, about] = texts[lang];
    return {
      open: el('div.clue', el('img', { src: icon, alt: '' }), el('p', el('b', name), el('span', about))),
      closed: el('div.clue.closed', el('i', { 'aria-hidden': 'true' }, '?'), el('p')),
    };
  });
  const box = el('div.frame.clues', rows.flatMap(({ open, closed }) => [open, closed]));
  if (isCalm()) {
    box.step = (misses) => rows.forEach(({ open, closed }, i) => {
      open.hidden = i > misses;
      closed.hidden = !open.hidden;
      closed.lastChild.textContent = i === misses + 1 ? t('clueOnMiss') : '';
    });
    return box;
  }
  box.update = () => {
    const passed = total - Math.max(0, end - performance.now());
    const next = CLUE_TIMES.findIndex((at) => at * total > passed);
    rows.forEach(({ open, closed }, i) => {
      open.hidden = i === next || (next >= 0 && i > next);
      closed.hidden = !open.hidden;
      const wait = i === next ? t('nextClue', { n: Math.ceil((CLUE_TIMES[i] * total - passed) / 1000) }) : '';
      if (closed.lastChild.textContent !== wait) closed.lastChild.textContent = wait;
    });
  };
  box.update();
  return box;
}

/** Рисует картинку на холсте шириной width. Маленький холст даёт пиксели, растянутый со сглаживанием размытие. */
function shrink(canvas, image, width) {
  canvas.width = width;
  canvas.height = Math.max(1, Math.round((width * image.naturalHeight) / image.naturalWidth));
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
}

/** Кусочки: вся картинка размыта, tiles.slice(0, count) показаны как есть. */
function drawTiles(canvas, image, open) {
  const small = document.createElement('canvas');
  shrink(small, image, BLUR);
  const { naturalWidth: w, naturalHeight: h } = image;
  canvas.width = w;
  canvas.height = h;
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(small, 0, 0, w, h);
  const [cols, rows] = w >= h ? [4, TILES / 4] : [3, TILES / 3];
  for (const i of open) {
    const place = [(i % cols) * (w / cols), Math.floor(i / cols) * (h / rows), w / cols, h / rows];
    pen.drawImage(image, ...place, ...place);
  }
}

/** Игра без таймера: картинка открывается дальше с каждым промахом. */
function calmPicture(box, r, image) {
  if (r.kind === 'zoom') {
    image.style.transformOrigin = `${r.focus[0]}% ${r.focus[1]}%`;
    box.step = (misses) => (image.style.transform = `scale(${CALM_ZOOM[misses]})`);
    return;
  }
  const canvas = el('canvas');
  canvas.classList.toggle('smooth', r.kind === 'shot');
  image.replaceWith(canvas);
  let shown = -1;
  box.step = (misses) => {
    if (misses === shown || !image.naturalWidth) return;
    shown = misses;
    if (r.kind === 'pixels') shrink(canvas, image, CALM_PIXELS[r.cover ? 'cover' : 'shot'][misses]);
    else drawTiles(canvas, image, r.tiles.slice(0, CALM_TILES[misses]));
  };
}

/** Рамка с кадром. Пока идёт раунд, «Зум» и «Проявка» показывают его постепенно. */
function frame(r, playing) {
  if (r.kind === 'clues') return playing ? clueBoard(r) : el('div.frame', { role: 'img', 'aria-label': t('picture') }, el('img', { src: r.answer.cover, alt: '' }));
  loadPicture(state.n, r.image);
  const { image, failed } = picture;
  const box = el(`div.frame.${r.kind}`, { role: 'img', 'aria-label': t('picture') });
  if (failed) {
    box.append(el('p.big', t('pictureFailed')));
    return box;
  }
  box.append(image);
  image.style = '';
  const total = state.settings.seconds * 1000;
  if (!playing) return box;
  if (isCalm()) {
    calmPicture(box, r, image);
    if (!image.naturalWidth) image.addEventListener('load', () => box.isConnected && box.step(state.round.misses.length), { once: true });
    return box;
  }
  if (r.kind === 'zoom') {
    image.style.transformOrigin = `${r.focus[0]}% ${r.focus[1]}%`;
    image.style.setProperty('--zoom', ZOOM);
    image.style.animation = `pull ${total * 0.85}ms ${r.leftMs - total}ms cubic-bezier(.3,.5,.4,1) both`;
  }
  if (r.kind === 'pixels') {
    const canvas = el('canvas');
    image.remove();
    box.append(canvas);
    const end = performance.now() + r.leftMs;
    let shown = -1;
    box.update = () => {
      const passed = 1 - Math.max(0, end - performance.now()) / total;
      const step = Math.min(PIXELS.length - 1, Math.floor(passed * PIXELS.length));
      if (step === shown || !image.naturalWidth) return;
      shown = step;
      shrink(canvas, image, PIXELS[step]);
    };
    box.update();
  }
  return box;
}

// ---------- дуэль ----------

const heartRow = (p, total) => el('span.hearts', { role: 'img', 'aria-label': t('heartsLeft', { n: p.hearts }) },
  Array.from({ length: total }, (_, i) => drawing(p.hurt && i === p.hearts ? 'i.lost' : 'i', heartSvg(i < p.hearts))),
  el('b', { 'aria-hidden': 'true' }, String(p.hearts)));

const COLUMNS = { 3: [3, 3], 4: [4, 4], 5: [5, 3], 6: [6, 3], 7: [4, 4], 8: [4, 4] }; // участников: столбцов на компьютере и на телефоне
let strip = []; // порядок участников в полосе

/**
 * Участники по местам: больше сердечек, потом очки, выбывшие в конце. Пока показывается ответ, порядок прежний:
 * сердечки тают на своих местах. Двое всегда стоят в своих углах.
 */
function lineUp() {
  const all = fighters();
  if (all.length < 3) return all;
  if (state.phase !== 'reveal' || all.some((p) => !strip.includes(p.id))) strip = [...all].sort((a, b) => a.place - b.place).map((p) => p.id);
  return all.sort((a, b) => strip.indexOf(a.id) - strip.indexOf(b.id));
}

/** Участники и их сердечки над кадром, как полоски здоровья в файтинге. Двое стоят лицом к лицу. */
function versus() {
  const all = lineUp();
  let [wide, narrow] = COLUMNS[all.length] ?? [4, 4];
  const count = state.settings.hearts > 7; // десять сердечек в узком столбце не разглядеть: одно и число
  if (wide === 6 && state.settings.hearts > 5 && !count) wide = 3; // семь сердечек в узкий столбец не влезают
  return el(all.length < 3 ? 'div.versus' : count ? 'div.versus.many.count' : 'div.versus.many', { style: `--wide:${wide};--narrow:${narrow}` }, all.map((p) => {
    const answering = state.phase === 'play' && p.online && p.hearts > 0;
    const about = t(p.answered ? 'answered' : 'thinking');
    const chip = el('div.fighter',
      el('span.face', avatar(p), answering && drawing(p.answered ? 'i.badge.done' : 'i.badge', stateSvg(p.answered)), answering && el('span.sr', about)),
      el('span.nick', { title: answering ? `${p.name}: ${about}` : p.name }, p.name),
      heartRow(p, state.settings.hearts));
    chip.classList.toggle('me', p.id === state.me);
    chip.classList.toggle('off', !p.online || (!p.hearts && !p.hurt));
    return chip;
  }));
}

/** Промахнулись все оставшиеся на последнем сердечке: такой раунд никого не выбивает, это надо пояснить. */
const isDraw = () => isDuel() && !fighters().some((p) => p.hurt || (p.hearts && p.stats.marks.at(-1) === 'right'));

// ---------- раунд ----------

const seconds = (ms) => t('seconds', { n: number(ms / 1000, 1) });
const hoursText = (minutes) => minutes < 60 ? t('minutesOf', { n: minutes }) : t('hoursOf', { n: number(minutes / 60, minutes < 600 ? 1 : 0) });
const times = (x) => `×${number(x, x % 1 ? 1 : 0)}`;
const gameLink = (game) => el('a.btn.quiet.slim', { href: game.url?.startsWith('https://www.igdb.com/') ? game.url : `https://store.steampowered.com/app/${game.id}/`, target: '_blank', rel: 'noopener noreferrer' }, t(game.url ? 'openInIgdb' : 'openInSteam'));
const markText = (mark) => t({ right: 'markRight', wrong: 'markWrong', none: 'markNone' }[mark]);
const markRow = (marks) => el('div.marks', marks.map((m, i) => el(`i.${m}`, { title: t('roundMark', { n: i + 1, mark: markText(m) }), role: 'img', 'aria-label': t('roundMark', { n: i + 1, mark: markText(m) }) })));

const stage = () => (isDuel() ? 'section.stage.duel' : state.field ? 'section.stage.quiz' : 'section.stage');

function loading(fresh) {
  if (state.round) loadPicture(state.n, state.round.image);
  if (!fresh) return;
  app.replaceChildren(bar(), el(stage(), isDuel() && versus(), el('div.main', el('div.frame.waiting', el('p.big', t(state.n ? 'loadingRound' : 'collecting')), el('div.loader', { 'aria-hidden': 'true' }))), !isDuel() && el('aside.side', { 'data-board': '' }, standings())));
  if (state.field) conquest.show();
}

function verdict(r) {
  if (state.field) return conquest.verdict();
  if (amWatching()) return t('roundN', { n: state.n });
  const { gained = 0, base, multiplier } = state.players.find((p) => p.id === state.me) ?? {};
  if (r.mine === null) return t(r.done ? 'gaveUp' : 'timeUp');
  if (!r.right) return t('miss');
  return multiplier > 1 ? `${t('right')} ${base} ${times(multiplier)} = ${gained}` : `${t('right')} +${gained}`;
}

/** Что это была за игра: название, ссылка и у кого она есть. */
function gameCard(game, owners) {
  const list = (owners ?? []).filter((o) => !state.solo || o.minutes);
  return el('div.game',
    el('p.title', game.title), gameLink(game),
    list.length > 0 && el('div.owners', el('span', t(state.solo ? 'played1' : 'inLibrary')), el('ul', list.map((o) => {
      const player = state.players.find((p) => p.id === o.id);
      return el('li', !state.solo && player && avatar(player), !state.solo && el('span.nick', { title: o.name }, o.name), o.minutes > 0 && el('b', hoursText(o.minutes)));
    }))));
}

function answerButton(o, i) {
  const player = o.player && state.players.find((p) => p.id === o.player);
  return el('button.answer', { type: 'button', onclick: () => send({ type: 'answer', n: state.n, choice: i }) },
    player ? avatar(player) : el('span.key', { 'aria-hidden': 'true' }, String(i + 1)),
    el('span.text', el('b', o.title), el('small.value')),
    el('span.picks'));
}

/** Строка ввода. С подсказками ответом становится выбранная подсказка, в харде сам введённый текст. */
function guessBox() {
  const hard = isHard();
  const label = t(hard ? 'typeFull' : 'typeName');
  const list = el('ul.hints', { id: 'hints', role: 'listbox', 'aria-label': t('hints'), hidden: true });
  const none = el('p.nohints', { role: 'status' });
  const input = el('input', { type: 'text', placeholder: label, 'aria-label': label, maxlength: 100, autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send',
    ...(!hard && { role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': 'hints', 'aria-expanded': 'false' }) });
  let active = 0;
  const answer = (text) => {
    input.value = '';
    update();
    send({ type: 'answer', n: state.n, text });
  };
  const mark = (i) => {
    active = i;
    [...list.children].forEach((item, j) => item.setAttribute('aria-selected', String(i === j)));
    if (list.children[i]) input.setAttribute('aria-activedescendant', list.children[i].id);
    else input.removeAttribute('aria-activedescendant');
  };
  const update = () => {
    const misses = state.round.misses.map((m) => m.text).filter(Boolean); // отвергнутое больше не предлагаем
    const found = hard ? [] : suggest(hints, input.value, 6 + misses.length).filter((name) => !misses.includes(name)).slice(0, 6);
    list.replaceChildren(...found.map((name, i) => el('li', { id: `hint${i}`, role: 'option', onclick: () => answer(name), onpointermove: () => i !== active && mark(i) }, name)));
    list.hidden = !found.length;
    none.textContent = !hard && !found.length && input.value.trim().length > 2 ? t('noHints') : '';
    if (!hard) input.setAttribute('aria-expanded', String(!list.hidden));
    input.classList.remove('missed');
    mark(0);
  };
  if (!hard) {
    input.addEventListener('input', update);
    input.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step || !list.children.length) return;
      e.preventDefault();
      mark((active + step + list.children.length) % list.children.length);
    });
  }
  // Кнопки не забирают фокус у поля: иначе клавиатура телефона прячется, экран сдвигается и нажатие пропадает.
  const keepFocus = (e) => e.target !== input && e.preventDefault();
  return el('form.guess', { onpointerdown: keepFocus, onmousedown: keepFocus, onsubmit: (e) => {
    e.preventDefault();
    const text = hard ? input.value.trim() : list.children[active]?.textContent;
    if (text) answer(text);
    else toast(t(hard ? 'typeFull' : 'pickHint'));
  } }, el('div.row', input, hard && el('button.btn', { type: 'submit' }, t('sendAnswer'))), !hard && list, !hard && none,
  el('div.foot', el('ul.misses', { 'aria-live': 'polite' }), el('button.btn.quiet.slim', { type: 'button', onclick: () => send({ type: 'answer', n: state.n, skip: true }) }, t(isCalm() ? 'openHint' : 'giveUp'))));
}

/** Показывает промахи и сколько попыток осталось. Поле остаётся в фокусе, чтобы сразу вводить дальше. */
function showMisses({ misses, triesLeft }) {
  app.querySelector('[data-tries]').textContent = t('triesLeft', { n: triesLeft });
  const list = app.querySelector('.misses');
  if (Number(list.dataset.count ?? 0) === misses.length) return;
  list.dataset.count = misses.length;
  if (isCalm()) {
    app.querySelector('.frame').step?.(misses.length);
    app.querySelectorAll('.steps i').forEach((i, at) => i.classList.toggle('used', at < misses.length));
    if (triesLeft === 1) app.querySelector('.foot .btn').textContent = t('giveUp'); // открывать больше нечего
  }
  // Серию называем, только когда она точно известна.
  list.replaceChildren(...misses.filter((m) => m.text !== null).map(({ text, series }) => el('li', el('s', text), series !== null && el(series ? 'b.same' : 'span', t(series ? 'sameSeries' : 'otherSeries')))));
  const input = app.querySelector('.guess input');
  if (misses.at(-1).text === null) { // попросил подсказку, это не ошибка
    input.placeholder = t(isHard() ? 'typeFull' : 'typeName');
    input.classList.remove('missed');
    if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
    return;
  }
  input.placeholder = t('missedTry', { n: triesLeft });
  input.classList.add('missed');
  sounds.wrong();
  buzz(30);
}

/** Кто что ответил: сначала угадавшие. В дуэли видно и промолчавших, потому что сердечко теряют и они. */
function saidList() {
  const mark = (p) => p.stats.marks.at(-1);
  const list = state.players.filter((p) => (state.solo ? p.said.length && mark(p) !== 'right' : p.said.length || p.hurt));
  list.sort((a, b) => (mark(b) === 'right') - (mark(a) === 'right') || (a.ms ?? Infinity) - (b.ms ?? Infinity));
  return el('ul.said', list.map((p) => {
    const before = p.said.slice(0, -1);
    return el(`li.answer.${mark(p)}`, !state.solo && avatar(p),
      el('span.text',
        !state.solo && el('span.nick', { title: p.name }, p.name),
        p.said.length ? el('b', { title: p.said.at(-1) }, p.said.at(-1)) : el('b.silent', t('gaveUp')),
        before.length > 0 && el('small', { title: before.join(', ') }, el('span.sr', t('earlier', { list: before.join(', ') })), before.map((text) => el('s', { 'aria-hidden': 'true' }, text)))),
      p.hurt && el('span.loss', drawing('i', heartSvg(false)), p.hearts ? '−1' : t('out')));
  }));
}

const nextRound = () => send({ type: 'next', n: state.n });

function round(fresh) {
  const r = state.round;
  const playing = state.phase === 'play';
  if (fresh) {
    if (!playing) shownAt = performance.now();
    const count = el('b', { 'aria-hidden': 'true' });
    const game = r.answer ?? r.about;
    const box = frame(r, playing);
    const burst = el('div.burst', count);
    const fuse = el('div.fuse', { 'aria-hidden': 'true' }, el('i'));
    if (playing) {
      const total = state.settings.seconds * 1000;
      fuse.firstChild.style.animation = `burn ${total}ms ${r.leftMs - total}ms linear both`;
    }
    app.replaceChildren(bar(), el(stage(),
      isDuel() && versus(),
      el('div.main',
        el('div.photo', box, playing && !isCalm() && burst, playing && (isCalm() ? el('div.steps', { 'aria-hidden': 'true' }, Array.from({ length: CALM_TRIES }, () => el('i'))) : fuse)),
        el(playing ? 'div.caption' : 'div.outcome', { 'aria-live': 'polite' },
          playing ? [el('p.big', t({ hours: 'whoPlayed', trophies: 'whoUnlocked' }[r.kind] ?? 'whatGame')), !r.options && !amWatching() && el('p.tries', { 'data-tries': '' }), game && el('p', game.title),
            state.field && el('p.why', conquest.why()), r.letters && !amWatching() && el('p.lit', t('beaconSays', { text: r.letters }))]
            : [el('p.big', verdict(r)), isDraw() && el('p.draw', t('lastHearts')), gameCard(game, r.owners)]),
        r.options ? el(r.options.length > 4 ? 'div.answers.many' : 'div.answers', r.options.map(answerButton))
          : playing ? el('div.reply') : saidList(),
        !playing && state.solo && el('button.btn', { type: 'button', 'aria-keyshortcuts': 'Space Enter', onclick: nextRound }, t((isEndless() ? state.players[0].hearts : state.n < state.settings.rounds) ? 'next' : 'toResults'), el('kbd', { 'aria-hidden': 'true' }))),
      !isDuel() && el('aside.side', { 'data-board': '' })));
    if (playing) {
      box.step?.(0);
      if (amWatching()) app.querySelector('.reply')?.append(el('p.sent', t(state.field ? 'watchField' : fighters().some((p) => p.id === state.me) ? 'youAreOut' : 'watching')));
      else if (!r.options && !r.done) {
        app.querySelector('.reply').append(guessBox());
        if (matchMedia('(pointer: fine)').matches) app.querySelector('.guess input').focus({ preventScroll: true });
      }
      const end = performance.now() + r.leftMs;
      const update = () => {
        const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
        count.textContent = left;
        burst.classList.toggle('hurry', left <= 5);
        box.update?.();
      };
      if (!isCalm()) {
        update();
        ticker = setInterval(update, 100);
      }
    } else {
      const right = r.right || (amWatching() && fighters().some((p) => p.stats.marks.at(-1) === 'right')); // зритель радуется за любого
      sounds[right ? 'right' : 'wrong']();
      buzz(right ? [14, 40, 22] : 30);
    }
  }
  if (playing && !r.options && r.done) {
    app.querySelector('.reply').replaceChildren(el('p.sent', r.mine === null ? t('gaveUp') : t('yourAnswer', { text: r.mine })));
    app.querySelector('[data-tries]').textContent = '';
    app.classList.remove('typing'); // поле исчезло вместе с фокусом
  } else if (app.querySelector('.guess')) showMisses(r);
  if (r.options) app.querySelectorAll('.answer').forEach((b, i) => {
    const right = r.correct?.includes(i) ?? false;
    b.disabled = !playing || r.mine !== null || amWatching();
    b.classList.toggle('mine', r.mine === i);
    b.classList.toggle('right', right);
    b.classList.toggle('wrong', !playing && r.mine === i && !right);
    b.classList.toggle('faded', !playing && !right && r.mine !== i);
    if (r.values) b.querySelector('.value').textContent = r.values[i] === null ? t('notOwned') : r.kind === 'hours' ? hoursText(r.values[i]) : t('awardsOf', { n: r.values[i], total: r.total });
    const picks = (state.solo ? [] : r.picks?.[i] ?? []).map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
    b.querySelector('.picks').replaceChildren(...picks.map((p) => el('span', { role: 'img', 'aria-label': p.name, title: p.name }, avatar(p))));
  });
  if (isDuel()) app.querySelector('.versus').replaceWith(versus());
  else if (state.field && !fresh && app.querySelector('.war .seats')) app.querySelector('.war .seats').replaceWith(conquest.seats());
  else app.querySelector('[data-board]').replaceChildren(standings());
  if (state.field) conquest.show();
}

// ---------- таблица и итоги ----------

const standings = () => (state.solo ? scoreCard() : state.field ? conquest.side() : board(false));

function scoreCard() {
  const [me] = state.players;
  const best = bestNow();
  return el('div.scorecard',
    el('p', t('points')), el('p.big', String(me.score), me.gained ? el('small', ` +${me.gained}`) : null),
    el('dl',
      el('div', el('dt', t('multiplier')), el('dd', times(me.next))),
      el('div', el('dt', t('guessed')), el('dd', `${me.stats.right}/${me.stats.total}`)),
      tableNow() && isHard() && el('div', el('dt', t('hard')), el('dd', times(HARD_BONUS))),
      tableNow() && el('div', el('dt', t('record')), el('dd', !best ? t('none') : total(me.score) > best ? t('beaten') : String(best)))),
    markRow(me.stats.marks),
    el('button.btn.quiet.slim', { type: 'button', onclick: () => {
      keepScore();
      send({ type: 'lobby' });
    } }, t('endGame')));
}

function playerNote(p) {
  if (!p.online) return t('offline');
  if (state.phase === 'play') return t(p.answered ? 'answered' : 'thinking');
  const mark = p.stats.marks.at(-1);
  if (state.phase !== 'reveal' || !mark) return '';
  return p.ms === null || mark === 'none' ? markText(mark) : `${markText(mark)}, ${seconds(p.ms)}`;
}

/** Таблица игроков. В итогах добавляются среднее время, лучшая серия и отметки по раундам. */
function board(full) {
  const list = [...state.players].sort((a, b) => a.place - b.place);
  const head = ['place', 'player', 'guessed', full ? 'bestStreak' : 'multiplier', full && 'avgTime', full && !isField() && 'byRound', 'points'].filter(Boolean);
  return el(full ? 'table.board.full' : 'table.board',
    el('thead', el('tr', head.map((h) => el(`th.${h}`, { scope: 'col' }, h === 'place' ? el('span.sr', t(h)) : t(h))))),
    el('tbody', list.map((p) => {
      const { stats } = p;
      const move = stats.move ? el(stats.move > 0 ? 'small.up' : 'small.down', { 'aria-label': t(stats.move > 0 ? 'up' : 'down', { n: Math.abs(stats.move) }) }, `${stats.move > 0 ? '▲' : '▼'}${Math.abs(stats.move)}`) : null;
      const row = el('tr',
        el('td.place', String(p.place), move),
        el('th.player', { scope: 'row' }, el('div', avatar(p), full ? nameLines(p, p.team !== null && t(`team${p.team}`), p.team === null && state.field && conquest.helping(p)) : el('span.who', el('span.nick', { title: p.name }, p.name), el('small', playerNote(p))))),
        el('td.guessed', `${stats.right}/${stats.total}`),
        full ? el('td.bestStreak', String(stats.best)) : el('td.multiplier', times(p.next)),
        full && el('td.avgTime', stats.avgMs === null ? t('none') : seconds(stats.avgMs)),
        full && !isField() && el('td.byRound', markRow(stats.marks)),
        el('td.points', String(p.score), p.gained ? el('small', p.multiplier > 1 ? `${p.base} ${times(p.multiplier)}` : `+${p.gained}`) : null));
      if (p.id === state.me) row.classList.add('me');
      if (!p.online) row.classList.add('off');
      if (state.phase === 'play' && p.answered) row.classList.add('done');
      return row;
    })));
}

function final(fresh) {
  if (!fresh) return;
  picture = null;
  sounds.final();
  const again = el('div.row', el('button.btn', { type: 'button', onclick: () => send({ type: 'start' }) }, t('again')), el('button.btn.quiet', { type: 'button', onclick: () => send({ type: 'lobby' }) }, t('changeMode')));
  const notice = state.notice && el('p.notice', t(state.notice.key, state.notice));
  if (state.solo) {
    const [{ score: raw, stats }] = state.players;
    const score = total(raw);
    const table = tableNow();
    const best = bestNow();
    saveRecord();
    const note = !table ? null : score > best ? (best ? t('newRecord', { n: best }) : t('firstRecord'))
      : score && score === best ? t('sameRecord') : best ? t('toRecord', { n: best - score }) : null;
    const place = table && score > best && online.joined() && connected() && el('dd', '…'); // строка стоит сразу, чтобы экран потом не сдвинулся
    syncRecords().then(() => place && online.top(table))
      .then((top) => place && (place.textContent = top.me ? String(top.me.place) : t('none')))
      .catch((e) => {
        console.warn('records', e);
        if (place) place.textContent = t('none');
      });
    if (connected()) again.append(el('button.btn.quiet', { type: 'button', onclick: openTop }, t('leaderboard')));
    const fact = (name, value) => el('div', el('dt', name), el('dd', value));
    app.replaceChildren(bar(), el('section.results',
      el('h1', t('nPoints', { n: score })), note && el('p.lead', note), notice,
      el('div.scorecard', el('dl',
        fact(t('mode'), modeName()),
        score !== raw && fact(t('hard'), `${raw} ${times(HARD_BONUS)}`),
        fact(t('guessed'), `${stats.right}/${stats.total}`),
        fact(t('bestStreak'), String(stats.best)),
        fact(t('avgTime'), stats.avgMs === null ? t('none') : seconds(stats.avgMs)),
        place && el('div', el('dt', t('topPlace')), place)), markRow(stats.marks)),
      again), playedList());
    return;
  }
  const score = tableNow() ? total(myRun().score) : 0;
  const best = bestNow();
  if (score) {
    saveRecord();
    syncRecords().catch((e) => console.warn('records', e));
  }
  const note = score > 0 && el('p.lead', t(score >= best ? 'runRecord' : 'runShort', { n: score, left: best - score }));
  const winners = state.players.filter((p) => p.place === 1).map((p) => p.name);
  const team = state.players.find((p) => p.place === 1)?.team ?? null;
  const title = team !== null ? t('teamWins', { name: t(`team${team}`) }) : !isDuel() && !state.players.some((p) => p.score) ? t('nobodyScored') : winners.length > 1 ? t('draw', { names: winners.join(', ') }) : t('winner', { name: winners[0] });
  app.replaceChildren(bar(), el('section.results', el('h1', title), note, notice, isDuel() && versus(), board(true), state.isHost ? again : el('p', t('waitHost'))), playedList());
}

const playedList = () => el('section.played', el('h2', t('played')), el('ol', state.history.map((g) =>
  el('li', el('img', { src: g.cover, alt: '', loading: 'lazy' }), el('b', g.title), gameLink(g)))));

// Кнопку, на которую перешли клавишей Tab, пробел и Enter нажимают как обычно. После мыши фокус случайный, поэтому и рамка видна только после Tab.
let tabbed = false;
const setTabbed = (on) => document.documentElement.classList.toggle('tabbing', (tabbed = on));
addEventListener('pointerdown', () => setTabbed(false), true);
addEventListener('keydown', (e) => e.key === 'Tab' && !e.altKey && !e.ctrlKey && setTabbed(true), true);
let shownAt = 0; // когда показан ответ
let taken = false; // пробел уже сработал, и браузер не должен нажать им кнопку в фокусе
addEventListener('keyup', (e) => {
  if (taken && e.key === ' ') e.preventDefault();
  taken = false;
}, true);

// Цифры 1–8 отвечают с клавиатуры, пробел и Enter в игре одному переходят к следующему раунду.
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog')) return;
  if (['Enter', ' '].includes(e.key) && state?.solo && state.phase === 'reveal') {
    if (tabbed && e.target.closest?.('button, a') && !e.target.matches('[aria-keyshortcuts]')) return;
    e.preventDefault();
    taken = true;
    if (e.repeat || e.timeStamp < shownAt) return; // клавишу держат или этим же нажатием дали ответ
    setTabbed(false);
    nextRound();
    return;
  }
  if (e.repeat || state?.phase !== 'play' || !state.round.options || !/^[1-8]$/.test(e.key)) return;
  setTabbed(false);
  app.querySelectorAll('.answer')[Number(e.key) - 1]?.click();
});

function boot() {
  const query = new URLSearchParams(location.search);
  if (!query.has('openid.mode')) {
    // Обновили страницу или снова открыли ссылку на ту же комнату: возвращаемся без вопросов.
    const invited = invitedTo();
    const own = fresh(tabSeat());
    if (own && (!invited || invited === own.code)) {
      comeBack(own);
      return;
    }
    home();
    refreshLibrary();
    return;
  }
  let room = '';
  try { room = sessionStorage.getItem('gamezus.room') ?? ''; } catch { /* приватный режим */ }
  setHash(room); // ответ Steam не остаётся в адресе и истории
  const id = loggedInId(query);
  if (id) connectProfile(id);
  else loginScreen(query.get('openid.mode') === 'cancel' ? undefined : t('loginFailed'));
}

document.documentElement.lang = getLang();
boot();
