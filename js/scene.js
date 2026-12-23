// Картина на главной: сумерки у озера, монстрики играют в приставку. Рисуется точками на маленьком холсте.

import { SPRITE_COUNT, sprite } from './sprites.js';

const SKY = ['#262d42', '#2e3650', '#3a4260', '#4d4f70', '#6b607d', '#8f7584', '#b38d86'];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const TV = ['....k......k....', '.....k....k.....', '......k..k......', 'kkkkkkkkkkkkkkkk', 'kwwwwwwwwwwwwwwk', 'kw..........wwwk', 'kw..........wrwk', 'kw..........wwwk', 'kw..........wywk', 'kw..........wwwk', 'kw..........wwwk', 'kwwwwwwwwwwwwwwk', 'kkkkkkkkkkkkkkkk', '..kk........kk..'];
const TV_INK = { k: '#1d2233', w: '#7c5f5c', r: '#d98b8f', y: '#e6c48c' };
// Кадры на экране телевизора: небо, земля, герой.
const SHOWS = [['#8db4d3', '#5d875f', '#d98b8f'], ['#b6a3d6', '#7a659f', '#e6c48c'], ['#e2a37a', '#96525f', '#9cc29a']];

const wave = (x, seed) => Math.sin(x * 0.045 + seed) * 0.5 + Math.sin(x * 0.11 + seed * 2.7) * 0.3 + Math.sin(x * 0.27 + seed * 5.1) * 0.2;
const chance = (n) => { // одно и то же число для одной и той же точки
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

function stamp(pen, { rows, paint }, x, y) {
  rows.forEach((row, dy) => [...row].forEach((c, dx) => {
    if (!paint[c]) return;
    pen.fillStyle = paint[c];
    pen.fillRect(x + dx, y + dy, 1, 1);
  }));
}

function pine(pen, x, base, height, color) {
  pen.fillStyle = color;
  for (let y = 0; y < height; y++) {
    const half = Math.floor((y % 4) * 0.6 + y * 0.24);
    pen.fillRect(x - half, base - height + y, half * 2 + 1, 1);
  }
}

/** Всё неподвижное: небо, горы, озеро, лес, берег. */
function backdrop(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const pen = canvas.getContext('2d');
  const box = (color, x, y, bw, bh) => {
    pen.fillStyle = color;
    pen.fillRect(x, y, bw, bh);
  };
  const shore = Math.round(h * 0.66); // линия воды
  const ground = Math.round(h * 0.84);
  for (let y = 0; y < shore; y++) {
    const level = (y / shore) ** 1.25 * (SKY.length - 1);
    for (let x = 0; x < w; x++) box(SKY[Math.min(SKY.length - 1, Math.floor(level + BAYER[(y % 4) * 4 + (x % 4)] / 16))], x, y, 1, 1);
  }
  const moonX = Math.round(w * 0.86);
  const moonY = Math.round(h * 0.3);
  const moonlit = w >= 200 && innerHeight > 500; // на телефоне это место занимает логотип
  if (moonlit) {
    for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (x * x + y * y <= 66) box(x + y > 5 ? '#d3b99c' : '#f3e3bd', moonX + x, moonY + y, 1, 1);
    box('#d3b99c', moonX - 4, moonY - 3, 3, 2);
    box('#d3b99c', moonX + 1, moonY + 2, 2, 2);
  }
  for (let x = 0; x < w; x++) {
    const far = Math.round(shore - h * 0.13 - wave(x, 2) * h * 0.08);
    box('#5b5876', x, far, 1, shore - far);
    const near = Math.round(shore - h * 0.05 - wave(x * 1.4, 7) * h * 0.035);
    box('#434a68', x, near, 1, shore - near);
  }
  for (let x = 0; x < w; x += 3) pine(pen, x, shore, Math.round(6 + chance(x) * 9), '#333c55');
  box('#4d5677', 0, shore, w, ground - shore);
  for (let y = shore; y < ground; y++) {
    for (let i = 0; i < w / 26; i++) {
      const seed = y * 31 + i;
      if (chance(seed) < 0.45) box(chance(seed + 9) < 0.5 ? '#5f688a' : '#424a69', Math.floor(chance(seed + 3) * w), y, 3 + Math.floor(chance(seed + 5) * 9), 1);
    }
    const width = 2 + Math.floor(chance(y) * 7);
    if (moonlit && y % 2) box('#b9a596', moonX - Math.floor(width / 2), y, width, 1);
  }
  for (let x = 0; x < w; x++) {
    const top = Math.round(ground - wave(x * 0.6, 4) * 2);
    box('#3b5250', x, top, 1, h - top);
    box('#4f6b5f', x, top, 1, 2);
    if (chance(x + 0.5) < 0.3) box('#4f6b5f', x, top - 1 - Math.floor(chance(x + 0.7) * 2), 1, 2);
    if (chance(x + 0.2) < 0.25) box('#334746', x, top + 5 + Math.floor(chance(x + 0.9) * (h - ground)), 2, 1);
  }
  for (const [at, size] of [[0.965, 0.52], [1, 0.4], [0.93, 0.33]]) pine(pen, Math.round(w * at), ground + 4, Math.round(h * size), '#28323f');
  return canvas;
}

const SECRET_CLICKS = 5;
const SECRET_PAUSE_MS = 2000; // после такой паузы счёт начинается заново

/**
 * Живая картина. Возвращает узел холста: пока его нет на странице, он не перерисовывается.
 * Пасхалка: щелчок по телевизору переключает канал, пятый подряд зовёт onSecret.
 */
export function createScene(onSecret) {
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const crowd = Array.from({ length: SPRITE_COUNT }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, 4);
  let still = null;
  let center = 0;
  let tick = 0;
  let channel = 0;
  let snow = false;
  let clicks = 0;
  let clickedAt = 0;

  function tvPlace() {
    const floor = Math.round(canvas.height * 0.84) + 6;
    return { left: center - 8, top: floor - TV.length, floor };
  }

  function draw() {
    if (!still) return;
    const { width: w, height: h } = canvas;
    pen.drawImage(still, 0, 0);
    for (let i = 0; i < w / 9; i++) {
      const bright = chance(i + 40) < 0.3;
      if (!bright && Math.floor(tick / 3 + i) % 7 === 0) continue; // звезда мигнула
      pen.fillStyle = bright ? '#e9e2d0' : '#8a8fae';
      pen.fillRect(Math.floor(chance(i) * w), Math.floor(chance(i + 0.4) * h * 0.4), 1, 1);
    }
    const { left, top, floor } = tvPlace();
    pen.fillStyle = '#5d7a68'; // свет экрана на траве
    pen.fillRect(left - 5, floor, 26, 1);
    pen.fillRect(left - 2, floor + 1, 20, 1);
    stamp(pen, { rows: TV, paint: TV_INK }, left, top);
    const [sky, land, hero] = SHOWS[(Math.floor(tick / 12) + channel) % SHOWS.length];
    pen.fillStyle = sky;
    pen.fillRect(left + 2, top + 5, 10, 6);
    pen.fillStyle = land;
    pen.fillRect(left + 2, top + 9, 10, 2);
    pen.fillStyle = hero;
    pen.fillRect(left + 3 + (tick % 12) % 8, top + (tick % 4 === 1 ? 6 : 7), 2, 2);
    if (snow) for (let i = 0; i < 60; i++) {
      pen.fillStyle = ['#1d2233', '#8a8fae', '#e9e2d0'][Math.floor(chance(i + clicks * 61) * 3)];
      pen.fillRect(left + 2 + (i % 10), top + 5 + Math.floor(i / 10), 1, 1);
    }
    crowd.forEach((index, i) => {
      const x = center + [-40, -24, 12, 28][i];
      if (x + 12 > w) return; // на узком экране крайний не помещается
      const hop = tick % 9 === i * 2 ? 1 : 0;
      stamp(pen, sprite(index), x, floor - 8 - hop + (i % 3 ? 1 : 3));
    });
  }

  new ResizeObserver(() => {
    const { clientWidth: cw, clientHeight: ch } = canvas;
    if (!cw || !ch) return;
    const wide = innerWidth > 640;
    const dot = wide ? Math.max(3, Math.round(Math.max(cw / 330, ch / 190))) : 3;
    const w = Math.ceil(cw / dot);
    const h = Math.ceil(ch / dot);
    if (still && canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    // На широком экране слева лежит панель входа, поэтому компания сидит в свободной части.
    const panel = 28.75 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    center = Math.round((wide ? (cw + panel) / 2 : cw / 2) / dot);
    still = backdrop(w, h);
    draw();
  }).observe(canvas);
  // Холст лежит под страницей, поэтому щелчок ловим на документе и сверяем с местом телевизора.
  document.addEventListener('click', (e) => {
    if (!still || !canvas.isConnected || e.target.closest('button, a, input, label, dialog, .sheet')) return;
    const area = canvas.getBoundingClientRect();
    const x = (e.clientX - area.left) * canvas.width / area.width;
    const y = (e.clientY - area.top) * canvas.height / area.height;
    const { left, top } = tvPlace();
    if (x < left || x >= left + TV[0].length || y < top || y >= top + TV.length) return;
    clicks = e.timeStamp - clickedAt > SECRET_PAUSE_MS ? 1 : clicks + 1;
    clickedAt = e.timeStamp;
    channel++;
    snow = true;
    draw();
    setTimeout(() => {
      snow = false;
      draw();
    }, 120);
    if (clicks < SECRET_CLICKS) return;
    clicks = 0;
    onSecret();
  });
  setInterval(() => {
    if (!canvas.isConnected || document.hidden || calm.matches) return;
    tick++;
    draw();
  }, 280);
  return canvas;
}
