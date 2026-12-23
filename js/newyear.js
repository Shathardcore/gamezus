// Новогоднее оформление. Живёт отдельно от игры: ничего из неё не вызывает, и игра о нём не знает.
// Выключается в js/config.js (NEW_YEAR). Всё нарисовано точками того же размера, что рамки кнопок (--dot).
import { NEW_YEAR } from './config.js';
import { pixelSvg } from './sprites.js';

const STEP = 50; // миллисекунд между кадрами: пиксельный снег падает шажками
const LAMPS = ['#e6c48c', '#d98b8f', '#9cc29a', '#8db4d3'];
const WIRE = '#141826';
const SNOW = { top: '#f7f9ff', body: '#dfe8f5', low: '#b3c6e0', edge: '#8ba5c9' };
const PANELS = '.sheet, .invite, .scorecard, .notice';
const LIE = 5000; // сколько миллисекунд расчищенное место остаётся чистым
const GROW = 14000; // за сколько снег нарастает целиком
const REACH = 4; // сколько точек в каждую сторону сметает указатель

const HATS = {
  g: { at: -3, up: 5, rows: [
    '......rrr...',
    '....rrrrrr..',
    '...rrrrrrrd.',
    '..rrdrrrrrrd',
    '.rrdwwwwwwww',
    'ww..ssssssss',
    'ww..........'] },
  a: { at: 6, up: 6, rows: [
    '...ww...',
    '...ww...',
    '...rr...',
    '..rrrd..',
    '.rrrrrd.',
    'wwwwwwww',
    'ssssssss'] },
  s: { at: 41, up: 5, rows: [
    '...rrr....',
    '..rrrrrr..',
    '.rrrrrrrr.',
    '.rrrrrdrrd',
    'wwwwwwwdrd',
    'sssssss.ww',
    '........ww'] },
};
const pick = globalThis.NY ?? { hat: 'g', snow: 'ice' };

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const css = (node, name) => parseFloat(getComputedStyle(node).getPropertyValue(name)) || 0;

/** Слой, который не ловит нажатия и не виден программам чтения с экрана. */
function layer(name) {
  const node = document.createElement('canvas');
  node.className = name;
  node.setAttribute('aria-hidden', 'true');
  document.documentElement.append(node);
  return node;
}

function hat() {
  const { at, up, rows } = HATS[pick.hat];
  const picture = pixelSvg(rows, { r: '#c4505a', d: '#8c3444', w: '#f7f4ea', s: '#b9c3d8' }).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  const root = document.documentElement.style;
  root.setProperty('--ny-hat', `url("data:image/svg+xml,${encodeURIComponent(picture)}")`);
  for (const [name, value] of Object.entries({ at, up, wide: rows[0].length, tall: rows.length })) root.setProperty(`--ny-${name}`, value);
}

// ---------- снегопад и гирлянда: позади игры, одна точка холста на одну точку рисунка ----------

function sky() {
  const canvas = layer('ny-sky');
  const pen = canvas.getContext('2d');
  let flakes = [];
  let width, height, dot, top;
  const create = () => {
    const near = Math.random() < 0.3;
    return { x: Math.random(), y: Math.random(), near, speed: near ? 9 + Math.random() * 4 : 4 + Math.random() * 3, sway: Math.random() * 7, alpha: near ? 0.75 : 0.4 };
  };
  const resize = () => {
    dot = css(canvas, 'scroll-margin-left');
    top = Math.ceil(css(canvas, 'scroll-margin-top') / dot);
    width = canvas.width = Math.ceil(innerWidth / dot);
    height = canvas.height = Math.ceil(innerHeight / dot);
    canvas.style.width = `${width * dot}px`;
    canvas.style.height = `${height * dot}px`;
    const count = Math.round(Math.min(150, Math.max(35, (width * height) / 480)));
    flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? create());
  };
  let busy = []; // где в шапке стоят надписи и кнопки: лампочки под ними не горят, чтобы не мешать читать
  let looked = 0;
  const garland = (now) => {
    if (now - looked > 400) {
      looked = now;
      busy = [...document.querySelectorAll('.bar > *, .strip > *')].map((node) => node.getBoundingClientRect()).filter((box) => box.width).map((box) => [box.left / dot - 3, box.right / dot + 1]);
    }
    if (innerHeight < 500) return; // в телефоне боком у верхнего края места нет
    const spans = Math.max(2, Math.round(width / 46));
    const span = width / spans;
    const sag = innerWidth < 640 ? 3 : 6;
    const line = (x) => top + Math.round(4 * ((x / span) % 1) * (1 - ((x / span) % 1)) * sag);
    pen.fillStyle = WIRE;
    for (let x = 0; x < width; x++) pen.fillRect(x, line(x), 1, 1);
    const every = innerWidth < 640 ? 9 : 8;
    const beat = calm.matches ? 0 : Math.floor(now / 900);
    for (let n = 0, x = 4; x < width - 2; n++, x += every) {
      if (busy.some(([from, to]) => x > from && x < to)) continue;
      const y = line(x);
      const lit = calm.matches || (n + beat) % 4 !== 0;
      pen.fillStyle = WIRE;
      pen.fillRect(x, y + 1, 2, 1);
      pen.globalAlpha = lit ? 1 : 0.35;
      pen.fillStyle = LAMPS[n % 4];
      pen.fillRect(x, y + 2, 2, 2);
      if (lit) {
        pen.globalAlpha = 0.18;
        pen.fillRect(x - 1, y + 1, 4, 4);
        pen.globalAlpha = 1;
        pen.fillStyle = '#fff8e4';
        pen.fillRect(x, y + 2, 1, 1);
      }
      pen.globalAlpha = 1;
    }
  };
  resize();
  addEventListener('resize', resize);
  return (now, passed) => {
    // На главной сцена непрозрачная, поэтому снег лежит между ней и игрой
    const home = document.querySelector('.backdrop') ?? document.documentElement;
    if (canvas.parentNode !== home) home.append(canvas);
    pen.clearRect(0, 0, width, height);
    if (!calm.matches) {
      pen.fillStyle = SNOW.top;
      for (const f of flakes) {
        f.y += (f.speed * passed) / height;
        if (f.y > 1) Object.assign(f, create(), { y: 0 });
        pen.globalAlpha = f.alpha;
        const size = f.near ? 2 : 1;
        pen.fillRect(Math.floor(f.x * width + Math.sin(now / 1400 + f.sway) * 2.5), Math.floor(f.y * height), size, size);
      }
      pen.globalAlpha = 1;
    }
    garland(now);
  };
}

