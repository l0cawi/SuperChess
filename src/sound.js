/**
 * Subtle Web Audio arcade synth cues (zero external audio files).
 */

let ctx = null;
let muted = false;

function ensureContext() {
  if (muted) return null;
  if (!ctx && typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function beep(freq, duration, type = 'square', gainVal = 0.05, delay = 0) {
  const audio = ensureContext();
  if (!audio) return;
  const now = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export function setMuted(val) {
  muted = Boolean(val);
}

export function isMuted() {
  return muted;
}

export function playMoveSound() {
  beep(320, 0.06, 'triangle', 0.06);
}

export function playCaptureSound() {
  beep(180, 0.09, 'sawtooth', 0.07);
  beep(110, 0.11, 'square', 0.05, 0.04);
}

export function playPowerSound() {
  beep(440, 0.07, 'square', 0.05, 0);
  beep(660, 0.08, 'square', 0.05, 0.05);
  beep(880, 0.12, 'triangle', 0.05, 0.1);
}

export function playCheckSound() {
  beep(520, 0.09, 'sawtooth', 0.06, 0);
  beep(415, 0.12, 'sawtooth', 0.06, 0.08);
}

export function playVictorySound() {
  beep(523, 0.1, 'square', 0.05, 0);
  beep(659, 0.1, 'square', 0.05, 0.1);
  beep(784, 0.18, 'square', 0.06, 0.2);
}
