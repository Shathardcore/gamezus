// Снежок, который снеговик бросает «в экран»: летит на зрителя, разбивается о стекло и сползает.
// Часть новогоднего оформления, рисует на холсте из js/drifts.js. Движение снега на стекле то же, что у Guezus (music-quiz, js/newyear-glass.js), рисунок свой:
// каждая крупинка добавляет толщину в общую карту из точек рисунка, а по наклону этой карты выбирается один из четырёх цветов снега.

const FLIGHT = 0.6; // секунд в полёте
const LIFE = 8; // секунд от удара до чистого стекла
const THAW = 4; // когда начинает таять всё сразу
const SIDE = 2.7; // карта: столько радиусов пятна влево, вправо и вверх
const DOWN = 6.2; // и столько вниз
const MOST = 1600; // крупинок сразу
const SNOW = 0.1; // с такой толщины снег непрозрачный, тоньше это вода
const WATER = 0.025;

const random = (from, to) => from + Math.random() * (to - from);
const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;

const speck = (x, y, size, high, more) => ({ homeX: x, homeY: y, x, y, size, full: high, high, long: 1, look: Math.floor(Math.random() * 4096), fade: Infinity, ...more });

/** Одно пятно от удара до чистого стекла. Все размеры в радиусах пятна. */
function splatter() {
  const list = [];
  const lumps = []; // комки, каждый сползает сам по себе

  // Плотные комки: сплющенная середина и лепестки вокруг, между ними просветы
  const count = 11;
  for (let i = 0; i < count; i++) {
    const a = i ? (i / (count - 1)) * Math.PI * 2 + random(-0.25, 0.25) : 0;
    const far = i ? random(0.4, 0.78) : 0;
    const size = i ? random(0.2, 0.36) : 0.42;
    const lump = { x: Math.cos(a) * far, y: Math.sin(a) * far * 0.92, size, down: 0, side: 0, speed: 0, aim: 0, wait: random(0.5, 1.9) - Math.sin(a) * 0.35, turnAt: 0, pace: random(0.35, 0.95) * (0.7 + size), left: 0 };
    lumps.push(lump);
    const grains = Math.round(26 + size * 70);
    for (let k = 0; k < grains; k++) {
      const angle = random(0, Math.PI * 2);
      const out = Math.sqrt(Math.random()) * size;
      const y = Math.sin(angle) * out;
      // Верхние крупинки отстают первыми и остаются на стекле следом
      list.push(speck(lump.x + Math.cos(angle) * out, lump.y + y, size * random(0.22, 0.5), random(0.3, 0.62), { lump, stay: (0.15 + 3.4 * Math.random() ** 1.3) * (0.35 + 1.3 * clamp(0.5 + y / size / 2)) }));
    }
  }
  // Брызги лучами и снежная пыль, чем дальше, тем мельче и реже
  const rays = Array.from({ length: 17 }, () => ({ a: random(0, Math.PI * 2), far: random(1.15, 2.2) }));
  for (let i = 0; i < 420; i++) {
    const ray = rays[i % rays.length];
    const lined = i < 230;
    const part = Math.random() ** 1.25;
    const a = lined ? ray.a + bell() * 0.11 : random(0, Math.PI * 2);
    const far = lined ? 0.7 + part * (ray.far - 0.7) : 0.75 + 1.45 * part * Math.random();
    const size = random(0.018, 0.06) * (1.5 - part * 0.8) * (Math.random() < 0.09 ? 2 : 1);
    list.push(speck(Math.cos(a) * far, Math.sin(a) * far, size, random(0.5, 1.1), { slip: Math.random() < 0.3 ? random(0.02, 0.22) : 0, wait: random(0.4, 3), fade: random(1.6, 5) }));
  }
  // Капли талой воды сбегают быстрее снега
  for (let i = 0; i < 7; i++) {
    lumps.push({ x: random(-0.75, 0.75), y: random(0.45, 0.8), size: random(0.03, 0.055), down: 0, side: 0, speed: 0, aim: 0, wait: random(1.1, 3.4), turnAt: 0, pace: random(0.9, 1.7), left: 0, water: true });
    const lump = lumps.at(-1);
    list.push(speck(lump.x, lump.y, lump.size * 1.6, 0.34, { lump, stay: Infinity, long: 1.5 }));
  }

  return {
    age: 0,
    over() { return this.age > LIFE; },
    step(passed) {
      this.age += passed;
      const { age } = this;
      for (const lump of lumps) {
        if (age < lump.wait) continue;
        // То прилипнет, то сорвётся
        if (age > lump.turnAt) {
          const stuck = lump.aim > lump.pace * 0.3;
          lump.aim = lump.pace * (stuck ? random(0.03, 0.2) : random(0.8, 2.1));
          lump.turnAt = age + (stuck ? random(0.15, 0.6) : random(0.25, 0.9));
          lump.drift = bell() * (lump.water ? 0.28 : 0.07);
        }
        lump.speed += (lump.aim - lump.speed) * Math.min(1, passed * (lump.aim > lump.speed ? 5 : 11));
        lump.down += lump.speed * passed;
        lump.side += lump.drift * lump.speed * passed;
        lump.left += lump.speed * passed;
        // Мокрый след
        const every = lump.water ? 0.022 : 0.035;
        while (lump.left > every && list.length < MOST) {
          lump.left -= every;
          const x = lump.x + lump.side + bell() * lump.size * (lump.water ? 0.15 : 0.75);
          const y = lump.y + lump.down - lump.size * (lump.water ? 0.4 : random(0, 0.7));
          list.push(speck(x, y, lump.water ? lump.size * random(0.7, 1) : random(0.03, 0.085), lump.water ? 0.15 : random(0.1, 0.42), { long: random(1, 1.7), fade: age + random(0.1, 0.7), born: age }));
        }
      }
      const burst = 1 - (1 - clamp(age / 0.16)) ** 3; // удар: снег разлетается по стеклу и сразу тормозит
      for (const g of list) {
        const pop = g.born ? 1 : 0.32 + 0.68 * burst;
        let down = 0;
        let side = 0;
        if (g.lump) {
          if (g.lump.down > g.stay) {
            g.rest = { down: g.lump.down, side: g.lump.side };
            g.lump = undefined;
            g.fade = age + random(0.1, 0.9);
          } else ({ down, side } = g.lump);
        }
        if (g.rest) {
          g.rest.down += passed * 0.03;
          ({ down, side } = g.rest);
        } else if (g.slip && age > g.wait) down = (age - g.wait) * g.slip;
        g.x = g.homeX * pop + side;
        g.y = g.homeY * pop + down;
        g.high = g.full * (g.born ? 1 : 0.5 + 0.5 * burst) * Math.exp(-Math.max(0, age - g.fade) / 0.9);
      }
    },
    list,
    /** Сколько толщины уже растаяло. */
    melt() { return 2.4 * clamp((this.age - THAW) / (LIFE - THAW)) ** 1.8; },
  };
}

