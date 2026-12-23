// Посредник между игрой, Steam и IGDB: прячет ключи и разрешает браузеру читать ответы. 
// Хранит только таблицу рекордов (records.js) и профили гостей Guezus (profiles.js).
// Секреты STEAM_KEY, TWITCH_ID, TWITCH_SECRET и переменная ORIGINS (адреса игры через запятую) задаются в настройках Cloudflare.
import { awards, progress } from './awards.js';
import { isPage, series, world } from './igdb.js';
export { Profiles } from './profiles.js';
export { Records } from './records.js';
import { STEAM, itemsUrl, toDetails } from './steam.js';

const MAX_IDS = 50;
const MAX_AWARDS = 12; // по три запроса к Steam на игру, а Cloudflare разрешает 50 на обращение
const MAX_GAMES = 5000;
// Что хранится у нас: путь, база и предел тела запроса в байтах.
const STORES = {
  records: { binding: 'RECORDS', maxBody: 16_384 },
  profiles: { binding: 'PROFILES', maxBody: 400 * 1024 }, // данные до 300 КБ и запас на запись кириллицы кодами
};

class Refusal extends Error {
  constructor(code, status) {
    super(code);
    this.status = status;
  }
}

async function steam(path, params, key) {
  const response = await fetch(`${STEAM}/${path}/?${new URLSearchParams({ ...params, key })}`);
  if (response.status === 429) throw new Refusal('busy', 429);
  if (!response.ok) throw new Refusal('steamDown', 502);
  return (await response.json()).response ?? {};
}

