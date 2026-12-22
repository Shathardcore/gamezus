// Комнаты без своего сервера: игра идёт во вкладке ведущего, остальные подключаются к ней напрямую (WebRTC).
// Публичный сервер PeerJS только знакомит браузеры друг с другом. Если напрямую не вышло, помогает relay.js.
import { Room } from './game.js';
import { t } from './i18n.js';
import { dial, listen } from './relay.js';
import { details } from './steam.js';

const PREFIX = 'gamezus-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PING_MS = 3000;
const SILENT_MS = 15_000;
const JOIN_MS = 15_000; // сколько ждать ведущего
const NOT_FOUND_MS = 4000; // сервер знакомств комнату не знает: столько ещё ждём ответа по запасному пути
const RELAY_AFTER_MS = 3000; // сколько есть у прямого соединения, прежде чем включится запасной путь
const RETRY_MS = 180_000; // столько игрок пытается вернуться после обрыва
const RETURN_MS = 30_000; // а столько после обновления страницы
const GOODBYE_MS = 300; // прощание должно успеть уйти
const SAVE_MS = 300;
export const VERSION = new URL(import.meta.url).searchParams.get('v') ?? '';
// Серверы TURN из настроек PeerJS больше не существуют, поэтому свой список.
const PEER_OPTIONS = { config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] } };

const newPeer = (id) => new globalThis.Peer(id, globalThis.PEER_OPTIONS ?? PEER_OPTIONS);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

/** Следит, что собеседник жив: закрытая вкладка не всегда рвёт соединение сразу. */
function keepAlive(conn, onSilent) {
  let heard = Date.now();
  conn.on('data', (msg) => {
    heard = Date.now();
    // Ответ нужен скрытой вкладке: таймеры в ней почти стоят, а сообщения приходят вовремя.
    if (msg?.type === 'ping') conn.send({ type: 'pong' });
  });
  const timer = setInterval(() => {
    if (Date.now() - heard > SILENT_MS) {
      clearInterval(timer);
      onSilent();
    } else if (conn.open) conn.send({ type: 'ping' });
  }, PING_MS);
  conn.on('close', () => clearInterval(timer));
  return () => clearInterval(timer);
}

function accept(room, conn, hostId) {
  let id = null;
  let gone = false;
  const send = (msg) => conn.open && conn.send(msg);
  const end = (dropped) => {
    if (gone) return;
    gone = true;
    if (id) room.leave(id, send, { dropped });
    conn.close();
  };
  const lost = () => end(true);
  keepAlive(conn, lost);
  conn.on('close', lost);
  conn.on('error', lost);
  conn.on('data', (msg) => {
    if (gone || !msg || typeof msg !== 'object') return;
    if (msg.type === 'bye') end(false);
    else if (id) room.handle(id, msg);
    else if (msg.type === 'join' && typeof msg.id === 'string' && /^[\w-]{16,64}$/.test(msg.id)) {
      if (msg.v !== VERSION) {
        send({ type: 'error', key: 'oldVersion' });
        return;
      }
      send({ type: 'hello', v: VERSION });
      const name = typeof msg.name === 'string' ? msg.name.replace(/\s+/g, ' ').trim().slice(0, 20) : '';
      // Копия вкладки ведущего приходит с его же id. Это ещё один игрок, а не замена ведущему.
      const own = msg.id === hostId ? `${msg.id.slice(0, 60)}-2` : msg.id;
      if (room.join({ id: own, name, send })) id = own;
      else send({ type: 'error', key: 'roomFull' });
    }
  });
}

const hear = (on) => (msg) => (msg.type === 'names' ? on.names(msg.names) : on.state(msg));

/** Создаёт комнату или продолжает её из снимка snap. on: {state, names, error, save}. Возвращает {send, close, pause}. */
export function host({ id, name, snap = null }, on) {
  let peer;
  let relay;
  let relayReady = false;
  let room = null;
  let closed = false;
  let timer;
  let saving;
  const save = () => {
    clearTimeout(saving);
    saving = null;
    if (room && !closed) on.save(room.snapshot());
  };
  const own = (msg) => {
    if (closed) return; // уходящие гости ещё меняют комнату, но ведущий уже на главной
    hear(on)(msg);
    saving ??= setTimeout(save, SAVE_MS);
  };
  const shut = () => {
    closed = true;
    clearTimeout(timer);
    clearTimeout(saving);
    room?.close();
    relay.close();
    peer?.destroy();
  };
  const open = () => {
    const code = snap?.code ?? newCode();
    const start = () => {
      if (room || closed) return;
      clearTimeout(timer);
      room = snap ? Room.restore(snap, details) : new Room(code, details);
      room.join({ id, name, send: own });
    };
    const connection = (conn) => room && accept(room, conn, id);
    const noPeer = () => {
      if (room || closed) return;
      if (relayReady) start();
      else on.error(t('roomFailed'));
    };
    relay = listen(code, { ready: () => (relayReady = true), connection });
    timer = setTimeout(noPeer, JOIN_MS);
    const meet = () => {
      if (closed) return;
      try {
        peer = newPeer(PREFIX + code);
      } catch (e) {
        console.warn('peer', e);
        return;
      }
      peer.on('open', start);
      peer.on('connection', connection);
      const mine = peer;
      // Сервер знакомств отвалился: сама игра продолжается, но без него не войдут новые игроки.
      mine.on('disconnected', () => setTimeout(() => !closed && !mine.destroyed && mine.reconnect(), 2000));
      mine.on('error', (e) => {
        if (closed || e.type !== 'unavailable-id') return;
        if (snap) { // сервер ещё помнит прежнюю вкладку: код занят ею же
          mine.destroy();
          setTimeout(meet, 1500);
        } else if (!room) {
          clearTimeout(timer);
          relay.close();
          relayReady = false;
          mine.destroy();
          open();
        }
      });
    };
    meet();
  };
  open();
  return {
    send: (msg) => room?.handle(id, msg),
    /** Ведущий вышел сам: остальные узнают об этом сразу и не ждут его. */
    close() {
      room?.online().forEach((p) => p.id !== id && p.send({ type: 'closed' }));
      closed = true;
      room?.close();
      setTimeout(shut, GOODBYE_MS);
    },
    /** Страница закрывается, но комнату можно будет продолжить. */
    pause() {
      save();
      shut();
    },
  };
}

