// Рисунок поля «Захвата»: остров, поделённый на страны. Всё точками: земля на холсте, фишки игроков и счёт поверх него узлами страницы.
import { pixelSvg } from './sprites.js';

const [W, H, ROW] = [40, 38, 28]; // клетка в точках и шаг между рядами
const PAD = { x: 25, top: 37, bottom: 29 }; // место под берег и флаги над замками
const CLIFF = 6;
const INK = '#1d2233';
/** Краски земель по цвету игрока: сама земля, свет, тень, лес. Те же основные цвета у аватарок (style.css, .conquest). */
const PAINT = [
  ['#e6c263', '#f5dc93', '#c29a42', '#7d5f2c'], ['#7fb0d8', '#a9cfea', '#5b8ab3', '#36567a'], ['#d97f8c', '#eda9b0', '#b35a6b', '#6d3345'], ['#86bd7c', '#aed9a1', '#619757', '#38603c'],
  ['#e08e52', '#f2b283', '#b86a34', '#70401f'], ['#ae95dc', '#cdbbee', '#8570b4', '#4e4076'], ['#62b8ac', '#93d8cb', '#438d85', '#255853'], ['#ddd6c4', '#f4efe1', '#b3aa96', '#6e6a62'],
];
const WILD = ['#5d7a68', '#6d8c76', '#4f6b5f', '#2f4a48']; // ничья земля
const STONE = { base: '#d9cfb6', light: '#f3ebd4', dark: '#a59a8c' };

const ART = {
  coin: ['....kkkkkk....', '..kkyyyyyykk..', '.kylyyyyyyyok.', '.klyyooooyyok.', 'klyyoyyyylyyok', 'klyyoyyyylyyok', 'klyyoyyyylyyok', 'klyyoyyyylyyok', 'klyyoyyyylyyok', '.kyyyllllyyok.', '.kyyyyyyyyook.', '..kkooooookk..', '....kkkkkk....'],
  beacon: ['.....kkk.....', '....krrrk....', '...krrrrrk...', 'l..kkkkkkk..l', '.l.kyyyyyk.l.', 'll.kyylyyk.ll', '.l.kkkkkkk.l.', 'l...kwwwk...l', '....krrrk....', '....kwwwk....', '...kwwwwwk...', '...krrrrrk...', '...kwwkwwk...', '..kwwwkwwwk..', '..kkkkkkkkk..'],
  shop: ['..........kkk..', '........kkabbk.', '.......kwwkabbk', '......kwwkkabbk', '.....kwwk..kbk.', '....kkkk....k..', 'kkkkkkkkkkkkk..', 'kaalaaaaaabbk..', '.kkaaaaaabkk...', '...kkabbkk.....', '....kabbk......', '..kkaabbbkk....', '..kaabbbbbk....', '..kkkkkkkkk....'],
  shield: ['kkkkkkkkkkk', 'klllllyyyok', 'klyyykyyyok', 'klyyykyyyok', 'klkkkkkkkok', 'klyyykyyyok', 'klyyykyyyok', '.kyyykyyok.', '..kyykyok..', '...kykok...', '....kkk....'],
  swords: ['kk.......kk', 'kwk.....kwk', '.kwk...kwk.', '..kwk.kwk..', '...kwkwk...', '....kwk....', '.r.kwkwk.r.', '..rwk.kwr..', '..kr...rk..', '.kk.r.r.kk.', 'kk.......kk'],
  scissors: ['kkk......kk', 'kwwk....kwk', '.kwwk..kwk.', '..kwwkkwk..', '...kwwwk...', '...kwwwk...', '..krkkkrk..', '.krrk.krrk.', 'krkrk.krkrk', 'krrk...krrk', '.kk.....kk.'],
  goal: ['....kkk....', '....kyk....', '...kylyk...', 'kkkkylykkkk', 'kyyllyyyyok', '.kyyyyyyok.', '..kyyyyok..', '..kyyyyok..', '.kyyookyok.', '.kyok.kook.', '.kkk...kkk.'],
};
const INKS = { k: INK, y: '#e6c263', l: '#fbe9ab', o: '#b18436', r: '#c8616d', w: '#ebe5d6', a: '#aab4cc', b: '#6d7795' };
export const fieldIcon = (name) => pixelSvg(ART[name], INKS);