/** Рисует крупинки. grain: мягкий шум из drifts.js, side точек в ряду. tones: четыре цвета снега от светлого к тёмному. */
function glass(grain, side, tones) {
  const canvas = document.createElement('canvas');
  const brush = canvas.getContext('2d');
  const color = (hex, alpha) => ((alpha << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)) >>> 0;
  const snow = tones.map((hex) => color(hex, 255));
  const water = [color(tones[0], 150), color(tones[1], 70)]; // блик и сама вода
  let wide, high, map, image, cells;

  const add = (g, r) => {
    const x = (g.x + SIDE) * r;
    const y = (g.y + SIDE) * r;
    const size = g.size * r;
    if (size < 1.2) { // мельче точки не бывает
      const at = Math.floor(y) * wide + Math.floor(x);
      if (x >= 1 && x < wide - 1 && y >= 1 && y < high - 1) map[at] += g.high * (g.lump || g.rest || g.born ? 0.5 : 1);
      return;
    }
    const tall = size * g.long;
    const left = Math.max(1, Math.ceil(x - size));
    const right = Math.min(wide - 2, Math.floor(x + size));
    for (let v = Math.max(1, Math.ceil(y - tall)); v <= Math.min(high - 2, Math.floor(y + tall)); v++) {
      const b = (v - y) / tall;
      for (let u = left; u <= right; u++) {
        const a = (u - x) / size;
        const near = 1 - a * a - b * b;
        if (near <= 0) continue;
        const rough = grain[(g.look + (Math.floor(b * 9 + 9) % side) * side + Math.floor(a * 9 + 9)) % grain.length]; // шум едет вместе с крупинкой
        map[v * wide + u] += g.high * Math.min(1, near * 1.6) * (0.1 + rough * 1.6);
      }
    }
  };

  return {
    canvas,
    paint(list, melt, r) {
      const size = [Math.round(r * SIDE * 2), Math.round(r * (SIDE + DOWN))];
      if (wide !== size[0] || high !== size[1]) {
        [wide, high] = [canvas.width, canvas.height] = size;
        map = new Float32Array(wide * high);
        image = brush.createImageData(wide, high);
        cells = new Uint32Array(image.data.buffer);
      }
      map.fill(0);
      cells.fill(0);
      let from = high;
      let to = 0;
      for (const g of list) {
        if (g.high < 0.02) continue;
        add(g, r);
        from = Math.min(from, (g.y - g.size * g.long + SIDE) * r);
        to = Math.max(to, (g.y + g.size * g.long + SIDE) * r);
      }
      const last = Math.min(high - 2, Math.ceil(to));
      for (let i = Math.max(0, Math.floor(from) - 1) * wide; i < (last + 2) * wide; i++) if (map[i]) map[i] = map[i] > melt ? 1 - Math.exp((melt - map[i]) * 0.6) : 0; // о стекло снег сплющен: толстое место плоское
      for (let y = Math.max(1, Math.floor(from)); y <= last; y++) {
        for (let i = y * wide + 1; i < (y + 1) * wide - 1; i++) {
          const h = map[i];
          if (h < WATER) continue;
          const slope = map[i + wide + 1] - map[i - wide - 1] + (map[i + wide] - map[i - wide]) * 0.6; // свет слева сверху
          cells[i] = h < SNOW ? water[slope > 0.06 ? 0 : 1] : snow[slope > -0.03 ? 0 : slope > -0.13 ? 1 : slope > -0.42 ? 2 : 3];
        }
      }
      brush.putImageData(image, 0, 0);
    },
  };
}

