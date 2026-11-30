const STORE_KEY = 'rp-muted';
const VOLUME = 0.55;

let ctx = null;
let master = null;
let noiseBuf = null;
let muted = false;
const listeners = new Set();

try {
  muted = localStorage.getItem(STORE_KEY) === '1';
} catch {}

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export const isMuted = () => muted;

export function setMuted(value) {
  muted = value;
  try {
    localStorage.setItem(STORE_KEY, value ? '1' : '0');
  } catch {}
  if (master) master.gain.setTargetAtTime(value ? 0 : VOLUME, ctx.currentTime, 0.02);
  listeners.forEach((fn) => fn(muted));
}

export function onMuteChange(fn) {
  listeners.add(fn);
  fn(muted);
}

function getNoise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function env(g, at, peak, attack, dur) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
}

function tone({ type = 'square', f0, f1 = f0, t = 0, dur = 0.08, gain = 0.2, attack = 0.004, lp }) {
  const at = ctx.currentTime + t;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  env(g, at, gain, attack, dur);
  let node = o;
  if (lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    node = node.connect(f);
  }
  node.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function noise({ t = 0, dur = 0.2, gain = 0.2, type = 'bandpass', f0 = 800, f1 = f0, q = 1, attack }) {
  const at = ctx.currentTime + t;
  const src = ctx.createBufferSource();
  src.buffer = getNoise();
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, at);
  f.frequency.exponentialRampToValueAtTime(f1, at + dur);
  const g = ctx.createGain();
  env(g, at, gain, attack ?? dur * 0.2, dur);
  src.connect(f).connect(g).connect(master);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.05);
}

const play = (fn) => () => {
  if (!ctx || muted) return;
  if (ctx.state === 'suspended') ctx.resume().then(fn);
  else fn();
};

export const sfx = {
  move: play(() => {
    tone({ type: 'triangle', f0: 1700, f1: 1180, dur: 0.055, gain: 0.13 });
    noise({ dur: 0.06, gain: 0.05, type: 'highpass', f0: 6000, f1: 3500, attack: 0.004 });
  }),
  select: play(() => {
    noise({ dur: 0.42, gain: 0.24, f0: 300, f1: 4200, q: 0.7 });
    tone({ type: 'sine', f0: 150, f1: 48, dur: 0.3, gain: 0.35 });
    tone({ type: 'square', f0: 880, dur: 0.11, gain: 0.07, lp: 3200 });
    tone({ type: 'square', f0: 1320, t: 0.07, dur: 0.2, gain: 0.07, lp: 3600 });
  }),
  back: play(() => {
    tone({ type: 'triangle', f0: 950, f1: 360, dur: 0.15, gain: 0.15 });
    noise({ dur: 0.2, gain: 0.08, f0: 2600, f1: 420, q: 0.9 });
  }),
  tab: play(() => {
    tone({ type: 'square', f0: 620, f1: 1040, dur: 0.07, gain: 0.06, lp: 2600 });
    noise({ dur: 0.08, gain: 0.04, type: 'highpass', f0: 4000, f1: 6000, attack: 0.004 });
  }),
  error: play(() => {
    tone({ type: 'sawtooth', f0: 130, dur: 0.2, gain: 0.12, lp: 800 });
    tone({ type: 'sawtooth', f0: 138, dur: 0.2, gain: 0.1, lp: 800 });
  }),
  confirm: play(() => {
    tone({ type: 'square', f0: 990, dur: 0.08, gain: 0.06, lp: 3000 });
    tone({ type: 'square', f0: 1480, t: 0.08, dur: 0.16, gain: 0.06, lp: 3200 });
  }),
  start: play(() => {
    noise({ dur: 0.9, gain: 0.3, f0: 180, f1: 5200, q: 0.6, attack: 0.5 });
    tone({ type: 'sine', f0: 90, f1: 32, t: 0.48, dur: 0.7, gain: 0.5, attack: 0.005 });
    noise({ t: 0.48, dur: 0.6, gain: 0.22, type: 'lowpass', f0: 3000, f1: 200, attack: 0.005 });
    tone({ type: 'sawtooth', f0: 440, t: 0.5, dur: 0.5, gain: 0.05, lp: 2200 });
    tone({ type: 'sawtooth', f0: 660, t: 0.5, dur: 0.5, gain: 0.04, lp: 2400 });
  }),
  unlock: play(() => {
    [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'square', f0: f, t: i * 0.08, dur: 0.22, gain: 0.05, lp: 3500 }));
  }),
};
