// Рекорды игры одному и в комнате: что идёт в зачёт и общая таблица. Хранит её посредник (worker/records.js).
// Участвуют все, кто не убрал себя. Вместе с очками уходят имя и аватарка, в том числе из Steam, если игрок их не скрыл.
import { API } from './config.js';
import { SOLO_MODES, SOURCES } from './game.js';

const GAME = 'gamezus';
const MAX_RECORDS = 40; // больше за раз посредник не берёт
export const RULE = { seconds: 30 }; // в зачёт идут «На вылет» и комната с этим временем
export const HARD_BONUS = 6 / 5;

/** Таблица, куда идёт результат: она у каждого режима своя. null, если партия не в зачёт. Доска: режим:игры:хард:раунды:секунды. */
export function tableOf(board) {
  const [mode, , , length, seconds] = board.split(':');
  return TABLES.includes(mode) && length === 'endless' && seconds === String(RULE.seconds) ? mode : null;
}
export const TABLES = SOLO_MODES;
/** Доски посредника, из которых складывается таблица. */
export const boardsOf = (table) => SOURCES.flatMap((source) => ['', 'hard'].map((hard) => `${table}:${source}:${hard}:endless:${RULE.seconds}`));

const isHardBoard = (board) => board.split(':')[2] === 'hard';
/** Счёт в таблице. Хранятся и отправляются обычные очки, множитель за «Хард» посредник прибавляет так же (worker/records.js). */
export const withBonus = (board, score) => (tableOf(board) && isHardBoard(board) ? Math.round(score * HARD_BONUS) : score);

const AGAIN = [600, 2000]; // паузы перед повторами, когда связи с посредником нет
async function post(action, body) {
  for (let tries = 0; ; tries++) {
    try {
      // Без заголовка о JSON браузер не шлёт предварительный запрос.
      const response = await fetch(`${globalThis.API_URL ?? API}/records/${action}`, { method: 'POST', body: JSON.stringify({ game: GAME, ...body }), signal: AbortSignal.timeout(10_000) });
      if (response.ok) return await response.json();
      throw Object.assign(new Error(`records ${response.status}`), { final: response.status < 500 });
    } catch (e) {
      if (e.final || e.name === 'TimeoutError' || tries === AGAIN.length) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, AGAIN[tries]));
  }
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