const split = (key) => key.split(',').map(Number);
const chance = (x, y, seed = 0) => { // одно и то же число для одного и того же места
  const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Плавный шум от -1 до 1: из него получаются изгибы границ и берега. */
function wave(x, y, seed) {
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  const ease = (v) => v * v * (3 - 2 * v);
  const [u, v] = [ease(x - cx), ease(y - cy)];
  const mix = (a, b, k) => a + (b - a) * k;
  const row = (dy) => mix(chance(cx, cy + dy, seed), chance(cx + 1, cy + dy, seed), u);
  return mix(row(0), row(1), v) * 2 - 1;
}

/** Чья каждая точка острова: номер клетки или -1 у воды. Считается один раз на поле. */
function measure(keys) {
  const raw = keys.map((key) => {
    const [q, r] = split(key);
    return [Math.round(W * (q + r / 2)), ROW * r];
  });
  const min = [0, 1].map((i) => Math.min(...raw.map((p) => p[i])));
  const max = [0, 1].map((i) => Math.max(...raw.map((p) => p[i])));
  const width = max[0] - min[0] + PAD.x * 2;
  const height = max[1] - min[1] + PAD.top + PAD.bottom;
  const spots = raw.map(([x, y]) => [x - min[0] + PAD.x, y - min[1] + PAD.top]);
  const mask = new Int8Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 + wave(x / 9, y / 9, 1) * 5 + wave(x / 4, y / 4, 3) * 1.5;
      const py = y + 0.5 + wave(x / 9, y / 9, 2) * 5 + wave(x / 4, y / 4, 4) * 1.5;
      let best = 1.12; // дальше уже вода
      spots.forEach(([cx, cy], i) => {
        const dx = Math.abs(px - cx);
        const far = Math.max(dx / (W / 2), (Math.abs(py - cy) + dx / 2) / (H / 2));
        if (far > best) return;
        best = far;
        mask[y * width + x] = i;
      });
    }
  }
  // Изгибы иногда отрывают от страны крошку: её получает сосед, а у берега вода.
  const own = new Uint8Array(mask.length);
  spots.forEach(([x, y], i) => {
    const queue = [y * width + x];
    own[queue[0]] = 1;
    for (const p of queue) for (const n of [p - 1, p + 1, p - width, p + width]) if (mask[n] === i && !own[n]) own[n] = queue.push(n) && 1;
  });
  mask.forEach((i, p) => {
    if (i >= 0 && !own[p]) mask[p] = mask[p - 1];
  });
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : mask[y * width + x]);
  return { width, height, spots, at, index: new Map(keys.map((key, i) => [key, i])) };
}

// ---------- рисование точками ----------

const boxOn = (pen) => (color, x, y, w = 1, h = 1) => {
  pen.fillStyle = color;
  pen.fillRect(x, y, w, h);
};

function stamp(box, name, x, y) {
  const rows = ART[name];
  rows.forEach((row, dy) => [...row].forEach((c, dx) => INKS[c] && box(INKS[c], x - (row.length >> 1) + dx, y + dy)));
}

function tree(box, x, y, dark, light) {
  for (let i = 0; i < 9; i++) {
    const half = Math.floor((i % 3) * 0.8 + i * 0.3);
    box(dark, x - half, y - 9 + i, half * 2 + 1);
    box(light, x - half, y - 9 + i, Math.max(1, half));
  }
  box('#4a3a3c', x, y, 1, 2);
}

function hut(box, x, y, [, , roof, dark]) {
  box(INK, x - 1, y, 9, 8);
  box(STONE.base, x, y + 2, 7, 5);
  box(STONE.dark, x + 5, y + 2, 2, 5);
  box(dark, x - 1, y - 2, 9, 4);
  box(roof, x, y - 2, 7, 3);
  box(INK, x + 2, y + 4, 2, 3);
}