// ---------- сугробы на панелях: поверх игры, их можно смахнуть ----------

const hash = (n) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
/** Плавный шум от 0 до 1. */
function noise(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const at = (k) => hash(k + seed * 57);
  return at(i) + (at(i + 1) - at(i)) * f * f * (3 - 2 * f);
}

/** Сколько точек снега над кромкой и под ней в каждом столбике. */
function profile(length, seed, room) {
  return Array.from({ length }, (_, i) => {
    const side = Math.min(1, (Math.min(i, length - 1 - i) + 1) / 5); // к углам снега меньше
    const hill = noise(i / 9, seed) * 0.7 + noise(i / 3.5, seed + 3) * 0.3;
    if (pick.snow === 'drips') {
      const cell = Math.floor(i / 3);
      return { over: Math.max(1, Math.round(side * (1 + hill * 1.2))), under: i % 3 === 2 ? 1 : 1 + Math.round(hash(cell + seed * 31) ** 1.5 * 3.4) };
    }
    const over = Math.round(side * Math.max(0, (hill - 0.24) * 1.55) * room);
    let under = over > 1 ? 1 + Math.round(noise(i / 5, seed + 9) * 0.9) : over;
    if (pick.snow === 'ice' && over > 0) {
      const cell = Math.floor(i / 6);
      const long = 2 + Math.floor(hash(cell + seed * 17) * (room < 6 ? 1 : 4)); // в тесной вёрстке длинные закрыли бы надписи
      const from = Math.abs((i % 6) - 2);
      if (hash(cell * 3 + seed) > 0.35) under = Math.max(under, from === 0 ? 1 + long : from === 1 ? 1 + Math.floor(long / 2) : 0);
    }
    return { over, under };
  });
}

