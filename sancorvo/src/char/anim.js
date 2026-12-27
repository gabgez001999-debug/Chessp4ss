// Animation runtime: motion-capture clips, blending, look-at, aiming, foot and hand IK.
import * as THREE from '../../vendor/three.js';
import { loadPack, base } from '../core/assets.js';
import { qMul, qInvMul, qRot, qAxis, qNlerp, qBasis, qFromTo, clamp, lerp, damp, smooth, wrap, noise1, rnd, ease, ring } from '../core/m.js';
import { HANDS, mixHand } from './rig.js';

export const clips = {};
export let BONES = [], NB = 0, HIP = 1;
const UPPER = ['spine2', 'chest', 'neck1', 'neck2', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR'];
export const MASK = {};

class Clip {
  constructor(name, h, d) {
    const n = this.n = h.n, C = NB * 4 + 3, a = new Int16Array(d.length); this.name = name; this.fps = h.fps; this.loop = !!h.loop; this.speed = h.speed; this.steps = h.steps; this.prone = !!h.prone;
    for (let c = 0; c < C; c++) { let v = 0; for (let f = 0; f < n; f++) { v = (v + d[c * n + f]) << 16 >> 16; a[f * C + c] = v; } }
    this.a = a; this.C = C; this.dur = (this.loop ? n : n - 1) / h.fps;
  }
  /** t in seconds */
  sample(t, out) {
    let f = t * this.fps, i, j; const { n, a, C } = this;
    if (this.loop) { f %= n; if (f < 0) f += n; i = Math.floor(f); j = (i + 1) % n; } else { f = clamp(f, 0, n - 1); i = Math.floor(f); j = Math.min(i + 1, n - 1); }
    const u = f - i, v = 1 - u, A = i * C, B = j * C, q = out.q;
    for (let k = 0; k < NB * 4; k += 4) {
      let x = a[A + k] * v + a[B + k] * u, y = a[A + k + 1] * v + a[B + k + 1] * u, z = a[A + k + 2] * v + a[B + k + 2] * u, w = a[A + k + 3] * v + a[B + k + 3] * u;
      if (this.loop && j === 0 && a[A + k] * a[B + k] + a[A + k + 1] * a[B + k + 1] + a[A + k + 2] * a[B + k + 2] + a[A + k + 3] * a[B + k + 3] < 0) { x = a[A + k] * v - a[B + k] * u; y = a[A + k + 1] * v - a[B + k + 1] * u; z = a[A + k + 2] * v - a[B + k + 2] * u; w = a[A + k + 3] * v - a[B + k + 3] * u; }
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); q[k] = x * l; q[k + 1] = y * l; q[k + 2] = z * l; q[k + 3] = w * l;
    }
    const o = NB * 4; for (let k = 0; k < 3; k++) out.r[k] = (a[A + o + k] * v + a[B + o + k] * u) / 8192;
    return out;
  }
}
export async function loadClips() {
  const p = await loadPack(base + 'anim/clips.z.json'); BONES = p.h.bones; NB = BONES.length; HIP = p.h.hip;
  MASK.upper = BONES.map(b => UPPER.includes(b) ? 1 : b === 'spine1' ? .5 : 0); MASK.arms = BONES.map(b => /clav|arm|fore|hand/.test(b) ? 1 : 0); MASK.armL = BONES.map(b => /(clav|arm|fore|hand)L/.test(b) ? 1 : 0); MASK.armR = BONES.map(b => /(clav|arm|fore|hand)R/.test(b) ? 1 : 0);
  for (const k in p.h.clips) clips[k] = new Clip(k, p.h.clips[k], p.get(p.h.clips[k].d));
  return clips;
}
export class Pose {
  constructor() { if (!NB) throw new Error('Pose before the clips'); this.q = new Float32Array(NB * 4); this.r = new Float32Array(3); for (let i = 3; i < NB * 4; i += 4) this.q[i] = 1; }
  copy(p) { this.q.set(p.q); this.r.set(p.r); return this; }
  mix(p, t, mask) {
    if (t <= 0) return this; const q = this.q;
    for (let i = 0; i < NB; i++) { const w = mask ? t * mask[i] : t; if (w > 0) qNlerp(q, i * 4, q, i * 4, p.q, i * 4, w); }
    if (!mask) for (let k = 0; k < 3; k++) this.r[k] += (p.r[k] - this.r[k]) * t;
    return this;
  }
}

const Q = new Float32Array(40), V = new Float32Array(12), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), tmpHand = mixHand(HANDS.open, HANDS.open, 0);

