// Онлайн-таблица рекордов. Хранит её посредник (worker/records.js), сюда приходят только места, имена и очки.
import { API } from './config.js';

const GAME = 'gamezus';
const MAX_RECORDS = 40; // больше за раз посредник не берёт

async function post(action, body) {
  // Без заголовка о JSON браузер не шлёт предварительный запрос.
  const response = await fetch(`${globalThis.API_URL ?? API}/records/${action}`, { method: 'POST', body: JSON.stringify({ game: GAME, ...body }), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`records ${response.status}`);
  return response.json();
}

/** Доски сливаются в один список. {rows: [{place, name, avatar, score, board, me}], me, total, boards: [[доска, игроков]]} */
export const topOf = (boards, key) => post('top', { boards, key });
/** records: [{board, score, rounds}], важные первыми. */
export const saveRecords = (key, { name, avatar }, records) => post('save', { key, name, avatar, records: records.slice(0, MAX_RECORDS) });
export const forgetMe = (key) => post('forget', { key });
