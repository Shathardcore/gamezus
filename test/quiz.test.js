import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { FIELD, isRivalry, MODES, Room, SOLO_MODES, sanitizeAvatar, sanitizeGames } from '../js/game.js';
import { LANGS, setLang, t as tr, texts } from '../js/i18n.js';
import { boardsOf, createRecords, tableOf, TABLES, withBonus } from '../js/records.js';
import { givesAway, isRight, makeIndex, plainName, sameSeries, suggest } from '../js/names.js';
import { loggedInId, loginUrl } from '../js/steam.js';
import worker from '../worker/index.js';
import { plainNick, Profiles } from '../worker/profiles.js';
import { maxScore, Records } from '../worker/records.js';
import { toDetails } from '../worker/steam.js';

const describe = (id, name = `Game ${id}`, tags = [id % 7, id % 3]) => ({ id, name, cover: `https://x/${id}/header.jpg`, shots: [`https://x/${id}/1.jpg`, `https://x/${id}/2.jpg`], tags });
const hits = Array.from({ length: 60 }, (_, i) => describe(1000 + i, `Hit ${i}x`));
const everywhere = Array.from({ length: 30 }, (_, i) => ({ ...describe(-1 - i, `Console ${i}x`), url: `https://www.igdb.com/games/${i}` }));
const details = { hits: async () => hits, world: async () => everywhere, games: async (ids) => ids.filter((id) => id !== 13).map((id) => hits.find((h) => h.id === id) ?? describe(id)),
  awards: async (ids) => new Map(ids.filter((id) => id % 5).map((id) => [id, Array.from({ length: 5 }, (_, i) => [`https://x/${id}/${i}.jpg`, [['А', 'б'], ['А', 'б'], ['Award', i ? 'Do it' : `Finish Game ${id} and Hit`]]])])),
  progress: async (steam, ids) => new Map(ids.filter((id) => id % 5).map((id) => [id, [(id * Number(steam.slice(-1))) % 7, 9]])) };
const library = (from, n, minutes = 120) => Array.from({ length: n }, (_, i) => [from + i, `Game ${from + i}`, minutes]);

async function setup(t, options = {}, source = details) {
  const room = new Room('TESTS', source, { loadMs: 300, revealMs: 20, ...options });
  t.after(() => room.close());
  const client = (id, onState = () => {}) => {
    const c = { all: [], waiters: new Set() };
    const send = (m) => {
      const copy = structuredClone(m); // как при настоящей передаче
      if (copy.type === 'names') {
        c.names = copy.names;
        return;
      }
      setImmediate(() => {
        c.last = copy;
        c.all.push(copy);
        if (copy.phase === 'loading' && copy.round) c.send({ type: 'ready', n: copy.n });
        onState(copy, c);
        c.waiters.forEach((w) => w());
      });
    };
    c.send = (m) => room.handle(id, structuredClone(m));
    c.leave = () => room.leave(id, send);
    c.until = (check) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout: ${JSON.stringify(c.last)?.slice(0, 400)}`)), 4000);
      const w = () => {
        if (!c.last || !check(c.last)) return;
        clearTimeout(timer);
        c.waiters.delete(w);
        resolve(c.last);
      };
      c.waiters.add(w);
      w();
    });
    c.joined = room.join({ id, name: id, send });
    return c;
  };
  return { client, room };
}
const answerWith = (choice) => (m, c) => m.phase === 'play' && m.round.mine === null && c.send({ type: 'answer', n: m.n, choice, text: c.names?.[choice + m.round.misses.length] });

for (const mode of MODES.filter((m) => m !== FIELD)) for (const hard of [false, true]) {
  test(`игра целиком: ${mode}${hard ? ', хард' : ''}`, async (t) => {
    const { client } = await setup(t);
    const [a, b, c] = ['anna', 'boris', 'vera'].map((id, i) => client(id, answerWith(i)));
    a.send({ type: 'library', games: library(1, 40, 600), steam: '76561198000000001' });
    b.send({ type: 'library', games: library(20, 40, 90), steam: '76561198000000002' });
    c.send({ type: 'library', games: library(30, 40, 30), steam: '76561198000000003' });
    a.send({ type: 'settings', mode, hard, rounds: 5 });
    a.send({ type: 'start' });
    const end = await a.until((m) => m.phase === 'final');
    assert.equal(end.history.length, 5);
    assert.equal(new Set(end.history.map((h) => h.id)).size, 5);
    assert.ok(!end.history.some((h) => h.id === 13)); // не игра: описания нет
    for (const m of a.all.filter((s) => s.phase === 'play')) {
      assert.equal(m.round.correct, null);
      assert.equal(m.round.answer, null);
      assert.equal(m.round.options?.length ?? 0, isRivalry(mode) ? 3 : 0);
      assert.ok(m.players.every((p) => !p.said.length)); // чужие ответы видны только после раунда
    }
    for (const m of a.all.filter((s) => s.phase === 'reveal')) {
      if (mode === 'clues') {
        assert.equal(m.round.clues.length, 3);
        assert.ok(!m.round.clues.flat(3).some((text) => text.startsWith('Finish'))); // название в тексте выдало бы ответ
      }
      if (mode === 'trophies') assert.ok(m.round.answer.id % 5 && Math.max(...m.round.values) > 0); // без ачивок не берём
      if (isRivalry(mode)) {
        const best = Math.max(...m.round.values);
        assert.deepEqual(m.round.correct, m.round.values.flatMap((x, i) => (x === best ? [i] : [])));
      } else assert.ok(a.names.includes(m.round.answer.title));
    }
  });
}

test('хиты идут без библиотек, а наши игры без библиотек просят подключить Steam', async (t) => {
  const { client } = await setup(t, { solo: true });
  const a = client('anna', answerWith(0));
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'needGames');
  a.send({ type: 'settings', source: 'hits', rounds: 5 });
  a.send({ type: 'settings', mode: 'hours' });
  assert.equal((await a.until((m) => m.settings.source === 'hits')).settings.mode, 'shot');
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.phase === 'final')).history.length, 5);
});

test('«Все платформы» играют без библиотек и без запросов к Steam', async (t) => {
  const { client } = await setup(t, { solo: true }, { ...details, games: async () => assert.fail('лишний запрос') });
  const a = client('anna', answerWith(0));
  a.send({ type: 'settings', source: 'world', rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(end.history.length, 5);
  assert.ok(end.history.every((h) => h.id < 0 && h.url));
});

test('посредник: игры из IGDB', async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init]);
    if (url.includes('oauth2')) return Response.json({ access_token: 'TOKEN', expires_in: 5000000 });
    return Response.json([{ id: 7, name: 'Bloodborne', url: 'https://www.igdb.com/games/bloodborne', cover: { image_id: 'c' }, screenshots: [{ image_id: 's' }], genres: [12] }, { id: 8, name: 'x' }]);
  };
  const env = { TWITCH_ID: 'i', TWITCH_SECRET: 'SECRET', ORIGINS: 'https://a.example' };
  const get = (page) => worker.fetch(new Request(`https://w.example/world?page=${page}`, { headers: { Origin: 'https://a.example' } }), env);
  const list = await (await get(0)).json();
  assert.deepEqual(list.map((g) => [g.id, g.tags]), [[-7, [1012]]]);
  await get(1);
  assert.equal(calls.filter(([u]) => u.includes('oauth2')).length, 1);
  assert.match(calls.at(-1)[1].body, /offset 500/);
  assert.equal((await get(99)).status, 400);
});

test('«Кто наиграл больше» требует трёх игроков с играми', async (t) => {
  const { client } = await setup(t);
  const a = client('anna');
  client('boris');
  a.send({ type: 'library', games: library(1, 40) });
  a.send({ type: 'settings', mode: 'hours' });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'needOwners');
});

test('Steam не отвечает: игра возвращается в комнату', async (t) => {
  const { client } = await setup(t, {}, { hits: async () => { throw new Error('x'); }, games: async () => { throw new Error('x'); } });
  const a = client('anna');
  a.send({ type: 'library', games: library(1, 40) });
  a.send({ type: 'start' });
  const m = await a.until((s) => s.notice);
  assert.equal(m.notice.key, 'noPictures');
  assert.equal(m.phase, 'lobby');
});

