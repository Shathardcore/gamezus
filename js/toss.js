// Снежок, который снеговик бросает «в экран»: летит на зрителя, разбивается о стекло и стекает.
// Часть новогоднего оформления, рисует на холсте из js/drifts.js. Пятно из точек рисунка, а сползает оно плавно, на дробное место.

const FLIGHT = 0.6; // секунд в полёте
const FADE = [4.8, 6.4]; // когда остатки начинают исчезать и когда исчезли, секунды после удара

const random = (from, to) => from + Math.random() * (to - from);
const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n));

/** Рывки, которыми сползает мокрый снег: постоял, сорвался, снова прилип. Возвращает путь к моменту age. */
function slipping(long, from, to) {
  const count = Math.max(2, Math.round((to - from) / 0.7));
  const jumps = Array.from({ length: count }, (_, i) => ({ at: from + ((i + random(0, 0.6)) / count) * (to - from), far: random(0.4, 1.4), time: random(0.3, 0.65) }));
  const sum = jumps.reduce((all, j) => all + j.far, 0);
  return (age) => long * (0.85 * jumps.reduce((all, j) => all + j.far * ease((age - j.at) / j.time), 0) / sum + 0.15 * clamp((age - from) / (to - from)));
}

/** grain: мягкий шум из drifts.js, side точек в ряду. tones: цвета снега от светлого к тёмному. */
export function tossing(grain, side, tones) {
  let ball; // снежок в полёте
  let splat; // пятно на стекле

  /** Комок снега из точек: рваный край, бугры со светом слева сверху, крупинки. С краю он тает раньше. */
  const lump = (wide, high, ragged) => {
    const waves = [2, 3, 5, 8, 13].map((times, i) => ({ times, high: ragged * random(0.5, 1) * (1 - i * 0.12), phase: random(0, 7) }));
    const edge = (x, y) => {
      const a = Math.atan2(y, x);
      return 0.82 + waves.reduce((sum, w) => sum + w.high * Math.sin(a * w.times + w.phase), 0);
    };
    const shift = [random(0, side), random(0, side)].map(Math.floor);
    const noise = (x, y, k) => grain[((y * k + shift[1] + side * 9) % side) * side + ((x * k + shift[0] + side * 9) % side)];
    const half = [Math.ceil(wide * 0.75), Math.ceil(high * 0.75)];
    const deep = (x, y) => 1 - Math.hypot(x / wide, y / high) * 2 / edge(x / wide, y / high);
    const thick = (x, y) => (deep(x, y) <= 0 ? 0 : Math.min(1, deep(x, y) * 3) * 0.5 + noise(x, y, 2) * 0.8 + noise(x, y, 5) * 0.35);
    const cells = [];
    for (let y = -half[1]; y <= half[1]; y++) {
      for (let x = -half[0]; x <= half[0]; x++) {
        if (deep(x, y) <= 0) continue;
        const light = thick(x + 1, y + 1) - thick(x - 1, y - 1);
        const rim = !thick(x + 1, y + 1) || !thick(x, y + 1);
        const speck = Math.random() < 0.05 ? 1 : 0; // крупинки
        cells.push({ x: x + half[0], y: y + half[1], tone: Math.min(2, (rim || light < -0.32 ? 2 : light < -0.08 ? 1 : 0) + speck), gone: clamp(deep(x, y) * 0.6 + noise(x, y, 2) * 0.55 + random(-0.06, 0.06)) });
      }
    }
    return { cells, half, picture: document.createElement('canvas') };
  };
  /** Рисунок комка, подтаявшего на melted. Обновляется, только когда исчезли следующие точки. */
  const melting = (piece, melted) => {
    const { picture, half, cells } = piece;
    const level = Math.floor(melted * 50) / 50;
    if (piece.level === level) return picture;
    piece.level = level;
    picture.width = half[0] * 2 + 1;
    picture.height = half[1] * 2 + 1;
    const brush = picture.getContext('2d');
    for (const { x, y, tone, gone } of cells) {
      if (gone < level) continue;
      brush.fillStyle = tones[level && gone < level + 0.05 ? 2 : tone];
      brush.fillRect(x, y, 1, 1);
    }
    return picture;
  };

  /** r в точках рисунка. Середина, брызги лучами и комки, которые отрываются и сползают. */
  const shape = (r) => ({
    body: lump(r * 2, r * 1.9, 0.1),
    slide: slipping(r * 0.5, 0.7, 5.5),
    drops: Array.from({ length: 40 }, () => {
      const near = Math.random() ** 1.5;
      const size = r * (0.04 + 0.2 * Math.random() ** 2.6) * (1.2 - near * 0.7);
      return { a: random(0, Math.PI * 2), far: r * (0.95 + near * 0.95), size, piece: size > 2 ? lump(size, size, 0.12) : undefined, slide: size > 2 ? slipping(r * random(0, 0.8), 0.6, 4) : () => 0, gone: random(2.4, 5.6) };
    }),
    chunks: Array.from({ length: 6 }, (_, i) => {
      const wide = r * random(0.2, 0.46);
      const x = Math.round((((i + random(0.2, 0.8)) / 6) * 1.5 - 0.75) * r);
      const from = random(0.3, 1.5);
      const long = r * (0.8 + 1.9 * Math.random() ** 1.2);
      return { x, y: Math.sqrt(r * r - x * x) * 0.55, wide, from, long, piece: lump(wide, wide * random(1, 1.4), 0.12), slide: slipping(long, from, from + random(3, 4.6)),
        trail: Array.from({ length: Math.ceil(long) + 2 }, () => ({ left: random(-0.1, 0.12), right: random(-0.12, 0.1), crumb: Math.random() < 0.16 ? random(-0.32, 0.32) : null })) };
    }),
  });

  const drawSplat = (pen, sharp, dot) => {
    const { x, y, r, age, body, slide, drops, chunks } = splat;
    const paint = (left, top, wide, high, color) => { // от середины пятна в точках рисунка, края на точках экрана
      const from = [Math.round((x + left * dot) * sharp), Math.round((y + top * dot) * sharp)];
      pen.fillStyle = color;
      pen.fillRect(...from, Math.round((x + (left + wide) * dot) * sharp) - from[0], Math.round((y + (top + high) * dot) * sharp) - from[1]);
    };
    const put = (piece, left, top, melted, pop = 1) => {
      const picture = melting(piece, melted);
      const size = [picture.width, picture.height].map((n) => Math.round(n * pop * dot * sharp));
      pen.drawImage(picture, Math.round((x + left * dot) * sharp - size[0] / 2), Math.round((y + top * dot) * sharp - size[1] / 2), ...size);
    };
    const pop = 0.45 + 0.55 * ease(age / 0.1);
    const rest = 1 - ease((age - FADE[0]) / (FADE[1] - FADE[0]));
    const sink = slide(age);
    // Мокрые следы и крошки, которые остались за комками
    for (const c of chunks) {
      const way = c.slide(age);
      if (age < c.from || way < 1) continue;
      for (let i = 0; i < way; i++) {
        const { left, right, crumb } = c.trail[i] ?? c.trail.at(-1);
        const dry = clamp(1 - (way - i) / (r * 2.4)); // выше след уже подсох
        const slim = Math.min(1, 0.3 + i / (r * 0.6)); // начинается узко и бледно
        const wide = Math.max(1, Math.round(c.wide * (0.62 + right - left) * slim));
        pen.globalAlpha = rest * (0.08 + 0.26 * dry) * slim;
        paint(Math.round(c.x - wide / 2 + c.wide * left * 0.5), c.y + i, wide, Math.min(1, way - i), tones[1]);
        if (crumb === null || i > way - 2) continue;
        pen.globalAlpha = rest;
        paint(Math.round(c.x + c.wide * crumb), c.y + i, 1, 1, tones[0]);
      }
    }
    pen.globalAlpha = rest;
    for (const d of drops) {
      if (age > d.gone) continue;
      const left = Math.round(Math.cos(d.a) * d.far * pop);
      const top = Math.round(Math.sin(d.a) * d.far * pop) + d.slide(age);
      if (d.piece) put(d.piece, left, top, clamp((age - d.gone + 2) / 2));
      else paint(left, top, Math.max(1, Math.round(d.size)), Math.max(1, Math.round(d.size)), tones[0]);
    }
    put(body, 0.5, 0.5 + sink, ease((age - 0.9) / 5) * 0.95, pop);
    for (const c of chunks) if (age > c.from) put(c.piece, c.x, c.y + c.slide(age), ease((age - c.from - 1.4) / 4.6) * 0.8);
    pen.globalAlpha = 1;
  };

  return {
    /** Можно ли бросать: одного пятна на экране достаточно. */
    free: () => !ball && !splat,
    /** Куда прилетит. Снеговик заранее поднимает руку с этой стороны. */
    target() {
      return { r: Math.min(140, Math.max(56, Math.min(innerWidth, innerHeight) * 0.16)), x: innerWidth * random(0.3, 0.7), y: innerHeight * random(0.24, 0.45) };
    },
    launch(from, target) {
      ball = { ...from, from, target, age: 0 };
    },
    stop() {
      ball = splat = undefined;
    },
    /** Возвращает, есть ли что показывать. hit зовётся в миг удара. */
    step(passed, dot, hit) {
      if (ball) {
        ball.age += passed;
        const { from, target } = ball;
        const part = clamp(ball.age / FLIGHT);
        ball.x = from.x + (target.x - from.x) * part ** 1.5;
        ball.y = from.y + (target.y - from.y) * part ** 1.5 - Math.sin(part * Math.PI) * innerHeight * 0.1;
        ball.r = from.r + (target.r * 0.8 - from.r) * part ** 2.4; // издалека растёт медленно, у самого стекла быстро
        ball.turn += passed * 9;
        if (part === 1) {
          const r = Math.round(target.r / dot);
          splat = { ...shape(r), ...target, r, age: 0 };
          ball = undefined;
          hit(target);
        }
      } else if (splat) {
        splat.age += passed;
        if (splat.age > FADE[1]) splat = undefined;
      }
      return Boolean(ball || splat);
    },
    draw(pen, sharp, dot, drawBall) {
      if (splat) drawSplat(pen, sharp, dot);
      if (ball) drawBall(ball);
    },
  };
}
