// Ачивки Steam: описания для «По ачивкам» и сколько их открыто для «У кого больше ачивок».
const ICONS = 'https://shared.akamai.steamstatic.com/community_assets/images/apps/';
const LANGS = ['russian', 'ukrainian', 'english']; // порядок языков как в js/i18n.js
const KEEP = 24; // на игру: хватит и на отсев тех, что выдают название

/** До KEEP открытых ачивок с описанием, поровну из частых и редких: [файл значка, [[название, описание] на каждом языке]]. */
export function toAwards(id, answers) {
  const [first, ...others] = answers.map((a) => a?.achievements ?? []);
  const fit = first.filter((a) => a.localized_name && a.localized_desc && a.icon && !a.hidden && !a.archived)
    .sort((a, b) => b.player_percent_unlocked - a.player_percent_unlocked);
  const step = Math.max(1, fit.length / KEEP);
  const some = Array.from({ length: Math.min(KEEP, fit.length) }, (_, i) => fit[Math.floor(i * step)]);
  return some.map((a) => {
    const texts = [a, ...others.map((list) => list.find((b) => b.internal_name === a.internal_name) ?? a)];
    return [`${ICONS}${id}/${a.icon}`, texts.map((b) => [b.localized_name, b.localized_desc || a.localized_desc])];
  });
}

/** Описания ачивок: [[номер игры, ачивки]]. Игры без ачивок и те, что Steam не отдал, приходят с пустым списком. */
export const awards = (ids, steam) => Promise.all(ids.map(async (id) => {
  const answers = await Promise.all(LANGS.map((language) => steam('IPlayerService/GetGameAchievements/v1', { appid: id, language }).catch(() => null)));
  return [id, toAwards(id, answers)];
}));

/** Сколько ачивок открыл игрок: [[номер игры, открыто, всего]]. Закрытый профиль приходит пустым. */
export async function progress(steamid, ids, steam) {
  const params = { steamid, language: 'english', max_achievements: 10000 };
  ids.forEach((id, i) => (params[`appids[${i}]`] = id));
  const { games = [] } = await steam('IPlayerService/GetTopAchievementsForGames/v1', params);
  return games.filter((g) => g.total_achievements).map((g) => [g.appid, g.achievements?.length ?? 0, g.total_achievements]);
}
