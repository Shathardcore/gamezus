// Рекорды игры одному: что идёт в зачёт и общая таблица. Хранит её посредник (worker/records.js).
// Участвуют все, кто не убрал себя. Вместе с очками уходят имя и аватарка, в том числе из Steam, если игрок их не скрыл.
import { API } from './config.js';
import { ARTS, SOLO_MODES, SOURCES } from './game.js';

const GAME = 'gamezus';
const MAX_RECORDS = 40; // больше за раз посредник не берёт
export const RULE = { rounds: 10, seconds: 30 }; // партия, которая идёт в зачёт

/** Таблица, куда идёт результат: режим, «endless» и «calm» (одни на все режимы) или null, если партия не в зачёт. Доска: режим:игры:хард:раунды:секунды. */
export function tableOf(board) {
  const [mode, , , length, extra] = board.split(':');
  if (length === 'calm') return 'calm';
  if (extra !== String(RULE.seconds)) return null;
  return length === 'endless' ? 'endless' : length === String(RULE.rounds) ? mode : null;
}
export const TABLES = [...SOLO_MODES, 'endless', 'calm'];
const COUNTED = SOLO_MODES.flatMap((mode) => SOURCES.flatMap((source) => ['', 'hard'].flatMap((hard) =>
  [`${RULE.rounds}:${RULE.seconds}`, `endless:${RULE.seconds}`, ...(mode === 'clues' ? [''] : ARTS).map((art) => `calm:${art}`)].map((length) => `${mode}:${source}:${hard}:${length}`))));
/** Доски посредника, из которых складывается таблица. */
export const boardsOf = (table) => COUNTED.filter((board) => tableOf(board) === table);

async function post(action, body) {
  // Без заголовка о JSON браузер не шлёт предварительный запрос.
  const response = await fetch(`${globalThis.API_URL ?? API}/records/${action}`, { method: 'POST', body: JSON.stringify({ game: GAME, ...body }), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`records ${response.status}`);
  return response.json();
}

/**
 * store: хранилище из app.js. public: false, если игрок убрал себя. recordsKey: секрет браузера, по нему посредник узнаёт свою строку игрока.
 * recordsSeen: игрок уже видел, что результаты попадают в общую таблицу, раньше ничего не уходит.
 */
export function createRecords(store, randomKey) {
  if (store.get('public') === true) { // участвовал, когда для этого нажимали кнопку «Имя, аватарку и рекорды увидят все»
    store.set('public', null);
    store.set('recordsSeen', true);
  }
  const joined = () => store.get('public') !== false;
  let queue = Promise.resolve();
  const inTurn = (job) => (queue = queue.catch(() => {}).then(job));

  const forget = () => inTurn(async () => {
    if (store.get('recordsKey')) await post('forget', { key: store.get('recordsKey') });
    store.set('recordsKey', null);
    store.set('recordsSent', null);
  });
  /** Отправляет все зачётные рекорды, если изменились они или карточка {name, avatar}. Что не дошло из-за связи, уйдёт в следующий раз. */
  const sync = (card) => inTurn(async () => {
    if (!joined() || !store.get('recordsSeen')) return;
    const rounds = store.get('recordRounds') ?? {};
    const records = Object.entries(store.get('records2') ?? {}).filter(([board, score]) => score > 0 && tableOf(board)).map(([board, score]) => ({ board, score, rounds: rounds[board] }));
    const now = JSON.stringify([card, records]);
    if (!records.length || store.get('recordsSent') === now) return;
    if (!store.get('recordsKey')) store.set('recordsKey', randomKey());
    for (let i = 0; i < records.length; i += MAX_RECORDS) await post('save', { key: store.get('recordsKey'), ...card, records: records.slice(i, i + MAX_RECORDS) });
    store.set('recordsSent', now);
  });

  return {
    joined,
    seen: () => store.set('recordsSeen', true),
    sync,
    async join(card) {
      if (store.get('recordsKey')) await forget(); // прошлое удаление не дошло до посредника
      store.set('public', null);
      store.set('recordsSeen', true);
      return sync(card);
    },
    /** Новые рекорды не уходят сразу, даже если посредник не ответил. Пока секрет на месте, удаление можно повторить. */
    leave() {
      store.set('public', false);
      return forget();
    },
    /** {rows: [{place, name, avatar, score, board, me}], me, total, boards: [[доска, игроков]]}. У игрока одна строка с лучшим счётом. */
    top: (table) => post('top', { boards: boardsOf(table), key: store.get('recordsKey') ?? undefined }),
  };
}
