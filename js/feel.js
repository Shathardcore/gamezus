// Звуки приставки собираются на лету, поэтому звуковые файлы не нужны.

const VOLUME = 0.06;
let context = null;
let allowed = () => true;

/** Ноты подряд: [частота, секунды]. */
function play(notes, type = 'square') {
  if (!allowed()) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') context.resume();
  let at = context.currentTime;
  for (const [frequency, length] of notes) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = type;
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(VOLUME, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain).connect(context.destination);
    tone.start(at);
    tone.stop(at + length);
    at += length * 0.8;
  }
}

export const sounds = {
  press: () => play([[330, 0.05]]),
  right: () => play([[523, 0.09], [659, 0.09], [784, 0.09], [1047, 0.22]]),
  wrong: () => play([[196, 0.14], [147, 0.26]]),
  final: () => play([[523, 0.12], [523, 0.12], [523, 0.12], [698, 0.3], [784, 0.12], [880, 0.4]]),
};

export const buzz = (pattern) => navigator.vibrate?.(pattern);

export function initFeel(isAllowed) {
  allowed = isAllowed;
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('button:not(:disabled)')) return;
    sounds.press();
    buzz(8);
  });
}