/** What a hand should do this frame. Set by weapons, cars, cutscenes. */
class HandGoal {
  constructor() { this.w = 0; this.tw = 0; this.pos = new THREE.Vector3(); this.q = new Float32Array([0, 0, 0, 1]); this.off = [0, 0, 0]; this.pole = null; this.pose = HANDS.relaxed; this.poseW = 0; this.cur = mixHand(HANDS.relaxed, HANDS.relaxed, 0); this.speed = 10; this.key = null; this.bend = null; this.gl = 0; this.gd = .26; this.mp = new THREE.Vector3(); this.mq = new Float32Array(4); this.mo = [0, 0, 0]; this.gp = new THREE.Vector3(); this.gq = new Float32Array(4); this.go = [0, 0, 0]; }
}

/** degrees the hanging arms keep off a thick coat */
const ROOM = { milo: 9, kane: 9, goon: 6, cop: 4, m2: 4, m3: 4, m4: 4 };
export class Animator {
  constructor(human, { style = 'walk', seed = rnd() * 1000 } = {}) {
    this.h = human; this.rig = human.rig; this.def = human.model.def; this.map = Int16Array.from(BONES, b => this.def.idx[b]); this.k = this.def.hipH / HIP; this.style = style; this.seed = seed; this.armOut = (ROOM[human.model.name] || 0) * Math.PI / 180;
    this.base = new Pose(); this.tmp = new Pose(); this.out = new Pose(); this.phase = rnd(); this.idleT = rnd() * 5; this.idle = 'idle'; this.speed = 0; this.acts = []; this.lookW = 0; this.lookT = new THREE.Vector3(0, 1.6, 5); this.look = null; this.lookYaw = 0; this.lookPitch = 0;
    this.aim = null; this.aimW = 0; this.aimYaw = 0; this.aimPitch = 0; this.lean = 0; this.leanF = 0; this.hands = { L: new HandGoal(), R: new HandGoal() }; this.time = 0; this.footY = [0, 0]; this.drop = 0; this.ground = null; this.onStep = null; this.crouch = 0; this.extra = null; this.breath = 1; this.eye = { y: 0, p: 0, t: 0, ty: 0, tp: 0 }; this.stagger = new Float32Array(3); this.sway = 0; this.legYaw = 0; this.anc = {}; this.sx = this.sz = 0;
  }
  i(n) { return this.def.idx[n]; }
  /**
   * Play a clip on top of locomotion. o: {fade, out, rate, mask, from, to, hold, end}
   */
  play(name, o = {}) {
    const c = clips[name]; if (!c) return null; const a = { c, name, t: o.from ?? 0, rate: o.rate ?? 1, w: 0, tw: o.weight ?? 1, fade: o.fade ?? .15, out: o.out ?? .22, mask: o.mask ? MASK[o.mask] : null, to: o.to ?? c.dur, hold: o.hold ?? false, end: o.end, loop: o.loop ?? c.loop, done: false, root: o.root ?? false, flat: o.flat ?? false, k: o.key };
    if (!o.add) for (const b of this.acts) if (!!b.mask === !!a.mask) { b.stop = true; b.out = a.fade; }
    this.acts.push(a); return a;
  }
  stop(name, out) { for (const a of this.acts) if (!name || a.name === name) { a.stop = true; if (out !== undefined) a.out = out; } }
  playing(name) { return this.acts.some(a => a.name === name && !a.stop); }

  /** standing around: the plain idle only breathes and shifts weight; its scratching gesture would come back every four seconds */
  still(n, t, out) { clips[n].sample(n === 'idle' ? .72 + .62 * Math.sin(t * .85) : t, out); if (n !== 'idle') this.shift(this.anc[n] ??= {}, out.r); return out; }
  /** who steps about on the spot takes the whole person along (sx, sz: metres this frame, in the figure's own directions), so the body never leaves its collider */
  shift(A, r, w = 1) { if (!(this.time - A.t < .4)) { A.x = r[0]; A.z = r[2]; } A.t = this.time; const x = r[0] - A.x, z = r[2] - A.z, e = Math.hypot(x, z); if (e > .07) { const k = 1 - .07 / e; A.x += x * k; A.z += z * k; this.sx += x * k * w * this.k; this.sz += z * k * w * this.k; } r[0] -= A.x; r[2] -= A.z; }
  loco(dt) {
    const s = this.speed, B = this.base, T = this.tmp, run = clips.run, jog = clips.jog, walk = clips[this.style];
    // two neighbouring gaits share one phase, so feet never fight each other
    const vW = walk.speed, vJ = jog.speed, vR = run.speed * 1.18; let a, b, u;
    if (s < vW) { a = null; b = walk; u = clamp(s / (vW * .55)); } else if (s < vJ) { a = walk; b = jog; u = smooth(vW * 1.05, vJ * .9, s); } else { a = jog; b = run; u = smooth(vJ, vR, s); }
    const cyc = a ? lerp(a.speed * a.dur, b.speed * b.dur, u) : b.speed * b.dur * lerp(.62, 1, clamp(s / vW)); const rate = Math.max(s, .0) / cyc, p0 = this.phase; this.phase = (this.phase + rate * dt) % 1;
    if (this.onStep && s > .3) { if (this.phase < p0) this.onStep('L', s); if (p0 < .5 && this.phase >= .5) this.onStep('R', s); }
    this.idleT += dt;
    if (a) { a.sample(this.phase * a.dur, B); if (u > 0) { b.sample(this.phase * b.dur, T); B.mix(T, u); } }
    else { this.still(this.idle, this.idleT, B); this.sx *= 1 - u; this.sz *= 1 - u; if (u > 0) { b.sample(this.phase * b.dur, T); B.mix(T, u); } }
  }

