// Ladders on the quay walls: every hand and every foot goes to a real rung, then over the edge onto solid ground.
import * as THREE from '../../vendor/three.js';
import { Person, grip } from './person.js';
import { gripQuat } from './anim.js';
import { ladders, rungY, STEP, OUT } from '../world/layout.js';
import { clamp, lerp, damp, ease, wrap } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), T = new Float32Array(4), P = Person.prototype;
const FROM = .40, SWING = .36, LIMB = [['L', 'hand', 0], ['R', 'foot', .06], ['R', 'hand', .5], ['L', 'foot', .56]];   // opposite hand and foot travel together
/** the ladder a swimmer is about to touch, if that is where they want to go */
P.nearLadder = function (r = .95) { const p = this.pos, w = this.want; let best = null, bd = r; for (const L of ladders) { const dx = L.x + L.nx * (OUT + FROM) - p.x, dz = L.z + L.nz * (OUT + FROM) - p.z, d = Math.hypot(dx, dz); if (d > bd) continue; const to = -(w.x * L.nx + w.z * L.nz); if (to < .3 && !(this.wantUp > 0)) continue; bd = d; best = L; } return best; };
P.ladder = function (L) {
  const an = this.anim, y0 = Math.max(this.pos.y, rungY(L, 0) - .1); this.state = 'act'; this.dive = 0; this.under = false; this.solid(false); this.vel.set(0, 0, 0); an.stop('swim', .35); an.stop('dive', .35); an.air = true; this.busy = true;
  const D = this.actD = { ladder: L, t: 0, y: y0, y0, ye: L.y - .97, from: this.pos.clone(), yaw: Math.atan2(-L.nx, -L.nz), w: 0, limb: {} }; for (const [s, k, o] of LIMB) { const h = y0 + (o + SWING) * STEP * 2 + (k === 'hand' ? 1.76 : .40); D.limb[k + s] = { s, k, o, r: Math.floor((h - rungY(L, 0)) / STEP + .001) }; } an.post = () => this.rungFeet(); this.g.onClimb?.(this);
};
const act0 = P.acting; P.acting = function (dt) { if (this.actD?.ladder) this.rungs(dt); else act0.call(this, dt); };
/** rung r for a limb; hands that run out of rungs lie flat on the quay */
const spot = (L, l, r, o) => { const h = l.k === 'hand', top = h && r > L.n - 1, side = (l.s === 'L' ? 1 : -1) * (top ? .21 : h ? .15 : .12); r = clamp(r, h ? 1 : 0, L.n - 1); o.r = top ? 99 : r; o.x = side; o.y = top ? L.y : rungY(L, r); o.z = top ? -.055 : OUT; return o; }, A = {}, B = {};
/** where a limb is now; u = height climbed in strides of two rungs */
function place(D, l, u, out) {
  const L = D.ladder, v = u - l.o, k = Math.floor(v), f = clamp((v - k) / SWING), e = ease(f); spot(L, l, l.r + 2 * (k - 1), A); spot(L, l, l.r + 2 * k, B); const s = A.r === B.r ? 0 : Math.sin(Math.PI * f), x = lerp(A.x, B.x, e), z = lerp(A.z, B.z, e) + (l.k === 'hand' ? .075 : .10) * s; l.flat = (e > .5 ? B : A).r === 99;
  return out.set(L.x + L.nx * z - L.nz * x, lerp(A.y, B.y, e) + (B.r === 99 ? .10 : .03) * s, L.z + L.nz * z + L.nx * x);     // left of someone facing the wall = (-nz, nx)
}
P.rungs = function (dt) {
  const D = this.actD, L = D.ladder, an = this.anim; D.t += dt; const e = ease(clamp(D.t / .38)); D.y = Math.min(D.ye, D.y + dt * 1.15 * clamp((D.t - .22) * 4)); const X = L.x + L.nx * (OUT + FROM), Z = L.z + L.nz * (OUT + FROM); this.pos.set(lerp(D.from.x, X, e), lerp(D.from.y, D.y, e), lerp(D.from.z, Z, e)); this.yaw = wrap(this.yaw + wrap(D.yaw - this.yaw) * Math.min(1, dt * 9)); this.body.setTranslation({ x: this.pos.x, y: this.pos.y + .9, z: this.pos.z }, true);
  const u = D.u = (D.y - D.y0) / (STEP * 2); D.w = clamp(D.t / .30); an.speed = 0; an.crouch = 0; an.leanF = damp(an.leanF, .10, 6, dt); an.lean = Math.sin(u * Math.PI * 2 + .6) * .05 * D.w; this.sub = clamp(-this.pos.y / 1.7);
  for (const s of 'LR') { const l = D.limb['hand' + s]; place(D, l, u, a); if (l.flat) an.reach(s, a, gripQuat(b.set(0, -1, 0), c.set(-L.nx, 0, -L.nz), q), { off: [0, 0, .01], pose: grip(this.human.model.def, s, 'flat'), speed: 24 }); else an.reach(s, a, gripQuat(b.set(-L.nx, -.10, -L.nz), c.set(-L.nx * .18, 1, -L.nz * .18), q), { off: [0, .019, -.004], pose: grip(this.human.model.def, s, 'bar'), speed: D.t < .4 ? 12 : 30 }); }
  if (D.y < D.ye - 1e-3) return; an.post = null; this.actD = null; this.busy = false; const S = { x: this.pos.x, y: this.pos.y, z: this.pos.z }, at = (d, y) => ({ x: L.x + L.nx * d, y: L.y + y, z: L.z + L.nz * d }); an.freeze(.22);
  this.act('ledge', { from: 1.42, to: 2.35, dur: .80, path: [[0, S], [.30, at(.30, -.60)], [.66, at(-.10, -.22)], [1, at(-.34, 0)]], hands: { x: L.x, y: L.y, z: L.z, nx: L.nx, nz: L.nz }, end: () => { this.solid(true); an.lean = 0; } });
};
P.rungFeet = function () {
  const D = this.actD; if (!D?.ladder || D.u === undefined) return; const rig = this.human.rig, L = D.ladder, an = this.anim, W = rig.wp, w = ease(D.w);
  for (const s of 'LR') { const l = D.limb['foot' + s], f = rig.i('foot' + s), th = rig.i('thigh' + s), k = s === 'L' ? 1 : -1; place(D, l, D.u, a); a.x += L.nx * .095; a.z += L.nz * .095; a.y += .017 + this.human.model.def.bind[f * 3 + 1]; an.local(a, b); rig.ik(th, rig.i('calf' + s), f, b.x, b.y, b.z, w, W[th * 3] + k * .42, (W[th * 3 + 1] + b.y) / 2 + .25, W[th * 3 + 2] + .30); if (w > .5) { const n = Math.hypot(.06, k * .10, 1); T[0] = .06 / n; T[1] = k * .10 / n; T[2] = 0; T[3] = 1 / n; rig.setWorld(f, T); } }
};
