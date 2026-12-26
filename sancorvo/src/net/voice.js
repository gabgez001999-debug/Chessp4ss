// Talking for real: the microphone goes out over the direct lines, the others are heard from the mouths of their figures.
// Close by like somebody next to you, far away like a walkie-talkie. Off until somebody switches it on, and never part of a film.
import { clamp, damp, smooth } from '../core/m.js';
/** how loud is it right now? 0 (a quiet room) … 1 (a full voice) */
const meter = (c, src) => { const a = c.createAnalyser(), d = new Float32Array(512); a.fftSize = 512; a.smoothingTimeConstant = 0; src.connect(a); const f = () => { a.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; f.rms = Math.sqrt(s / 512); return clamp((20 * Math.log10(f.rms + 1e-6) + 50) / 28); }; f.rms = 0; return f; };
const WHY = { NotAllowedError: 'Das Mikrofon ist gesperrt. Erlaube es in den Einstellungen deines Browsers für diese Seite.', NotFoundError: 'Hier ist kein Mikrofon angeschlossen.', NotReadableError: 'Das Mikrofon wird gerade von einer anderen App benutzt.' }; WHY.SecurityError = WHY.NotAllowedError; WHY.OverconstrainedError = WHY.NotFoundError;
export class Voice {
  constructor(g) { this.g = g; this.net = null; this.on = this.busy = false; this.lv = 0; this.V = new Map(); }
  /** a line that carries voices, and a browser that hands out a microphone */
  get can() { return !!this.net?.link?.talk && !!navigator.mediaDevices?.getUserMedia; }
  /** somebody can be heard, or could hear me */
  get live() { return this.on || this.V.size > 0; }
  // ---------------------------------------------------------------- my own
  /** '' when it is on, or the reason why not */
  async start() {
    if (this.on || this.busy || !this.can) return ''; const A = this.g.audio, net = this.net; let s; this.busy = true; A.session('play-and-record');
    try { s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); } catch (e) { A.session('playback'); return WHY[e?.name] || 'Das Mikrofon geht gerade nicht.'; } finally { this.busy = false; }
    const T = s.getAudioTracks()[0]; if (!T || this.net !== net || !this.can) { for (const t of s.getTracks()) t.stop(); A.session('playback'); return ''; } this.s = s; T.onended = () => { this.stop(); this.lost?.(); }; try { T.contentHint = 'speech'; } catch { } A.unlock(); try { this.src = A.c.createMediaStreamSource(s); this.m = meter(A.c, this.src); } catch { this.src = this.m = null; } this.on = true; net.link.talk(T); net.mike(true); return '';
  }
  stop() { if (!this.on) return; this.on = false; this.lv = 0; const A = this.g.audio, me = this.g.player; this.net?.link?.talk?.(null); this.net?.mike(false); for (const t of this.s.getTracks()) { t.onended = null; t.stop(); } this.src?.disconnect(); this.s = this.src = this.m = null; if (me) { me.mouth = 0; me.face.vol = 0; } A.session('playback'); A.unlock(); }
  // ---------------------------------------------------------------- theirs
  open(P, T) {
    const A = this.g.audio, c = A.c, G = v => { const n = c.createGain(); n.gain.value = v; return n; }, F = (t, f) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = .9; return b; }, ms = new MediaStream([T]), el = document.createElement('audio'); el.setAttribute('playsinline', ''); el.muted = true; el.srcObject = ms; el.play?.()?.catch?.(() => { });   // some browsers only let a stream flow while an element plays it
    const src = c.createMediaStreamSource(ms), near = G(0), far = G(0), out = G(1), pan = c.createPanner(), hp = F('highpass', 420), lp = F('lowpass', 2900); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 6; pan.rolloffFactor = .35; src.connect(near); near.connect(pan); pan.connect(out); src.connect(far); far.connect(hp); hp.connect(lp); lp.connect(out); out.connect(A.chat); const v = { T, el, src, near, far, out, H: { p: pan }, m: meter(c, src), lv: 0, dumb: 0, hot: -9 }; this.V.set(P.id, v); return v;
  }
  shut(id) { const v = this.V.get(id); if (!v) return; this.V.delete(id); v.src.disconnect(); v.out.disconnect(); v.el.srcObject = null; const P = this.net?.peers.get(id), p = P && this.net.rep(id, P.n)?.p; if (p) p.face.vol = 0; }
  /** who can be heard at the moment */
  talks(P) { const v = this.V.get(P.id); return !!v && !P.mute && this.g.t - v.hot < .45; }
  update(dt) {
    const g = this.g, A = g.audio, n = this.net, me = g.player, c = A?.c; if (!n || !c) return; if (this.on) { const l = this.m ? this.m() : 0; this.lv = damp(this.lv, l, l > this.lv ? 30 : 11, dt); me.mouth = this.lv; me.face.vol = this.lv; } let any = false;
    for (const id of [...this.V.keys()]) if (!n.peers.get(id)?.mic) this.shut(id); for (const P of n.players) {
      if (!P.mic) continue; const T = n.link.track?.(P.id); let v = this.V.get(P.id); if (v && v.T !== T) { this.shut(P.id); v = null; } if (!T) continue; if (!v) try { v = this.open(P, T); } catch { continue; } const p = n.rep(P.id, P.n)?.p, s = p ? p.head : P.s; if (!s) continue;
      const l = v.raw ? P.s?.talk ? .35 + .4 * Math.random() : 0 : v.m(); v.lv = damp(v.lv, l, l > v.lv ? 30 : 11, dt); if (v.lv > .14) { v.hot = g.t; if (!P.mute) any = true; } if (p) p.face.vol = v.lv; const d = A.dist(s), k = smooth(24, 42, d), t = c.currentTime; v.near.gain.setTargetAtTime(P.mute ? 0 : 1 - k, t, .08); v.far.gain.setTargetAtTime(P.mute ? 0 : k * .6, t, .08); A.at(v.H, s);
      // they talk, yet nothing comes out of the graph: let the element play it, without a place in the town
      if (!v.raw && P.s?.talk && v.m.rms < 1e-5 && (v.dumb += dt) > 1.5) { v.raw = true; v.el.muted = false; v.el.play?.()?.catch?.(() => { }); } if (v.raw) { v.el.muted = !!P.mute; try { v.el.volume = clamp(A.vol.voice * A.vol.all * (1 - k * .4)); } catch { } }
    } A.chatty = any;
  }
  /** out of the room */
  end() { this.stop(); for (const id of [...this.V.keys()]) this.shut(id); if (this.g.audio) this.g.audio.chatty = false; this.net = null; }
}
