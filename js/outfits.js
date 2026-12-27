// Наряды снеговиков: шапка, куртка и варежки, свои для каждой высоты от 3 до 7 комьев. Часть новогоднего оформления, зовётся из js/drifts.js.
// Шапка рисуется на холсте, где одна точка это одна точка рисунка, и ложится на голову точка в точку.

/** Цвета от светлого к тёмному. У куртки их четыре, как у снега. */
const OUTFITS = [
  { hat: 'bobble', main: ['#5f7fd0', '#4a66b5', '#374c8c'], trim: ['#ec7683', '#d9596b', '#a8404f'], coat: ['#a87a5c', '#8f6248', '#734c38', '#583929'], collar: '#d9596b', mitten: '#d9596b' },
  { hat: 'ushanka', main: ['#69b072', '#4f955c', '#3a7247'], trim: ['#93d08f', '#74b878', '#539560'], coat: ['#f0a35c', '#df8743', '#b96a35', '#8f5029'], collar: '#4f955c', mitten: '#4f955c' },
  { hat: 'bobble', main: ['#62c6cc', '#43a9b4', '#30818f'], trim: ['#fbe08a', '#eec95f', '#c09a41'], coat: ['#ec7683', '#d9596b', '#ae4354', '#843342'], collar: '#ae4354', mitten: '#eec95f' },
  { hat: 'hood', main: ['#f7ac5e', '#e98f42', '#bd6d31'], trim: ['#a87a5c', '#8a5f45', '#694632'], coat: ['#f7ac5e', '#e98f42', '#bd6d31', '#94532a'], collar: '#bd6d31', mitten: '#8a5f45' },
  { hat: 'earflaps', main: ['#6d8fe0', '#5272c4', '#3d5699'], trim: ['#fbe08a', '#eec95f', '#c09a41'], coat: ['#6d8fe0', '#5272c4', '#3d5699', '#2d4075'], collar: '#3d5699', mitten: '#eec95f' },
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
  const band = () => fill(trim, (x, y) => y < brim && y > brim - high && Math.abs(x) < Math.sqrt(Math.max(0, around ** 2 - y * y)) + dot * 0.6, 0, brim);
  const flap = (side, low, wide, sharp) => (x, y) => {
    const out = x * side;
    const part = Math.max(0, (y - brim) / (low - brim)); // sharp: к низу ухо сужается
    return y > brim - (sharp ? 0 : high) && y < low && out < around + dot * 0.6 - part * sharp * wide * 0.5 && out > around - wide + part * sharp * wide * 0.5;
  };

  if (outfit.hat === 'bobble') {
    pompom();
    dome();
    band();
  } else if (outfit.hat === 'ushanka') {
    const wide = Math.max(0.36, dot * 2);
    fill(main, (x, y) => y < brim && y > -1.2 && Math.abs(x) < around * (y < -1.2 + dot ? 0.78 : 0.94), 0, -0.6);
    for (const side of [-1, 1]) fill(main, flap(side, 0.42, wide, 0), side * 0.85, 0, 0.6);
    fill(trim, (x, y) => y < brim && y > -0.98 && Math.abs(x) < 0.7, 0, -0.62, 0.8); // передний отворот
  } else if (outfit.hat === 'hood') {
    const face = (x, y, grow) => Math.hypot(x / (0.7 + grow), (y - 0.14) / (0.56 + grow));
    fill(main, (x, y) => Math.hypot(x, y) < around + dot * 0.5 && face(x, y, 0) >= 1);
    fill(trim, (x, y) => Math.hypot(x, y) < around + dot * 0.5 && face(x, y, 0) >= 1 && face(x, y, Math.max(0.15, dot * 1.1)) < 1);
  } else {
    const wide = Math.max(0.4, dot * 2);
    pompom();
    dome();
    for (const side of [-1, 1]) {
      fill(main, flap(side, 0.4, wide, 1), side * 0.85, 0, 0.6);
      fill(trim, (x, y) => y >= 0.4 && y < 0.4 + Math.max(0.3, dot * 2) && Math.abs(x * side - (around - wide / 2)) < Math.max(0.09, dot * 0.55), side * 0.8, 0.5, 0.4); // завязки
    }
    fill(trim, (x, y) => y < brim && y > brim - Math.max(0.12, dot) && Math.hypot(x, y * 0.86) < around, 0, brim);
  }
  const hat = { canvas, margin };
  ready.set(key, hat);
  return hat;
}