/** Понимает SteamID64, ссылку на профиль и короткое имя из ссылки. */
async function steamId(user, key) {
  const [, kind, value] = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(id|profiles)\/([^/?#]+)/i.exec(user) ?? [null, null, user];
  if (/^7656119\d{10}$/.test(value)) return value;
  if (kind === 'profiles' || !/^[\w-]{2,64}$/.test(value)) throw new Refusal('noProfile', 404);
  const { steamid } = await steam('ISteamUser/ResolveVanityURL/v1', { vanityurl: value }, key);
  if (!steamid) throw new Refusal('noProfile', 404);
  return steamid;
}

/**
 * Своё и сыгранное из семейной библиотеки. Семейные игры Steam отдаёт не всегда, поэтому добираем из недавних (две недели).
 * Неигранные семейные игры не берём: игрок о них может и не знать.
 */
async function library(user, key) {
  const id = await steamId(user.trim(), key);
  const [{ players }, owned, recent] = await Promise.all([
    steam('ISteamUser/GetPlayerSummaries/v2', { steamids: id }, key),
    steam('IPlayerService/GetOwnedGames/v1', { steamid: id, include_appinfo: 'true', include_played_free_games: 'true', include_family_licenses: 'true' }, key),
    steam('IPlayerService/GetRecentlyPlayedGames/v1', { steamid: id }, key).catch(() => ({})),
  ]);
  if (!players?.length) throw new Refusal('noProfile', 404);
  if (!owned.games?.length) throw new Refusal(owned.game_count === 0 ? 'noGames' : 'private', 403); // закрытый профиль приходит пустым ответом
  const listed = new Set(owned.games.map((g) => g.appid));
  const borrowed = (recent.games ?? []).filter((g) => !listed.has(g.appid) && g.name).map((g) => ({ ...g, family_shared: true }));
  const games = [...owned.games, ...borrowed].filter((g) => !g.family_shared || g.playtime_forever)
    .sort((a, b) => b.playtime_forever - a.playtime_forever).slice(0, MAX_GAMES);
  return { id, name: players[0].personaname, avatar: players[0].avatarmedium, games: games.map((g) => [g.appid, g.name, g.playtime_forever, ...(g.family_shared ? [1] : [])]) }; // единица отмечает семейные
}

/** Номера игр через запятую. Отрицательные бывают только у игр из IGDB. */
function idList(ids, pattern, max = MAX_IDS) {
  const list = [...new Set((ids ?? '').split(',').filter((id) => pattern.test(id)).map(Number))].slice(0, max);
  if (!list.length) throw new Refusal('badRequest', 400);
  return list;
}

async function details(ids, key) {
  const list = idList(ids, /^\d{1,10}$/);
  const response = await fetch(itemsUrl(list, key));
  if (!response.ok) throw new Refusal(response.status === 429 ? 'busy' : 'steamDown', 502);
  return toDetails(await response.json());
}

/** Тело проверяет сама база, здесь только размер. Адрес нужен ей для ограничения частоты. Ответ передаём не разбирая. */
async function ask({ binding, maxBody }, request, url, env) {
  const base = env[binding];
  if (!base) throw new Refusal('noStore', 500);
  if (Number(request.headers.get('Content-Length')) > maxBody) throw new Refusal('badRequest', 413);
  const body = await request.arrayBuffer();
  if (body.byteLength > maxBody) throw new Refusal('badRequest', 413);
  return base.get(base.idFromName('all')).fetch(new Request(`https://store${url.pathname}`, { method: 'POST', body, headers: { 'X-Address': request.headers.get('CF-Connecting-IP') ?? '' } }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') ?? '';
    const allowed = (env.ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' };
    const reply = (body, status = 200, age = 0) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Cache-Control': age ? `public, max-age=${age}` : 'no-store' } });
    if (!allowed.includes(origin)) return reply({ error: 'origin' }, 403);
    headers['Access-Control-Allow-Origin'] = origin;
    const store = STORES[/^\/(records|profiles)\//.exec(url.pathname)?.[1]];
    if (store) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
      if (request.method !== 'POST') return reply({ error: 'badRequest' }, 405);
      try {
        const answer = await ask(store, request, url, env);
        return new Response(answer.body, { status: answer.status, headers: { ...headers, 'Cache-Control': 'no-store' } });
      } catch (e) {
        if (e instanceof Refusal) return reply({ error: e.message }, e.status);
        console.error(e.name);
        return reply({ error: 'storeDown' }, 503);
      }
    }
    if (request.method !== 'GET') return reply({ error: 'badRequest' }, 405);
    const page = Number(url.searchParams.get('page') ?? 0);
    const forWorld = url.pathname === '/world';
    if (forWorld && !isPage(page)) return reply({ error: 'badRequest' }, 400);
    const forIgdb = forWorld || url.pathname === '/series';
    if (forIgdb ? !env.TWITCH_ID || !env.TWITCH_SECRET : !env.STEAM_KEY) return reply({ error: 'noKey' }, 500);
    try {
      if (forWorld) return reply(await world(page, env), 200, 86400);
      if (url.pathname === '/series') return reply(await series(idList(url.searchParams.get('ids'), /^-?[1-9]\d{0,9}$/), env), 200, 86400);
      if (url.pathname === '/library') return reply(await library(url.searchParams.get('user') ?? '', env.STEAM_KEY));
      if (url.pathname === '/games') return reply(await details(url.searchParams.get('ids'), env.STEAM_KEY), 200, 86400);
      const askSteam = (path, params) => steam(path, params, env.STEAM_KEY);
      if (url.pathname === '/awards') return reply(await awards(idList(url.searchParams.get('ids'), /^[1-9]\d{0,9}$/, MAX_AWARDS), askSteam), 200, 86400);
      if (url.pathname === '/progress') {
        const user = url.searchParams.get('user') ?? '';
        if (!/^7656119\d{10}$/.test(user)) throw new Refusal('badRequest', 400);
        return reply(await progress(user, idList(url.searchParams.get('ids'), /^[1-9]\d{0,9}$/), askSteam));
      }
      return reply({ error: 'badRequest' }, 404);
    } catch (e) {
      if (e instanceof Refusal) return reply({ error: e.message }, e.status);
      console.error(e.name); // текст ошибки может содержать адрес с ключом
      return reply({ error: 'steamDown' }, 502);
    }
  },
};
