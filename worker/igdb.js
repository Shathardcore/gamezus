// Известные игры всех платформ из IGDB. Правила IGDB разрешают хранить и отдавать эти данные.
const PAGE = 250;
const PAGES = 4;
const SHOTS = 6;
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

export async function world(page, env) {
  const response = await fetch('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'Client-ID': env.TWITCH_ID, Authorization: `Bearer ${await token(env)}` },
    body: worldQuery(page),
  });
  if (!response.ok) {
    if (response.status === 401) pass = null;
    throw new Error('igdb');
  }
  return toWorld(await response.json());
}
