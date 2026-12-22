// Библиотека игрока и описания игр. Со Steam говорит посредник (worker), хиты лежат рядом с игрой.
import { API } from './config.js';

const BATCH = 50;
const WORLD_PAGES = [0, 1, 2, 3, 4]; // после смены списка увеличь list в запросе: браузер помнит ответ сутки
const PROFILE = 'https://steamcommunity.com/openid/id/';

export class SteamError extends Error {}

async function ask(path, params) {
  let response;
  try {
    response = await fetch(`${globalThis.API_URL ?? API}/${path}?${new URLSearchParams(params)}`);
  } catch {
    throw new SteamError('steamDown');
  }
  const body = await response.json().catch(() => ({ error: 'steamDown' }));
  if (body.error) throw new SteamError(['noProfile', 'private', 'noGames', 'busy'].includes(body.error) ? body.error : 'steamDown');
  return body;
}

export const connected = () => Boolean(globalThis.API_URL ?? API);

/** {id, name, avatar, games: [[appid, название, минуты, 1 у семейных]]} */
export const fetchLibrary = (user) => ask('library', { user });

/** Вход через Steam (OpenID). Steam вернёт игрока на back и допишет номер его профиля. */
export function loginUrl(back) {
  return `https://steamcommunity.com/openid/login?${new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': back,
    'openid.realm': new URL(back).origin,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  })}`;
}

/** Подпись не проверяем: номер профиля не даёт никаких прав, его же можно ввести ссылкой. */
export function loggedInId(query) {
  const claimed = query.get('openid.claimed_id') ?? '';
  const id = claimed.startsWith(PROFILE) ? claimed.slice(PROFILE.length) : '';
  return /^7656119\d{10}$/.test(id) ? id : null;
}

let hits;
/** Известные игры с готовыми описаниями. Неудачную загрузку в следующий раз повторим. */
export function loadHits() {
  hits ??= fetch(new URL('../hits.json', import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(`hits ${r.status}`);
    return r.json();
  }).catch((e) => {
    hits = null;
    throw e;
  });
  return hits;
}

const AWARDS_BATCH = 12;
const known = new Map();
const clues = new Map();
let world;
/** Известные игры всех платформ из IGDB. Хватит и части страниц, если какая-то не загрузилась. */
function loadWorld() {
  world ??= Promise.allSettled(WORLD_PAGES.map((page) => ask('world', { page, list: 2 }))).then((pages) => {
    const list = pages.flatMap((p) => p.value ?? []);
    if (pages.some((p) => p.reason)) world = null;
    if (!list.length) throw new SteamError('steamDown');
    return list;
  });
  return world;
}

/** Источник описаний для комнаты: готовые списки hits() и world(), остальное games(ids). */
export const details = {
  hits: loadHits,
  world: loadWorld,
  async games(ids) {
    const missing = ids.filter((id) => !known.has(id));
    const batches = [];
    for (let i = 0; i < missing.length; i += BATCH) batches.push(missing.slice(i, i + BATCH));
    await Promise.all(batches.map(async (batch) => {
      const found = await ask('games', { ids: batch.join(',') });
      for (const id of batch) known.set(id, null); // чего нет в ответе, то не игра
      for (const g of found) known.set(g.id, g);
    }));
    return ids.map((id) => known.get(id)).filter(Boolean);
  },
  /** Описания ачивок: номер → [[значок, [[название, описание] на каждом языке]]]. Чего не дали, того нет. */
  async awards(ids) {
    const missing = ids.filter((id) => !clues.has(id));
    const batches = [];
    for (let i = 0; i < missing.length; i += AWARDS_BATCH) batches.push(missing.slice(i, i + AWARDS_BATCH));
    await Promise.all(batches.map(async (batch) => {
      for (const [id, list] of await ask('awards', { ids: batch.join(',') }).catch(() => [])) clues.set(id, list);
    }));
    return new Map(ids.filter((id) => clues.has(id)).map((id) => [id, clues.get(id)]));
  },
  /** Сколько ачивок открыл игрок: номер игры → [открыто, всего]. */
  async progress(steam, ids) {
    const batches = [];
    for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH));
    const found = await Promise.all(batches.map((batch) => ask('progress', { user: steam, ids: batch.join(',') }).catch(() => [])));
    return new Map(found.flat().map(([id, open, total]) => [id, [open, total]]));
  },
  /** Серии игр: номер → {titles, games}. Без посредника или при сбое игра идёт без подсказки про серию. */
  async series(ids) {
    const found = connected() ? await ask('series', { ids: ids.join(',') }).catch(() => []) : [];
    return new Map(found.map(([id, titles, games]) => [id, { titles, games }]));
  },
};