  update(dt) {
    this.time += dt; this.sx = this.sz = 0; const { rig, base: B, tmp: T, def } = this, lq = rig.lq; if (!this.noLoco) this.loco(dt);
    for (let i = 0; i < this.acts.length; i++) {
      const a = this.acts[i]; a.t += dt * a.rate; const past = !a.loop && a.t >= a.to;
      if (past && !a.done) { a.done = true; a.end?.(); if (!a.hold) a.stop = true; }
      a.w = a.stop ? a.w - dt / Math.max(a.out, .01) : Math.min(a.tw, a.w + dt / Math.max(a.fade, .001)); if (a.w <= 0 && a.stop) { this.acts.splice(i--, 1); continue; }
      a.c.sample(a.loop ? a.t : Math.min(a.t, a.to), T); if (a.root) { T.r[0] = T.r[2] = 0; } else if (a.loop && !a.mask) { const k = ease(clamp(a.w)); this.sx *= 1 - k; this.sz *= 1 - k; this.shift(a.an ??= {}, T.r, k); } if (a.flat) T.r[1] = HIP; B.mix(T, ease(clamp(a.w)), a.mask);
    }
    this.extra?.(B, dt);
    const m = this.map; for (let i = 0; i < NB; i++) { const o = m[i] * 4, s = i * 4; lq[o] = B.q[s]; lq[o + 1] = B.q[s + 1]; lq[o + 2] = B.q[s + 2]; lq[o + 3] = B.q[s + 3]; }
    const sn = this.snap; let sk = 0; if (sn) { sn.t += dt / sn.d; if (sn.t >= 1) this.snap = null; else { sk = 1 - ease(sn.t); qBlend(lq, sn.q, sk, def.n); } }
    rig.root[0] = B.r[0] * this.k; rig.root[1] = B.r[1] * this.k; rig.root[2] = B.r[2] * this.k; if (sk) for (let i = 0; i < 3; i++) rig.root[i] += (sn.r[i] - rig.root[i]) * sk;
    this.procedural(dt); rig.fk(); this.feet(dt); this.doAim(dt); this.gun?.brace(); this.doLook(dt); this.post?.(dt); this.hold?.(dt); this.gun?.fit(dt); this.doHands(dt); this.guard?.(dt); rig.twist(); rig.write();
  }
  /** freeze the current pose and blend out of it over d seconds */
  freeze(d = .35) { this.snap = { q: this.rig.lq.slice(), r: this.rig.root.slice(), t: 0, d }; return this.snap; }
  /** local extra rotation (axis angle in parent space) */
  add(b, x, y, z, a) { const o = this.i(b) * 4, l = this.rig.lq; qAxis(Q, 0, x, y, z, a); qMul(Q, 4, Q, 0, l, o); l[o] = Q[4]; l[o + 1] = Q[5]; l[o + 2] = Q[6]; l[o + 3] = Q[7]; }
  procedural(dt) {
    const t = this.time, br = Math.sin(t * (1.6 + this.breath * .5)) * .012 * this.breath; this.add('chest', 1, 0, 0, -br); this.add('clavL', 0, 0, 1, br * 1.2); this.add('clavR', 0, 0, 1, -br * 1.2); this.add('neck1', 1, 0, 0, br * .7);
    if (this.lean) { this.add('hips', 0, 0, 1, this.lean); this.add('spine2', 0, 0, 1, -this.lean * .45); } if (this.leanF) this.add('spine1', 1, 0, 0, this.leanF); if (this.blade > .002) { const k = this.blade; this.add('hips', 0, 1, 0, -.30 * k * (1 - clamp(this.speed / 1.2))); } if (this.wring) { const k = this.wring; this.add('spine2', 0, 1, 0, k * .5); this.add('chest', 0, 1, 0, k * .5); this.add('neck1', 0, 1, 0, -k * .8); } if (this.slouch) { const k = this.slouch; this.add('hips', 1, 0, 0, -k); this.add('spine2', 1, 0, 0, k * .55); this.add('chest', 1, 0, 0, k * .50); this.add('neck1', 1, 0, 0, -k * .10); }
    const fl = this.flinch; if (fl) { for (let i = 0; i < 3; i++) { const o = ring(fl.x[i], fl.v[i], 210, 17, dt); fl.x[i] = o[0]; fl.v[i] = o[1]; } this.add('spine2', 1, 0, 0, fl.x[0] * .6); this.add('spine2', 0, 0, 1, fl.x[1] * .6); this.add('head', 1, 0, 0, fl.x[0] * .8); this.add('head', 0, 1, 0, fl.x[2]); this.add('head', 0, 0, 1, fl.x[1] * .7); }
    if (this.call || this.ck > .002) { if (this.call) this.cq = this.call; const A = this.cq, k = this.ck = damp(this.ck || 0, this.call ? 1 : 0, 9, dt); this.call = null; this.add('clavR', 0, 1, 0, -A[1] * k); this.add('clavR', 0, 0, 1, -A[0] * k); for (const b of ['neck1', 'head']) { this.add(b, 1, 0, 0, A[3] * k * .5); this.add(b, 0, 0, 1, A[2] * k * .5); this.add(b, 0, 1, 0, A[4] * k * .5); } }
    // thick sleeves need a little room beside the coat, as long as the arm hangs
    const go = this.gunOut || 0; if (this.armOut || go) for (const s of 'LR') { const u = this.i('arm' + s) * 3, e = this.i('fore' + s) * 3, W = this.rig.wp, d_ = (W[u + 1] - W[e + 1]) / this.def.len[e / 3], k = clamp(d_ * 2 - .9), kg = clamp(d_ * 2.5 - .5); if (kg > 0) this.add('arm' + s, 0, 0, 1, s === 'L' ? this.armOut * k : -this.armOut * k - go * kg); }
    if (this.legYaw) { this.add('hips', 0, 1, 0, this.legYaw); this.add('spine1', 0, 1, 0, -this.legYaw * .5); this.add('spine2', 0, 1, 0, -this.legYaw * .5); }
    if (this.crouch > .001) { this.rig.root[1] -= this.crouch * .42 * this.k; this.add('spine1', 1, 0, 0, this.crouch * .35); this.add('chest', 1, 0, 0, this.crouch * .15); }
  }
  /** Plant the feet on uneven ground. ground(x,z) = world height, NaN when there is none. */
  feet(dt) {
    const { rig } = this, g = this.h.group; if (!this.ground && this.crouch < .001) return; const W = rig.wp, off = this.footY, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), aL = this.i('footL'), aR = this.i('footR'), k = this.ground && !this.air ? 1 : 0;
    const bind = this.def.bind; let lo = 0; const tgt = [];
    [aL, aR].forEach((f, n) => {
      const x = W[f * 3], y = W[f * 3 + 1], z = W[f * 3 + 2]; let o = 0; if (k) { const h = this.ground(g.position.x + x * c + z * s, g.position.z - x * s + z * c); if (h === h) o = clamp(h - g.position.y, -.42, .5); }
      off[n] = damp(off[n], o, 14, dt); lo = Math.min(lo, off[n]); tgt.push(x, y + this.crouch * .42 * this.k, z);
    });
    this.drop = damp(this.drop, lo, 12, dt); if (Math.abs(this.drop) < 1e-4 && Math.abs(off[0]) < 1e-3 && Math.abs(off[1]) < 1e-3 && this.crouch < .001) return;
    rig.root[1] += this.drop; rig.fk();
    ['L', 'R'].forEach((S, n) => {
      const f = n ? aR : aL, th = this.i('thigh' + S), ca = this.i('calf' + S); let y = tgt[n * 3 + 1] + off[n]; y = Math.max(y, off[n] + bind[f * 3 + 1] * .92); Q.set(rig.wq.subarray(f * 4, f * 4 + 4), 20);
      rig.ik(th, ca, f, tgt[n * 3], y, tgt[n * 3 + 2], 1, W[ca * 3] * 1.0 + (n ? -.03 : .03), W[ca * 3 + 1], W[ca * 3 + 2] + .4); rig.setWorld(f, Q, 20);
    });
  }
  /** world point -> model space */
  local(v, out) { const g = this.h.group; out.copy(v).sub(g.position); const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), x = out.x, z = out.z; if (g.rotation.x || g.rotation.z) { v5.copy(out).applyQuaternion(q5.copy(g.quaternion).invert()); return out.copy(v5); } return out.set(x * c - z * s, out.y, x * s + z * c); }
  doAim(dt) {
    this.aimW = damp(this.aimW, this.aim ? 1 : 0, this.aim ? 14 : 9, dt); if (this.aimW < .005) return; const { rig } = this, w = this.aimW;
    if (this.aim) { this.local(this.aim, v1); const c = this.i('chest') * 3, W = rig.wp; v1.x -= W[c]; v1.y -= W[c + 1] + .12; v1.z -= W[c + 2]; this.aimYaw = clamp(Math.atan2(v1.x, v1.z), -1.6, 1.6); this.aimPitch = clamp(Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -1.1, 1.1); }
    const y = (this.aimYaw + (this.aimOff ?? 0)) * w, p = -this.aimPitch * w, f = this.i('spine1'), ch = [['spine1', .3, .2], ['spine2', .35, .3], ['chest', .35, .4]]; 
    // straighten the upper body first, then turn it towards the target
    qRot(V, 0, rig.wq, this.i('chest') * 4, 0, 0, 1); const cy = Math.atan2(V[0], V[2]) * w * .85, cp = Math.asin(clamp(V[1], -1, 1)) * w * .7;
    for (const [n, a, b] of ch) { const i = this.i(n); qAxis(Q, 0, 0, 1, 0, y * a - cy * a); qAxis(Q, 4, Math.cos(this.aimYaw), 0, -Math.sin(this.aimYaw), p * b + cp * a); qMul(Q, 8, Q, 4, Q, 0); rig.turn(i, Q, 8); }
  }
  doLook(dt) {
    const { rig } = this, hd = this.i('head'); let ty = 0, tp = 0; const on = this.look; this.lookW = damp(this.lookW, on ? this.lookAmt ?? 1 : 0, 6, dt);
    if (on) { this.local(on.isVector3 ? on : on.getWorldPosition(v2), v1); const W = rig.wp, o = hd * 3; v1.x -= W[o]; v1.y -= W[o + 1] + .08; v1.z -= W[o + 2]; ty = Math.atan2(v1.x, v1.z); tp = Math.atan2(v1.y, Math.hypot(v1.x, v1.z)); }
    if (this.lookW < .005 && !on) { this.eyes(dt, 0, 0); return; }
    // heading and pitch of the head right now
    qRot(V, 0, rig.wq, this.i('chest') * 4, 0, 0, 1); const by = Math.atan2(V[0], V[2]); qRot(V, 0, rig.wq, hd * 4, 0, 0, 1); const hy = Math.atan2(V[0], V[2]), hp = Math.asin(clamp(V[1], -1, 1));
    let dy = clamp(wrap(ty - by), -1.15, 1.15); if (Math.abs(wrap(ty - by)) > 2.2) dy = 0; dy = wrap(by + dy - hy); const dp = clamp(tp, -.7, .7) - hp;
    this.lookYaw = damp(this.lookYaw, on ? dy * .85 : 0, 7, dt); this.lookPitch = damp(this.lookPitch, on ? dp * .92 : 0, 7, dt); if (!isFinite(this.lookYaw + this.lookPitch)) this.lookYaw = this.lookPitch = 0; const a = this.lookYaw * this.lookW, b = -this.lookPitch * this.lookW, sx = Math.cos(hy), sz = -Math.sin(hy);
    for (const [n, k] of [['neck1', .25], ['neck2', .3], ['head', .45]]) { qAxis(Q, 0, 0, 1, 0, a * k); qAxis(Q, 4, sx, 0, sz, b * k); qMul(Q, 8, Q, 4, Q, 0); rig.turn(this.i(n), Q, 8); }
    this.eyes(dt, wrap(dy - a), dp + b);
  }
  eyes(dt, y, p) {
    const e = this.eye; e.t -= dt; if (e.t < 0) { e.t = .5 + rnd() * 2.2; const k = this.look ? .035 : .14; e.ty = (rnd() - .5) * 2 * k; e.tp = (rnd() - .5) * k; }
    e.y = damp(e.y, clamp(y + e.ty, -.5, .5), 45, dt); e.p = damp(e.p, clamp(p + e.tp, -.35, .3), 45, dt); if (!isFinite(e.y + e.p)) e.y = e.p = 0; const { rig } = this;
    for (const s of 'LR') { const i = this.i('eye' + s); if (i === undefined) continue; qAxis(Q, 0, 0, 1, 0, e.y); qAxis(Q, 4, 1, 0, 0, -e.p); qMul(rig.lq, i * 4, Q, 0, Q, 4); rig.bone(i); }
  }
  /**
   * Ask a hand to be somewhere. pos/quat describe the grip point in WORLD space (quat = grip frame, see solveGrip),
   * off = where that point sits in the hand (grip frame, metres from the middle knuckle).
   * key = what is being held: when it changes, the hand travels over there instead of jumping.
   */
  reach(s, pos, q, { off = [0, .02, -.01], pose, speed = 12, pole = null, w = 1, local = false, key = null, glide = .26, arc = 0, bend = null } = {}) { const g = this.hands[s]; g.bend = bend; if (key && g.key && g.key !== key && g.w > .3) { g.gl = 1; g.gd = glide; g.arc = arc; g.gp.copy(g.mp); g.gq.set(g.mq); for (let i = 0; i < 3; i++) g.go[i] = g.mo[i]; } g.key = key; g.tw = w; g.pos.copy(pos); g.q[0] = q.x; g.q[1] = q.y; g.q[2] = q.z; g.q[3] = q.w; g.off = off; g.speed = speed; g.pole = pole; g.isLocal = local; if (pose) { g.pose = pose; g.poseW = 1; } }
  release(s, speed = 8) { const g = this.hands[s]; if (g.gl > 0 && g.tw) { /* in the middle of a glide: fade from where the hand is, not from where it was going */ g.pos.copy(g.mp); for (let i = 0; i < 4; i++) g.q[i] = g.mq[i]; g.off = [...g.mo]; g.isLocal = true; } g.tw = 0; g.key = null; g.gl = 0; g.speed = speed; g.pose = HANDS.relaxed; g.poseW = 0; }
  pose(s, pose, w = 1) { const g = this.hands[s]; g.pose = pose; g.poseW = w; }
  /** where the wrist has to be (model space) so that the hand holds world point pos with grip frame q */
  /** take a hand over exactly where it is now: the next reach glides on from there */
  seize(s) { const g = this.hands[s]; if (g.w > .3 && g.key) return; const { rig } = this, h = this.i('hand' + s), H = this.def.hand[s], W = rig.wp, B = rig.wq; q5.set(B[h * 4], B[h * 4 + 1], B[h * 4 + 2], B[h * 4 + 3]); v5.set(H.mcp.x, H.mcp.y, H.mcp.z).applyQuaternion(q5); g.mp.set(W[h * 3] + v5.x, W[h * 3 + 1] + v5.y, W[h * 3 + 2] + v5.z); q6.set(H.q[0], H.q[1], H.q[2], H.q[3]).premultiply(q5); g.mq[0] = q6.x; g.mq[1] = q6.y; g.mq[2] = q6.z; g.mq[3] = q6.w; for (let i = 0; i < 3; i++) g.mo[i] = 0; g.w = g.tw = 1; g.gl = 0; g.key = 'here'; }
  wrist(s, pos, q, off, pose, out) { const H = this.def.hand[s], m = H.mcp; q5.copy(this.h.group.quaternion).invert(); q6.copy(q).premultiply(q5); this.local(pos, out); v5.set((off[0]) * (s === 'L' ? 1 : -1), off[1] + (pose?.lift || 0), off[2]).applyQuaternion(q6); out.sub(v5); q5.set(-H.q[0], -H.q[1], -H.q[2], H.q[3]).premultiply(q6); return out.sub(v5.set(m.x, m.y, m.z).applyQuaternion(q5)); }
  doHands(dt) {
    const { rig, def } = this, G = this.h.group;
    for (const s of 'LR') {
      const g = this.hands[s], H = def.hand[s]; g.w = damp(g.w, g.tw, g.speed, dt); if (g.tw === 1 && g.w > .995) g.w = 1;
      if (g.w > .004) {
        const a = this.i('arm' + s), f = this.i('fore' + s), h = this.i('hand' + s), c = this.i('clav' + s);
        if (g.isLocal) { v1.copy(g.pos); Q.set(g.q, 0); } else { this.local(g.pos, v1); q5.copy(G.quaternion).invert(); q6.set(g.q[0], g.q[1], g.q[2], g.q[3]).premultiply(q5); Q[0] = q6.x; Q[1] = q6.y; Q[2] = q6.z; Q[3] = q6.w; }
        const O = g.mo, lf = g.pose?.lift || 0; O[0] = g.off[0]; O[1] = g.off[1] + lf; O[2] = g.off[2]; g.gap = 0; if (g.gl > 0) { g.gl = Math.max(0, g.gl - dt / g.gd); const k = ease(g.gl); g.gap = k * v1.distanceTo(g.gp); v1.lerp(g.gp, k); qNlerp(Q, 0, Q, 0, g.gq, 0, k); for (let i = 0; i < 3; i++) O[i] += (g.go[i] - O[i]) * k; O[1] += 4 * k * (1 - k) * (g.arc || 0); } g.mp.copy(v1); for (let i = 0; i < 4; i++) g.mq[i] = Q[i];
        // bone rotation that brings the hand's own grip frame onto the wanted one
        Q[4] = -H.q[0]; Q[5] = -H.q[1]; Q[6] = -H.q[2]; Q[7] = H.q[3]; qMul(Q, 8, Q, 0, Q, 4);
        // wrist = grip point - R * (knuckle offset + point inside the grip frame)
        const m = H.mcp; qRot(V, 0, Q, 8, m.x, m.y, m.z); const ox = O[0] * (s === 'L' ? 1 : -1); qRot(V, 3, Q, 0, ox, O[1], O[2]); const x = v1.x - V[0] - V[3], y = v1.y - V[1] - V[4], z = v1.z - V[2] - V[5];
        // the shoulder girdle helps with far reaches
        const W = rig.wp, dx = x - W[a * 3], dy = y - W[a * 3 + 1], dz = z - W[a * 3 + 2], L = def.len[a] + def.len[f], D = Math.hypot(dx, dy, dz); /* how far it still is */ g.gap = Math.max(g.gap, (1 - g.w) * Math.hypot(x - W[h * 3], y - W[h * 3 + 1], z - W[h * 3 + 2])); if (D > L * .9) { const k = clamp((D / L - .9) * 1.6, 0, .32) * g.w; const cx = W[a * 3] - W[c * 3], cy = W[a * 3 + 1] - W[c * 3 + 1], cz = W[a * 3 + 2] - W[c * 3 + 2], cl = Math.hypot(cx, cy, cz); qFromTo(Q, 16, cx / cl, cy / cl, cz / cl, ...norm(cx / cl + dx / D * k, cy / cl + dy / D * k, cz / cl + dz / D * k)); rig.turn(c, Q, 16); }
        let px, py, pz; const sg = s === 'L' ? 1 : -1; if (g.pole) { this.local(g.pole, v2); px = v2.x; py = v2.y; pz = v2.z; } else { const B = g.bend; px = W[a * 3] + sg * (B ? B[0] : .28); py = W[a * 3 + 1] + (B ? B[1] : -.55); pz = W[a * 3 + 2] + (B ? B[2] : -.12); }
        if (g.w < .985) {   // the elbow turns over from where the clip has it to where the goal wants it
          const W = rig.wp, S = a * 3, E = f * 3, H3 = h * 3, sx = W[S], sy = W[S + 1], sz = W[S + 2]; let ax = W[H3] - sx, ay = W[H3 + 1] - sy, az = W[H3 + 2] - sz, k = 1 / (Math.hypot(ax, ay, az) || 1); ax *= k; ay *= k; az *= k; let ex = W[E] - sx, ey = W[E + 1] - sy, ez = W[E + 2] - sz; k = ex * ax + ey * ay + ez * az; ex -= ax * k; ey -= ay * k; ez -= az * k; const el = Math.hypot(ex, ey, ez);
          if (el > .004) { let nx = W[H3] + (x - W[H3]) * g.w - sx, ny = W[H3 + 1] + (y - W[H3 + 1]) * g.w - sy, nz = W[H3 + 2] + (z - W[H3 + 2]) * g.w - sz; k = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= k; ny *= k; nz *= k; qFromTo(QE, 0, ax, ay, az, nx, ny, nz); qRot(VE, 0, QE, 0, ex / el, ey / el, ez / el); const ox = VE[0], oy = VE[1], oz = VE[2]; let gx = px - sx, gy = py - sy, gz = pz - sz; k = gx * nx + gy * ny + gz * nz; gx -= nx * k; gy -= ny * k; gz -= nz * k; const cx = oy * gz - oz * gy, cy = oz * gx - ox * gz, cz = ox * gy - oy * gx, th = Math.atan2(cx * nx + cy * ny + cz * nz, ox * gx + oy * gy + oz * gz) * smooth(.2, .95, g.w), co = Math.cos(th), si = Math.sin(th); px = sx + ox * co + (ny * oz - nz * oy) * si; py = sy + oy * co + (nz * ox - nx * oz) * si; pz = sz + oz * co + (nx * oy - ny * ox) * si; } } Q.set(rig.wq.subarray(h * 4, h * 4 + 4), 20); rig.ik(a, f, h, x, y, z, g.w, px, py, pz); qNlerp(Q, 24, Q, 20, Q, 8, g.w); rig.setWorld(h, Q, 24);
      }
      // fingers glide between poses; idle hands never freeze
      const n = this.time, hp = g.tw > 0 ? null : this.handPose?.[s], tp = hp || g.pose, k = 1 - Math.exp(-18 * dt); for (const F in g.cur) for (let j = 0; j < 4; j++) g.cur[F][j] += (tp[F][j] - g.cur[F][j]) * k;
      if (!hp && g.poseW < 1 && g.pose === HANDS.relaxed) { const b = tmpHand; let i = 0; for (const F in b) { const a = noise1(n * .35 + i * 7.3, this.seed + (s === 'L' ? 3 : 9)) * .09 + this.speed * .05; b[F][0] = g.cur[F][0]; for (let j = 1; j < 4; j++) b[F][j] = g.cur[F][j] + a * (j === 1 ? .7 : 1); i++; } rig.fingers(s, b); } else rig.fingers(s, g.cur);
      rig.fkFrom(this.i('hand' + s));
    }
  }
}
const qBlend = (a, b, k, n) => { for (let i = 0; i < n; i++) qNlerp(a, i * 4, a, i * 4, b, i * 4, k); };
const q5 = new THREE.Quaternion(), q6 = new THREE.Quaternion(), QE = new Float32Array(4), VE = new Float32Array(3);
const norm = (x, y, z) => { const l = 1 / Math.hypot(x, y, z); return [x * l, y * l, z * l]; };
/** Quaternion of a grip frame from its palm normal and finger direction (world or model space). */
export function gripQuat(palm, fingers, out = new THREE.Quaternion()) {
  v3.copy(palm).normalize(); v4.copy(fingers).addScaledVector(v3, -v3.dot(fingers)).normalize(); v2.crossVectors(v3, v4); qBasis(Q, 32, v2.x, v2.y, v2.z, v3.x, v3.y, v3.z, v4.x, v4.y, v4.z); return out.set(Q[32], Q[33], Q[34], Q[35]);
}

