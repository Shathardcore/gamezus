// Наряды снеговиков: своя шапка и свой шарф для каждой высоты от 3 до 7 комьев. Часть новогоднего оформления, зовётся из js/drifts.js.
// Шапка рисуется на холсте, где одна точка это одна точка рисунка, и ложится на голову точка в точку.

/** Цвета от светлого к тёмному. У шарфа два цвета полос и тень, у одноцветного полосы одинаковые. */
const OUTFITS = [
  { hat: 'bucket', main: ['#a9bccb', '#7f95a8', '#586c80'], trim: ['#d5e1ea', '#94a8b8', '#5f7488'], scarf: ['#d0484f', '#d0484f', '#8f2f3c'] },
  { hat: 'bobble', main: ['#b9506a', '#983c57', '#6f2b43'], trim: ['#fdf6e3', '#f0e2c0', '#c9b48d'], scarf: ['#dfae3c', '#f6e8c0', '#a87a2c'] },
  { hat: 'top', main: ['#5a6078', '#3a3f54', '#262a3a'], trim: ['#ec7683', '#d0484f', '#8f2f3c'], scarf: ['#4f955c', '#d0484f', '#35693f'] },
  { hat: 'stocking', main: ['#69b072', '#4f955c', '#3a7247'], trim: ['#ffffff', '#e8ecf4', '#b4c0d6'], scarf: ['#d0484f', '#f0c9a4', '#8f2f3c'] },
  { hat: 'fur', main: ['#5f86dc', '#4268c0', '#304d92'], trim: ['#ffffff', '#e8ecf4', '#b4c0d6'], scarf: ['#4268c0', '#a4bff0', '#2c4684'] },
];
/** Наряд для снеговика из count комьев. Выше семи остаётся последний. */
export const outfitFor = (count) => (count < 3 ? undefined : OUTFITS[Math.min(count - 3, OUTFITS.length - 1)]);

const ready = new Map(); // нарисованные шапки по размеру головы

