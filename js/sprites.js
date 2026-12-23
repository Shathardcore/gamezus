// Пиксельные рисунки: монстрики, логотип, значки режимов. Знак в строке означает цвет точки, точка пустая.

/** SVG из строк с точками. paint: знак → цвет. */
export function pixelSvg(rows, paint, pad = [0, 0]) {
  const width = Math.max(...rows.map((r) => r.length)) + pad[0] * 2;
  const height = rows.length + pad[1] * 2;
  const cells = rows.flatMap((row, y) => {
    const runs = [];
    for (let x = 0; x < row.length;) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      if (paint[row[x]]) runs.push(`<path fill="${paint[row[x]]}" d="M${x + pad[0]} ${y + pad[1]}h${end - x}v1.03h${x - end}z"/>`);
      x = end;
    }
    return runs;
  });
  return `<svg viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${cells.join('')}</svg>`;
}

// ---------- монстрики ----------
// Нарисована левая половина, правая зеркальная. #: тело, o: глаз, +: тень.

const SHAPES = [
  ['..#...', '...#..', '..####', '.##o##', '######', '#.####', '#.#...', '...##.'],
  ['.....#', '....##', '...###', '..#o##', '..####', '...#.#', '..#.#.', '.#.#..'],
  ['...###', '.#####', '######', '##oo##', '######', '...##.', '..##.#', '##....'],
  ['.#....', '.##...', '.#####', '.#oo##', '.#####', '.###++', '..####', '..##..'],
  ['...###', '..####', '.#####', '.#oo##', '.#oo##', '.#####', '.#####', '.#.##.'],
  ['#.....', '##..##', '.#####', '.##o##', '.#####', '..#+++', '..####', '.##...'],
  ['....##', '..####', '.##++#', '######', '######', '...###', '...#o#', '...###'],
  ['..#..#', '..####', '.#####', '##o###', '######', '##++++', '.#####', '..#.#.'],
  ['...#..', '....#.', '.#####', '##oo##', '##oo##', '.#####', '#.####', '#..#..'],
  ['.##...', '####..', '.#####', '..#o##', '..####', '..##++', '...###', '..##..'],
  ['....##', '...###', '..####', '.#####', '.#o###', '.#####', '..####', '++++++'],
  ['######', '#+++++', '#+o+++', '#+++++', '#++###', '######', '..##..', '.###..'],
];
const EYE = '#22283a';
// тело, тень
const COLORS = [['#d98b8f', '#96525f'], ['#8db4d3', '#55799b'], ['#e0bd84', '#a1784a'], ['#9cc29a', '#5d875f'], ['#b6a3d6', '#7a659f'], ['#e2a37a', '#a3643f']];

export const SPRITE_COUNT = SHAPES.length;

/** Строки монстрика целиком и его краски: для SVG и для сцены на главной. */
export function sprite(index) {
  const rows = (SHAPES[index] ?? SHAPES[0]).map((half) => half + [...half].reverse().join(''));
  const [body, shade] = COLORS[index % COLORS.length] ?? COLORS[0];
  return { rows, paint: { '#': body, o: EYE, '+': shade } };
}

/** SVG-картинка монстрика. Номер вне списка даёт первого. */
export function spriteSvg(index) {
  const { rows, paint } = sprite(index);
  return pixelSvg(rows, paint, [1, 3]);
}

// ---------- логотип ----------

const LETTERS = {
  G: ['.####.', '##..##', '##....', '##.###', '##..##', '##..##', '.####.'],
  A: ['.####.', '##..##', '##..##', '######', '##..##', '##..##', '##..##'],
  M: ['##...##', '###.###', '#######', '##.#.##', '##...##', '##...##', '##...##'],
  E: ['######', '##....', '##....', '#####.', '##....', '##....', '######'],
  Z: ['######', '....##', '...##.', '..##..', '.##...', '##....', '######'],
  U: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  S: ['.#####', '##....', '##....', '.####.', '....##', '....##', '#####.'],
};

/** Логотип: светлый верх букв, тёплый низ и тень на точку ниже. */
export function logoSvg(text = 'GAMEZUS') {
  const flat = Array.from({ length: 7 }, (_, y) => [...text].map((c) => LETTERS[c][y]).join('.'));
  const at = (x, y) => flat[y]?.[x] === '#';
  const rows = Array.from({ length: 8 }, (_, y) => [...flat[0]].map((_, x) => (at(x, y) ? (y < 3 ? 'a' : 'b') : at(x, y - 1) ? 's' : '.')).join(''));
  return pixelSvg(rows, { a: '#f3e3bd', b: '#e6b883', s: '#8d5a55' });
}