test('серия умножает очки до ×2, ошибка обнуляет серию', async (t) => {
  const { client, room } = await setup(t, { solo: true });
  const a = client('anna', (m, c) => m.phase === 'play' && m.round.mine === null && c.send({ type: 'answer', n: m.n, text: m.n === 5 ? `Tetris ${m.round.misses.length}` : room.round.answer.title }));
  a.send({ type: 'settings', source: 'hits', rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  const seen = [1, 2, 3, 4, 5].map((n) => a.all.find((m) => m.phase === 'reveal' && m.n === n).players[0]);
  assert.deepEqual(seen.map((p) => p.multiplier), [1, 1.3, 1.6, 2, 1]);
  assert.equal(end.players[0].score, seen.reduce((s, p) => s + p.gained, 0));
  assert.equal(end.players[0].stats.best, 4);
});

/** Дуэль, где known[i](n) говорит, угадает ли игрок i в раунде n. */
const duel = async (t, known, settings = {}) => {
  const { client, room } = await setup(t);
  const all = known.map((right, i) => client(`p${i}`, (m, c) => m.phase === 'play' && m.round.mine === null && c.send({ type: 'answer', n: m.n, text: right(m.n) ? room.round.answer.title : `Tetris ${m.round.misses.length}` })));
  all[0].send({ type: 'settings', duel: true, source: 'hits', rounds: 5, ...settings });
  all[0].send({ type: 'start' });
  const end = await all[0].until((m) => m.phase === 'final');
  const history = all[0].all.filter((m) => m.phase === 'reveal').map((m) => m.players.map((p) => p.hearts).join(''));
  return { end, history, places: end.players.map((p) => p.place), all };
};

test('дуэль: кто не угадал, теряет сердечко, без сердечек выбывает, побеждает последний', async (t) => {
  // первый всегда прав, второй промахивается со второго раунда, третий всегда
  const { end, history, places } = await duel(t, [() => true, (n) => n < 2, () => false]);
  assert.deepEqual(history, ['332', '321', '310', '300']);
  assert.deepEqual(places, [1, 2, 3]); // выбывший позже стоит выше
  assert.deepEqual(end.players.map((p) => p.stats.total), [4, 4, 3]); // раунд не ждёт выбывших и не считает их
});

test('дуэль: последние сердечки не сгорают у всех сразу', async (t) => {
  const { history, places } = await duel(t, [(n) => n === 5, () => false]);
  assert.deepEqual(history, ['22', '11', '11', '11', '10']);
  assert.deepEqual(places, [1, 2]);
});

test('дуэль кончается, даже если все угадывают', async (t) => {
  const { end } = await duel(t, [() => true, () => true], { hearts: 7 });
  assert.equal(end.n, 35);
  assert.equal(end.players[1].hearts, 7);
  assert.equal((await duel(t, [() => true, () => true], { hearts: 3 })).end.n, 30);
  assert.equal((await duel(t, [() => true, () => true], { hearts: 10 })).end.n, 50);
});

test('бесконечная игра: три сердечка, пул идёт по кругу, на нуле итоги', async (t) => {
  const { client, room } = await setup(t, { solo: true });
  const a = client('anna', (m, c) => m.phase === 'play' && !m.round.done && c.send({ type: 'answer', n: m.n, ...(m.n > 60 ? { skip: true } : { text: room.round.answer.title }) }));
  a.send({ type: 'settings', pace: 'endless', source: 'hits', rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(end.n, 63);
  assert.equal(end.notice, null);
  assert.equal(end.players[0].hearts, 0);
  assert.equal(end.players[0].stats.right, 60);
  const titles = end.history.map((g) => g.title);
  assert.ok(titles.every((title, i) => title !== titles[i + 1]), 'подряд одна и та же игра');
  const { client: crowd } = await setup(t);
  const b = crowd('boris');
  b.send({ type: 'settings', pace: 'endless' });
  assert.equal((await b.until((m) => m.settings)).settings.endless, false);
});

for (const mode of SOLO_MODES) test(`без таймера: ${mode}`, async (t) => {
  const { client, room } = await setup(t, { solo: true, revealMs: 5 });
  const a = client('anna');
  a.send({ type: 'settings', pace: 'calm', source: 'hits', mode });
  a.send({ type: 'start' });
  const first = await a.until((m) => m.phase === 'play');
  assert.equal(first.round.triesLeft, 4);
  assert.equal(first.round.clues?.length, mode === 'clues' ? 4 : undefined);
  assert.equal(new Set(first.round.tiles).size, 12);
  const wrong = a.names.filter((name) => name !== room.round.answer.title);
  a.send({ type: 'answer', n: 1, text: wrong[0] });
  a.send({ type: 'answer', n: 1, text: wrong[0] }); // повтор попытку не тратит
  a.send({ type: 'answer', n: 1, skip: true }); // подсказка тратит
  assert.equal((await a.until((m) => m.round?.misses.length === 2)).round.triesLeft, 2);
  a.send({ type: 'answer', n: 1, text: room.round.answer.title });
  const won = await a.until((m) => m.phase === 'reveal');
  assert.equal(won.players[0].score, 50);
  assert.equal(won.players[0].hearts, 3);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(room.phase, 'reveal'); // дальше только по кнопке
  for (let n = 2; n <= 4; n++) {
    a.send({ type: 'next', n: n - 1 });
    await a.until((m) => m.phase === 'play' && m.n === n);
    for (let i = 0; i < 4; i++) a.send({ type: 'answer', n, skip: true });
    assert.equal((await a.until((m) => m.phase === 'reveal' && m.n === n)).players[0].hearts, 4 - n);
  }
  a.send({ type: 'next', n: 4 });
  assert.equal((await a.until((m) => m.phase === 'final')).history.length, 4);
});

test('дуэли нужен соперник, вошедший посреди неё смотрит', async (t) => {
  const { client, room } = await setup(t, { revealMs: 2000 });
  const a = client('anna');
  a.send({ type: 'settings', duel: true, source: 'hits' });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'needRival');
  client('boris');
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  const v = client('vera');
  await v.until((m) => m.phase === 'play');
  v.send({ type: 'answer', n: 1, text: room.round.answer.title });
  assert.equal(room.round.answers.size, 0);
  assert.equal(v.last.players[2].hearts, null);
  const alone = (await setup(t, { solo: true })).client('anna');
  alone.send({ type: 'settings', duel: true });
  assert.equal((await alone.until((m) => m.settings)).settings.duel, false);
});

test('три попытки: повтор не считается, верная спасает раунд, чужие промахи не видны', async (t) => {
  const { client, room } = await setup(t, { revealMs: 2000 });
  const a = client('anna');
  const b = client('boris');
  a.send({ type: 'settings', source: 'hits' });
  a.send({ type: 'start' });
  await b.until((m) => m.phase === 'play');
  const say = (c, text) => c.send({ type: 'answer', n: 1, text });
  say(a, 'Tetris');
  say(a, 'TETRIS');
  let m = await a.until((s) => s.round.misses.length === 1);
  assert.equal(m.round.triesLeft, 2);
  assert.equal(m.round.mine, null);
  say(a, 'Pong');
  say(a, room.round.answer.title);
  assert.ok(b.last.players.every((p) => !p.said.length));
  for (const text of ['A1', 'A2', 'A3', room.round.answer.title]) say(b, text);
  m = await b.until((s) => s.phase === 'reveal');
  assert.deepEqual(m.players.map((p) => [p.stats.marks[0], p.said.length]), [['right', 3], ['wrong', 3]]);
});

test('«Не знаю» заканчивает раунд, подсказка про серию приходит с промахом', async (t) => {
  const source = { ...details, series: async (ids) => new Map(ids.map((id) => [id, { titles: ['Tetris'], games: ['Tetris 99'] }])) };
  const { client } = await setup(t, { solo: true, revealMs: 2000 }, source);
  const a = client('anna');
  a.send({ type: 'settings', source: 'hits' });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  a.send({ type: 'answer', n: 1, text: 'Tetris 99' });
  a.send({ type: 'answer', n: 1, text: 'Pong' });
  assert.deepEqual((await a.until((m) => m.round.misses.length === 2)).round.misses.map((m) => m.series), [true, false]);
  a.send({ type: 'answer', n: 1, skip: true });
  assert.equal((await a.until((m) => m.phase === 'reveal')).players[0].stats.marks[0], 'wrong');
  a.send({ type: 'next', n: 1 });
  await a.until((m) => m.phase === 'play' && m.n === 2);
  a.send({ type: 'answer', n: 2, skip: true });
  assert.equal((await a.until((m) => m.phase === 'reveal' && m.n === 2)).players[0].stats.marks[1], 'none');
});

test('серия: точная, неизвестная и сомнительная', () => {
  const portal = { titles: ['Portal'], games: ['Portal', 'Portal 2', 'Portal: Still Alive'] };
  assert.equal(sameSeries('Portal 2', portal), true);
  assert.equal(sameSeries('Half-Life', portal), false);
  assert.equal(sameSeries('Portal Knights', portal), null);
  assert.equal(sameSeries('Portal', undefined), null);
  assert.equal(sameSeries('BioShock (2007)', { titles: ['Bioshock'], games: ['BioShock Infinite'] }), true);
  const gta = { titles: ['Grand Theft Auto'], games: ['Grand Theft Auto IV', 'Grand Theft Auto V'] };
  assert.equal(sameSeries('gta 4', gta, false), true);
  assert.equal(sameSeries('gta 4', gta), false);
});

test('посредник: серии игр Steam и IGDB', async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const series = [{ name: 'Portal', games: [{ name: 'Portal' }, { name: 'Portal 2' }] }];
  globalThis.fetch = async (url) => Response.json(url.includes('oauth2') ? { access_token: 'T', expires_in: 5000000 } : url.includes('external_games') ? [{ uid: '620', game: { collections: series } }, { uid: '7', game: {} }] : [{ id: 5, version_parent: { collections: series } }]);
  const get = (ids) => worker.fetch(new Request(`https://w.example/series?ids=${ids}`, { headers: { Origin: 'https://a.example' } }), { TWITCH_ID: 'i', TWITCH_SECRET: 's', ORIGINS: 'https://a.example' });
  assert.deepEqual(await (await get('620,7,-5')).json(), [[620, ['Portal'], ['Portal', 'Portal 2']], [-5, ['Portal'], ['Portal', 'Portal 2']]]);
  assert.equal((await get('x%3By')).status, 400);
});

test('время вышло после промаха: это промах, а не молчание', async (t) => {
  const { client, room } = await setup(t, { solo: true });
  const a = client('anna');
  a.send({ type: 'settings', source: 'hits' });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  a.send({ type: 'answer', n: 1, text: 'Tetris' });
  room.reveal();
  const m = await a.until((s) => s.phase === 'reveal');
  assert.equal(m.players[0].stats.marks[0], 'wrong');
  assert.equal(m.round.mine, 'Tetris');
});

test('вошедший посреди игры получает подсказки', async (t) => {
  const { client } = await setup(t, { revealMs: 2000 });
  const a = client('anna');
  a.send({ type: 'settings', source: 'hits' });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  const b = client('boris');
  await b.until((m) => m.phase === 'play');
  assert.deepEqual(b.names, a.names);
  assert.equal(a.names.length, hits.length);
});

const NAMES = ['Counter-Strike 2', 'Dota 2', 'Fallout 4', 'Fallout: New Vegas', 'Grand Theft Auto IV', 'Grand Theft Auto V', 'Half-Life', 'Half-Life 2', 'Portal', 'Portal 2', 'Pokémon Red', "Assassin's Creed II", 'The Elder Scrolls V: Skyrim', 'The Witcher 3: Wild Hunt', 'The Witcher 2: Assassins of Kings', 'Vampire Survivors'];
test('подсказки: начало, слова, сокращения, раскладка, опечатки', () => {
  const index = makeIndex(NAMES);
  const first = (text) => suggest(index, text)[0];
  for (const [text, name] of [['port', 'Portal'], ['portal 2', 'Portal 2'], ['gta 5', 'Grand Theft Auto V'], ['gta v', 'Grand Theft Auto V'], ['skyr', 'The Elder Scrolls V: Skyrim'], ['wild', 'The Witcher 3: Wild Hunt'], ['the wit', 'The Witcher 3: Wild Hunt'],
    ['v', undefined], ['va', 'Vampire Survivors'], ['halflife2', 'Half-Life 2'], ['зщкефд', 'Portal'], ['assasins', "Assassin's Creed II"], ['pokemon', 'Pokémon Red'], ['cs', 'Counter-Strike 2'], ['zzzz', undefined], ['', undefined]]) assert.equal(first(text), name, text);
  assert.ok(suggest(index, 'a').length <= 6);
});

test('проверка ответа: из подсказок точно, в харде с опечатками, но не соседняя часть', () => {
  const hard = (text, name) => isRight(text, name, { strict: false, names: NAMES });
  assert.ok(isRight('Half-Life 2', 'Half-Life 2'));
  assert.ok(!isRight('half lfe 2', 'Half-Life 2'));
  for (const [text, name] of [['half lfe 2', 'Half-Life 2'], ['witcher 3', 'The Witcher 3: Wild Hunt'], ['skyrim', 'The Elder Scrolls V: Skyrim'], ['gta 5', 'Grand Theft Auto V'], ['assasins creed 2', "Assassin's Creed II"], ['new vegas', 'Fallout: New Vegas'], ['зщкефд 2', 'Portal 2']]) assert.ok(hard(text, name), text);
  for (const [text, name] of [['portal', 'Portal 2'], ['portal 2', 'Portal'], ['witcher', 'The Witcher 3: Wild Hunt'], ['witcher 2', 'The Witcher 3: Wild Hunt'], ['fallout', 'Fallout: New Vegas'], ['gta 4', 'Grand Theft Auto V'], ['gta', 'Grand Theft Auto V'], ['dota', 'Dota 2'], ['', 'Portal'], ['!!', 'Portal']]) assert.ok(!hard(text, name), `${text} ≠ ${name}`);
});

test('переиздания считаются одной игрой', () => {
  assert.equal(plainName('The Elder Scrolls V: Skyrim Special Edition'), plainName('The Elder Scrolls V: Skyrim'));
  assert.equal(plainName('DARK SOULS™: REMASTERED'), plainName('Dark Souls'));
  assert.notEqual(plainName('Portal'), plainName('Portal 2'));
  assert.equal(plainName('The'), 'the');
});

test('чужие данные очищаются', () => {
  assert.equal(sanitizeGames([[1, 'A', 5], [2, '', 5], ['3', 'C', 1], null, [4, 'D', NaN], [-1, 'E', 1]]).size, 2);
  assert.equal(sanitizeGames('x').size, 0);
  assert.equal(sanitizeAvatar(3), 3);
  assert.equal(sanitizeAvatar(99), null);
  assert.equal(sanitizeAvatar('https://evil.example/a.png'), null);
  assert.equal(sanitizeAvatar('https://avatars.steamstatic.com.evil.example/a.png'), null);
  assert.ok(sanitizeAvatar('https://avatars.steamstatic.com/abc_medium.jpg'));
});

test('комната вмещает 8 игроков, ведущий сменяется', async (t) => {
  const { client } = await setup(t);
  const all = Array.from({ length: 9 }, (_, i) => client(`p${i}`));
  assert.equal(all[8].joined, null);
  all[0].leave();
  assert.equal((await all[1].until((m) => m.players.length === 7 && m.isHost)).isHost, true);
});

test('обрыв связи: игрока недолго ждут, он возвращается со своими очками', async (t) => {
  const { client, room } = await setup(t, { holdMs: 150, revealMs: 60_000 });
  const a = client('anna');
  const b = client('boris');
  a.send({ type: 'settings', source: 'hits', rounds: 5 });
  a.send({ type: 'start' });
  await b.until((m) => m.phase === 'play');
  const title = room.round.answer.title;
  b.send({ type: 'answer', n: 1, text: title });
  a.send({ type: 'answer', n: 1, text: title });
  const { score } = (await b.until((m) => m.phase === 'reveal')).players[1];
  assert.ok(score > 0);
  room.nextRound();
  await b.until((m) => m.phase === 'play' && m.n === 2);
  room.leave('boris', room.players.get('boris').send, { dropped: true });
  a.send({ type: 'answer', n: 2, skip: true });
  assert.equal(room.phase, 'play'); // ждёт Бориса
  const again = client('boris');
  assert.equal((await again.until((m) => m.phase === 'play')).players[1].score, score);
  room.leave('boris', room.players.get('boris').send, { dropped: true });
  await a.until((m) => m.phase === 'reveal'); // не дождался
});

test('страница ведущего обновилась: раунд продолжается с теми же очками, ответами и временем', async (t) => {
  const { client, room } = await setup(t, { revealMs: 60_000 });
  const ids = ['anna', 'boris', 'vera'];
  const [a, b] = ids.map((id) => client(id));
  a.send({ type: 'settings', source: 'hits', duel: true, seconds: 15 });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  b.send({ type: 'answer', n: 1, text: room.round.answer.title });
  a.send({ type: 'answer', n: 1, text: 'Hit 59x' === room.round.answer.title ? 'Hit 58x' : 'Hit 59x' });
  room.startedAt -= 5000;
  const snap = JSON.parse(JSON.stringify(room.snapshot()));
  room.close();

  const next = Room.restore(snap, details, { revealMs: 60_000 });
  t.after(() => next.close());
  const seen = {};
  for (const id of ids) next.join({ id, name: id, send: (m) => m.type === 'state' && (seen[id] = m) });
  assert.equal(seen.boris.code, 'TESTS');
  assert.equal(seen.anna.isHost, true);
  assert.equal(seen.boris.phase, 'loading');
  for (const id of ids) next.handle(id, { type: 'ready', n: 1 });
  assert.equal(seen.boris.phase, 'play');
  assert.equal(seen.boris.round.done, true);
  assert.equal(seen.anna.round.triesLeft, 2);
  assert.ok(seen.anna.round.leftMs <= 10_000 && seen.anna.round.leftMs > 9000);
  for (const id of ['anna', 'vera']) next.handle(id, { type: 'answer', n: 1, skip: true });
  assert.equal(seen.vera.phase, 'reveal');
  assert.deepEqual(seen.vera.players.map((p) => p.hearts), [2, 3, 2]);
  assert.ok(seen.vera.players[1].score > 0);
  await next.nextRound();
  assert.equal(seen.vera.n, 2);
});

test('дуэль: пропавшему прощаются три раунда за игру', async (t) => {
  const { client, room } = await setup(t, { holdMs: 0, revealMs: 5 });
  const a = client('anna', (m, c) => m.phase === 'play' && !m.round.done && c.send({ type: 'answer', n: m.n, text: room.round.answer.title }));
  client('boris');
  a.send({ type: 'settings', source: 'hits', duel: true });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'loading');
  room.leave('boris', room.players.get('boris').send, { dropped: true });
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(end.n, 6); // три прощённых раунда и три сердечка
});

test('вход через Steam', () => {
  const url = new URL(loginUrl('https://shathardcore.github.io/gamezus/'));
  assert.equal(url.searchParams.get('openid.realm'), 'https://shathardcore.github.io');
  const q = (id) => new URLSearchParams({ 'openid.claimed_id': id });
  assert.equal(loggedInId(q('https://steamcommunity.com/openid/id/76561197960287930')), '76561197960287930');
  assert.equal(loggedInId(q('https://evil.example/openid/id/76561197960287930')), null);
  assert.equal(loggedInId(q('')), null);
});

const item = (over = {}) => ({ success: 1, type: 0, appid: 620, name: 'Portal 2', tagids: [1], assets: { asset_url_format: 'steam/apps/620/${FILENAME}?t=1', header: 'header.jpg' }, screenshots: { all_ages_screenshots: [{ filename: 'steam/apps/620/a.jpg' }] }, ...over });
test('описания: программы, взрослые игры и игры без кадров пропускаются', () => {
  const list = toDetails({ response: { store_items: [item(), item({ type: 6 }), item({ content_descriptorids: [3] }), item({ screenshots: {} }), item({ success: 2 })] } });
  assert.equal(list.length, 1);
  assert.equal(list[0].cover, 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/header.jpg?t=1');
});

test('посредник: чужие сайты, ключ и закрытые профили', async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const asked = [];
  let owned = { game_count: 1, games: [{ appid: 620, name: 'Portal 2', playtime_forever: 60 }] };
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const answer = url.includes('ResolveVanityURL') ? { success: 1, steamid: '76561197960287930' } : url.includes('PlayerSummaries') ? { players: [{ personaname: 'Gabe', avatarmedium: 'a' }] } : url.includes('GetItems') ? { store_items: [item()] } : owned;
    return Response.json({ response: answer });
  };
  const env = { STEAM_KEY: 'SECRET', ORIGINS: 'https://a.example, https://b.example' };
  const get = (path, origin = 'https://b.example') => worker.fetch(new Request(`https://w.example${path}`, { headers: origin ? { Origin: origin } : {} }), env);
  assert.equal((await get('/library?user=gabe', 'https://evil.example')).status, 403);
  assert.equal(asked.length, 0);
  for (const user of ['gabe', 'https://steamcommunity.com/id/gabe/', 'steamcommunity.com/profiles/76561197960287930', '76561197960287930']) {
    const reply = await get(`/library?user=${encodeURIComponent(user)}`);
    assert.equal(reply.headers.get('Access-Control-Allow-Origin'), 'https://b.example');
    const text = await reply.text();
    assert.ok(!text.includes('SECRET'));
    assert.deepEqual(JSON.parse(text).games, [[620, 'Portal 2', 60]]);
  }
  assert.equal((await (await get('/library?user=../../x')).json()).error, 'noProfile');
  owned = {};
  assert.equal((await (await get('/library?user=gabe')).json()).error, 'private');
  owned = { game_count: 0 };
  assert.equal((await (await get('/library?user=gabe')).json()).error, 'noGames');
  assert.equal((await (await get('/games?ids=620,x')).json())[0].name, 'Portal 2');
  assert.equal((await get('/games?ids=')).status, 400);
});