function drifts() {
  const canvas = layer('ny-drifts');
  const pen = canvas.getContext('2d');
  const caps = new Map(); // панель → её снег. По месту на экране, потому что игра перерисовывает панели
  let bits = [];
  let seen = '';
  let sharp, dot;
  const resize = () => {
    sharp = devicePixelRatio;
    dot = css(canvas, 'scroll-margin-left');
    canvas.width = Math.round(innerWidth * sharp);
    canvas.height = Math.round(innerHeight * sharp);
    seen = '';
  };

  /** Панели, которые сейчас на экране, вместе с их снегом. */
  const present = () => [...document.querySelectorAll(PANELS)].flatMap((node, n) => {
    const box = node.getBoundingClientRect();
    if (!box.width) return [];
    const key = `${n} ${node.classList[0]}`;
    const length = Math.round(box.width / dot) + 2; // вместе с рамкой по бокам
    const room = innerWidth < 640 || innerHeight < 500 ? 3 : 6;
    let cap = caps.get(key);
    if (cap?.cols.length !== length || cap.room !== room) {
      cap = { room, cols: profile(length, n * 5 + node.classList[0].length, room), gone: new Float32Array(length), at: 0, dirty: false };
      caps.set(key, cap);
    }
    cap.left = box.left - dot;
    cap.edge = box.top - dot;
    return [cap];
  });

  const box = (x, y, w, h, color) => {
    pen.fillStyle = color;
    const left = Math.round(x * sharp);
    const from = Math.round(y * sharp);
    pen.fillRect(left, from, Math.round((x + w) * sharp) - left, Math.round((y + h) * sharp) - from);
  };
  const draw = (now) => {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    for (const cap of now) {
      cap.cols.forEach((col, i) => {
        const left = 1 - cap.gone[i];
        const over = Math.round(col.over * left);
        const under = Math.round(col.under * left);
        const tall = over + under;
        if (!tall) return;
        const x = cap.left + i * dot;
        const y = cap.edge - over * dot;
        box(x, y, dot, tall * dot, SNOW.body);
        box(x, y, dot, dot, SNOW.top);
        if (tall > 3) box(x, y + (tall - 2) * dot, dot, dot, SNOW.low);
        if (tall > 1) box(x, y + (tall - 1) * dot, dot, dot, tall > 2 ? SNOW.edge : SNOW.low);
      });
    }
    for (const b of bits) box(b.x, b.y, dot, dot, SNOW.top);
  };

  const sweep = (from, to) => {
    for (const cap of present()) {
      const near = (p) => p.y > cap.edge - 9 * dot && p.y < cap.edge + 6 * dot;
      if (!near(from) && !near(to) && from.y < cap.edge === to.y < cap.edge) continue;
      const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / dot) || 1;
      for (let s = 0; s <= steps; s++) {
        if (!near({ y: from.y + ((to.y - from.y) * s) / steps })) continue;
        const middle = Math.round((from.x + ((to.x - from.x) * s) / steps - cap.left) / dot);
        for (let i = Math.max(0, middle - REACH); i <= Math.min(cap.cols.length - 1, middle + REACH); i++) {
          const gone = Math.min(1, (REACH + 1 - Math.abs(i - middle)) / 3);
          cap.at = performance.now();
          if (gone <= cap.gone[i]) continue;
          const fallen = Math.round((gone - cap.gone[i]) * (cap.cols[i].over + cap.cols[i].under));
          cap.gone[i] = gone;
          cap.dirty = true;
          if (calm.matches) continue;
          for (let k = 0; k < fallen && bits.length < 220; k++) {
            if (Math.random() < 0.55) bits.push({ x: cap.left + i * dot, y: cap.edge - Math.random() * 4 * dot, vx: Math.max(-150, Math.min(150, (to.x - from.x) * 5)) * Math.random() + Math.random() * 60 - 30, vy: -Math.random() * 110, age: 0, life: 0.5 + Math.random() * 0.6 });
          }
        }
      }
    }
  };

  // Слушаем весь документ и ничего не отменяем: кнопки и ввод работают как без снега
  let before;
  const move = (e, { clientX: x, clientY: y }) => {
    const now = { x, y, t: e.timeStamp };
    if (!e.target.closest?.('dialog')) sweep(before && now.t - before.t < 120 ? before : now, now);
    before = now;
  };
  addEventListener('pointermove', (e) => e.pointerType !== 'touch' && move(e, e), { passive: true });
  addEventListener('touchstart', (e) => (before = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp }), { passive: true });
  addEventListener('touchmove', (e) => move(e, e.touches[0]), { passive: true });

  resize();
  addEventListener('resize', resize);
  return (now, passed) => {
    const shown = present();
    let changed = bits.length > 0;
    for (const cap of shown) {
      if (cap.dirty) changed = true;
      cap.dirty = false;
      if (!cap.at || now - cap.at < LIE) continue;
      cap.gone.forEach((gone, i) => (cap.gone[i] = calm.matches ? 0 : Math.max(0, gone - ((passed * 1000) / GROW) * (0.7 + hash(i) * 0.6))));
      if (!cap.gone.some(Boolean)) cap.at = 0;
      changed = true;
    }
    bits = bits.filter((b) => (b.age += passed) < b.life);
    for (const b of bits) {
      b.vy += 620 * passed;
      b.x += b.vx * passed;
      b.y += b.vy * passed;
    }
    const places = shown.map((cap) => [cap.left, cap.edge, cap.cols.length]).join();
    if (!changed && places === seen) return; // ничего не сдвинулось, холст остаётся прежним
    seen = places;
    draw(shown);
  };
}

if (NEW_YEAR) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL(`../newyear.css${new URL(import.meta.url).search}`, import.meta.url); // та же ?v=, что у модуля
  style.onload = () => {
    hat();
    const parts = [sky(), drifts()];
    let last = performance.now();
    const frame = (now) => {
      requestAnimationFrame(frame);
      if (now - last < STEP - 4) return;
      const passed = Math.min(0.1, (now - last) / 1000); // после свёрнутой вкладки снег не прыгает
      last = now;
      for (const part of parts) part(now, passed);
    };
    requestAnimationFrame(frame);
  };
  document.head.append(style);
}