/** Игра одному: та же комната, но без сети и приглашений. */
export function solo({ id, name }, on) {
  const room = new Room('', details, { solo: true });
  room.join({ id, name, send: hear(on) });
  return { send: (msg) => room.handle(id, msg), close: () => room.close(), pause: () => room.close() };
}

/** Входит в чужую комнату и переподключается, если связь прервалась. on: {state, names, lost, error}. back: возвращается после обновления страницы. */
export function guest({ id, name, code, back = false }, on) {
  let conn = null; // выигравшее соединение
  let closed = false;
  let joined = false;
  let attempt = 0;
  let until = back ? Date.now() + RETURN_MS : 0; // до этого времени неудачная попытка не последняя
  let waiting = false; // пауза между попытками
  let timer;
  let drop = () => {}; // закрывает всё, что открыла текущая попытка

  const stop = () => {
    clearTimeout(timer);
    drop();
    drop = () => {};
    conn = null;
  };
  const finish = (reason) => {
    closed = true;
    stop();
    on.error(reason);
  };
  const retry = (reason) => {
    if (closed) return;
    stop();
    if (joined && attempt === 0) {
      until = Date.now() + RETRY_MS;
      on.lost();
    }
    if (Date.now() >= until) {
      finish(reason);
      return;
    }
    waiting = true;
    timer = setTimeout(open, Math.min(5000, 1000 * 2 ** attempt++));
  };

  /** Одна попытка: прямой путь, а чуть позже и запасной. Остаётся тот, который открылся первым. */
  function open() {
    waiting = false;
    let over = false;
    let relays = null;
    let peer = null;
    let relayTimer;
    let stopPing = () => {};
    const fail = (reason) => !over && retry(reason);
    drop = () => {
      over = true;
      clearTimeout(relayTimer);
      stopPing();
      relays?.forEach((c) => c.close());
      peer?.destroy();
    };
    const use = (candidate) => {
      let greeted = false;
      candidate.on('open', () => {
        if (over || conn) return;
        conn = candidate;
        clearTimeout(relayTimer);
        relays?.forEach((c) => c !== conn && c.close());
        stopPing = keepAlive(conn, () => fail(t('hostLeft')));
        conn.send({ type: 'join', id, name, v: VERSION });
      });
      candidate.on('close', () => conn === candidate && fail(t('hostLeft')));
      candidate.on('data', (msg) => {
        if (over || closed || conn !== candidate) return;
        if (msg.type === 'hello') greeted = msg.v === VERSION;
        else if (msg.type === 'error') finish(t(msg.key === 'oldVersion' ? 'oldVersion' : 'roomFull'));
        else if (msg.type === 'closed') finish(t('roomClosed'));
        else if (msg.type === 'replaced') finish(t('otherTab'));
        else if (msg.type === 'state' && !greeted) finish(t('oldVersion')); // у ведущего открыта старая страница
        else if (msg.type === 'names') on.names(msg.names);
        else if (msg.type === 'state') {
          clearTimeout(timer);
          const again = attempt > 0 || !joined;
          joined = true;
          attempt = 0;
          on.state(msg, again);
        }
      });
    };
    const useRelays = () => {
      if (over || conn || relays) return;
      relays = dial(code);
      relays.forEach(use);
    };
    timer = setTimeout(() => fail(t('hostUnreachable')), JOIN_MS);
    relayTimer = setTimeout(useRelays, RELAY_AFTER_MS);
    try {
      peer = newPeer();
    } catch (e) {
      console.warn('peer', e);
      useRelays();
      return;
    }
    let called = false;
    peer.on('open', () => {
      if (called || over) return;
      called = true;
      use(peer.connect(PREFIX + code, { reliable: true }));
    });
    peer.on('error', (e) => {
      if (over || conn) return;
      useRelays();
      if (e.type !== 'peer-unavailable') return;
      clearTimeout(timer);
      timer = setTimeout(() => fail(t('roomNotFound')), NOT_FOUND_MS);
    });
  }
  open();
  const send = (msg) => conn?.open && conn.send(msg);
  return {
    send,
    close() {
      send({ type: 'bye' });
      closed = true;
      setTimeout(stop, GOODBYE_MS);
    },
    /** Страница закрывается, но игрок ещё может вернуться: без прощания. */
    pause() {
      closed = true;
      stop();
    },
    /** Телефон проснулся или появилась сеть: пробует сразу, без паузы. */
    wake() {
      if (!waiting || closed) return;
      clearTimeout(timer);
      open();
    },
  };
}