export function tossing(grain, side, tones) {
  const screen = glass(grain, side, tones);
  let ball; // снежок в полёте
  let splat; // пятно на стекле

  return {
    /** Можно ли бросать: одного пятна на экране достаточно. */
    free: () => !ball && !splat,
    /** Куда прилетит. Снеговик заранее поднимает руку с этой стороны. */
    target() {
      return { r: Math.min(130, Math.max(52, Math.min(innerWidth, innerHeight) * 0.14)), x: innerWidth * random(0.3, 0.7), y: innerHeight * random(0.24, 0.45) };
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
          splat = { ...target, dots: Math.round(target.r / dot), snow: splatter() };
          ball = undefined;
          hit(target);
        }
      } else if (splat) {
        splat.snow.step(passed);
        if (splat.snow.over()) splat = undefined;
      }
      return Boolean(ball || splat);
    },
    draw(pen, sharp, dot, drawBall) {
      if (splat) {
        const { x, y, dots, snow } = splat;
        screen.paint(snow.list, snow.melt(), dots);
        const place = [x - SIDE * dots * dot, y - SIDE * dots * dot, screen.canvas.width * dot, screen.canvas.height * dot];
        pen.drawImage(screen.canvas, ...place.map((n) => Math.round(n * sharp)));
      }
      if (ball) drawBall(ball);
    },
  };
}
