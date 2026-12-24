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

// ---------- Musik: kleine Komposition je Stimmung, live erzeugt ----------
const N = n => 440 * Math.pow(2, (n - 69) / 12);
const MOODS = {
  ruhig: { bpm: 76, ch: [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]], pad: 0.05, arp: 0.035 },
  spannung: { bpm: 92, ch: [[38, 50, 53, 57], [38, 50, 53, 58], [36, 48, 51, 55], [37, 49, 52, 58]], pad: 0.045, puls: 0.13, tick: 0.03 },
  action: { bpm: 142, ch: [[40, 52, 55, 59], [40, 52, 55, 59], [43, 50, 55, 58], [38, 50, 54, 57]], puls: 0.15, kick: 0.5, snare: 0.22, tick: 0.05, pad: 0.025 },
  sieg: { bpm: 84, ch: [[43, 55, 59, 62], [48, 55, 60, 64], [40, 55, 59, 64], [50, 57, 62, 66]], pad: 0.06, arp: 0.045, kick: 0.2 },
};
let mood = null, step = 0, nextT = 0, bus;
export function music(m) { if (m === mood) return; mood = m; step = 0; nextT = 0; if (bus && ctx) { const o = bus; o.gain.setTargetAtTime(0, ctx.currentTime, 0.4); setTimeout(() => o.disconnect(), 2500); bus = null; } }
export function musicTick() {
  if (!ctx || !mood || ctx.state !== 'running') return; const M = MOODS[mood], s = 60 / M.bpm / 4; if (!bus) { bus = ctx.createGain(); bus.gain.value = 0; bus.gain.setTargetAtTime(0.8, ctx.currentTime, 0.7); bus.connect(master); } if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.06;
  const o = (t, d, f, v, type, cut) => { const q = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; l.type = 'lowpass'; l.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(0.5, d * 0.25)); g.gain.linearRampToValueAtTime(0.0001, t + d); q.connect(l); l.connect(g); g.connect(bus); q.start(t); q.stop(t + d + 0.02); };
  const ns = (t, d, f, v, type) => { const q = ctx.createBufferSource(), g = ctx.createGain(), l = ctx.createBiquadFilter(); q.buffer = noiseBuf; l.type = type; l.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); q.connect(l); l.connect(g); g.connect(bus); q.start(t, Math.random() * 0.5); q.stop(t + d); };
  while (nextT < ctx.currentTime + 0.35) {
    const t = nextT, i = step % 16, c = M.ch[Math.floor(step / 16) % 4]; if (M.pad && i === 0) for (const n of c.slice(1)) { o(t, s * 17, N(n) * 1.003, M.pad, 'sawtooth', 700); o(t, s * 17, N(n) * 0.997, M.pad, 'triangle', 1500); } if (M.arp && i % 2 === 0) o(t, s * 3, N(c[1 + (step / 2 * 2 + (step >> 3)) % 3 | 0] + 12), M.arp, 'triangle', 2600);
    if (M.puls && (mood === 'action' ? i % 2 === 0 : i % 4 === 0 || i === 14)) o(t, s * 1.7, N(c[0] + (i === 14 ? 1 : i === 6 ? 12 : 0)), M.puls, 'sawtooth', 420); if (M.kick && i % (mood === 'sieg' ? 8 : 4) === 0) { const q = ctx.createOscillator(), g = ctx.createGain(); q.frequency.setValueAtTime(130, t); q.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(M.kick, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); q.connect(g); g.connect(bus); q.start(t); q.stop(t + 0.21); } if (M.snare && i % 8 === 4) ns(t, 0.16, 1800, M.snare, 'highpass'); if (M.tick && i % 2 === 0) ns(t, 0.035, 7500, M.tick, 'highpass'); step++; nextT += s;
  }
}
Object.assign(S, {
  klingel(v) { for (const d of [0, 0.4]) for (let i = 0; i < 6; i++) tone(ctx.currentTime + d + i * 0.045, 0.045, i % 2 ? 1320 : 1050, 0.13 * v, 'square'); }, piep(v) { tone(ctx.currentTime, 0.07, 1900, 0.13 * v, 'square'); }, sirene(v) { for (let i = 0; i < 6; i++) tone(ctx.currentTime + i * 0.55, 0.53, i % 2 ? 585 : 440, 0.09 * v, 'sawtooth'); },
  schlag(v) { tone(ctx.currentTime, 1.5, 62, 0.9 * v, 'sine', 28); noise(ctx.currentTime, 0.8, 130, 0.7, 0.8 * v, 'lowpass'); },
});
// ---------- Stimmen: Sprachausgabe des Geräts, sonst Gemurmel ----------
const synthV = window.speechSynthesis; let voice = null, talking = null;
const findVoice = () => { try { const l = synthV.getVoices(); voice = l.filter(v => /^de/i.test(v.lang))[0] || null; } catch (e) { voice = null; } }; if (synthV) { findVoice(); if (synthV.addEventListener) synthV.addEventListener('voiceschanged', findVoice); }
export function speak(text, L) {
  hush(); if (!ctx) return; if (voice) { try { const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; u.pitch = L.pitch; u.rate = L.rate; u.volume = 1; talking = { u, t: performance.now() }; const me = talking; u.onend = u.onerror = () => { if (talking === me) talking = null; }; synthV.speak(u); return; } catch (e) { talking = null; } }
  const n = Math.min(26, text.split(/[aeiouäöüy]+/i).length), b = L.pitch < 0.8 ? 92 : L.pitch > 1.2 ? 205 : 135; for (let i = 0; i < n; i++) { const t = ctx.currentTime + 0.1 + i * 0.145 / L.rate; tone(t, 0.12, b * (0.9 + Math.random() * 0.35), 0.075, 'sawtooth', b * 0.85); noise(t, 0.05, 1500 + Math.random() * 900, 3, 0.05); }
}
export const speaking = () => !!talking && performance.now() - talking.t < 12000;
export function hush() { talking = null; if (synthV) try { synthV.cancel(); } catch (e) { /* egal */ } }