// ---------- значки режимов ----------

const ICONS = {
  conquest: ['.k...kkk...k', 'krk..krk..kr', 'kkk.kkrkk.kk', 'kwkkkwwwkkkw', 'kwwwkwkwkwww', 'kwwwwwwwwwww', 'kwwwwkkkwwww', 'kwwwwkmkwwww', 'kkkkkkmkkkkk', 'dgggggmggggd', '.dggggmgggd.', '..dddddddd..'],
  shot: ['kkkkkkkkkkkk', 'kssssssssssk', 'kssssssyyssk', 'kssssssyyssk', 'kssmssssssss', 'ksmmmssmsssk', 'kmmmmmmmmssk', 'kggmmmmmmmgk', 'kggggggggggk', 'kddggggdddgk', 'kkkkkkkkkkkk'].map((r) => r.slice(0, 11) + 'k'),
  zoom: ['...yyyy.....', '..ykkkky....', '.yksssgky...', '.ykssggky...', '.yksgggky...', '.ykggggky...', '..ykkkky....', '...yyyyrr...', '.......rrr..', '........rrr.', '.........rr.'],
  pixels: ['ssssrrrryyyy', 'ssssrrrryyyy', 'ssssrrrryyyy', 'ssssrrrryyyy', 'ggggmmmmssss', 'ggggmmmmssss', 'ggmmyyssrrgg', 'ggmmyyssrrgg', 'rrssggyymmss', 'rrssggyymmss', 'ygsmrygsmryg', 'smrygsmrygsm'],
  clues: ['kkkkkkkkkkkk', 'kyyykssssssk', 'kyyykkkkkkkk', 'kyyykssssk..', 'kkkkkkkkkk..', '............', 'kkkkkkkkkkkk', 'krrrkssssssk', 'krrrkkkkkkkk', 'krrrkssssk..', 'kkkkkkkkkk..'],
  trophies: ['..kkkkkkkk..', '.kkyyyyyykk.', 'k.kyyyyyyk.k', 'k.kyyyyyyk.k', '.kkyyyyyykk.', '...kyyyyk...', '....kyyk....', '.....kk.....', '.....kk.....', '....krrk....', '...krrrrk...', '...kkkkkk...'],
  hours: ['.yyyyyyyyyy.', '..kkkkkkkk..', '..kssssssk..', '..krrrrrrk..', '...krrrrk...', '....krrk....', '....kssk....', '...ksrssk...', '..kssrsssk..', '..krrrrrrk..', '..kkkkkkkk..', '.yyyyyyyyyy.'],
};
const HEART = ['.kk.kk.', 'krrkrrk', 'kwrrrrk', 'krrrrrk', '.krrrk.', '..krk..', '...k...'];
const INKS = { k: '#22283a', s: '#8db4d3', y: '#e6c48c', m: '#7a659f', g: '#9cc29a', d: '#5d875f', r: '#d98b8f', w: '#ebe5d6' };

export const modeIcon = (mode) => pixelSvg(ICONS[mode], INKS);

const CHECK = ['......k', '.....kk', 'k...kk.', 'kk.kk..', '.kkk...', '..k....'];
const DOTS = ['.......', '.......', 'k..k..k', '.......', '.......', '.......'];

/** Отметка на аватарке: галочка у закончивших раунд, многоточие у тех, кто думает. */
export const stateSvg = (done) => pixelSvg(done ? CHECK : DOTS, done ? { k: '#262d42' } : { k: '#ebe5d6' }, [1, 1]);

/** Сердечко здоровья, полное или потерянное. */
export const heartSvg = (full) => pixelSvg(HEART, full ? { k: '#1d2233', r: '#e07f86', w: '#f6cfc9' } : { k: '#1d2233', r: '#414b69', w: '#414b69' });
/** Выключенная дуэль: одни контуры, чтобы сердечко было видно на тёмном. */
export const heartOutline = pixelSvg(HEART, { k: '#b9bdd4', r: '#262d42', w: '#262d42' });
