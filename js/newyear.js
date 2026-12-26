// Новогоднее оформление. Живёт отдельно от игры: ничего из неё не вызывает, и игра о нём не знает.
// Здесь снегопад и гирлянда, живой снег на панелях в js/drifts.js. Выключается в js/config.js (NEW_YEAR), там же выключаются зима и колпаки в js/scene.js. Всё нарисовано точками того же размера, что рамки кнопок (--dot).
import { NEW_YEAR } from './config.js';
import { drifting } from './drifts.js';

const LAMPS = ['#e6c48c', '#d98b8f', '#9cc29a', '#8db4d3'];
const WIRE = '#141826';
const FLAKE = '#f7f9ff';
const REST = 100; // миллисекунд между проверками гирлянды и того, где стоят панели со снегом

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

// ---------- снегопад: позади игры ----------
// Снежинки квадратные, как всё вокруг, но летят плавно: холст рисуется в точках экрана, каждый кадр, место дробное.
// Шаг в целую точку рисунка здесь нельзя: рывки по 4 пикселя выглядят как лаги.

function snowfall() {
  const canvas = layer('ny-sky');
  const pen = canvas.getContext('2d');
  let flakes = [];
  let width, height, dot;
  // Место в долях окна, скорость в точках рисунка в секунду
  const create = () => {
    const near = Math.random() < 0.3;
    return { x: Math.random(), y: Math.random(), size: near ? 2 : 1, speed: near ? 9 + Math.random() * 4 : 4 + Math.random() * 3, sway: Math.random() * 7, alpha: near ? 0.75 : 0.4 };
  };
  const resize = () => {
    dot = css(canvas, 'scroll-margin-left');
    width = innerWidth;
    height = innerHeight;
    const sharp = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    const count = Math.round(Math.min(150, Math.max(35, (width * height) / dot ** 2 / 480)));
    flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? create());
  };
  resize();
  addEventListener('resize', resize);
  return (now, passed) => {
    // На главной сцена непрозрачная, поэтому снег лежит между ней и игрой
    const home = document.querySelector('.backdrop') ?? document.documentElement;
    if (canvas.parentNode !== home) home.append(canvas);
    canvas.hidden = calm.matches;
    if (calm.matches) return;
    pen.clearRect(0, 0, width, height);
    pen.fillStyle = FLAKE;
    for (const f of flakes) {
      f.y += (f.speed * dot * passed) / height;
      if (f.y > 1) Object.assign(f, create(), { y: (-2 * dot) / height });
      pen.globalAlpha = f.alpha;
      pen.fillRect(f.x * width + Math.sin(now / 1400 + f.sway) * 2.5 * dot, f.y * height, f.size * dot, f.size * dot);
    }
  };
}

// ---------- гирлянда: одна точка холста на одну точку рисунка, перерисовывается, только когда лампочки мигнули ----------

function garland() {
  const canvas = layer('ny-garland');
  const pen = canvas.getContext('2d');
  let width, dot, top;
  let drawn = '';
  const resize = () => {
    dot = css(canvas, 'scroll-margin-left');
    top = Math.ceil(css(canvas, 'scroll-margin-top') / dot);
    width = canvas.width = Math.ceil(innerWidth / dot);
    canvas.height = top + 14;
    canvas.style.width = `${width * dot}px`;
    canvas.style.height = `${canvas.height * dot}px`;
    drawn = '';
  };
  resize();
  addEventListener('resize', resize);
  return (now) => {
    const home = document.querySelector('.backdrop') ?? document.documentElement;
    if (canvas.parentNode !== home) home.append(canvas);
    const beat = calm.matches ? 0 : Math.floor(now / 900);
    // Под надписями и кнопками шапки лампочки не горят, чтобы не мешать читать
    const busy = [...document.querySelectorAll('.bar > *, .strip > *')].map((node) => node.getBoundingClientRect()).filter((box) => box.width).map((box) => [box.left / dot - 3, box.right / dot + 1]);
    const state = `${beat} ${innerHeight < 500} ${busy}`;
    if (state === drawn) return;
    drawn = state;
    pen.clearRect(0, 0, width, canvas.height);
    if (innerHeight < 500) return; // в телефоне боком у верхнего края места нет
    const spans = Math.max(2, Math.round(width / 46));
    const span = width / spans;
    const sag = innerWidth < 640 ? 3 : 6;
    const line = (x) => top + Math.round(4 * ((x / span) % 1) * (1 - ((x / span) % 1)) * sag);
    pen.fillStyle = WIRE;
    for (let x = 0; x < width; x++) pen.fillRect(x, line(x), 1, 1);
    const every = innerWidth < 640 ? 9 : 8;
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
}

if (NEW_YEAR) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL(`../newyear.css${new URL(import.meta.url).search}`, import.meta.url); // та же ?v=, что у модуля
  style.onload = () => {
    const snow = snowfall();
    const lamps = garland();
    const refresh = drifting(layer);
    let last = performance.now();
    let checked = 0;
    let changed = true;
    new MutationObserver(() => (changed = true)).observe(document.getElementById('app'), { childList: true, subtree: true });
    addEventListener('resize', () => (changed = true));
    const frame = (now) => {
      requestAnimationFrame(frame);
      snow(now, Math.min(0.1, (now - last) / 1000)); // после свёрнутой вкладки снег не прыгает
      last = now;
      if (!changed && now - checked < REST) return;
      checked = now;
      changed = false;
      lamps(now);
      refresh();
    };
    requestAnimationFrame(frame);
  };
  document.head.append(style);
}
