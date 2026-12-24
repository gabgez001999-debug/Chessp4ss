// Web Audio: geladene Aufnahmen + ein paar synthetische Geräusche
let ctx, master, noiseBuf;
const buf = {};
const LOOPS = ['motor_tief', 'motor_hoch', 'quietschen', 'metall_schleifen', 'rollen'];
const SHOTS = ['schalten', 'crash1', 'crash2', 'crash3', 'crash_schwer', 'achse', 'fehlzuendung', 'rumms', 'turbo', 'schuss', 'leer', 'waffe', 'klick', 'schlitten',
  'quer1', 'quer2', 'explosion', 'schluck1', 'schluck2', 'landen', 'schritt1', 'schritt2', 'schritt3', 'schritt4', 'hammer1', 'hammer2', 'hammer3', 'hammer4'];
const raw = {};

export function preload(progress) {
  const all = LOOPS.map(n => [n, 'wav']).concat(SHOTS.map(n => [n, 'mp3']));
  let done = 0;
  return Promise.all(all.map(([n, x]) =>
    fetch('sounds/' + n + '.' + x).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(b => { raw[n] = b; if (ctx) decode(n); }).catch(() => {}).then(() => progress(++done / all.length))));
}
function decode(n) {
  const b = raw[n]; if (!b) return; delete raw[n];
  ctx.decodeAudioData(b, a => { buf[n] = a; }, () => {});
}
// Muss aus einem Tastendruck heraus starten
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    Object.keys(raw).forEach(decode);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function mute(m) { if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.85, ctx.currentTime, 0.05); }

export function play(n, vol = 1, rate = 1, delay = 0) {
  if (!ctx || !buf[n] || vol < 0.01) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buf[n]; s.playbackRate.value = rate; g.gain.value = Math.min(vol, 1.6);
  s.connect(g); g.connect(master); s.start(ctx.currentTime + delay);
}
export const pick = (n, k) => n + (1 + Math.floor(Math.random() * k));

function noise(t, dur, freq, q, vol, type = 'bandpass') {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur);
}
function tone(t, dur, freq, vol, type = 'sine', to = freq) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
const S = {
  glas(v) { for (let i = 0; i < 9; i++) tone(ctx.currentTime + Math.random() * 0.25, 0.12 + Math.random() * 0.2, 2500 + Math.random() * 5000, 0.07 * v); noise(ctx.currentTime, 0.18, 6000, 0.7, 0.5 * v); },
  biss(v) { for (let i = 0; i < 6; i++) noise(ctx.currentTime + i * 0.035 + Math.random() * 0.02, 0.04, 1200 + Math.random() * 1800, 1.5, 0.6 * v); },
  karton(v) { for (let i = 0; i < 9; i++) noise(ctx.currentTime + i * 0.05 + Math.random() * 0.03, 0.09, 700 + i * 160, 0.8, 0.45 * v); },
  holz(v) { noise(ctx.currentTime, 0.12, 420, 2, 1.2 * v); tone(ctx.currentTime, 0.1, 150, 0.5 * v, 'triangle', 80); },
  tuer(v) { noise(ctx.currentTime, 0.1, 260, 1, 1.4 * v, 'lowpass'); tone(ctx.currentTime, 0.14, 95, 0.7 * v, 'sine', 48); noise(ctx.currentTime + 0.03, 0.04, 2600, 3, 0.25 * v); },
  daempfer(v) { tone(ctx.currentTime, 0.11, 85, 0.75 * v, 'sine', 42); noise(ctx.currentTime, 0.08, 190, 1, 0.7 * v, 'lowpass'); },
  reifen(v) { noise(ctx.currentTime, 0.12, 900, 0.5, 1.6 * v); noise(ctx.currentTime + 0.05, 0.9, 5200, 0.8, 0.3 * v); },
  ablassen(v) { noise(ctx.currentTime, 0.16, 3600, 1.4, 0.22 * v); },
  signal(v) { tone(ctx.currentTime, 0.16, 660, 0.18 * v); tone(ctx.currentTime + 0.13, 0.3, 990, 0.18 * v); },
  menue(v) { tone(ctx.currentTime, 0.06, 520, 0.12 * v, 'triangle'); },
  flugzeug(v) { tone(ctx.currentTime, 3.5, 78, 0.16 * v, 'sawtooth', 60); noise(ctx.currentTime, 3.5, 240, 0.8, 0.28 * v); },
};
export function synth(n, v = 1) { if (ctx && v > 0.02) S[n](v); }

class Loop {
  constructor(name) { this.name = name; this.src = null; }
  set(vol, rate = 1) {
    if (!ctx || !buf[this.name]) return;
    if (!this.src) {
      const s = this.src = ctx.createBufferSource(), g = this.g = ctx.createGain(), f = this.f = ctx.createBiquadFilter();
      s.buffer = buf[this.name]; s.loop = true; f.type = 'lowpass'; f.frequency.value = 9000; g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(master); s.start();
    }
    const t = ctx.currentTime;
    this.g.gain.setTargetAtTime(vol, t, 0.04); this.src.playbackRate.setTargetAtTime(rate, t, 0.025);
  }
  cut(hz) { if (this.f) this.f.frequency.setTargetAtTime(hz, ctx.currentTime, 0.05); }
}
export const loops = { tief: new Loop('motor_tief'), hoch: new Loop('motor_hoch'), quietsch: new Loop('quietschen'), metall: new Loop('metall_schleifen'), rollen: new Loop('rollen') };

// Grundton der Aufnahmen: 63 Hz und 88 Hz. Zündfrequenz eines Vierzylinders = U/min / 30.
export function engine(rpm, load, vol, inside) {
  const f = rpm / 30, x = Math.min(1, Math.max(0, (rpm - 2600) / 1900));
  loops.tief.set(vol * (1 - x * 0.75) * (0.4 + load * 0.35), f / 63);
  loops.hoch.set(vol * x * (0.24 + load * 0.36), f / 88);
  const c = (inside ? 900 : 2200) + load * (inside ? 2200 : 6000) + rpm * 0.25;
  loops.tief.cut(c); loops.hoch.cut(c);
}
let hornO;
export function horn(on) {
  if (!ctx) return;
  if (on && !hornO) { hornO = [415, 520].map(f => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = f; g.gain.value = 0.1; o.connect(g); g.connect(master); o.start(); return o; }); }
  if (!on && hornO) { hornO.forEach(o => o.stop()); hornO = null; }
}
export function silence() { for (const k in loops) loops[k].set(0, 1); horn(false); }