/** Blinks, expressions and lip-sync. */
export class Face {
  constructor(human) { this.h = human; this.on = human.model.morphs.length > 0; this.mood = {}; this.cur = {}; this.blink = 1 + rnd() * 3; this.b = 0; this.lip = null; this.lipT = 0; this.amt = 1; this.shut = 0; this.vol = 0; this.vt = 0; }
  /** track = {fps, names, d:[frames][..]} , clock() returns seconds into the line */
  speak(track, clock) { this.lip = track; this.clock = clock; }
  update(dt) {
    if (!this.on) return; const F = this.h.face, n = this.h.model.morphs, c = this.cur; let talking = 0; const L = {};
    if (this.lip) { const t = this.clock() * this.lip.fps, i = Math.floor(t), u = t - i, d = this.lip.d; if (i >= d.length - 1) this.lip = null; else if (i >= 0) { this.lip.names.forEach((k, j) => { L[k] = (d[i][j] * (1 - u) + d[i + 1][j] * u) * this.amt; }); talking = 1; } }
    // somebody speaks through this face right now: only how loud is known, so the lips make up the rest
    if (!talking && this.vol > .05) { const v = Math.min(1, this.vol), t = this.vt += dt * (.7 + v * .6), w = Math.sin(t * 8.3) + Math.sin(t * 13.1 + 1) * .7; L.jaw = v * (.55 + .25 * Math.sin(t * 17)); L.part = v * .5; L.wide = v * clamp(w * .35); L.pucker = v * clamp(-w * .32); L.funnel = v * clamp(-w * .2); talking = v; }
    this.blink -= dt; if (this.blink < 0) { this.b = .17; this.blink = rnd() < .15 ? .28 : 1.6 + rnd() * 3.6; } this.b = Math.max(0, this.b - dt); const bl = Math.max(this.b > 0 ? Math.sin(clamp(1 - this.b / .17) * Math.PI) : 0, this.shut);
    for (const k of n) { const m = this.mood[k] || 0; c[k] = damp(c[k] || 0, m, 7, dt); const l = L[k] || 0; F[k] = clamp(c[k] * (k === 'smile' || k === 'frown' ? 1 - talking * .35 : 1) + l, 0, 1.15); }
    { const j = F.jaw, s = F.scream; F.jaw = Math.min(j * .62, .60 - s * .22); F.wide = Math.min(F.wide, .75); const q = F.pucker + F.funnel; if (q > .8) { F.pucker *= .8 / q; F.funnel *= .8 / q; } }   // nobody unhinges the jaw to speak
    F.blinkL = Math.max(F.blinkL, bl); F.blinkR = Math.max(F.blinkR, bl); this.h.updateFace();
  }
  set(m) { this.mood = m; }
}
export const MOOD = { calm: {}, smile: { smile: .55, squint: .25 }, smirk: { smile: .3, squint: .2, browDown: .15 }, angry: { browDown: .8, squint: .35, press: .3, sneer: .25 }, fear: { browInner: .8, browUp: .5, eyeWide: .7, wide: .25, part: .2 }, pain: { browDown: .6, squint: .75, wide: .5, sneer: .5, part: .4 }, worry: { browInner: .7, frown: .3 }, shock: { eyeWide: .9, browUp: .8, jaw: .35 }, focus: { browDown: .35, squint: .3, press: .15 }, scream: { scream: .7, jaw: .9, eyeWide: .4, browInner: .5 } };