test('тексты есть на трёх языках с одинаковыми метками', () => {
  const marks = (s) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
  for (const [key, list] of Object.entries(texts)) {
    assert.equal(list.length, Object.keys(LANGS).length, key);
    for (const s of list) assert.equal(marks(s), marks(list[0]), key);
    if (list[0].includes('|')) assert.deepEqual(list.map((s) => s.split('|').length), [3, 3, 2], key);
  }
  setLang('ru');
  assert.equal(tr('games', { n: 2 }), '2 игры');
});

test('посредник: сыгранное из семейной библиотеки считается, неигранное нет', async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const game = (appid, playtime_forever, extra) => ({ appid, name: `G${appid}`, playtime_forever, ...extra });
  let recent = { games: [game(1, 60), game(4, 30), { appid: 5, playtime_forever: 9 }] };
  globalThis.fetch = async (url) => {
    if (url.includes('GetRecentlyPlayed') && !recent) return new Response('', { status: 500 });
    return Response.json({ response: url.includes('PlayerSummaries') ? { players: [{ personaname: 'G', avatarmedium: 'a' }] } : url.includes('GetRecentlyPlayed') ? recent : { game_count: 3, games: [game(1, 60), game(2, 90, { family_shared: true }), game(3, 0, { family_shared: true })] } });
  };
  const get = async () => (await (await worker.fetch(new Request('https://w.example/library?user=76561197960287930', { headers: { Origin: 'https://a.example' } }), { STEAM_KEY: 'S', ORIGINS: 'https://a.example' })).json()).games;
  assert.deepEqual(await get(), [[2, 'G2', 90, 1], [1, 'G1', 60], [4, 'G4', 30, 1]]);
  recent = null; // без недавних игр библиотека всё равно приходит
  assert.deepEqual(await get(), [[2, 'G2', 90, 1], [1, 'G1', 60]]);
});