/** Башня с крышей цвета хозяина. x: середина, foot: нижняя строка. */
function tower(box, x, foot, w, h, [base, light, dark], flag) {
  const left = x - (w >> 1);
  const top = foot - h;
  box(INK, left - 1, top, w + 2, h + 1);
  box(STONE.base, left, top, w, h);
  box(STONE.light, left + 1, top, 1, h);
  box(STONE.dark, left + w - 2, top, 2, h);
  box(INK, left - 2, top - 1, w + 4, 4);
  for (let i = 0; i < w + 2; i += 2) box(STONE.light, left - 1 + i, top);
  box(STONE.base, left - 1, top + 1, w + 2);
  box(STONE.dark, left + w - 1, top + 1, 2);
  box(INK, x, top + 5, 1, 3);
  const roof = w > 5 ? 7 : 5;
  for (let i = 0; i < roof; i++) {
    const half = Math.round((w / 2 + 1) * (i + 1) / roof);
    const y = top - 1 - roof + i;
    box(INK, x - half - 1, y, half * 2 + 3);
    box(base, x - half, y, half * 2 + 1);
    box(light, x - half, y, Math.max(1, half - 1));
    box(dark, x + Math.max(0, half - 1), y);
  }
  if (!flag) return;
  const y = top - roof - 1;
  box(INK, x, y - 7, 1, 7);
  box(INK, x + 1, y - 8, 7, 6);
  box(light, x + 1, y - 7, 6, 2);
  box(base, x + 1, y - 5, 5, 2);
}

/** Обломок башни. */
function stump(box, x, foot, w) {
  const left = x - (w >> 1);
  box(INK, left - 1, foot - 6, w + 2, 7);
  box(STONE.dark, left, foot - 4, w, 4);
  box(STONE.base, left, foot - 5, 2, 3);
  box(STONE.base, left + w - 2, foot - 3, 1, 2);
  box(STONE.dark, left - 3, foot, 2);
}

/** Первой рушится правая башня, последней средняя. */
function castle(box, x, y, paint, towers) {
  [[x, y + 1, 7, 15, true], [x - 10, y + 4, 5, 10], [x + 10, y + 4, 5, 10]].forEach(([tx, foot, w, h, flag], i) => {
    if (towers > i) tower(box, tx, foot, w, h, paint, flag);
    else stump(box, tx, foot, w);
  });
  box(INK, x - 14, y + 1, 29, 9);
  box(STONE.base, x - 13, y + 3, 27, 6);
  for (let i = 0; i < 27; i += 4) box(STONE.light, x - 13 + i, y + 2, 2);
  box(STONE.light, x - 13, y + 3, 27);
  box(STONE.dark, x - 13, y + 8, 27);
  for (const [dx, dy] of [[-10, 5], [-6, 7], [6, 5], [9, 7]]) box(STONE.dark, x + dx, y + dy, 3);
}

function banner(box, x, y, [base, light]) {
  box(INK, x, y - 14, 2, 15);
  box(INK, x + 2, y - 15, 10, 9);
  box(light, x + 2, y - 14, 9, 3);
  box(base, x + 2, y - 11, 8, 4);
}

