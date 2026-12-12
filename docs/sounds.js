// Board sounds synthesized with WebAudio: wooden clicks for moves, a sharper
// knock for captures, a ping for check and a chime for the end of the game.
let ctx = null;

export function unlockAudio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
}

function noiseBuffer() {
  const len = Math.floor(ctx.sampleRate * 0.12);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  return buf;
}

function click(t, { freq = 1700, q = 1.4, gain = 0.9, thump = 170, decay = 0.07 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer();
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass"; bp.frequency.value = freq; bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(t); src.stop(t + decay + 0.02);

  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(thump, t);
  osc.frequency.exponentialRampToValueAtTime(thump * 0.5, t + decay);
  const og = ctx.createGain();
  og.gain.setValueAtTime(gain * 0.6, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + decay);
  osc.connect(og).connect(ctx.destination);
  osc.start(t); osc.stop(t + decay + 0.02);
}

function tone(t, freq, dur = 0.18, gain = 0.25, type = "sine") {
  const osc = ctx.createOscillator();
  osc.type = type; osc.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

export function play(kind) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  switch (kind) {
    case "move": click(t); break;
    case "capture":
      click(t, { freq: 2600, q: 0.9, gain: 1.1, thump: 220, decay: 0.09 });
      click(t + 0.025, { freq: 1300, gain: 0.5, decay: 0.05 });
      break;
    case "castle": click(t); click(t + 0.11, { freq: 1500 }); break;
    case "check": click(t); tone(t + 0.02, 1046, 0.22, 0.2, "triangle"); break;
    case "promote": click(t); tone(t, 660, 0.12); tone(t + 0.1, 990, 0.2); break;
    case "start": tone(t, 523, 0.18, 0.2); tone(t + 0.14, 784, 0.3, 0.2); break;
    case "end":
      tone(t, 523, 0.3, 0.22); tone(t + 0.15, 659, 0.3, 0.22);
      tone(t + 0.3, 784, 0.6, 0.25); tone(t + 0.3, 1046, 0.6, 0.12);
      break;
  }
}