test('«У кого больше ачивок»: закрытый профиль не сравниваем, номер профиля другим не виден', async (t) => {
  const { client } = await setup(t);
  const [a, b, c] = ['anna', 'boris', 'vera'].map((id) => client(id));
  a.send({ type: 'library', games: library(1, 40), steam: '76561198000000001' });
  b.send({ type: 'library', games: library(1, 40), steam: '76561198000000002' });
  c.send({ type: 'library', games: library(1, 40), steam: 'https://evil.example' });
  a.send({ type: 'settings', mode: 'trophies' });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'needAwards');
  assert.ok(!JSON.stringify(b.all).includes('7656119'));
});

test('ачивка не выдаёт название', () => {
  assert.ok(givesAway('Welcome to Portal', 'Portal 2'));
  assert.ok(givesAway('Defeat the Witcher', 'The Witcher 3: Wild Hunt'));
  assert.ok(!givesAway('Выжить в игре', 'Portal 2'));
  assert.ok(!givesAway('Win a game online', 'Game of Life Online'));
});

test('посредник: ачивки игры и сколько открыл игрок', async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const award = (name, extra) => ({ internal_name: name, localized_name: name, localized_desc: 'd', icon: `${name}.jpg`, player_percent_unlocked: '5.0', ...extra });
  globalThis.fetch = async (url) => Response.json({ response: url.includes('GetTop') ? { games: [{ appid: 620, total_achievements: 3, achievements: [{}, {}] }, { appid: 7 }] } : { achievements: [award('A', url.includes('ukrainian') ? { localized_name: 'У' } : {}), award('B', { hidden: true }), award('C', { localized_desc: '' })] } });
  const get = async (path) => (await worker.fetch(new Request(`https://w.example${path}`, { headers: { Origin: 'https://a.example' } }), { STEAM_KEY: 'S', ORIGINS: 'https://a.example' })).json();
  assert.deepEqual(await get('/awards?ids=620'), [[620, [['https://shared.akamai.steamstatic.com/community_assets/images/apps/620/A.jpg', [['A', 'd'], ['У', 'd'], ['A', 'd']]]]]]);
  assert.deepEqual(await get('/progress?user=76561198000000001&ids=620,7'), [[620, 2, 3]]);
  assert.equal((await get('/progress?user=gabe&ids=620')).error, 'badRequest');
});

