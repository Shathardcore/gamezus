// Общее для посредника и tools/hits.mjs: запрос описаний игр и их разбор.
export const STEAM = 'https://api.steampowered.com';
const CDN = 'https://shared.akamai.steamstatic.com/store_item_assets/';
const GAME = 0; // остальные типы: демо, программы, саундтреки
const ADULT = [3, 4]; // метки Steam «только для взрослых» и «частая нагота»
const MAX_SHOTS = 8;
const TAGS = 12;

export function itemsUrl(ids, key) {
  const input = {
    ids: ids.map((appid) => ({ appid })),
    context: { language: 'english', country_code: 'US' },
    data_request: { include_assets: true, include_screenshots: true, include_tag_count: TAGS, include_basic_info: true },
  };
  const params = new URLSearchParams({ input_json: JSON.stringify(input) });
  if (key) params.set('key', key);
  return `${STEAM}/IStoreBrowseService/GetItems/v1/?${params}`;
}

/** Ответ Steam -> [{id, name, cover, shots, tags}]. Не игры, игры для взрослых и игры без картинок пропускаются. */
export function toDetails(json) {
  const list = [];
  for (const item of json.response?.store_items ?? []) {
    if (item.success !== 1 || item.type !== GAME || !item.name) continue;
    if (item.content_descriptorids?.some((d) => ADULT.includes(d))) continue;
    const { asset_url_format: format, header } = item.assets ?? {};
    const shots = (item.screenshots?.all_ages_screenshots ?? []).slice(0, MAX_SHOTS).map((s) => CDN + s.filename.replace(/\.(\w+)(\?|$)/, '.1920x1080.$1$2')) // исходники весят больше мегабайта;
    if (!format || !header || !shots.length) continue;
    list.push({ id: item.appid, name: item.name.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim(), cover: CDN + format.replace('${FILENAME}', header), shots, tags: item.tagids ?? [] });
  }
  return list;
}