/** Земля, берег и всё, что на ней стоит. look: клетка → краски; fresh: клетки, где новый цвет ещё растекается ({from, reach}). */
function drawLand(canvas, map, cells, colorOf, spread) {
  const { width, height, spots, at } = map;
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  const box = boxOn(pen);
  const paints = cells.map((c) => PAINT[colorOf(c.owner)] ?? WILD);
  const old = cells.map((c) => (spread?.has(c.key) ? PAINT[colorOf(spread.get(c.key).owner)] ?? WILD : null));
  const side = (i) => cells[i].owner;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = at(x, y);
      if (i < 0) continue;
      const [cx, cy] = spots[i];
      const flood = old[i] && Math.hypot(x - cx, (y - cy) * 1.2) > spread.get(cells[i].key).reach;
      const [base, light, dark, deep] = flood ? old[i] : paints[i];
      const [right, below] = [at(x + 1, y), at(x, y + 1)];
      const slope = x - cx + (y - cy) * 1.4;
      const grain = chance(x, y);
      let color = grain < 0.05 ? light : grain < 0.1 ? dark : base;
      if ((x + y) % 2 === 0 && slope < -12) color = light;
      if ((x + y) % 2 === 0 && slope > 14) color = dark;
      const other = right >= 0 && right !== i ? right : below >= 0 && below !== i ? below : -1;
      if (other >= 0) color = side(other) !== side(i) ? INK : (x + y) % 4 < 3 ? deep : dark;
      else if (at(x, y - 1) < 0 || at(x - 1, y) < 0) color = light;
      else if ([at(x - 1, y), at(x, y - 1), at(x + 2, y), at(x, y + 2)].some((n) => n >= 0 && side(n) !== side(i))) color = dark;
      box(color, x, y);
      if (below >= 0) continue;
      for (let d = 1; d <= CLIFF; d++) if (at(x, y + d) < 0) box(d > CLIFF - 2 ? '#40394c' : chance(x >> 1, (y + d) >> 1) < 0.3 ? '#6d5b60' : '#5a4a55', x, y + d);
      if (at(x, y + CLIFF + 1) < 0) box('#8a9bc0', x, y + CLIFF + 1);
    }
  }
  const order = cells.map((c, i) => i).sort((a, b) => spots[a][1] - spots[b][1]);
  const shadow = (x, y, from, to) => {
    for (let dx = from; dx <= to; dx++) if ((dx + y) % 2) box(INK, x + dx, y);
  };
  for (const i of order) {
    const c = cells[i];
    const paint = paints[i];
    const [x, y] = spots[i];
    if (c.castle) {
      shadow(x, y + 13, -13, 15);
      castle(box, x, y + 3, paint, c.towers);
    } else if (c.ruin) {
      stump(box, x - 9, y + 8, 5);
      stump(box, x + 9, y + 9, 5);
      banner(box, x - 2, y + 5, paint);
      stump(box, x, y + 11, 6);
    } else if (c.point) {
      shadow(x, y + 7, -6, 8);
      stamp(box, c.point, x, y - 7);
    } else if (chance(x, y, 8) < 0.5 && c.owner) {
      hut(box, x - 5, y - 3, paint);
      tree(box, x + 8, y + 4, paint[3], paint[2]);
    } else {
      tree(box, x - 5, y + 3, paint[3], paint[2]);
      tree(box, x + 3, y + 7, paint[3], paint[2]);
      if (!c.owner && chance(x, y, 5) < 0.5) tree(box, x + 10, y + 2, paint[3], paint[2]);
    }
  }
}

/** Рябь на озере вокруг острова. */
function drawWater(canvas, map, left, top) {
  const { width: w, height: h } = canvas;
  const box = boxOn(canvas.getContext('2d'));
  for (let i = 0; i < (w * h) / 90; i++) {
    const [x, y] = [Math.floor(chance(i, 1) * w), Math.floor(chance(i, 2) * h)];
    const length = 2 + Math.floor(chance(i, 3) * 5);
    let free = true;
    for (let dx = -2; dx < length + 2 && free; dx++) for (let dy = -2; dy < 10 && free; dy++) free = map.at(x - left + dx, y - top - dy) < 0;
    if (free) box(chance(i, 4) < 0.5 ? '#46506f' : '#3a4362', x, y, length);
  }
}

// ---------- живое поле ----------