/** Рекорды или профили поверх настоящей SQLite, запросы идут через посредника. */
function recordsApi(Store = Records, name = 'records', db = new DatabaseSync(':memory:')) {
  const exec = (query, ...values) => {
    if (/^(CREATE|ALTER)/.test(query)) return db.exec(query);
    const rows = db.prepare(query).all(...values);
    return { toArray: () => rows };
  };
  const object = new Store({ storage: { sql: { exec } } });
  const env = { ORIGINS: 'https://a.example', [name.toUpperCase()]: { idFromName: String, get: () => object } };
  return async (path, body, { origin = 'https://a.example', method = 'POST', ip = '1.1.1.1' } = {}) => {
    const response = await worker.fetch(new Request(`https://w.example/${name}/${path}`, { method, headers: { Origin: origin, 'CF-Connecting-IP': ip }, ...(method === 'POST' && { body: JSON.stringify(body) }) }), env);
    return { status: response.status, ...(response.status !== 204 && await response.json()) };
  };
}
const keyOf = (c) => c.repeat(32);

test('таблица рекордов: место, лучший результат, удаление', async () => {
  const ask = recordsApi();
  const game = 'gamezus';
  const board = 'shot:hits::5:30';
  const save = (key, name, score, more = {}) => ask('save', { game, key, name, avatar: 3, records: [{ board, score, rounds: 5 }], ...more });
  assert.equal((await save(keyOf('a'), 'Аня', 300)).status, 200);
  await save(keyOf('b'), '  Бо\u202e\nрис  ', 500);
  await save(keyOf('a'), 'Анна', 200); // хуже прежнего: имя меняется, очки нет
  await save(keyOf('c'), 'Вера', 300, { avatar: 'https://evil.example/x.png' });
  const top = await ask('top', { game, board, key: keyOf('a') });
  assert.deepEqual(top.rows, [
    { place: 1, name: 'Борис', avatar: 3, score: 500, me: false },
    { place: 2, name: 'Анна', avatar: 3, score: 300, me: true },
    { place: 3, name: 'Вера', avatar: null, score: 300, me: false }].map((r) => ({ ...r, photo: null, board })));
  assert.deepEqual([top.me.place, top.total, top.boards], [2, 3, [[board, 3]]]);
  assert.ok(!JSON.stringify(top).includes('aaaa')); // секрет игрока наружу не выходит
  assert.deepEqual((await ask('top', { game: 'guezus', board: 'liked:5:20' })).rows, []);
  assert.equal((await ask('forget', { game, key: keyOf('a') })).ok, true);
  assert.equal((await ask('top', { game, board, key: keyOf('a') })).me, null);
});

test('таблица рекордов: невозможное не принимает', async () => {
  const ask = recordsApi();
  assert.deepEqual([1, 4, 5, 10, 20].map(maxScore), [100, 590, 790, 1790, 3790]);
  let visitor = 0;
  const count = async (game, records) => {
    const key = keyOf('d');
    const from = { ip: `3.3.3.${++visitor}` }; // у каждой проверки свой адрес, чтобы не упереться в ограничение частоты
    await ask('forget', { game, key }, from);
    await ask('save', { game, key, name: 'Я', avatar: 0, records }, from);
    const board = records.find((r) => r)?.board;
    return (await ask('top', { game, board }, from)).total ?? 0;
  };
  assert.equal(await count('gamezus', [{ board: 'clues:ours:hard:5:15', score: 790 }]), 1);
  assert.equal(await count('gamezus', [{ board: 'clues:ours:hard:5:15', score: 791, rounds: 20 }]), 0);
  assert.equal(await count('gamezus', [{ board: 'zoom:world::calm:mix', score: 591, rounds: 4 }]), 0);
  assert.equal(await count('gamezus', [{ board: 'zoom:world::calm:mix', score: 590, rounds: 4 }]), 1);
  assert.equal(await count('gamezus', [{ board: 'clues:hits::calm:', score: 5000 }]), 1); // старый рекорд без числа раундов
  assert.equal(await count('gamezus', [{ board: 'hours:ours::5:15', score: 10 }]), 0);
  assert.equal(await count('gamezus', [null, { board: 'shot:hits::endless:15', score: 1.5 }]), 0);
  assert.equal(await count('guezus', [{ board: 'liked-hard:endless:20', score: 100, rounds: 3 }]), 1);
  assert.equal(await count('guezus', [{ board: 'typed-hard:5:20', score: 100 }]), 0);
  assert.equal(await count('guezus', [{ board: 'artists-hard:10:30', score: 1790 }]), 1);
  assert.equal(await count('guezus', [{ board: 'artists:10:30', score: 1791 }]), 0);
  for (const mode of ['backwards', 'backwards-hard', 'cover', 'cover-hard', 'popular']) assert.equal(await count('guezus', [{ board: `${mode}:5:10`, score: 790 }]), 1);
  assert.equal(await count('guezus', [{ board: 'popular-hard:5:10', score: 100 }]), 0);
  for (const mode of ['liked', 'similar', 'artists', 'notes', 'backwards', 'cover']) {
    assert.equal(await count('guezus', [{ board: `${mode}-typed:5:20`, score: 948 }]), 1);
    assert.equal(await count('guezus', [{ board: `${mode}-typed:5:20`, score: 949 }]), 0);
  }
  assert.equal(await count('guezus', [{ board: 'liked-typed:endless:10', score: 468, rounds: 3 }]), 1);
  assert.equal(await count('guezus', [{ board: 'liked-typed:endless:10', score: 469, rounds: 3 }]), 0);
  assert.equal(await count('guezus', [{ board: 'liked:5:20', score: 791 }]), 0); // без «По памяти» предел прежний
  assert.equal(await count('guezus', [{ board: 'typed:5:20', score: 791 }]), 0);
  assert.equal(await count('guezus', [{ board: 'voice:5:20', score: 790 }]), 1);
  assert.equal(await count('guezus', [{ board: 'voice:5:20', score: 791 }]), 0);
  for (const mode of ['voice-typed', 'voice-hard', 'popular-typed', 'typed-typed', 'liked-hard-typed']) assert.equal(await count('guezus', [{ board: `${mode}:5:20`, score: 100 }]), 0);
  assert.equal(await count('guezus', [{ board: 'higher:endless:20', score: 590, rounds: 4 }]), 1);
  assert.equal(await count('guezus', [{ board: 'higher:endless:20', score: 591, rounds: 4 }]), 0);
  for (const board of ['higher:5:20', 'higher-hard:endless:20']) assert.equal(await count('guezus', [{ board, score: 100 }]), 0);
  assert.equal((await ask('save', { game: 'gamezus', key: 'x', name: 'Я', records: [] })).status, 400);
  assert.equal((await ask('top', { game: 'constructor', board: 'x' })).status, 400);
  assert.equal((await ask('top', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await ask('top', null, { method: 'OPTIONS' })).status, 204);
  assert.equal((await ask('top', { x: 'я'.repeat(9000) })).status, 413);
  let last;
  for (let i = 0; i < 61; i++) last = await ask('top', { game: 'gamezus', board: 'shot:hits::5:30' }, { ip: '2.2.2.2' });
  assert.equal(last.status, 429);
});

test('таблица рекордов: доски сливаются, фото только с адресов Spotify', async () => {
  const ask = recordsApi();
  const game = 'guezus';
  const photo = `https://i.scdn.co/image/${'ab'.repeat(20)}`;
  const save = (key, records, extra) => ask('save', { game, key, name: key[0], avatar: 1, records, ...extra });
  await save(keyOf('a'), [{ board: 'liked:5:20', score: 700 }, { board: 'liked-hard:20:10', score: 900 }], { photo });
  await save(keyOf('b'), [{ board: 'liked:5:20', score: 750 }], { photo: 'https://evil.example/image/abababababababababababab' });
  const boards = ['liked:5:20', 'liked-hard:20:10', 'liked:10:20'];
  const { rows, me, total } = await ask('top', { game, boards, key: keyOf('b') });
  assert.deepEqual(rows.map((r) => [r.name, r.score, r.board, r.photo]), [['a', 900, 'liked-hard:20:10', photo], ['b', 750, 'liked:5:20', null]]);
  assert.deepEqual([me.place, me.board, total], [2, 'liked:5:20', 2]);
  await save(keyOf('a'), []); // без photo прежнее фото стирается, рекорды остаются
  assert.deepEqual((await ask('top', { game, boards })).rows.map((r) => [r.score, r.photo]), [[900, null], [750, null]]);
  for (const bad of [[], ['x'], 'liked:5:20', Array(101).fill('liked:5:20')]) assert.equal((await ask('top', { game, boards: bad })).status, 400);
});

test('таблица рекордов: в Guezus тринадцать котят, в Gamezus двенадцать монстриков', async () => {
  const ask = recordsApi();
  const shown = async (game, board, avatar) => {
    await ask('save', { game, key: keyOf('e'), name: 'Я', avatar, records: [{ board, score: 100 }] });
    return (await ask('top', { game, board })).rows[0].avatar;
  };
  assert.deepEqual([await shown('guezus', 'liked:5:20', 12), await shown('guezus', 'liked:5:20', 13)], [12, null]);
  assert.deepEqual([await shown('gamezus', 'shot:hits::5:30', 11), await shown('gamezus', 'shot:hits::5:30', 12)], [11, null]);
});

test('профили гостей: сохранить, открыть, забыть', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 23, 12) });
  const ask = recordsApi(Profiles, 'profiles');
  const code = 'ABCDEFGH23';
  assert.equal((await ask('load', { code })).status, 404);
  assert.deepEqual(await ask('save', { code, data: { songs: ['Кино'] } }), { status: 200, at: Date.now() });
  const first = Date.now();
  t.mock.timers.tick(1000);
  assert.deepEqual(await ask('load', { code }), { status: 200, data: { songs: ['Кино'] }, at: first });
  await ask('save', { code, data: { songs: [] } });
  assert.deepEqual(await ask('load', { code }), { status: 200, data: { songs: [] }, at: first + 1000 });
  assert.equal((await ask('load', { code: 'ABCDEFGH24' })).status, 404);
  for (let i = 0; i < 2; i++) assert.deepEqual(await ask('forget', { code }), { status: 200 });
  assert.equal((await ask('load', { code })).status, 404);
  for (const bad of [{ code: 'abcdefgh23', data: {} }, { code: 'ABCDEFGHI1', data: {} }, { code, data: [] }, { code, data: 'x' }, { code }]) assert.equal((await ask('save', bad)).status, 400);
  assert.equal((await ask('save', { code, data: {} }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await ask('save', null, { method: 'OPTIONS' })).status, 204);
});

