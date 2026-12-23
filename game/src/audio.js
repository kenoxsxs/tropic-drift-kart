// audio.js — synthesized engine, gamelan-flavoured loop and item sounds. No files.
let ctx = null, master = null, engineOsc = null, engineGain = null, musicTimer = 0, noteIdx = 0;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 60;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filter); filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start();
  } catch { ctx = null; }
}

export function engineSound(speedPct, boosting) {
  if (!ctx || !engineOsc) return;
  engineOsc.frequency.value = 55 + speedPct * 190 + (boosting ? 45 : 0);
  engineGain.gain.value = 0.015 + speedPct * 0.05;
}

const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];
const MELODY = [4, 5, 7, 5, 4, 2, 4, 5, 4, 5, 7, 8, 7, 5, 4, 2];
export function musicTick(dt, racing) {
  if (!ctx || !racing) return;
  musicTimer -= dt;
  if (musicTimer > 0) return;
  musicTimer = 0.21;
  const n = MELODY[noteIdx++ % MELODY.length];
  pluck(SCALE[n - 1] * 2, 0.05, 'triangle');
  if (noteIdx % 4 === 0) pluck(SCALE[0] / 2, 0.09, 'sine');
  if (noteIdx % 2 === 0) noiseHit(0.02, 0.012);
}
function pluck(freq, vol, type) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.34);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + 0.36);
}
function noiseHit(dur, vol) {
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(g); g.connect(master); src.start();
}

export function sfx(name) {
  if (!ctx) return;
  if (name === 'pickup') { pluck(880, 0.12, 'square'); setTimeout(() => pluck(1318, 0.12, 'square'), 70); }
  else if (name === 'boost') { noiseHit(0.4, 0.16); pluck(196, 0.14, 'sawtooth'); }
  else if (name === 'hit') { noiseHit(0.3, 0.22); pluck(98, 0.2, 'square'); }
  else if (name === 'shield') pluck(1174, 0.12, 'sine');
  else if (name === 'count') pluck(440, 0.16, 'square');
  else if (name === 'go') { pluck(880, 0.2, 'square'); pluck(1320, 0.14, 'square'); }
  else if (name === 'lap') { pluck(659, 0.14, 'triangle'); setTimeout(() => pluck(988, 0.14, 'triangle'), 110); }
  else if (name === 'finish') [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => pluck(f, 0.16, 'triangle'), i * 140));
}