export const FIGHT_START = 700; // с такой задержкой начинается первый бой
const CUT_FLOOD = 700; // сколько видна граница отрезанных земель до смены цвета
const CUT_TIME = 1800; // и сколько всё отрезание вместе
const FLOOD = [4, 9, 14, 20, 27]; // шаги, которыми новый цвет расходится по клетке
const FLOOD_MS = 70;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** el и avatar из app.js. Поле одно на партию: перерисовывает себя, а экраны вокруг него меняются. */
export function createField({ el, avatar }) {
  const [water, land, marks] = ['water', 'land', 'marks'].map((name) => el(`canvas.${name}`));
  const over = el('div.over');
  const island = el('div.island', land, marks, over);
  const box = el('div.fieldbox', water, island);
  let map = null;
  let shape = '';
  let shown = new Map(); // клетки, как их видно сейчас
  let players = [];
  let timers = [];
  let battle = null; // ход, бои которого уже показаны
  let spread = null;
  let spreadTimer;
  let view = {}; // {can, chosen, slices, raids, hover, spot, cut}

  const colorOf = (id) => players.find((p) => p.id === id)?.color;
  const paintLand = () => drawLand(land, map, [...shown.values()], colorOf, spread);

  /** Точка поля в процентах: узлы поверх холста держатся своих клеток при любом размере. */
  const put = (node, x, y) => {
    node.style.left = `${(x / map.width) * 100}%`;
    node.style.top = `${(y / map.height) * 100}%`;
    return node;
  };
  const spotOf = (key) => map.spots[map.index.get(key)];

  /** Точка в целое число точек экрана, иначе рисунок мылится. Вокруг острова вода до краёв. */
  function resize() {
    if (!map || !box.clientWidth || !box.clientHeight) return;
    const dense = devicePixelRatio || 1;
    const dot = Math.max(1, Math.floor(Math.min(box.clientWidth / map.width, box.clientHeight / map.height) * dense)) / dense;
    box.style.setProperty('--px', `${dot}px`);
    island.style.width = `${map.width * dot}px`;
    island.style.height = `${map.height * dot}px`;
    const [w, h] = [Math.ceil(box.clientWidth / dot), Math.ceil(box.clientHeight / dot)];
    const [left, top] = [Math.round((w - map.width) / 2), Math.round((h - map.height) / 2)];
    island.style.left = `${left * dot}px`;
    island.style.top = `${top * dot}px`;
    water.width = w;
    water.height = h;
    water.style.width = `${w * dot}px`;
    water.style.height = `${h * dot}px`;
    drawWater(water, map, left, top);
  }
  new ResizeObserver(resize).observe(box);

  /** Меняет клетки. Там, где сменился хозяин, новый цвет растекается от середины. */
  function setCells(cells) {
    const before = shown;
    shown = new Map(cells.map((c) => [c.key, c]));
    clearInterval(spreadTimer);
    spread = null;
    const changed = cells.filter((c) => before.size && before.get(c.key)?.owner !== c.owner);
    if (changed.length && !calm()) {
      let step = 0;
      spread = new Map(changed.map((c) => [c.key, { owner: before.get(c.key).owner, reach: FLOOD[0] }]));
      spreadTimer = setInterval(() => {
        step++;
        if (step < FLOOD.length) for (const s of spread.values()) s.reach = FLOOD[step];
        else {
          clearInterval(spreadTimer);
          spread = null;
        }
        paintLand();
      }, FLOOD_MS);
    }
    paintLand();
  }

  // ---------- разметка поверх земли ----------

  /** Обводка группы клеток толщиной width точек. dashed: пунктиром. */
  function outline(paint, keys, color, width, dashed = false) {
    const inside = new Set(keys.map((key) => map.index.get(key)));
    paint.fillStyle = color;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (!inside.has(map.at(x, y)) || (dashed && (x + y) % 6 > 3)) continue;
        for (let d = 1; d <= width; d++) {
          if (inside.has(map.at(x - d, y)) && inside.has(map.at(x + d, y)) && inside.has(map.at(x, y - d)) && inside.has(map.at(x, y + d))) continue;
          paint.fillRect(x, y, 1, 1);
          break;
        }
      }
    }
  }

  /** Стрелка нападения из своей клетки в чужую. */
  function arrow(pen, { from, to, faint }) {
    const [[x, y], [u, v]] = [spotOf(from), spotOf(to)];
    const long = Math.hypot(u - x, v - y);
    const [dx, dy] = [(u - x) / long, (v - y) / long];
    const [neck, tip] = [long - 14, long - 5];
    /** Внутри ли точка стрелки, расширенной на grow. */
    const within = (px, py, grow) => {
      const along = (px - x) * dx + (py - y) * dy;
      const aside = Math.abs((py - y) * dx - (px - x) * dy);
      return (along >= 10 && along <= neck && aside <= 1.6 + grow) || (along >= neck - grow && along <= tip + grow && aside <= (tip - along) * 0.8 + grow * 1.5);
    };
    for (const [color, grow] of [[INK, 1.3], [faint ? '#b9bdd4' : '#fff3cf', 0]]) {
      pen.fillStyle = color;
      for (let py = Math.floor(Math.min(y, v)) - 9; py <= Math.max(y, v) + 9; py++) {
        for (let px = Math.floor(Math.min(x, u)) - 9; px <= Math.max(x, u) + 9; px++) if (within(px, py, grow)) pen.fillRect(px, py, 1, 1);
      }
    }
  }

  function paintMarks() {
    marks.width = map.width;
    marks.height = map.height;
    const pen = marks.getContext('2d');
    const { can = [], chosen, slices = {}, hover, spot, cut = [], raids = [] } = view;
    if (can.length && !box.classList.contains('small')) for (const key of can) if (key !== chosen) outline(pen, [key], '#fff3cf', 1);
    const sliced = cut.length ? cut : slices[hover] ?? slices[chosen] ?? [];
    if (sliced.length) {
      outline(pen, sliced, INK, 3);
      outline(pen, sliced, '#fff3cf', 2, true);
    }
    for (const key of new Set([hover, chosen, spot])) {
      if (!key) continue;
      outline(pen, [key], INK, 3);
      outline(pen, [key], '#fff3cf', 2);
    }
    for (const r of raids) arrow(pen, r);
  }

  const parts = new Map(); // узлы поверх поля: имя → {node, sign}
  /** Обновляет узлы одного вида. items: [[ключ, приметы, создать узел]]. Не менявшиеся узлы остаются, чтобы движение не начиналось заново. */
  function layer(name, items) {
    const wanted = new Map(items.map(([key, sign, make]) => [`${name}:${key}`, [sign, make]]));
    for (const [id, part] of parts) {
      if (!id.startsWith(`${name}:`) || wanted.get(id)?.[0] === part.sign) continue;
      part.node.remove();
      parts.delete(id);
    }
    for (const [id, [sign, make]] of wanted) {
      if (parts.has(id)) continue;
      const node = make();
      node.dataset.layer = name;
      parts.set(id, { node, sign });
      over.append(node);
    }
  }

  const icon = (name) => {
    const node = el('i', { 'aria-hidden': 'true' });
    node.innerHTML = fieldIcon(name);
    return node;
  };
  const who = (id) => players.find((p) => p.id === id);
  const face = (id) => `${id}:${who(id)?.color}:${who(id)?.avatar}`;

  function showHomes() {
    layer('home', [...shown.values()].filter((c) => c.castle && who(c.owner)).map((c) => {
      const [x, y] = spotOf(c.key);
      return [c.key, face(c.owner), () => put(el('span.chip', avatar(who(c.owner))), x, y + 14)];
    }));
  }

  /** Фишки нападающих стоят в начале своих дорожек. */
  function showRaids(raids) {
    const seen = {};
    layer('raid', raids.filter((r) => who(r.by) && r.from).map((r) => {
      const n = (seen[r.from] = (seen[r.from] ?? 0) + 1) - 1;
      const [[x, y], [u, v]] = [spotOf(r.from), spotOf(r.to)];
      const at = 0.24 + n * 0.08;
      return [`${r.by}:${r.to}`, `${face(r.by)}:${r.faint}:${r.held}`, () => put(el(`span.chip.raid${r.faint ? '.faint' : ''}`, avatar(who(r.by)), r.held && icon('shield')), x + (u - x) * at, y + (v - y) * at)];
    }));
    view.raids = raids.filter((r) => r.from);
  }

  function showTiles(label) {
    layer('tile', (view.can ?? []).map((key) => {
      const text = label(shown.get(key));
      return [key, text, () => put(el('button.tile', { type: 'button', 'data-cell': key, 'aria-label': text }), ...spotOf(key))];
    }));
  }
  const hover = (e) => {
    const key = e.type.endsWith('out') ? undefined : e.target.closest?.('.tile')?.dataset.cell;
    if (!map || key === view.hover) return;
    view.hover = key;
    paintMarks();
  };
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) over.addEventListener(type, hover);

  const badge = (key, up, spec, ...content) => {
    const [x, y] = spotOf(key);
    return put(el(spec, content), x, y - up);
  };

  // ---------- бои ----------

  /** Бои идут по одному: счёт, потом исход на самой клетке. */
  function showFights(field) {
    const lost = new Map(field.cuts.flatMap((c) => c.keys.map((key) => [key, c.owner])));
    const after = new Map(field.cells.map((c) => [c.key, { ...c, owner: lost.get(c.key) ?? c.owner }])); // до отрезания
    let cells = new Map(shown);
    const raids = field.fights.map((x) => ({ by: x.by, from: x.from, to: x.to, faint: true, held: false }));
    const later = (ms, then) => timers.push(setTimeout(then, ms));
    const scores = [];
    const refresh = () => {
      showRaids(raids.filter((r) => !r.gone));
      paintMarks();
    };
    refresh();
    field.fights.forEach((x, i) => {
      const begin = FIGHT_START + i * field.step;
      later(begin, () => {
        raids.forEach((r, j) => (r.faint = j !== i));
        view.spot = x.to;
        scores.push([`${x.by}:${x.to}`, x.score.join(), () => badge(x.to, x.castle ? -21 : 18, 'span.clash', el(x.won ? 'b.best' : 'b', String(x.score[0])), icon('swords'), el(x.won ? 'b' : 'b.best', String(x.score[1])))]);
        layer('score', scores.slice(-1));
        refresh();
      });
      later(begin + field.step * 0.45, () => {
        const next = new Map(cells);
        const was = cells.get(x.to);
        if (x.fell) for (const [key, c] of cells) if (c.owner === x.owner) next.set(key, after.get(key));
        if (x.won && !x.fell) next.set(x.to, x.castle ? { ...was, towers: Math.max(after.get(x.to).towers ?? 1, was.towers - 1) } : after.get(x.to));
        cells = next;
        setCells([...cells.values()]);
        showHomes();
        if (x.won) raids[i].gone = true;
        else raids[i].held = true;
        if (x.won && x.castle && !calm()) land.animate([0, -1, 1, -1, 0].map((n) => ({ transform: `translateX(calc(var(--px) * ${n}))` })), { duration: 300, easing: 'steps(5)' });
        refresh();
      });
    });
    const fought = FIGHT_START + field.fights.length * field.step;
    later(fought, () => {
      layer('score', []);
      raids.forEach((r) => (r.gone = true));
      Object.assign(view, { spot: null, cut: field.cuts.flatMap((c) => c.keys) });
      refresh();
    });
    if (field.cuts.length) later(fought + CUT_FLOOD, () => setCells(field.cells));
    later(fought + (field.cuts.length ? CUT_TIME : 0), () => {
      view.cut = [];
      if (!field.cuts.length) setCells(field.cells);
      showHomes();
      paintMarks();
      const height = {}; // две награды на одной клетке стоят друг над другом
      layer('gain', field.gains.filter((g) => g.to).map((g, i) => {
        const up = (height[g.to] = (height[g.to] ?? -1) + 1);
        return [i, g.kind, () => badge(g.to, 6 + up * 15, 'span.gain', icon(g.kind), el('b', `+${g.n ?? 1}`))];
      }));
    });
  }

  return {
    node: box,
    /** options: {can, mine, chosen, faint, small, label} */
    draw(field, list, { can = [], mine, chosen = null, faint = false, small = false, label = () => '' } = {}) {
      players = list;
      const keys = field.cells.map((c) => c.key);
      if (shape !== keys.join(' ')) {
        shape = keys.join(' ');
        map = measure(keys);
        shown = new Map();
        for (const { node } of parts.values()) node.remove();
        parts.clear();
        battle = null;
        resize();
      }
      box.classList.toggle('small', small);
      const now = field.fights.length ? field.turn.n : null;
      if (now !== null && now === battle) return; // бои этого хода уже идут
      timers.forEach(clearTimeout);
      timers = [];
      battle = now;
      view = { can, chosen, slices: field.slices, hover: can.includes(view.hover) ? view.hover : undefined };
      for (const name of ['score', 'gain', 'cut', 'claim']) if (now !== null) layer(name, []);
      showTiles(label);
      if (now !== null && shown.size) {
        showFights(field);
        return;
      }
      if (field.cells.some((c) => {
        const was = shown.get(c.key);
        return was?.owner !== c.owner || was.towers !== c.towers || was.castle !== c.castle;
      })) setCells(field.cells);
      showHomes();
      const solved = new Set(field.duels.filter((x) => x.won !== null).map((x) => `${x.by}:${x.to}`));
      // Пока игрок выбирает, чужие нападения не отвлекают, а на дополнительном вопросе видны только нерешённые бои.
      showRaids(field.raids.filter((r) => !solved.has(`${r.by}:${r.to}`)).map((r) => ({ ...r, faint: faint && r.by !== mine })));
      layer('score', []);
      layer('gain', []);
      layer('cut', Object.entries(field.slices).map(([key, cut]) => [key, cut.length, () => badge(key, -11, 'span.gain', icon('scissors'), el('b', String(cut.length)))]));
      layer('claim', (field.share?.claimed ?? []).filter((key) => who(shown.get(key)?.owner)).map((key) => [key, face(shown.get(key).owner), () => put(el('span.chip.claim', avatar(who(shown.get(key).owner))), ...spotOf(key))]));
      paintMarks();
    },
  };
}

/** Замок отдельно от поля: для правил и кнопки режима. */
export function castleArt(color = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 33;
  canvas.height = 42;
  castle(boxOn(canvas.getContext('2d')), 16, 31, PAINT[color], 3);
  return canvas;
}