test('профили гостей: пределы и срок хранения', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 23, 12) });
  const day = 86_400_000;
  const ask = recordsApi(Profiles, 'profiles');
  const codeOf = (i) => `ABCDEFGH${'23456789'[i >> 3]}${'23456789'[i % 8]}`;
  const wrap = JSON.stringify({ s: '' }).length;
  assert.equal((await ask('save', { code: codeOf(0), data: { s: 'я'.repeat((300 * 1024 - wrap) / 2) } })).status, 200);
  assert.equal((await ask('save', { code: codeOf(0), data: { s: 'я'.repeat((300 * 1024 - wrap) / 2 + 1) } })).status, 413);
  assert.equal((await ask('save', { code: codeOf(0), data: { s: 'я'.repeat(300 * 1024) } })).status, 413);
  for (let i = 1; i < 20; i++) assert.equal((await ask('save', { code: codeOf(i), data: {} })).status, 200);
  assert.equal((await ask('save', { code: codeOf(20), data: {} })).status, 429); // двадцать первый новый за сутки
  assert.equal((await ask('save', { code: codeOf(1), data: { a: 1 } })).status, 200); // прежние сохраняются
  assert.equal((await ask('save', { code: codeOf(21), data: {} }, { ip: '9.9.9.9' })).status, 200);
  t.mock.timers.tick(day);
  assert.equal((await ask('save', { code: codeOf(20), data: {} })).status, 200);
  let last;
  for (let i = 0; i < 31; i++) last = await ask('load', { code: codeOf(1) }, { ip: '2.2.2.2' });
  assert.equal(last.status, 429);
  t.mock.timers.tick(300 * day);
  assert.equal((await ask('load', { code: codeOf(2) })).status, 200); // открыли, значит нужен
  t.mock.timers.tick(200 * day);
  assert.equal((await ask('load', { code: codeOf(2) })).status, 200);
  assert.equal((await ask('load', { code: codeOf(3) })).status, 404);
});

test('профили гостей: ники не повторяются', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 23, 12) });
  assert.equal(plainNick('  Ёж \n Ё\u200Bж '), 'еж еж');
  assert.equal(plainNick('ＡＢＣ'), 'abc');
  assert.deepEqual([plainNick('  '), plainNick(5)], [null, null]);
  const ask = recordsApi(Profiles, 'profiles');
  const [a, b, c] = ['AAAAAAAAAA', 'BBBBBBBBBB', 'CCCCCCCCCC'];
  const save = async (code, name) => (await ask('save', { code, data: { name, songs: [name] } })).status;
  const isFree = async (name, code) => (await ask('name', { name, code })).free;
  assert.equal(await isFree('Ёжик'), true);
  assert.equal(await save(a, 'Ёжик'), 200);
  assert.deepEqual([await isFree(' ежик '), await isFree('ЕЖИК', b), await isFree('ежик', a), await isFree('Ежи')], [false, false, true, true]);
  assert.deepEqual(await ask('save', { code: b, data: { name: 'ежик' } }), { status: 409, error: 'nameTaken' });
  assert.equal((await ask('load', { code: b })).status, 404); // ничего не сохранилось
  assert.equal(await save(b, 'Кот'), 200);
  assert.equal(await save(b, 'ЁЖИК'), 409);
  assert.deepEqual((await ask('load', { code: b })).data, { name: 'Кот', songs: ['Кот'] }); // прежнее на месте
  assert.equal(await save(a, 'Лис'), 200); // прежний ник свободен
  assert.equal(await save(b, 'ежик'), 200);
  await ask('forget', { code: b });
  assert.equal(await isFree('Ежик'), true);
  assert.deepEqual([await save(b, ''), await save(c, '')], [200, 200]);
  t.mock.timers.tick(401 * 86_400_000);
  assert.equal(await isFree('Лис'), true); // срок вышел
  for (const bad of [{}, { name: 5 }, { name: 'x', code: 'bad' }]) assert.equal((await ask('name', bad)).status, 400);
  let last;
  for (let i = 0; i < 61; i++) last = await ask('name', { name: 'x' }, { ip: '4.4.4.4' });
  assert.equal(last.status, 429);
  assert.equal((await ask('load', { code: a }, { ip: '4.4.4.4' })).status, 404); // у остальных путей свой счёт
});

test('профили гостей: прежней базе добавляются ники', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE profiles (id TEXT PRIMARY KEY, data TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, used INTEGER NOT NULL)');
  const add = db.prepare('INSERT INTO profiles VALUES (?, ?, 1, ?, ?)');
  const now = Date.now();
  ['Ёж', 'еж', 'Кот', '', undefined].forEach((name, i) => add.run(`id${i}`, JSON.stringify({ name }), now - i, now));
  const ask = recordsApi(Profiles, 'profiles', db);
  assert.deepEqual(db.prepare('SELECT nick FROM profiles ORDER BY rowid').all().map((r) => r.nick), ['еж', null, 'кот', null, null]);
  assert.equal((await ask('name', { name: 'КОТ' })).free, false);
});

