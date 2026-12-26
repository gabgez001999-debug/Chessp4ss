// Milo's telephone: out of the pocket, in the hand, on the screen. The rest of the game asks it three things:
// what the keys mean right now (grab, input), how he walks with it (walk) and where the picture comes from (cam).
import * as THREE from '../../vendor/three.js';
import { Cell } from '../char/held.js';
import { MOOD } from '../char/anim.js';
import { Screen } from './ui.js';
import { PhoneCam } from './cam.js';
import { Calls } from './calls.js';
import { clamp, damp, wrap, rnd } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), NAV = { up: 'up', down: 'down', left: 'left', right: 'right' };
export class Phone {
  constructor(g, app) { this.g = g; this.app = app; g.phone = this; this.on = false; this.cell = null; this.light = false; this.lk = 0; this.cam = new PhoneCam(this); this.calls = new Calls(this); this.ui = new Screen(this, app); this.t = 0; }
  get p() { return this.g.player; }
  /** sitting in a car: the car's loudspeaker does the talking, both hands stay where they are */
  get car() { return this.p?.inCar || null; }
  /** may he take it out now? '' or the reason why not */
  bar() { const p = this.p, g = this.g; if (!p || p.dead || g.cine?.on || g.control?.lock) return '-'; if (p.state === 'swim') return 'Nicht im Wasser.'; if (p.held?.s === 'B') return 'Beide Hände voll. Leg erst das Paket ab.'; if (this.car) return p.state === 'seat' && !p.ent ? '' : '-'; return p.state === 'foot' && !p.busy ? '' : '-'; }
  open(page = 'home') {
    const g = this.g, why = this.bar(); if (why) { if (why !== '-') g.hud?.tip(why, 2.5); return false; } if (this.on) { this.ui.go(page); return true; } this.on = true; g.audio?.voicePack('phone').catch(() => { }); this.click(1.4); g.control.zoom = 0;
    if (!this.car) { g.control.wp?.hide(true); if (this.p.held) this.p.held.drop?.(); this.cell = new Cell(this.p); g.sfx('cloth', this.p.pos, .25); } this.ui.show(page); return true;
  }
  /** back into the pocket; quick: it just vanishes (falls into water, cut scene) */
  close(quick) { if (!this.on) return; this.on = false; this.light = false; this.cam.close(); this.calls.over(); this.ui.hide(); const c = this.cell; this.cell = null; if (c) { if (quick) { c.end(); if (this.p?.held === c) c.drop(); } else { c.away(); this.g.sfx?.('cloth', this.p.pos, .2); } } const w = this.g.control?.wp; if (w && !this.car) this.g.after(quick ? 0 : .5, () => { if (!this.on && !this.p.inCar && this.g.control.wp === w) w.hide(false); }); }
  toggle() { if (this.on) { if (this.calls.live) this.calls.hang(); this.close(); } else if (this.calls.ring) this.calls.take(); else this.open(); }
  // ---------------------------------------------------------------- keys
  /** a key on the keyboard: true when it belongs to the telephone. Arrows choose, W A S D keep walking */
  grab(e) { if (!this.on || this.g.paused || this.g.cine?.on) return false; const k = e.code; if (k === 'Backspace') { this.back(); return true; } if (this.cam.on) { if (k === 'Enter' || k === 'KeyQ') { if (!e.repeat) this.cam.fire(); return true; } if (e.repeat) return ['KeyR', 'KeyV', 'KeyF', 'KeyE'].includes(k); if (k === 'KeyR') { this.cam.flip(); return true; } if (k === 'KeyV') { this.cam.mode(); return true; } if (k === 'KeyL') { this.cam.bulb(); return true; } if (k === 'KeyE' || k === 'KeyF') { this.cam.pose(); return true; } if (k === 'ArrowUp') { this.cam.zoomBy(1); return true; } if (k === 'ArrowDown') { this.cam.zoomBy(-1); return true; } if (k === 'ArrowLeft' || k === 'ArrowRight') { this.cam.flip(); return true; } return false; } const d = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k]; if (d) { this.ui.move(d); return true; } if (k === 'Enter') { if (!e.repeat) this.ui.ok(); return true; } return false; }
  /** before the person moves: take what belongs to the telephone out of this frame's input */
  input(I) {
    const h = I.hit, pad = I.mode === 'pad', car = !!this.car; if (h.phone || pad && h.lights && (!car || this.on)) { delete h.lights; this.toggle(); } if (!this.on) return; const eat = L => { for (const k of L) { delete h[k]; I.b[k] = 0; } };
    if (this.cam.on) { if (h.fire || h.trig || pad && h.jump) this.cam.fire(); if (h.aim || h.back) this.back(); if (pad) { if (h.reload) this.cam.flip(); if (h.enter) this.cam.mode(); if (h.cam) this.cam.pose(); if (h.map) this.cam.zoomBy(1); if (h.radio || h.horn) this.cam.flip(); if (h.map || h.radio || h.horn) eat(['map', 'radio', 'horn']); } if (h.next) this.cam.zoomBy(-1); if (h.prev) this.cam.zoomBy(1); eat(['fire', 'trig', 'aim', 'back', 'next', 'prev', 'reload', 'enter', 'jump', 'cam', 'aimT']); return; }
    if (pad) { if (h.map) this.ui.move('up'); if (h.radio) this.ui.move('left'); if (h.horn) this.ui.move('right'); if (h.jump) this.ui.ok(); if (h.fire) this.back(); eat(['map', 'radio', 'horn', 'jump', 'fire', 'trig', 'aim', 'aimT', 'next']); return; }
    if (car) return; if (I.mode === 'keys') { if (h.next) this.ui.move('down'); if (h.prev) this.ui.move('up'); if (h.fire) this.ui.ok(); if (h.aim) this.back(); } eat(['fire', 'trig', 'aim', 'next', 'prev', 'aimT', 'reload']);
  }
  back() { this.click(.8); if (this.cam.on) { this.cam.close(); this.ui.go('home'); } else if (this.calls.live || this.calls.ring) this.calls.hang(); else if (!this.ui.back()) this.close(); }
  /** after the controls have decided where he goes: thumbs on glass walk slowly */
  walk(p, w, I) {
    if (!this.on || !this.cell || p.state !== 'foot') return; const C = this.g.control, c = this.cam; w.speed = Math.min(w.speed, c.on ? 1.6 : 2.5); if (C.wp) C.wp.want = false; if (c.on) { const m = Math.hypot(I.mx, I.my); if (c.front) { const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw); w.x = -fx * I.my - fz * I.mx; w.z = -fz * I.my + fx * I.mx; w.yaw = wrap(C.yaw + Math.PI); } else w.yaw = C.yaw; if (m < .05) w.speed = 0; }
    else if (this.calls.live) w.yaw = null; this.cell.keep(w); p.anim.look = this.gaze();
  }
  gaze() { const c = this.cell; if (!c) return null; const e = c.sight || (c.mode === 'cam' ? c.eye : null); return e && a.copy(e); }
  // ---------------------------------------------------------------- every frame
  update(dt) {
    this.t += dt; const g = this.g, p = this.p; this.calls.update(dt); if (!this.on) { this.ui.update(dt); return; } if (!p || p.dead || g.cine?.on || g.control.lock || p.state !== 'foot' && !p.inCar || !p.inCar && !this.cell || p.inCar && this.cell) { const sw = p?.inCar || p?.state === 'swim' || p?.state === 'rag' || g.cine?.on || p?.dead; this.close(!!sw); this.ui.update(dt); return; }
    const c = this.cell; if (c && p.held !== c) { this.cell = null; this.close(true); return; } if (c) { c.lamp = this.light ? 1 : 0; c.mode = this.cam.on ? this.cam.front ? 'self' : 'cam' : this.calls.live ? 'call' : 'look'; this.cam.update(dt); } this.lk = damp(this.lk, this.light ? 1 : 0, 14, dt); this.ui.update(dt);
  }
  /** where the little lamp shines: from the back of the phone, along his way */
  beam(U, night) { const c = this.cell; if (!c || this.lk < .02) return false; const D = this.cam.on && !this.cam.front ? this.cam.dir : null; U.uBeam.value.set(c.eye.x, c.eye.y, c.eye.z, this.lk * (.16 + .34 * night)); if (D) U.uBeamD.value.set(D.x, D.y + .06, D.z).normalize(); else { const y = this.p.yaw; U.uBeamD.value.set(Math.sin(y), -.20, Math.cos(y)).normalize(); } return true; }
  after(dt) { this.cam.after(dt); this.ui.after(); }
  // ---------------------------------------------------------------- its small noises
  tone(f, t = .05, vol = .1, type = 'sine', at = 0, to = f) { const A = this.g.audio, c = A?.c; if (!c || !A.on) return; const o = c.createOscillator(), k = c.createGain(), t0 = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t0); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t0 + t); k.gain.setValueAtTime(0, t0); k.gain.linearRampToValueAtTime(vol, t0 + .004); k.gain.exponentialRampToValueAtTime(vol * .02 + 1e-5, t0 + t); o.connect(k); k.connect(A.ui); o.start(t0); o.stop(t0 + t + .02); }
  click(r = 1) { this.tone(1750 * r, .028, .075, 'triangle', 0, 900 * r); if (this.cell) this.cell.tap(); }
  /** little motor against the leg: two bursts and a chime */
  buzz() { const A = this.g.audio; for (const t of [0, .22]) this.tone(158, .15, .16, 'sawtooth', t, 150); this.tone(1318, .18, .10, 'sine', .02); this.tone(1760, .30, .10, 'sine', .15); A?.unlock?.(); }
  mood(m, t = 1.6) { const p = this.p; if (!p?.face) return; p.face.set(MOOD[m] || p.mood || {}); this.moodN = (this.moodN || 0) + 1; const n = this.moodN; this.g.after(t, () => { if (n === this.moodN && !p.dead) p.face.set(p.mood || {}); }); }
}
