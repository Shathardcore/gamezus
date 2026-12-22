// Известные игры всех платформ из IGDB. Правила IGDB разрешают хранить и отдавать эти данные.
const PAGE = 500; // больше за раз IGDB не отдаёт
const PAGES = 5;
const SHOTS = 5;
const RETRIES = 3; // IGDB разрешает четыре запроса в секунду
const EROTIC = 42;
const MIN_VOTES = 60;
const image = (size, id) => `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`;

/** Самые обсуждаемые игры, страница page. Издания и сборники пропускаются. */
export const worldQuery = (page) => `fields name,url,cover.image_id,screenshots.image_id,genres,themes,player_perspectives,franchises;
where total_rating_count > ${MIN_VOTES} & cover != null & screenshots != null & version_parent = null & game_type = (0,4,8,9,10) & (themes = null | themes != (${EROTIC}));
sort total_rating_count desc; limit ${PAGE}; offset ${page * PAGE};`;

export const isPage = (page) => Number.isInteger(page) && page >= 0 && page < PAGES;

/** Номера отрицательные, чтобы не совпасть с номерами Steam. Метки разных видов разведены сдвигом. */
export const toWorld = (list) => list.filter((g) => g.cover?.image_id && g.screenshots?.length).map((g) => ({
  id: -g.id,
  name: g.name,
  url: g.url,
  cover: image('cover_big_2x', g.cover.image_id),
  shots: g.screenshots.slice(0, SHOTS).map((s) => image('1080p', s.image_id)),
  tags: [
    ...(g.franchises ?? []).map((t) => 1e6 + t),
    ...(g.genres ?? []).map((t) => 1000 + t),
    ...(g.themes ?? []).map((t) => 2000 + t),
    ...(g.player_perspectives ?? []).map((t) => 3000 + t),
  ],
}));

let pass = null; // {token, until}: живёт, пока Cloudflare держит посредника в памяти

async function token(env) {
  if (pass?.until > Date.now()) return pass.token;
  const body = new URLSearchParams({ client_id: env.TWITCH_ID, client_secret: env.TWITCH_SECRET, grant_type: 'client_credentials' });
  const response = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', body });
  if (!response.ok) throw new Error('twitch');
  const { access_token: value, expires_in: seconds } = await response.json();
  pass = { token: value, until: Date.now() + (seconds - 3600) * 1000 };
  return value;
}

async function igdb(path, body, env, tries = RETRIES) {
  const response = await fetch(`https://api.igdb.com/v4/${path}`, {
    method: 'POST',
    headers: { 'Client-ID': env.TWITCH_ID, Authorization: `Bearer ${await token(env)}` },
    body,
  });
  if (response.status === 429 && tries > 0) {
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
    return igdb(path, body, env, tries - 1);
  }
  if (!response.ok) {
    if (response.status === 401) pass = null;
    throw new Error('igdb');
  }
  return response.json();
}

export const world = async (page, env) => toWorld(await igdb('games', worldQuery(page), env));

// ---------- серии ----------

const STEAM_SOURCE = 1; // так IGDB обозначает номера Steam
const MAX_SERIES_NAMES = 400;
const seriesFields = (prefix) => ['collections', 'franchises', 'version_parent.collections'].flatMap((f) => [`${prefix}${f}.name`, `${prefix}${f}.games.name`]).join(',');

/** [номер, названия серий, названия всех игр этих серий]. Франшиза шире серии, она нужна, только когда серии нет. */
export function toSeries(id, game) {
  const list = [game?.collections, game?.version_parent?.collections, game?.franchises].find((l) => l?.length);
  if (!list) return null;
  return [id, list.map((s) => s.name), [...new Set(list.flatMap((s) => (s.games ?? []).map((g) => g.name)))].filter(Boolean).slice(0, MAX_SERIES_NAMES)];
}

/** Серии игр по номерам: положительные от Steam, отрицательные от IGDB. Игр без известной серии в ответе нет. */
export async function series(ids, env) {
  const steam = ids.filter((id) => id > 0);
  const own = ids.filter((id) => id < 0);
  const [bySteam, byOwn] = await Promise.all([
    steam.length ? igdb('external_games', `fields uid,${seriesFields('game.')}; where external_game_source = ${STEAM_SOURCE} & uid = (${steam.map((id) => `"${id}"`)}); limit 500;`, env) : [],
    own.length ? igdb('games', `fields ${seriesFields('')}; where id = (${own.map((id) => -id)}); limit 500;`, env) : [],
  ]);
  const found = [...bySteam.map((e) => toSeries(Number(e.uid), e.game)), ...byOwn.map((g) => toSeries(-g.id, g))].filter(Boolean);
  return [...new Map(found.map((s) => [s[0], s])).values()];
}