// ---------- «Захват» ----------

const FAST = { intro: 20, aim: 60, turn: 20, away: 5, pause: 2, fight: 5, eachFight: 0, gains: 5, cut: 5 };
/** Отвечает первой строкой подсказок, а знаток правильно: названия подставных игр совпадают с номером в адресе картинки. */
const fieldPlayer = (clever) => (m, c) => {
  if (m.phase === 'play' && !m.round.done && !m.round.misses.length) {
    const id = Number(m.round.image.match(/x\/(-?\d+)/)[1]);
    const title = hits.find((h) => h.id === id)?.name ?? `Game ${id}`;
    c.send(clever(m.n) ? { type: 'answer', n: m.n, text: title } : { type: 'answer', n: m.n, skip: true });
  }
  if (['aim', 'share'].includes(m.phase) && m.field.picking.length && !m.field.raids.some((r) => r.by === m.me)) c.send({ type: 'tap', key: m.field.picking[0] });
};

test('«Захват»: партия целиком, за ход по игре от каждого', async (t) => {
  const { client } = await setup(t, { fieldTimes: FAST, revealMs: 3 });
  const [a, b, c] = [client('anna', fieldPlayer((n) => n % 4)), client('boris', fieldPlayer((n) => n % 3)), client('clara', fieldPlayer((n) => n % 2))];
  a.send({ type: 'library', games: library(1, 60) });
  b.send({ type: 'library', games: library(101, 60) });
  c.send({ type: 'library', games: [] }); // без Steam: за неё игры из готового списка
  a.send({ type: 'settings', mode: FIELD, source: 'ours' });
  assert.equal((await a.until((m) => m.settings.mode === FIELD)).settings.seconds, 15);
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');

  const seen = [...new Map(a.all.filter((m) => m.phase === 'reveal').map((m) => [m.n, m])).values()];
  const regular = seen.filter((m) => !m.field.extra);
  assert.equal(regular.length % 3, 0);
  for (let i = 0; i < regular.length; i += 3) {
    const from = regular.slice(i, i + 3).map(({ round: { answer: { id } } }) => (id < 100 ? 'a' : id < 1000 ? 'b' : 'c')).sort();
    assert.deepEqual(from, ['a', 'b', 'c']);
  }
  assert.equal(new Set(seen.map((m) => m.round.answer.id)).size, seen.length, 'игры не повторяются');
  assert.ok(new Set(seen.map((m) => m.round.kind)).size > 2, 'вопросы разных видов');
  for (const m of seen.filter((x) => x.field.extra)) assert.ok(m.round.answer.id >= 1000, 'дополнительный вопрос никому не помогает');
  for (const m of a.all.filter((x) => x.phase === 'fight')) for (const f of m.field.fights) assert.equal(f.won, f.score[0] > f.score[1]);
  for (const m of a.all.filter((x) => x.phase === 'play')) {
    const mine = m.players.find((p) => p.id === m.me);
    assert.equal(mine.gained, null);
    assert.ok(m.field.sharing ? m.round.letters === '' : m.round.letters.length <= 2);
  }
  assert.ok(end.field.cells.every((cell) => cell.owner));
  assert.deepEqual(end.players.map((p) => p.place).sort(), [1, 2, 3]);
  for (const p of end.players) assert.equal(p.score > 0, end.field.lords[p.id] === undefined, 'у помощника 0, у остальных очки есть');
  a.send({ type: 'lobby' });
  a.send({ type: 'settings', mode: 'shot' });
  const lobby = await a.until((m) => m.phase === 'lobby' && m.settings.mode === 'shot');
  assert.equal(lobby.settings.seconds, 30);
  assert.equal(lobby.field, null);
});

