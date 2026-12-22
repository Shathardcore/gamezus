// Названия игр: подсказки к вводу и проверка введённого ответа.

/** Название без значков, регистра и слов об издании: переиздание считается той же игрой. */
export const plainName = (name) => name.toLowerCase()
  .replace(/[™®©]/g, '')
  .replace(/\b(the|game of the year|goty|definitive|enhanced|special|complete|ultimate|deluxe|legendary|anniversary|remastered|remaster|director'?s cut|edition|redux|classic|legacy|demo|beta)\b/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || name.toLowerCase();

const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi'];
const clean = (name) => plainName(name.replace(/&/g, ' and ').normalize('NFD').replace(/\p{M}/gu, ''));
const digits = (text) => text.split(' ').map((w, i) => (i && ROMAN.indexOf(w) > 0 ? ROMAN.indexOf(w) : w)).join(' ');
const squash = (text) => text.replaceAll(' ', '');
/** Вид для сравнения: «Half-Life II» и «half life 2» совпадают. */
export const canon = (name) => squash(digits(clean(name)));

// Забытая русская или украинская раскладка: «зщкефд» значит «portal».
const KEYS = Object.fromEntries([...'йцукенгшщзхъфывапролджэячсмитьбюіїє'].map((c, i) => [c, 'qwertyuiop[]asdfghjkl;\'zxcvbnm,.s]\''[i]]));
const latin = (text) => [...text.toLowerCase()].map((c) => KEYS[c] ?? c).join('');
const readings = (text) => (/[а-яіїєґ]/i.test(text) ? [text, latin(text)] : [text]);

/** Сколько букв надо исправить. prefix: конец второй строки не считается, игрок ещё не допечатал. */
function typos(a, b, prefix = false) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return prefix ? Math.min(...row) : row[b.length];
}
const allowed = (length) => (length < 5 ? 0 : length < 10 ? 1 : 2);
const numbers = (text) => (text.match(/\d+/g) ?? []).join();
/** «Grand Theft Auto V» → «gta5» */
const acronym = (text) => {
  const words = text.split(' ');
  return words.length < 2 ? '' : words.map((w) => (/^\d/.test(w) ? w : w[0])).join('');
};

// ---------- подсказки ----------

/** Готовит список названий к поиску. */
export const makeIndex = (names) => names.map((name) => {
  const raw = clean(name);
  const words = digits(raw);
  return { name, raw: ` ${raw}`, words: ` ${words}`, keys: [squash(raw), squash(words)], short: acronym(words) };
});

function rank(entry, q) {
  if (entry.keys.includes(q.squashed) || entry.keys.includes(q.canon)) return 0;
  if (q.canon.length > 1 && entry.short === q.canon) return 1;
  if (entry.keys.some((k) => k.startsWith(q.squashed) || k.startsWith(q.canon))) return 2;
  if (q.canon.length > 1 && entry.short.startsWith(q.canon)) return 3;
  if (q.parts.every((w) => entry.raw.includes(` ${w}`) || entry.words.includes(` ${w}`))) return 4;
  if (q.squashed.length > 2 && entry.keys[0].includes(q.squashed)) return 5;
  return null;
}

/** До limit названий к началу ввода: сначала точные, потом похожие, в конце с опечатками. */
export function suggest(index, text, limit = 6) {
  if (!text.trim()) return [];
  const queries = readings(text).map((reading) => {
    const raw = clean(reading);
    return { squashed: squash(raw), canon: canon(reading), parts: raw.split(' ') };
  }).filter((q) => q.squashed);
  const search = (score) => {
    const found = [];
    for (const entry of index) {
      const ranks = queries.map((q) => score(entry, q)).filter((r) => r !== null);
      if (ranks.length) found.push({ name: entry.name, rank: Math.min(...ranks) });
    }
    return found.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, limit).map((f) => f.name);
  };
  const exact = search(text.trim().length < 2 ? (e, q) => (e.keys.includes(q.squashed) ? 0 : null) : rank);
  if (exact.length) return exact;
  return search((e, q) => {
    const wrong = allowed(q.squashed.length) && typos(q.squashed, e.keys[0], true);
    return wrong && wrong <= allowed(q.squashed.length) ? wrong : null;
  });
}

// ---------- проверка ----------

/**
 * Верно ли названа игра. strict: ответ выбран из подсказок, нужно полное совпадение.
 * Иначе прощаем опечатки, сокращения и часть названия, если под них не подходит другая игра из names.
 */
export function isRight(text, answer, { strict = true, names = [] } = {}) {
  const goal = canon(answer);
  const said = readings(text).map(canon).filter(Boolean);
  if (said.includes(goal)) return true;
  if (strict) return false;
  const others = names.filter((n) => canon(n) !== goal).map((n) => ` ${digits(clean(n))} `);
  const taken = new Set(others.map(squash));
  const goals = [goal];
  for (const part of answer.split(/:| [-–—] /).map((p) => digits(clean(p)))) {
    if (part.length > 3 && !others.some((o) => o.includes(` ${part} `))) goals.push(squash(part));
  }
  const short = acronym(digits(clean(answer)));
  if (short.length > 2 && !others.some((o) => acronym(o.trim()) === short)) goals.push(short);
  return said.some((s) => !taken.has(s) && goals.some((g) => numbers(s) === numbers(g) && typos(s, g) <= (g === short ? 0 : allowed(g.length))));
}

const noYear = (name) => name.replace(/\([^)]*\)/g, ' '); // «BioShock (2007)» в Steam

/**
 * Из той же ли серии названная игра. series: {titles: названия серии, games: все её игры}.
 * null, если серия неизвестна или уверенности нет: «Portal Knights» не из серии Portal, а «Rainbow Six Siege» из Rainbow Six.
 */
export function sameSeries(text, series, strict = true) {
  if (!series) return null;
  const said = readings(noYear(text)).map(canon).filter(Boolean);
  const known = [...series.titles, ...series.games].map(noYear);
  if (known.some((name) => said.includes(canon(name)))) return true;
  if (!strict && known.some((name) => isRight(text, name, { strict: false }))) return true;
  const words = ` ${digits(clean(text))} `;
  return series.titles.some((title) => words.includes(` ${digits(clean(title))} `)) ? null : false;
}

const COMMON = new Set(['game', 'games', 'with', 'from', 'your', 'into', 'online', 'world', 'simulator', 'episode', 'collection', 'steam', 'this', 'that', 'last', 'dead', 'life', 'dark']);
/** Выдаёт ли текст название игры: есть ли в нём заметное слово из названия или всё название. */
export function givesAway(text, name) {
  const said = ` ${clean(text)} `;
  const title = clean(name);
  return said.includes(` ${title} `) || said.includes(` ${title.split(' ').slice(0, 2).join(' ')} `)
    || title.split(' ').some((w) => w.length > 3 && !COMMON.has(w) && said.includes(` ${w}`));
}