/** Шапка для головы в size точек. Вокруг головы со всех сторон поля margin точек. */
export function hatFor(outfit, size) {
  const key = `${OUTFITS.indexOf(outfit)} ${size}`;
  if (ready.has(key)) return ready.get(key);
  if (ready.size > 60) ready.clear();
  const margin = Math.ceil(size * 0.45) + 1;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size + margin * 2;
  const pen = canvas.getContext('2d');
  const half = size / 2;
  const { main, trim } = outfit;
  /** Закрашивает точки, где inside(x, y) верно. x и y в радиусах головы от её середины, свет слева сверху. */
  const fill = (tones, inside, cx = 0, cy = 0, wide = 1) => {
    for (let j = 0; j < canvas.height; j++) {
      for (let i = 0; i < canvas.width; i++) {
        const x = (i + 0.5 - margin - half) / half;
        const y = (j + 0.5 - margin - half) / half;
        if (!inside(x, y)) continue;
        const light = ((x - cx) + (y - cy) * 0.7) / wide;
        pen.fillStyle = tones[light < -0.35 ? 0 : light < 0.45 ? 1 : 2];
        pen.fillRect(i, j, 1, 1);
      }
    }
  };
  const dot = 1 / half;
  const around = 1 + dot * 1.1; // шапка чуть шире головы
  const brim = -0.34; // ниже этого лицо
  const high = Math.max(0.26, dot * 1.6); // высота отворота
  const pompom = () => {
    const r = Math.max(0.27, dot * 1.3);
    fill(trim, (x, y) => Math.hypot(x, y + 1.14 + r * 0.7) < r, 0, -1.14 - r * 0.7, r);
  };
  const dome = () => fill(main, (x, y) => y < brim && Math.hypot(x, y * 0.86) < around, 0, -0.6);
  const under = () => fill(['#a9b9d8', '#97a9cc', '#7f92b8'], (x, y) => y >= brim && y < brim + dot && Math.hypot(x, y) < 1); // тень под белым отворотом, иначе он сольётся со снегом
  const band = () => fill(trim, (x, y) => y < brim && y > brim - high && Math.abs(x) < Math.sqrt(Math.max(0, around ** 2 - y * y)) + dot * 0.6, 0, brim);

  if (outfit.hat === 'bobble') {
    pompom();
    dome();
    if (size > 16) fill(trim, (x, y) => { // зигзаг над отворотом
      const at = Math.round((x + 2) / dot) % 4;
      return Math.hypot(x, y * 0.86) < around && Math.abs(y - (brim - high - dot * (2.5 + (at === 0 ? 1 : at === 2 ? -1 : 0)))) < dot * 0.5;
    }, 0, -0.8);
    band();
  } else if (outfit.hat === 'bucket') { // надето набекрень
    const tilt = (x, y) => [x * 0.97 + y * 0.24 + 0.14, y * 0.97 - x * 0.24];
    const inside = (from, to, spare) => (x, y) => {
      const [a, b] = tilt(x, y);
      return b > from && b < to && Math.abs(a) < 0.86 + (b + 0.4) * 0.28 + spare;
    };
    fill(main, inside(-1.45, -0.4, 0), 0, -0.9, 0.9);
    fill(trim, inside(-1.12, -1.12 + Math.max(0.12, dot), 0), 0, -1.1, 0.9);
    fill(trim, inside(-0.4 - Math.max(0.18, dot * 1.2), -0.4, dot * 1.1), 0, -0.5, 0.9);
  } else if (outfit.hat === 'top') {
    fill(main, (x, y) => y > -1.6 && y < -0.5 && Math.abs(x) < 0.66 - (y + 0.5) * 0.08, 0, -1, 0.8);
    fill(trim, (x, y) => y > -0.55 - Math.max(0.3, dot * 2) && y < -0.5 && Math.abs(x) < 0.67, 0, -0.7, 0.8);
    fill(main, (x, y) => y > -0.5 - dot * 0.2 && y < -0.5 + Math.max(0.18, dot * 1.6) && Math.abs(x) < 1.16, 0, -0.4, 1.2);
    if (size > 12) { // веточка остролиста на ленте
      const leaf = ['#74b878', '#4f955c', '#3a7247'];
      const berry = Math.max(1, Math.round(size / 18));
      const put = (tones, x, y, w, h) => fill(tones, (a, b) => a >= x * dot && a < (x + w) * dot && b >= y * dot && b < (y + h) * dot, x * dot, y * dot);
      const x = Math.round(half * 0.3);
      const y = -Math.round(half * 0.72);
      put(leaf, x - berry * 2, y - berry, berry * 2, berry * 2);
      put(leaf, x + berry, y - berry, berry * 2, berry * 2);
      put(['#ff8a92', '#e0434d', '#a8303c'], x - berry * 0.5, y - berry * 0.5, berry * 2, berry * 2);
    }
  } else if (outfit.hat === 'stocking') { // хвост свисает набок
    const bend = Array.from({ length: 25 }, (_, i) => i / 24).map((p) => ({ x: 0.05 + 1.35 * p ** 0.9, y: -0.9 - 0.75 * Math.sin(p * Math.PI * 0.85) + 1.05 * p ** 2.4, r: Math.max(0.62 * (1 - p) ** 1.2 + 0.15, dot) }));
    const near = (x, y) => bend.some((b) => Math.hypot(x - b.x, y - b.y) < b.r);
    const cap = (x, y) => (y < brim && Math.hypot(x, y * 0.86) < around) || ((y < brim || x > 0.8) && near(x, y));
    const stripe = Math.max(0.3, dot * 2);
    fill(main, cap, 0.3, -1);
    fill(trim, (x, y) => cap(x, y) && Math.floor((x * 0.75 - y * 0.65 + 4) / stripe) % 2 === 0, 0.3, -1);
    band();
    under();
    const end = bend.at(-1);
    const r = Math.max(0.25, dot * 1.2);
    fill(trim, (x, y) => Math.hypot(x - end.x, y - end.y - r * 0.5) < r, end.x, end.y, r);
  } else { // высокая шапка с меховой опушкой
    const round = Math.max(0.3, dot * 2);
    fill(main, (x, y) => y < brim && y > -1.42 && Math.abs(x) < 0.88 - Math.max(0, round - (y + 1.42)) ** 2 / round * 0.8, 0, -0.9, 0.9);
    const flakes = size > 34 ? [[-0.52, -1], [0, -0.92], [0.52, -1]] : [[-0.4, -0.98], [0.4, -0.98]];
    for (const [cx, cy] of flakes) { // снежинки крестиком, на маленькой голове точкой
      const [a, b] = [cx, cy].map((v) => Math.round(v / dot));
      fill(trim, (x, y) => Math.abs(Math.floor(x / dot) - a) + Math.abs(Math.floor(y / dot) - b) <= (size > 20 ? 1 : 0), cx, cy);
    }
    under();
    fill(trim, (x, y) => y < brim && y > brim - high && Math.abs(x) < 1.04 + dot * 0.6 - Math.abs(y - brim + high / 2) * 0.25, 0, brim - high / 2, 1.1);
  }
  const hat = { canvas, margin };
  ready.set(key, hat);
  return hat;
}