test('«Захват» продолжается после перезагрузки ведущего', async (t) => {
  const { client, room } = await setup(t, { fieldTimes: FAST, revealMs: 3 });
  const snaps = {};
  const a = client('anna', (m, c) => {
    snaps[room.phase] ??= JSON.parse(JSON.stringify(room.snapshot()));
    fieldPlayer((n) => n % 4)(m, c);
  });
  client('boris', fieldPlayer((n) => n % 3));
  a.send({ type: 'settings', mode: FIELD, source: 'hits' });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'final');
  for (const phase of ['intro', 'share', 'aim', 'fight', 'play', 'reveal']) {
    const back = Room.restore(snaps[phase], details, { fieldTimes: FAST, revealMs: 3 });
    t.after(() => back.close());
    const end = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${phase}: ${back.phase} ${back.n}`)), 6000);
      for (const [id, wit] of [['anna', 4], ['boris', 3]]) {
        const me = { send: (m) => back.handle(id, m) };
        back.join({ id, name: id, send: (m) => m.type === 'state' && setImmediate(() => {
          if (m.phase === 'loading' && m.round) me.send({ type: 'ready', n: m.n });
          fieldPlayer((n) => n % wit)(m, me);
          if (m.phase === 'final') {
            clearTimeout(timer);
            resolve(m);
          }
        }) });
      }
    });
    assert.ok(end.field.cells.every((c) => c.owner), phase);
  }
});

test('«Захват» командами: раздача, смена команды, общее место', async (t) => {
  const { client } = await setup(t, { fieldTimes: FAST, revealMs: 3 });
  const [a, b, c, d] = ['anna', 'boris', 'clara', 'denis'].map((id, i) => client(id, fieldPlayer((n) => n % (i + 2))));
  a.send({ type: 'settings', mode: FIELD, source: 'hits', teams: 2 });
  assert.deepEqual((await a.until((m) => m.settings.teams === 2)).players.map((p) => p.team), [0, 1, 0, 1]);
  await b.until((m) => m.settings.teams === 2);
  b.send({ type: 'team', id: a.last.me }); // чужую команду меняет только ведущий
  b.send({ type: 'team', id: b.last.me });
  assert.deepEqual((await a.until((m) => m.players[1].team === 0)).players.map((p) => p.team), [0, 0, 0, 1]);
  a.send({ type: 'start' });
  await a.until((m) => m.notice?.key === 'unevenTeams');
  a.send({ type: 'team', id: a.last.players[2].id });
  await a.until((m) => m.players[2].team === 1);
  a.send({ type: 'start' });
  const { players: [p1, p2, p3, p4] } = await a.until((m) => m.phase === 'final');
  assert.deepEqual([p1.place, p3.place].sort(), [1, 3]);
  assert.ok(p1.place === p2.place && p3.place === p4.place && p1.score === p2.score);
  a.send({ type: 'lobby' });
  c.leave();
  d.leave();
  a.send({ type: 'settings', teams: 0 });
  b.leave();
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'needPlayers');
});

test('рекорды: в зачёт «На вылет» по 30 секунд, таблица у каждого режима, «Хард» умножает на 1,2', () => {
  assert.deepEqual(['shot:ours::endless:30', 'zoom:hits:hard:endless:30', 'clues:world::endless:30', 'zoom:hits::endless:45', 'shot:ours::10:30', 'shot:hits::calm:mix', 'hours:ours::endless:30', 'conquest:hits::endless:30'].map(tableOf),
    ['shot', 'zoom', 'clues', null, null, null, null, null]);
  assert.deepEqual(TABLES, ['shot', 'zoom', 'pixels', 'clues']);
  for (const id of TABLES) assert.deepEqual(boardsOf(id).map(tableOf), Array(6).fill(id));
  assert.deepEqual([withBonus('shot:hits:hard:endless:30', 501), withBonus('shot:hits::endless:30', 501), withBonus('shot:hits:hard:10:30', 501)], [601, 501, 501]);
});

test('рекорды: в Gamezus сервер считает «Хард» с множителем, в том числе для места', async () => {
  const ask = recordsApi();
  const boards = boardsOf('shot');
  const save = (key, records) => ask('save', { game: 'gamezus', key, name: key[0], avatar: 1, records });
  await save(keyOf('a'), [{ board: 'shot:hits::endless:30', score: 550, rounds: 9 }]);
  await save(keyOf('b'), [{ board: 'shot:hits:hard:endless:30', score: 501, rounds: 9 }, { board: 'shot:ours::endless:30', score: 560, rounds: 9 }]);
  const { rows, me } = await ask('top', { game: 'gamezus', key: keyOf('a'), boards });
  assert.deepEqual(rows.map((r) => [r.name, r.score, r.board]), [['b', 601, 'shot:hits:hard:endless:30'], ['a', 550, 'shot:hits::endless:30']]);
  assert.equal(me.place, 2);
});

test('рекорды: участие по умолчанию, но не раньше предупреждения', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    sent.push([url.split('/').at(-1), JSON.parse(body)]);
    return Response.json({});
  });
  const make = (data) => {
    const store = { get: (k) => data[k] ?? null, set: (k, v) => (data[k] = v) };
    return createRecords(store, () => 'a'.repeat(32));
  };
  const records2 = { 'shot:ours::endless:30': 500, 'shot:ours::5:30': 300 };
  const card = { name: 'Игрок 1234', avatar: 2 };
  const fresh = make({ records2 });
  await fresh.sync(card);
  assert.equal(sent.length, 0); // ещё не видел, что рекорды общие
  fresh.seen();
  await fresh.sync(card);
  await fresh.sync(card); // второй раз слать нечего
  assert.deepEqual(sent.map(([path, b]) => [path, b.name, b.records.map((x) => x.board)]), [['save', 'Игрок 1234', ['shot:ours::endless:30']]]);
  await fresh.leave();
  await fresh.sync({ ...card, name: 'Другой' });
  assert.deepEqual([sent.length, sent[1][0], fresh.joined()], [2, 'forget', false]);
  await fresh.join(card);
  assert.deepEqual([sent.length, sent[2][0], fresh.joined()], [3, 'save', true]);
  assert.equal(make({ records2, public: false }).joined(), false); // отказался раньше
  const data = { records2, public: true };
  assert.equal(make(data).joined(), true);
});

test('порядок игр: по прошлым раундам не вычислить, чья следующая, но за партию у всех примерно поровну', async () => {
  const own = (i) => new Map(Array.from({ length: 60 }, (_, k) => [(i + 1) * 1000 + k, { id: (i + 1) * 1000 + k, name: `Игра ${i} ${k}`, minutes: 100 }]));
  const describe = (id) => ({ id, name: `Игра ${id}`, cover: 'c', shots: ['s'] });
  const room = new Room('X', { hits: async () => [], games: async (ids) => ids.map(describe) });
  for (let i = 0; i < 4; i++) room.join({ id: `p${i}`, name: `P${i}`, send() {} }).games = own(i);
  Object.assign(room.settings, { mode: 'shot', rounds: 20 });
  let guessed = 0;
  let asked = 0;
  for (let match = 0; match < 60; match++) {
    room.used.clear();
    await room.prepare();
    const whose = room.queue.map((r) => Math.floor(r.answer.id / 1000) - 1);
    const count = [0, 1, 2, 3].map((i) => whose.filter((w) => w === i).length);
    assert.ok(Math.max(...count) - Math.min(...count) <= 10, count.join());
    for (let k = 4; k < 20; k++) {
      const last = [0, 1, 2, 3].map((i) => whose.lastIndexOf(i, k - 1));
      guessed += last.indexOf(Math.min(...last)) === whose[k]; // ставим на того, кто дольше всех не был
      asked++;
    }
  }
  assert.ok(guessed / asked < 0.45, `угадано ${guessed / asked}`); // по кругу было бы 1, наугад 0,25
});

test('порядок игр: в маленькой библиотеке игра не повторяется в соседних партиях, пока есть другие', async () => {
  const room = new Room('X', { hits: async () => [], games: async (ids) => ids.map((id) => ({ id, name: `Игра ${id}`, cover: 'c', shots: ['s'] })) }, { solo: true });
  room.join({ id: 'a', name: 'A', send() {} }).games = new Map(Array.from({ length: 25 }, (_, k) => [k + 1, { id: k + 1, name: `Игра ${k}`, minutes: 5 }]));
  Object.assign(room.settings, { mode: 'shot', rounds: 10 });
  let before = [];
  for (let match = 0; match < 12; match++) {
    await room.prepare();
    const now = room.queue.map((r) => r.answer.id);
    assert.equal(new Set(now).size, 10);
    assert.deepEqual(now.filter((id) => before.includes(id)), []);
    before = now;
  }
});

test('рекорды: короткий обрыв связи не виден, отказ сервера не повторяется', async (t) => {
  const answers = [() => { throw new TypeError('Failed to fetch'); }, () => new Response('', { status: 503 }), () => Response.json({ rows: [] })];
  let asked = 0;
  t.mock.method(globalThis, 'fetch', async () => answers[asked++]());
  t.mock.method(globalThis, 'setTimeout', (done) => queueMicrotask(done));
  const online = createRecords({ get: () => null, set() {} }, () => 'a'.repeat(32));
  assert.deepEqual(await online.top('shot'), { rows: [] });
  assert.equal(asked, 3);
  answers.push(() => new Response('', { status: 429 }));
  await assert.rejects(online.top('shot'), /429/);
  assert.equal(asked, 4);
});

test('рекорды: в комнате считаются очки до третьей ошибки, каждому свои, как в соло «На вылет»', async (t) => {
  const { client, room } = await setup(t);
  const right = [(n) => n > 3, (n) => ![2, 4, 5].includes(n), () => true]; // три ошибки сразу, три к пятому раунду, ни одной
  const all = right.map((knows, i) => client(`p${i}`, (m, c) => m.phase === 'play' && m.round.mine === null && !m.round.done && c.send({ type: 'answer', n: m.n, ...(knows(m.n) ? { text: room.round.answer.title } : { skip: true }) })));
  all[0].send({ type: 'settings', source: 'hits', rounds: 10 });
  all[0].send({ type: 'start' });
  const ends = await Promise.all(all.map((c) => c.until((m) => m.phase === 'final')));
  const gained = (i, upTo) => new Map(all[0].all.filter((m) => m.phase === 'reveal' && m.n <= upTo).map((m) => [m.n, m.players[i].gained])).values().reduce((a, b) => a + b, 0);
  assert.deepEqual(ends.map((m) => m.run.rounds), [3, 5, 10]);
  assert.deepEqual(ends.map((m) => m.run.score), [0, gained(1, 5), ends[0].players[2].score]);
  assert.ok(ends[1].run.score < ends[1].players[1].score);
  assert.ok(ends[2].run.score <= maxScore(10));
});

test('отбор «от 1 ч»: в игру идут только игры, где кто-то наиграл от часа', async (t) => {
  const { client, room } = await setup(t);
  const [a, b, c] = ['anna', 'boris', 'vera'].map((id, i) => client(id, answerWith(i)));
  a.send({ type: 'library', games: [...library(1, 12, 60), ...library(100, 40, 59)] });
  b.send({ type: 'library', games: [...library(1, 6, 5), ...library(200, 6, 300), ...library(300, 40, 0)] });
  c.send({ type: 'library', games: library(1000, 30, 10) }); // это и хиты, но наиграно мало
  const fit = (id) => id <= 12 || (id >= 200 && id < 206);
  for (const mode of ['shot', 'pixels', 'hours', 'clues']) {
    a.send({ type: 'settings', mode, source: 'ours', played: true, rounds: 5 });
    a.send({ type: 'start' });
    const end = await a.until((m) => m.phase === 'final' && m.settings.mode === mode);
    assert.equal(end.history.length, 5);
    assert.ok(end.history.every((h) => fit(h.id)), `${mode}: ${end.history.map((h) => h.id)}`);
    if (mode === 'shot') assert.ok(a.names.includes('Game 310')); // подсказки отбор не выдают
    a.send({ type: 'again' });
    room.toLobby();
  }
  a.send({ type: 'settings', mode: FIELD });
  assert.equal(await room.prepare(), null);
  const asked = [...room.queue, ...room.spares].map((r) => r.answer.id);
  assert.ok(asked.every((id) => fit(id) || id >= 1030), String(asked)); // хиты вместо недостающих, но не те, где наиграно мало
});

test('отбор «от 1 ч»: игр не хватило, есть объяснение; на готовый список он не действует', async (t) => {
  const { client } = await setup(t, { solo: true });
  const a = client('anna', answerWith(0));
  a.send({ type: 'library', games: [...library(1, 3, 90), ...library(50, 30, 20)] });
  a.send({ type: 'settings', mode: 'shot', source: 'ours', played: true, rounds: 5 });
  a.send({ type: 'start' });
  const back = await a.until((m) => m.phase === 'lobby' && m.notice);
  assert.equal(back.notice.key, 'needPlayed');
  a.send({ type: 'settings', source: 'hits' });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.phase === 'final')).history.length, 5);
});
