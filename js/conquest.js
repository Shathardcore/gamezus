// Экраны «Захвата»: поле, карточки игроков, шаги без вопроса (правила, раздел, цель, бои). Сам вопрос рисует app.js.
import { FIGHT_START, castleArt, createField, fieldIcon } from './field.js';
import { buzz, sounds } from './feel.js';
import { t } from './i18n.js';
import { stateSvg } from './sprites.js';

const STEPS = ['intro', 'aim', 'share', 'fight'];
export const isStep = (phase) => STEPS.includes(phase);

/** get: нынешнее состояние комнаты, остальное из app.js. */
export function createConquest({ app, el, avatar, send, get, bar, onTick }) {
  let arena = null; // поле одно на всю партию: экраны вокруг него меняются, а оно остаётся
  let settled = null; // состояние до боёв
  let fightsEnd = 0;
  let fightTimer;

  const field = () => get().field;
  const self = () => get().players.find((p) => p.id === get().me);
  const nameOf = (id) => get().players.find((p) => p.id === id)?.name ?? '';
  const icon = (name, spec = 'i.dots') => {
    const node = el(spec, { 'aria-hidden': 'true' });
    node.innerHTML = fieldIcon(name);
    return node;
  };
  const fighting = () => get().phase === 'fight' && performance.now() < fightsEnd;
  /** Бои, которые решают на этом дополнительном вопросе. */
  const tied = () => field().duels.filter((f) => (get().phase === 'reveal' ? f.fresh : f.won === null));
  const inTie = (id) => tied().some((f) => [f.by, f.owner].includes(id));
  const isWatching = (id = get().me) => !field().seats.includes(id) || (Boolean(get().round) && field().extra > 0 && !inTie(id));

  /** Бой, который сейчас показан на поле. */
  function currentFight() {
    const { fights, step } = field();
    const passed = performance.now() - (fightsEnd - fights.length * step);
    return fights[Math.min(fights.length - 1, Math.max(0, Math.floor(passed / step)))];
  }

  /** С кем сейчас решается спор: на кого напал игрок и кто напал на него. */
  function clash() {
    const { raids, fights, cells } = field();
    const { me } = get();
    const list = raids.length ? raids : fights;
    const owner = (r) => r.owner ?? cells.find((c) => c.key === r.to)?.owner;
    const mine = list.find((r) => r.by === me);
    return { rival: mine ? owner(mine) : null, raiders: list.filter((r) => owner(r) === me).map((r) => r.by) };
  }

  // ---------- шапка ----------

  /** Тайное задание видно всю партию и только самому игроку. Пока идут бои, на нём прежнее число. */
  function goalChip() {
    const { goal } = (fighting() && settled?.field) || field();
    if (!goal) return null;
    const done = goal.done >= goal.need;
    return el(`span.goal${done ? '.done' : ''}`, { title: t('goalAbout') }, icon('goal'), el('span.words', t(done ? 'goalDone' : `goal_${goal.kind}`)), el('b', done ? '+8' : `${goal.done}/${goal.need}`));
  }

  function counter() {
    const { sharing, turn, question, extra } = field();
    if (get().phase === 'intro') return el('span.turn', t('conquest'));
    return el('span.turn', sharing ? t('sharing') : el('span', `${t('war')} `, el('b', `${turn.n}/${turn.of}`)),
      get().round && el('small', extra ? `${t('tie')} ${extra}` : t('questionOf', { n: question.n, total: question.of })));
  }

  // ---------- карточки игроков ----------

  /** Чей это помощник. Вдвоём с падением замка партия кончается. */
  function helping(p, { players, field: { lords, seats } } = get()) {
    const lord = players.find((q) => q.id === lords[p.id]);
    if (!lord) return null;
    return seats.length === 2 ? t('castleLost') : t('helps', { name: lord.name });
  }

  function seats() {
    if (!fighting()) settled = get(); // пока идут бои, счёт и места прежние
    const { players } = settled?.field ? settled : get();
    const { phase } = get();
    const { seats: order, sums, share, raids, ready } = field();
    const { rival, raiders } = clash();
    const turn = (p) => (share ? share.queue.findIndex((q) => q.id === p.id) : p.place);
    return el('div.seats', players.filter((p) => order.includes(p.id)).sort((a, b) => turn(a) - turn(b)).map((p) => {
      const now = get().players.find((q) => q.id === p.id) ?? p;
      const left = share?.queue[turn(p)].left;
      const done = phase === 'play' ? now.answered && !isWatching(p.id) : phase === 'aim' ? raids.some((x) => x.by === p.id) : ready.includes(p.id);
      const thinking = phase === 'play' && now.online && !isWatching(p.id);
      const about = t(done ? 'answered' : 'thinking');
      const badge = el(done ? 'i.badge.done' : 'i.badge', { role: 'img', 'aria-label': about, title: about });
      badge.innerHTML = stateSvg(done);
      const node = el('div.seat', avatar(p), (done || thinking) && badge,
        el('span.who', el('span.nick', { title: p.name }, p.name), el('small', !now.online ? t('offline') : helping(p, settled?.field ? settled : get()) || t('nRight', { n: sums[p.id] }))),
        phase !== 'fight' && (p.id === rival || raiders.includes(p.id)) && el(`span.clashes.${p.id === rival ? 'foe' : 'raider'}`, { role: 'img', 'aria-label': t(p.id === rival ? 'isTarget' : 'isRaider'), title: t(p.id === rival ? 'isTarget' : 'isRaider') }, icon('swords')),
        share ? el('b.take', { title: t('takeLand', { n: left }), 'aria-label': t('takeLand', { n: left }) }, `×${left}`) : el('b', { title: t('points') }, String(p.score)));
      node.classList.toggle('now', p.id === share?.picker);
      node.classList.toggle('me', p.id === get().me);
      node.classList.toggle('off', !now.online);
      return node;
    }));
  }

  /** Поле рядом с вопросом и карточки под ним. */
  function side() {
    arena ??= newArena();
    return el('div.war', arena.node, seats());
  }

  function newArena() {
    const made = createField({ el, avatar });
    made.node.addEventListener('click', (e) => {
      const key = e.target.closest?.('.tile')?.dataset.cell;
      if (key) send({ type: 'tap', key });
    });
    return made;
  }

  function show() {
    const { players, phase, me } = get();
    if (!arena?.node.isConnected) return;
    const focused = document.activeElement?.closest?.('.tile')?.dataset.cell;
    arena.draw(field(), players, {
      can: field().picking, mine: me, small: !isStep(phase), faint: phase === 'aim',
      chosen: phase === 'fight' ? null : field().raids.find((x) => x.by === me)?.to ?? null,
      label: (c) => (c.owner ? t(c.castle ? 'castleOf' : 'landOf', { name: nameOf(c.owner) }) : t('freeLand')),
    });
    if (focused) arena.node.querySelector(`.tile[data-cell="${focused}"]`)?.focus({ preventScroll: true });
  }

  // ---------- слова ----------

  /** Чем кончились бои для игрока. */
  function outcome() {
    const { me } = get();
    const { fights, cells, cuts, lords } = field();
    const lines = [];
    const fell = fights.filter((f) => f.fell);
    if (field().seats.length > 2) for (const f of fell) lines.push(f.owner === me ? t('nowHelp', { name: nameOf(lords[me]) }) : t('castleFell', { name: nameOf(f.owner), lord: nameOf(lords[f.owner]) }));
    const mine = fights.find((f) => f.by === me);
    const home = fell.some((f) => f.owner === me);
    const towers = (key) => cells.find((c) => c.key === key)?.towers;
    const hit = fights.find((f) => f.owner === me && f.won && f.castle);
    if (mine?.won && mine.castle && towers(mine.to)) lines.push(t('towersLeft', { n: towers(mine.to) }));
    if (hit && !home) lines.push(t('yourTowersLeft', { n: towers(hit.to) }));
    const count = (key, n) => n && lines.push(t(key, { n }));
    const cutBy = (test) => cuts.filter(test).reduce((n, c) => n + c.keys.length, 0);
    count('landLost', fights.filter((f) => f.owner === me && f.won && !f.fell && !f.castle).length);
    count('youCut', cutBy((c) => c.by === me));
    count('youWereCut', cutBy((c) => c.owner === me));
    count('raidHeld', fights.filter((f) => f.owner === me && !f.won).length);
    const title = home ? 'yourCastleFell' : !mine ? 'fightOver' : !mine.won ? 'raidFailed' : !mine.castle ? 'landTaken' : mine.fell ? 'castleTaken' : 'towerDown';
    return [t(title), lines.join('. ')];
  }

  /** Что делать игроку сейчас или чем кончились его бои. */
  function words() {
    const { phase, me } = get();
    const { picking, slices, raids, share } = field();
    if (phase === 'intro') return [t('howTo'), ''];
    if (phase === 'fight') {
      if (!fighting()) return outcome();
      const { by, owner } = currentFight();
      return [t('versus', { one: nameOf(by), two: nameOf(owner) }), [by, owner].includes(me) ? t('yourFight') : ''];
    }
    if (isWatching()) return [t('watchField'), ''];
    if (phase === 'aim') {
      const cut = slices[raids.find((x) => x.by === me)?.to];
      const { rival } = clash();
      if (rival) return [t('yourTarget', { name: nameOf(rival) }), cut ? t('willCut', { n: cut.length }) : t('canChange')];
      return picking.length ? [t('chooseTarget'), t('aimHint')] : [t('noTarget'), ''];
    }
    const { left } = share.queue.find((q) => q.id === me);
    const more = left ? t('yourShare', { n: left }) : t('shareDone');
    return [share.picker !== me ? t('picks', { name: nameOf(share.picker) }) : t(picking.length ? 'takeOne' : 'landTaken'), more];
  }

  /** Зачем сейчас угадывать: против кого бой или сколько будет земли. */
  function why() {
    const { me } = get();
    if (isWatching()) return field().extra ? t('tieAbout') : '';
    if (field().sharing) return t('sumForLand');
    if (field().extra) return t('tieWith', { names: [...new Set(tied().filter((f) => [f.by, f.owner].includes(me)).map((f) => nameOf(f.by === me ? f.owner : f.by)))].join(', ') });
    const { rival, raiders } = clash();
    return [rival && t('yourTarget', { name: nameOf(rival) }), raiders.length && t('underAttack', { n: raiders.length, names: raiders.map(nameOf).join(', ') })].filter(Boolean).join('. ');
  }

  /** Итог вопроса: на дополнительном важно, чем кончилась ничья. */
  function verdict() {
    const { round, me } = get();
    if (field().extra) {
      const mine = tied().filter((f) => isWatching() || [f.by, f.owner].includes(me));
      if (mine.some((f) => f.won === null)) return t('stillTie');
      const results = new Set(mine.map((f) => f.won === (f.by === me)));
      return t(isWatching() || results.size > 1 ? 'tieOver' : results.has(true) ? 'tieWon' : 'tieLost');
    }
    if (isWatching()) return t('watchField');
    return t(round.right ? 'right' : round.mine !== null ? 'miss' : round.done ? 'gaveUp' : 'timeUp');
  }

  // ---------- шаги без вопроса ----------

  function howTo() {
    const row = (art, title) => el('li', art, el('span', el('b', t(title)), t(`${title}About`)));
    const keep = el('i.dots', { 'aria-hidden': 'true' }, castleArt(self()?.color ?? 0));
    return el('ul.howto', row(icon('goal'), 'howSum'), row(icon('swords'), 'howRaid'), row(keep, 'howCastle'), row(icon('scissors'), 'howCut'),
      el('li', el('button.btn', { type: 'button', 'data-ready': '', onclick: () => send({ type: 'tap', key: 'ready' }) }, t('understood'))));
  }

  /** Что дают особые клетки этого поля. */
  const bonuses = () => el('ul.howto.bonuses', ['coin', 'beacon', 'shop'].filter((kind) => field().cells.some((c) => c.point === kind)).map((kind) => el('li', icon(kind), el('span', t(`point_${kind}`)))));

  function step(fresh) {
    const { phase } = get();
    if (fresh) {
      clearTimeout(fightTimer);
      const { leftMs, fullMs, fights, step: each } = field();
      const fight = phase === 'fight';
      if (fight) {
        const length = FIGHT_START + fights.length * each;
        fightsEnd = fullMs - leftMs < 1000 && length < fullMs ? performance.now() + length : 0; // вернувшийся посреди боёв видит их конец
        fightTimer = setTimeout(() => {
          if (get()?.phase !== 'fight') return;
          refresh();
          const mine = fights.find((x) => x.by === get().me);
          if (mine) sounds[mine.won ? 'right' : 'wrong']();
          if (fights.some((x) => x.won)) buzz([20, 40, 20]);
        }, Math.max(0, fightsEnd - performance.now()) + 20);
      }
      arena ??= newArena();
      const fuse = el('div.fuse', { 'aria-hidden': 'true' }, el('i'));
      fuse.firstChild.style.animation = `burn ${fullMs}ms ${leftMs - fullMs}ms linear both`;
      app.replaceChildren(bar(), el('section.stage.conquest', arena.node,
        el('aside.order', el('div.words', { 'aria-live': 'polite' }, el('p.big'), el('p')), !fight && fuse,
          phase === 'intro' ? howTo() : !fight && bonuses(), seats())));
      let shown = null;
      if (fight) onTick(() => {
        const now = fighting() ? currentFight() : null;
        if (now !== shown) refresh();
        shown = now;
      });
    }
    refresh();
    const ready = app.querySelector('[data-ready]');
    if (ready && (field().ready.includes(get().me) || isWatching())) {
      ready.disabled = true;
      ready.textContent = t('waitOthers');
    }
  }

  function refresh() {
    const lines = app.querySelectorAll('.words p');
    if (!lines.length) return;
    words().forEach((text, i) => {
      if (lines[i].textContent !== text) lines[i].textContent = text; // иначе чтец повторял бы одно и то же
    });
    app.querySelector('.seats').replaceWith(seats());
    app.querySelector('.goal')?.replaceWith(goalChip());
    show();
  }

  return { counter, helping, goalChip, side, seats, show, step, why, verdict, isWatching, swords: () => icon('swords') };
}
