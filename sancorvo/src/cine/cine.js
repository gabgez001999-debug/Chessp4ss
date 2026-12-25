// The director: scenes are async functions that place cameras, move people, speak lines and bend time.
import * as THREE from '../../vendor/three.js';
import { clamp, lerp, damp, smooth, noise1, wrap, rnd } from '../core/m.js';
import { ground } from '../world/layout.js';
import { MOOD } from '../char/anim.js';
import { icon } from '../ui/icons.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), SKIP = Symbol('skip'), quiet = p => { p.catch(() => { }); return p; };   // nobody has to wait for a shot or a line
export const EASE = { lin: k => k, io: k => k * k * (3 - 2 * k), in: k => k * k, out: k => 1 - (1 - k) * (1 - k), inout: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, expo: k => k >= 1 ? 1 : 1 - Math.pow(2, -9 * k) };
/** anything that names a place: [x,y,z], {x,y,z}, Person, Car, function(k) */
export function at(p, k, o) { if (!p) return null; if (typeof p === 'function') p = p(k); if (Array.isArray(p)) return o.set(p[0], p[1], p[2]); if (p.human) return o.copy(p.head); if (p.pos) return o.copy(p.pos); if (p.p && p.v) return o.set(p.p.x, p.p.y + .7, p.p.z); return o.set(p.x, p.y, p.z); }
export class Cine {
  constructor(g, app) {
    this.g = g; g.cine = this; this.on = false; this.t = 0; this.w = []; this.s = null; this.each = new Set(); this.pos = V(); this.look = V(); const e = this.el = document.createElement('button'); e.id = 'skip'; e.innerHTML = 'Überspringen'; e.dataset.skip = '1'; app.append(e); e.addEventListener('click', ev => { ev.stopPropagation(); this.skip(); }); const tap = ev => { if (this.on && !ev.target.closest?.('#menu')) this.tap(); }; app.addEventListener('pointerdown', tap); addEventListener('keydown', e => { if (!this.on || g.paused || this.free) return; if (['Space', 'Enter', 'Escape', 'KeyF', 'KeyE'].includes(e.code)) { e.preventDefault(); if (this.armed > 0) this.skip(); else this.tap(); } });
  }
  tap() { if (this.free) return; this.armed = 3.2; this.el.classList.add('on'); }
  skip() { if (!this.on || this.free || !this.tok || this.tok.dead) return; const t = this.tok; t.dead = true; this.g.audio?.hush(); for (const w of this.w.splice(0)) w.no(SKIP); }
  /** run a scene to its end or until skipped, then let it leave the world as the story needs it */
  async play(scene, ...arg) {
    const g = this.g, tok = this.tok = { dead: false }, C = new Ctx(this, tok), fx = g.pipe.fx, was = { bloom: fx.bloom, sat: fx.sat, contrast: fx.contrast, vig: fx.vig, grain: fx.grain, tint: fx.tint.clone(), lift: fx.lift.clone(), expo: g.expo }; this.on = true; this.armed = 0; this.s = null; this.free = false; g.slow = 1; if (g.control) g.control.lock = true; g.input?.flush(); g.hud?.tip(''); const wp = g.control?.wp; if (wp) { wp.want = false; wp.hide(true); } let skipped = false;
    try { await (scene.run || scene)(C, ...arg); } catch (e) { if (e !== SKIP) { console.error('scene', e); } skipped = true; }
    if (skipped || scene.blackout) { fx.fade = 0; g.hud?.fade(1, skipped ? .25 : .01); await new Promise(f => { this.after = f; this.aT = skipped ? .3 : .02; }); }
    tok.dead = true; for (const w of this.w.splice(0)) w.no(SKIP); this.each.clear(); g.slow = 1; g.timeScale = 1; g.audio?.hush(); await C.end(skipped); await scene.finish?.(C, skipped, ...arg); Object.assign(fx, { bloom: was.bloom, sat: was.sat, contrast: was.contrast, vig: was.vig, grain: was.grain, fade: 0, flash: 0, focus: 0, dofAmt: 0, aperture: 1, radial: 0, blur: .35 }); fx.tint.copy(was.tint); fx.lift.copy(was.lift); g.expo = was.expo; g.cam.up.set(0, 1, 0); this.on = false; this.el.classList.remove('on'); g.pipe.cut(); if (g.control) { g.control.lock = false; g.control.piv.copy(g.player.pos); g.control.wasCar = null; const w = g.control.wp; if (w) { g.player.weapon = w; w.hide(!!g.player.inCar); } } g.input?.flush(); g.trauma = 0; if (skipped || scene.blackout) g.hud?.fade(0, .5); return !skipped;
  }
  wait(t) { return quiet(new Promise((ok, no) => { if (this.tok.dead) return no(SKIP); this.w.push({ t: this.t + t, ok, no }); })); }
  update(dt, s) {
    if (this.after && (this.aT -= dt) < 0) { const f = this.after; this.after = null; f(); } if (!this.on) return; this.t += dt; if (this.armed > 0 && (this.armed -= dt) <= 0) this.el.classList.remove('on'); for (let i = this.w.length; i--;) { const w = this.w[i]; if (w.f ? w.f() : w.t <= this.t) { this.w.splice(i, 1); w.ok(); } } for (const f of this.each) if (f(dt, s) === false) this.each.delete(f);
  }
  camera(dt, s) {
    const g = this.g, S = this.s, cam = g.cam, fx = g.pipe.fx; if (!S) return; S.t += S.game ? s : dt; const k = clamp(S.t / S.dur), e = (EASE[S.ease] || EASE.io)(k); at(S.from, e, a); if (S.to) a.lerp(at(S.to, e, b), e); at(S.look, e, c); if (S.lookTo) c.lerp(at(S.lookTo, e, b), e); if (S.drift) { const t = this.t; a.x += noise1(t * .35, 1) * S.drift; a.y += noise1(t * .4, 2) * S.drift * .7; a.z += noise1(t * .33, 3) * S.drift; c.x += noise1(t * .5, 4) * S.drift * .6; c.y += noise1(t * .45, 5) * S.drift * .5; } if (S.soft && !S.first) { this.look.x = damp(this.look.x, c.x, S.soft, dt); this.look.y = damp(this.look.y, c.y, S.soft, dt); this.look.z = damp(this.look.z, c.z, S.soft, dt); } else this.look.copy(c); S.first = false; this.pos.copy(a);
    if (S.clear !== false) { const y = ground(a.x, a.z, a.y + .5) + .12; if (a.y < y && g.seaDepth(a.x, a.z) <= 0) a.y = y; } cam.position.copy(a); cam.up.set(0, 1, 0); if (S.up) at(S.up, e, cam.up); cam.lookAt(this.look); if (S.roll) cam.rotateZ(typeof S.roll === 'number' ? S.roll : S.roll(e)); const tall = cam.aspect < 1 ? lerp(1.32, 1, clamp((cam.aspect - .46) / .54)) : 1, f0 = S.fovTo ? lerp(S.fov, S.fovTo, e) : S.fov; g.fov = clamp(tall > 1 ? Math.atan(Math.tan(f0 * .00873) * tall) / .00873 : f0, 6, 100);
    const d = S.focus ? (typeof S.focus === 'number' ? S.focus : at(S.focus, e, b).distanceTo(a)) : this.look.distanceTo(a); fx.focus = S.cut ? d : damp(fx.focus, d, S.rack ?? 7, dt); fx.dofAmt = S.dof ?? .35; fx.aperture = 1; fx.blur = S.blur ?? .5; fx.bars = damp(fx.bars, (S.bars ?? 1) * (cam.aspect > 1.9 ? .085 : cam.aspect > 1 ? .115 : .055), S.cut ? 1e3 : 6, dt); fx.radial = damp(fx.radial, S.radial ?? 0, 6, dt); fx.ca = damp(fx.ca, S.ca ?? .3, 5, dt); if (S.cut) { S.cut = false; g.lensWet = S.lens ?? 0; g.pipe.cut(); } if (S.shake) g.trauma = Math.max(g.trauma, typeof S.shake === 'number' ? S.shake : S.shake(e)); if (k >= 1 && S.ok) { const f = S.ok; S.ok = null; f(); }
  }
}
/** what a scene can do */
class Ctx {
  constructor(m, tok) { this.m = m; this.g = m.g; this.tok = tok; this.cast = []; this.own = []; this.undo = []; }
  get dead() { return this.tok.dead; }
  chk() { if (this.tok.dead) throw SKIP; }
  wait(t) { return this.m.wait(t); }
  until(f, max = 30) { const m = this.m, end = m.t + max; return quiet(new Promise((ok, no) => { if (this.tok.dead) return no(SKIP); m.w.push({ f: () => f() || m.t > end, ok, no }); })); }
  each(f) { this.m.each.add(f); return f; }
  stop(f) { this.m.each.delete(f); }
  /** run something once the game clock has moved on, but only while the scene lives */
  in(t, f) { this.wait(t).then(f, () => { }); }
  /** a camera setup: {from,to,look,lookTo,fov,fovTo,dur,ease,focus,dof,shake,roll,drift,soft}; resolves when the move is over */
  shot(o) { this.chk(); const m = this.m, old = m.s; old?.ok?.(); m.s = { t: 0, dur: 4, fov: 40, ease: 'io', cut: !o.keep, first: true, ...o }; if (o.from === undefined && old) { const p = m.pos.clone(); m.s.from = p; m.s.cut = false; } return quiet(new Promise((ok, no) => { m.s.ok = ok; m.w.push({ f: () => !m.s?.ok || m.s.ok !== ok, ok, no }); })); }
  /** camera or target riding on a car, a person or the hand of one */
  rel(o, x, y, z) { const r = V(); return () => { if (o.toWorld) { const q = o.toWorld(x, y, z, {}); return r.set(q.x, q.y, q.z); } const s = Math.sin(o.yaw), k = Math.cos(o.yaw); return r.set(o.pos.x + k * x + s * z, o.pos.y + y, o.pos.z - s * x + k * z); }; }
  bone(p, n, x = 0, y = 0, z = 0) { const r = V(); return () => { p.bone(n, r); const s = Math.sin(p.yaw), k = Math.cos(p.yaw); r.x += k * x + s * z; r.y += y; r.z += -s * x + k * z; return r; }; }
  /** a small light that belongs to the scene and follows whatever it is given */
  lamp(p, col = 0xffd2a0, r = 1.8, k = .7) { const F = this.g.fx, v = V(), L = F.lamp({ x: 0, y: -99, z: 0 }, col, r, k), f = () => { if (L.off) { F.unlamp(L); return false; } at(p, 1, v); L.p.x = v.x; L.p.y = v.y; L.p.z = v.z; }; f(); this.each(f); this.undo.push(() => F.unlamp(L)); return L; }
  /** speak; waits for the length of the line plus gap */
  say(id, who, o) { return quiet(this.say_(id, who, o)); }
  async say_(id, who, o = {}) { this.chk(); const g = this.g, l = g.audio.lines[id]; if (!l) { console.warn('no line', id); return; } const p = g.audio.say(id, who, o); p?.catch?.(() => { }); if (!g.audio.c && who?.hero && l.l) { const m = this.m, t0 = m.t, A = l.p.get(l.l), k = l.names.length, d = []; for (let i = 0; i < l.n; i++) d.push(Array.from(A.subarray(i * k, i * k + k), v => v / 255)); who.face.speak({ fps: l.fps, names: l.names, d }, () => m.t - t0); } if (who?.face && MOOD[l.m] && o.mood !== 0) who.face.set(MOOD[o.mood || l.m]); if (o.ges !== 0) this.gesture(who, l.d, o.ges); await this.wait(l.d + (o.gap ?? .28)); }
  /** hands talk along, when they have nothing else to do */
  gesture(p, d, k = .7) { if (!p?.anim || p.state !== 'foot' || p.want.speed > .1 || p.held || p.anim.acts.length || d < 1.1 || Math.max(p.anim.hands.L.w, p.anim.hands.R.w) > .2) return; const n = p.gesN = ((p.gesN ?? 0) + 1) % 2, [from, to] = [[5.7, 8.3], [.1, 2.2]][n]; p.anim.play('talk', { mask: 'arms', from, to: Math.min(to, from + d * .85), rate: .85, weight: k, fade: .5, out: .6, loop: false }); }
  async actor(model, o = {}) { const p = await this.g.person(model, { hero: true, ...o }); if (this.tok.dead) { this.g.removePerson(p); throw SKIP; } p.star = true; p.friend = true; this.cast.push(p); return p; }
  async car(name, x, z, ry, o = {}) { const k = await this.g.car(name, x, o.y, z, ry, o); if (this.tok.dead) { this.g.removeCar(k); throw SKIP; } k.keep = true; this.own.push(k); return k; }
  /** keep somebody in the world after the scene */
  keep(o) { let i = this.cast.indexOf(o); if (i >= 0) this.cast.splice(i, 1); i = this.own.indexOf(o); if (i >= 0) this.own.splice(i, 1); return o; }
  mood(p, k) { p.face.set(typeof k === 'string' ? MOOD[k] : k); }
  look(p, t) { p.lookF && this.stop(p.lookF); if (!t) { p.anim.look = null; p.lookF = null; return; } const v = V(); p.lookF = this.each(() => { at(t, 1, v); p.anim.look = v; }); }
  play(p, n, o = {}) { return p.anim.play(n, { fade: .3, out: .35, ...o }); }
  /** go there; resolves on arrival */
  walk(p, x, z, speed = 1.35, o = {}) { p.exact = true; const w = p.want; this.each(() => { if (p.gone || p.goal !== T) return false; const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz); if (d < (o.r ?? .12 + speed * .05)) { w.speed = 0; T.done = true; if (o.yaw !== undefined) w.yaw = o.yaw; return false; } w.yaw = null; w.x = dx / d; w.z = dz / d; w.speed = d < .7 && !o.run ? Math.min(speed, .9) : speed; }); const T = p.goal = { done: false }; return this.until(() => T.done, o.max ?? 14); }
  turn(p, to) { p.want.speed = 0; p.want.yaw = typeof to === 'number' ? to : Math.atan2(at(to, 1, a).x - p.pos.x, a.z - p.pos.z); }
  slow(k) { this.g.slow = k; }
  /** picture effects for the length of the scene */
  grade(o) { const fx = this.g.pipe.fx; for (const k in o) { if (k === 'tint' || k === 'lift') fx[k].set(...o[k]); else if (k === 'expo') this.g.expo = o[k]; else fx[k] = o[k]; } }
  fade(to, t = .6) { const fx = this.g.pipe.fx, f0 = fx.fade; let k = 0; this.each(dt => { k += dt / Math.max(t, .001); fx.fade = lerp(f0, to, clamp(k)); return k < 1; }); return this.wait(t); }
  flash(k = 1, t = .35) { const fx = this.g.pipe.fx; fx.flash = k; let q = 0; this.each(dt => { q += dt / t; fx.flash = k * (1 - clamp(q)); return q < 1; }); }
  sfx(n, p, v, r, ref) { return this.g.sfx(n, p, v, r, ref); }
  score(k, o) { this.g.audio?.score(k, o); }
  title(t, s, col) { this.g.hud?.big(t, col, s, 4); }
  hour(h) { const g = this.g, was = g.hour; this.undo.push(() => { }); g.hour = h; }
  /** everything that belongs to the scene alone goes away */
  async end() { for (const p of this.cast) { p.voiceL?.stopLine?.(); this.g.removePerson(p); } for (const k of this.own) this.g.removeCar(k); this.cast.length = this.own.length = 0; for (const f of this.undo) f(); for (const p of this.g.people) { if (p.lookF) { p.lookF = null; p.anim.look = null; } p.goal = null; } }
}
/** slow flight along the shore behind the title */
export function drone(g) { const P = [[-60, 26, 420], [130, 20, 330], [60, 15, 262], [-120, 30, 250], [-300, 42, 200], [-420, 60, 90], [-300, 74, -40], [-120, 66, 120], [10, 40, 300], [-60, 26, 420]], L = [[-20, 10, 200], [-14, 10, 210], [-60, 14, 60], [-150, 20, 20], [-160, 30, -90], [-60, 40, -120], [60, 40, -90], [60, 24, -40], [-20, 12, 160], [-20, 10, 200]], n = P.length - 1, cr = new THREE.CatmullRomCurve3(P.map(p => V().set(...p)), true), cl = new THREE.CatmullRomCurve3(L.map(p => V().set(...p)), true); let t = 0; return { step(dt) { t += dt; const k = (t / 150) % 1; g.cam.position.copy(cr.getPoint(k)); cl.getPoint(k, a); g.cam.up.set(0, 1, 0); g.cam.lookAt(a); const tall = g.cam.aspect < 1; g.fov = tall ? 62 : 46; const fx = g.pipe.fx; fx.dofAmt = 0; fx.bars = damp(fx.bars, 0, 4, dt); fx.blur = .2; } }; }
