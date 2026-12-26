// Small things in hands. A held thing lives in the grip frame of its hand (x to the thumb, y out of the palm, z to the finger tips), so fingers close around the real object.
import * as THREE from '../../vendor/three.js';
import { patch } from '../render/common.js';
import { grip } from './person.js';
import { gripQuat } from './anim.js';
import { fleshOf } from './flesh.js';
import { HANDS } from './rig.js';
import { rnd, lerp, smooth } from '../core/m.js';
import { G, mask, ALL } from '../phys/phys.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), T = new Float32Array(4);
export class Held {
  constructor(p, side, mesh) { p.held?.drop(); this.p = p; this.s = side; this.m = mesh; mesh.matrixAutoUpdate = false; mesh.castShadow = true; mesh.frustumCulled = false; p.human.group.add(mesh); p.held = this; }
  attach() { const r = this.p.human.rig, i = r.i('hand' + this.s) * 4, j = r.i('mi1' + this.s) * 3, F = this.p.human.model.def.hand[this.s]; q.set(r.wq[i], r.wq[i + 1], r.wq[i + 2], r.wq[i + 3]).multiply(q2.fromArray(F.q)); b.set(0, this.p.anim.hands[this.s].pose?.lift || 0, 0).applyQuaternion(q); this.m.matrix.compose(a.set(r.wp[j], r.wp[j + 1], r.wp[j + 2]).add(b), q, one); this.after?.(q); this.m.matrixWorldNeedsUpdate = true; }
  drop() { this.m.removeFromParent(); this.end?.(); if (this.p.held === this) { this.p.held = null; if (this.p.anim.hold === this.fn) this.p.anim.hold = null; this.p.anim.release(this.s, 7); } }
}
const PC = [.01, .027, .002], TURN = .55, F1 = -Math.cos(TURN) * .055, F3 = Math.sin(TURN) * .055, L0 = V();   // the phone lies slanted across the palm: fingers = .52 long axis + .85 (palm x long axis)
let geo = null, mats = null;
const round = (w, h, r) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
/** a telephone, 148 x 72 x 9 mm, screen away from the palm */
export function phoneMesh() {
  if (!geo) { const g = new THREE.ExtrudeGeometry(round(.148, .072, .010), { depth: .0066, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0012, bevelOffset: -.0012, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -.0033).rotateX(-Math.PI / 2), s = new THREE.ShapeGeometry(round(.140, .064, .008), 5).rotateX(-Math.PI / 2).translate(0, .00456, 0); for (const k of [g, s]) k.rotateY(TURN).translate(...PC); geo = [g, s]; mats = [patch(new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .35, metalness: .5 }), { key: 'gun0' }), patch(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: .08, metalness: 0, emissive: 0x3a78c8, emissiveIntensity: .8 }), { key: 'gun0' })]; }
  const m = new THREE.Mesh(geo[0], mats[0]), s = new THREE.Mesh(geo[1], mats[1]); s.matrixAutoUpdate = false; m.add(s); m.screen = s; return m;
}
// How each body holds a telephone to its ear (degrees), found by tools/dev/ear_fit.mjs against the skin itself: shoulder up, shoulder forward, head tilt, nod, turn, phone axis from upright, mouth end off the cheek, elbow outward, elbow up
const CALL = { cop: [1.4, 8.7, 1.3, -2.8, 10.4, 63.1, 0, 45, -48.6], f1: [14, 8.2, 7.3, -0.6, 8.9, 61.5, 0, 14.8, -30.6], f2: [13.1, 8.9, 4, 1.1, 9.6, 62.9, 0, 55.3, -55.7], f3: [11.6, 14.1, 5.4, -1.5, 6.8, 57.9, 0, 16.8, -36.1], f4: [12.1, 15, 7.6, -2.5, 10.4, 58.4, 0, 31.6, -56], goon: [-0.7, 12.7, -5.9, 0.6, 10.1, 64.8, 3.9, 21.6, -40.7], kane: [2.4, 13.8, -4.5, -0.6, 13.9, 66, 0, 76.9, -53.4], m1: [2, 5.7, -1.7, -0.3, 3.8, 58.8, 0, 4.8, -18.8], m2: [4.4, 6.9, 0.9, -2.4, 4.6, 56.4, 0, 25.3, -45.3], m3: [-2.8, 17.3, -6, 2.4, 14, 63.9, 4.9, 36.3, -51.4], m4: [6.6, 5, 0.8, -0.2, 7.4, 61.6, 0, 9.3, -20.6], milo: [-4, 21.3, -5.1, -4, 14, 66, 0, 37.1, -27], zoe: [13.7, 12.9, 8, -0.3, 9, 58, 0, 52.9, -59.4] }, CALL0 = [2, 15, 0, -2, 10, 62, 0, 40, -38], RAD = Math.PI / 180, ears = new WeakMap();
/** where the middle of the phone sits in the head's own frame so that its glass just touches the ear, which way the glass and the fingers point, and where the elbow goes */
function ear(model) {
  let s = ears.get(model); if (s) return s; const A = (CALL[model.name] || CALL0).map(x => x * RAD), F = fleshOf(model), h = model.def.p('head'), y = Math.cos(A[5]), z = Math.sin(A[5]), L = V().set(0, y, -z), S = V().set(0, z, y), n = V().set(1, 0, 0), C = V().set(0, .034, 0).addScaledVector(L, -.060), R = new THREE.Quaternion().setFromAxisAngle(S, -A[6]), v = V(); L.applyQuaternion(R); n.applyQuaternion(R); let out = 0; for (const i of F.by.head.V) { v.set(F.p[i * 3] - h.x, F.p[i * 3 + 1] - h.y - C.y, F.p[i * 3 + 2] - h.z - C.z); if (v.x < 0 && Math.abs(v.dot(L)) < .074 && Math.abs(v.dot(S)) < .036) out = Math.max(out, -v.dot(n)); }
  ears.set(model, s = { A, p: C.addScaledVector(n, -out - .0062), n, f: L.clone().multiplyScalar(.5227).add(V().crossVectors(n, L).multiplyScalar(.8525)).normalize(), bend: [Math.sin(A[7]) * Math.cos(A[8]), Math.sin(A[8]), Math.cos(A[7]) * Math.cos(A[8])] }); return s;
}
/** hand target at the ear, in model space: a = place, b = palm, c = fingers */
function atEar(p) { const s = ear(p.human.model), r = p.human.rig, i = r.i('head'), k = i * 4; q.set(r.wq[k], r.wq[k + 1], r.wq[k + 2], r.wq[k + 3]); a.copy(s.p).applyQuaternion(q); a.x += r.wp[i * 3]; a.y += r.wp[i * 3 + 1]; a.z += r.wp[i * 3 + 2]; b.copy(s.n).applyQuaternion(q); c.copy(s.f).applyQuaternion(q); p.anim.call = s.A; return s; }
/** telephone at the right ear, held there while the head moves */
export function phoneCall(p) {
  const h = new Held(p, 'R', phoneMesh()); h.fn = () => { const s = atEar(p), g = p.human.group; a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion); p.anim.reach('R', a, gripQuat(b, c, q2), { off: PC, pose: grip(p.human.model.def, 'R', 'phone'), speed: 7, bend: s.bend }); }; p.anim.hold = h.fn; return h;
}
/** telephone in front of the chest, eyes on it */
export function phoneLook(p) {
  const h = p.held?.m.screen ? p.held : new Held(p, 'R', phoneMesh()), rig = p.human.rig, i = rig.i('chest'); h.fn = () => { a.set(-.06, rig.wp[i * 3 + 1] - .02, rig.wp[i * 3 + 2] + .33); const g = p.human.group; b.set(.18, .55, -.82).normalize(); c.set(0, 1, 0).addScaledVector(b, -b.y).normalize(); c.multiplyScalar(.5227).add(L0.crossVectors(b, c).multiplyScalar(.8525 / .5227)).normalize(); a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion); p.anim.reach('R', a, gripQuat(b, c, q2), { off: PC, pose: grip(p.human.model.def, 'R', 'phone'), speed: 7 }); (h.eye ??= V()).copy(a); p.anim.look = h.eye; }; p.anim.hold = h.fn; return h;
}

let led = null;
/** the same telephone in the hand of somebody else, with a little lamp on its back */
export function phoneLamp() { const m = phoneMesh(); led ??= [new THREE.CircleGeometry(.0042, 12).rotateX(Math.PI / 2).translate(PC[0] + F1, PC[1] - .0049, PC[2] + F3), patch(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2dc, emissiveIntensity: 9 }), { key: 'gun0' })]; const l = m.led = new THREE.Mesh(...led); l.matrixAutoUpdate = false; l.frustumCulled = false; l.visible = false; m.add(l); return m; }

// ---------------------------------------------------------------- the telephone you play with
const LOOKW = mask(ALL, G.WORLD | G.PROP | G.VEH | G.CHAR | G.RAG), u0 = V(), v0 = V(); let pane = null, picM = null;
/** the picture on the glass, u to the right, v to the top of the phone; one for the only phone that is ever looked at */
export function cellScreen() {
  if (!pane) { pane = new THREE.ShapeGeometry(round(.140, .064, .008), 5); const P = pane.attributes.position, T = pane.attributes.uv; for (let i = 0; i < P.count; i++) T.setXY(i, .5 + P.getY(i) / .064, .5 - P.getX(i) / .140); pane.rotateX(-Math.PI / 2).translate(0, .00456, 0).rotateY(TURN).translate(...PC); const cv = document.createElement('canvas'); cv.width = 128; cv.height = 280; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; picM = patch(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: .08, metalness: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .85 }), { key: 'tel' }); picM.userData = { cv, t }; }
  const m = phoneMesh(); m.remove(m.screen); m.screen = new THREE.Mesh(pane, picM); m.screen.matrixAutoUpdate = false; m.screen.frustumCulled = false; m.add(m.screen); return m;
}
/** out of the pocket, in front of the chest, up to the eye, at arm's length, to the ear, and back into the pocket.
    mode: look | cam | self | call | pocket. pitch: where the camera is tilted; wide: held crosswise; sign: what the free hand does in a selfie (1 peace, 2 thumb up, 3 wave) */
export class Cell extends Held {
  constructor(p, mesh = cellScreen()) { super(p, 'R', mesh); this.tel = true; this.lamp = 0; this.mode = 'look'; this.age = 0; this.back = 0; this.pitch = 0; this.wide = false; this.sign = 0; this.tapT = 0; this.t = 0; this.room = .4; this.eye = V(); this.lens = V(); this.face = V(); this.half = [.6, .8]; this.m.visible = false; const cv = this.m.screen.material.userData; this.pic = cv; p.anim.hold = this.fn = dt => this.pose(dt); }
  tap() { this.tapT = .15; }
  /** what he looks at: the glass, once it is in front of him */
  get sight() { return this.pm === 'look' && this.mt > .2 ? this.eye : this.pm === 'self' && this.mt > .2 ? this.lens : null; }
  away() { if (this.mode !== 'pocket') { this.mode = 'pocket'; this.back = 1e-4; this.sign = 0; } }
  /** free space ahead of the body at height y, for a hand that comes from x */
  ahead(y, x, L) { const g = this.p.human.group, q0 = g.quaternion; u0.set(x, y, 0).applyQuaternion(q0).add(g.position); v0.set(0, 0, 1).applyQuaternion(q0); let d = L; for (const k of [0, .10, -.10]) { const h = this.p.phys.ray(u0.x + v0.z * k, u0.y, u0.z - v0.x * k, v0.x, 0, v0.z, L, LOOKW, this.p.inCar?.b, this.p.col); if (h) d = Math.min(d, h.t); } return d; }
  /** how long the arm may get for a selfie, or 0 when there is no room for one */
  reachSelf() { const p = this.p, def = p.human.model.def, r = p.human.rig, R = (def.len[r.i('armR')] + def.len[r.i('foreR')] + .085) * .95, d = (this.free = this.ahead(p.human.rig.wp[r.i('head') * 3 + 1] + .05, -.12, R + .14)) - .10; return d < .36 ? 0 : Math.min(R, d); }
  /** both hands are in front of him: he keeps that far away from walls, and steps back if something comes closer */
  keep(w) { const need = this.back || this.mode === 'pocket' ? 0 : this.mode === 'call' ? .36 : this.mode === 'look' ? .54 : .58, f = this.free ?? 9; if (f > need + .05) return; const y = this.p.yaw, s = Math.sin(y), c = Math.cos(y), to = (w.x * s + w.z * c) * (w.speed > 0 ? 1 : 0); if (to > 0) { w.x -= s * to; w.z -= c * to; if (Math.hypot(w.x, w.z) < .3) w.speed = 0; } if (f < need) { const k = Math.min(1.1, .25 + (need - f) * 6), n = w.speed > 0 ? Math.hypot(w.x, w.z) || 1 : 0; w.x = (n ? w.x / n * w.speed : 0) - s * k; w.z = (n ? w.z / n * w.speed : 0) - c * k; w.speed = Math.hypot(w.x, w.z); w.x /= w.speed; w.z /= w.speed; w.yaw ??= y; } }
  pose(dt) {
    const p = this.p, rig = p.human.rig, W = rig.wp, g = p.human.group, hd = rig.i('head') * 3, ch = rig.i('chest') * 3, ey = W[hd + 1] + .08, ez = W[hd + 2] + .09, ex = W[hd]; this.age += dt; this.t += dt; this.tapT -= dt; if (this.back) this.back += dt; const M = this.age < .30 ? 'pocket' : this.mode; this.m.visible = this.age > .24 && !(this.back > .36); let pose = 'phone', finger = null, L = L0, bend = null;
    if (M === 'pocket') { const F = fleshOf(p.human.model), h = rig.i('hips') * 3, y = W[h + 1] - .10, z = W[h + 2]; let x = -.34; for (; x < -.06; x += .02) { let d = 0; for (const n of ['hips', 'thighR', 'spine1']) for (const k of [0, .06, .12]) d = Math.max(d, F.at(rig, F.by[n], x, y + k, z, null)); if (d > 0) { x -= d; break; } } a.set(x - .034 - .08 * Math.max(0, 1 - this.age / .22), y, z); bend = [.8, -.35, -.45]; b.set(1, 0, 0); finger = c.set(0, -.86, -.50); }
    else if (M === 'call') { this.free = this.ahead(W[ch + 1] + .02, -.16, .6); bend = atEar(p).bend; finger = c; }
    else if (M === 'look') { const r = (this.free = this.ahead(W[ch + 1] + .02, -.06, .75)) - .10; this.room += (Math.max(.17, Math.min(.33, r - W[ch + 2])) - this.room) * Math.min(1, dt * 10); a.set(-.06, W[ch + 1] - .02 + (.33 - this.room) * .3, W[ch + 2] + this.room); b.set(.18, .55, -.82).normalize(); L.set(0, 1, 0).addScaledVector(b, -b.y).normalize(); bend = [.28 + (.33 - this.room) * 3.4, -.55, -.12]; if (this.tapT > 0 && grip(p.human.model.def, 'R', 'tap')) pose = 'tap'; }
    else if (M === 'cam') { const P = Math.max(-1, Math.min(.95, this.pitch)), cp = Math.cos(P), sp = Math.sin(P), r = (this.free = this.ahead(ey - .06, -.02, .75)) - .10; this.room += (Math.max(.17, Math.min(.36, r)) - this.room) * Math.min(1, dt * 10); const R = this.room - .02; a.set(ex - .015, ey - .055 * cp - sp * R, ez - .055 * sp + cp * R - .04); b.set(0, sp, -cp); if (this.wide) L.set(-1, 0, 0); else L.set(0, cp, sp); const f = Math.max(0, P); bend = this.wide ? [.9, -.45, .1] : [.28 + f * .5, -.55, -.12 + f * .4]; }
    else { const s = rig.i('armR') * 3, R = this.arm = Math.max(.36, Math.min((this.arm ?? .5) + dt * .8, this.reachSelf() || .36)), el = Math.max(-.25, Math.min(1.1, .40 + this.pitch * .8)), h = R * Math.cos(el), dx = .10; a.set(W[s] + dx, W[s + 1] + R * Math.sin(el), W[s + 2] + Math.sqrt(Math.max(.04, h * h - dx * dx))); b.set(ex - a.x, ey - .02 - a.y, ez - a.z).normalize(); if (this.wide) L.set(-1, 0, 0); else L.set(0, 1, 0); L.addScaledVector(b, -L.dot(b)).normalize(); }
    if (this.pm !== M) { this.po = this.pm; this.pm = M; this.mt = 0; } this.mt += dt; if (this.mt < .38 && M === 'call') { const u = this.mt / .38, w = u * (1 - u); a.z += .5 * w; a.x -= .4 * w; }   // round the chin
    { const u = M === 'pocket' ? this.back / .34 : (this.age - .30) / .38; if (u > 0 && u < 1) { const w = 4 * u * (1 - u); a.x -= .28 * w; a.z += (M === 'pocket' ? .09 : .04) * w; } }   // past the hip, not through it
    if (!finger) finger = c.copy(L).multiplyScalar(.5227).add(u0.crossVectors(b, L).multiplyScalar(.8525)).normalize();
    { const d = this.bd ??= [.28, -.55, -.12], k = 1 - Math.exp(-11 * dt); bend ??= [.28, -.55, -.12]; for (let i = 0; i < 3; i++) d[i] += (bend[i] - d[i]) * k; bend = d; }
    // away from the ear: it leaves from where the head is now, not from where it was
    const leave = M !== 'call' && this.po === 'call' && this.mt < .4; if (leave) { const u = smooth(0, .4, this.mt), w = u * (1 - u); u0.copy(a); gripQuat(b, finger, qa); atEar(p); gripQuat(b, c, qb); a.lerp(u0, u); a.z += .45 * w; a.x -= .3 * w; qb.slerp(qa, u); finger = c; }
    a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); finger.applyQuaternion(g.quaternion); this.eye.copy(a); this.face.copy(b); p.anim.reach('R', a, leave ? q2.copy(g.quaternion).multiply(qb) : gripQuat(b, finger, q2), { off: PC, pose: grip(p.human.model.def, 'R', pose), speed: 15, bend, key: leave ? 'telcall' : 'tel' + M + (this.wide ? 'w' : ''), glide: M === 'pocket' ? .34 : .38, arc: this.po === 'call' ? 0 : M === 'pocket' ? .03 : .06 });
    // the other hand has something to say to the camera
    if (M === 'self' && this.sign && this.age > .5 && this.arm > .5) {
      // placed in the picture: beside the face, between it and the lens
      const S = this.sign, H = this.half, out = Math.max(0, 1 - (this.left = (this.left || 0) + dt) / .4); b.copy(this.lens).sub(g.position).applyQuaternion(q.copy(g.quaternion).invert()); u0.set(ex, ey - .03, ez - .06).sub(b); const D = u0.length() * .70; u0.normalize(); v0.set(-u0.z, 0, u0.x).normalize(); a.copy(b).addScaledVector(u0, D).addScaledVector(v0, Math.min(.15, H[0] * D * .60)); c.crossVectors(v0, u0); a.addScaledVector(c, -H[1] * D * (S === 2 ? .30 : .34)); a.x += .14 * out; a.z += .12 * out;
      if (S === 2) { b.copy(v0).negate(); c.copy(u0).negate(); } else { b.sub(a).normalize(); const k = S === 3 ? Math.sin(this.t * 13.5) * .36 : -.16; c.multiplyScalar(Math.cos(k)).addScaledVector(v0, Math.sin(k)); c.addScaledVector(b, -c.dot(b)).normalize(); } a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion);
      p.anim.reach('L', a, gripQuat(b, c, q2), { off: [0, 0, 0], pose: HANDS[['', 'peace', 'up', 'open'][S]], speed: 9, key: 'sign' + S, glide: .3, arc: .05 });
    } else if (this.left) { this.left = 0; p.anim.release('L', 6); }
    if (this.back > .48) this.drop();
  }
  /** where the lens is right now, in the world */
  after() { const g = this.p.human.group, k = this.mode === 'self' ? .008 : -.008; this.lens.set(PC[0] + F1, PC[1] + k, PC[2] + F3).applyMatrix4(this.m.matrix).applyQuaternion(g.quaternion).add(g.position); }
  end() { if (this.left) { this.left = false; this.p.anim.release('L', 6); } }
}

// ---------------------------------------------------------------- a bag on two straps
let bag = null; const Y = new THREE.Vector3(0, 1, 0), u = V(), v = V(), w = V(), M = new THREE.Matrix4(), q3 = new THREE.Quaternion();
/** duffel bag; origin = where the fist closes, y up, x along the bag */
export function bagMesh() {
  if (!bag) {
    const g = new THREE.CapsuleGeometry(.118, .24, 8, 22).rotateZ(Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * (1 - .10 * Math.max(0, -y / .118) * Math.abs(x) / .24), Math.max(y, -.098 + .008 * Math.cos(x * 30)) + .010 * Math.sin(x * 26 + z * 14) * Math.max(0, y / .118), z * 1.06 + .006 * Math.sin(x * 34)); } g.translate(0, -.235, 0); g.computeVertexNormals();
    const strap = s => { const c = new THREE.CatmullRomCurve3([[-.13, -.20, s * .115], [-.115, -.10, s * .095], [-.07, -.012, s * .016], [-.05, 0, s * .004], [.05, 0, s * .004], [.07, -.012, s * .016], [.115, -.10, s * .095], [.13, -.20, s * .115]].map(a => new THREE.Vector3(...a))); return new THREE.TubeGeometry(c, 40, .0065, 6).scale(1, 1, 1); }; const wrap = new THREE.CylinderGeometry(.0108, .0108, .098, 12).rotateZ(Math.PI / 2), zip = new THREE.BoxGeometry(.36, .004, .010).translate(0, -.112, 0), m = c => patch(new THREE.MeshStandardMaterial(c), { key: 'bag', wet: { value: 0 } });
    bag = { g, S: [strap(1), strap(-1)], wrap, zip, a: m({ color: 0x3c4a34, roughness: .9 }), b: m({ color: 0x15140f, roughness: .8 }), c: m({ color: 0xb8a87a, roughness: .35, metalness: .7 }) };
  }
  const o = new THREE.Group(), add = (g, m) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; o.add(x); }; add(bag.g, bag.a); for (const s of bag.S) add(s, bag.b); add(bag.wrap, bag.b); add(bag.zip, bag.c); return o;
}
/** carried in a fist beside the leg, hanging straight down whatever the hand does */
export function bagCarry(p, side = 'L') {
  const root = new THREE.Group(), body = bagMesh(); body.position.set(0, .021, -.008); root.add(body); const h = new Held(p, side, root), k = side === 'L' ? 1 : -1, rig = p.human.rig, hip = rig.i('hips') * 3; h.sw = h.sv = 0; h.fn = dt => {
    const g = p.human.group, sp = Math.hypot(p.vel.x, p.vel.z), ph = p.anim.phase * Math.PI * 2, r = Math.min(1, sp / 5); a.set(k * (.35 + .045 * r), rig.wp[hip + 1] - .075 + Math.sin(ph * 2) * .015 * r, .03 + Math.sin(ph) * .05 * r).applyQuaternion(g.quaternion).add(g.position); b.set(-k, 0, 0).applyQuaternion(g.quaternion); c.set(k * .04, -1, .10).normalize().applyQuaternion(g.quaternion); const ax = ((h.pv ?? sp) - sp) / Math.max(dt, .004); h.pv = sp; h.sv += (-h.sw * 42 - h.sv * 3.2 + Math.cos(ph) * r * 9 + Math.max(-20, Math.min(20, ax)) * .6) * dt; h.sw += h.sv * dt; p.anim.reach(side, a, gripQuat(b, c, q2), { off: [0, .021, -.008], pose: grip(p.human.model.def, side, 'bar'), speed: 13 });
  }; h.after = Q => { q3.copy(p.human.group.quaternion).invert(); v.copy(Y).applyQuaternion(q3); u.set(1, 0, 0).applyQuaternion(Q); v.addScaledVector(u, -v.dot(u)).normalize(); w.crossVectors(u, v); M.makeBasis(u, v, w); body.quaternion.copy(q.copy(Q).invert()).multiply(q3.setFromRotationMatrix(M)); body.rotateZ(Math.max(-.4, Math.min(.4, h.sw))); }; p.anim.hold = h.fn; return h;
}
/** how far the front of somebody's clothes reaches at height y, x beside the middle (model space) */
const FRONT = ['hips', 'spine1', 'spine2', 'chest', 'thighL', 'thighR'], KNEES = [...FRONT, 'calfL', 'calfR']; function belly(p, x, y, parts = FRONT, z = .42) { const F = fleshOf(p.human.model), r = p.human.rig; for (; z > 0; z -= .03) for (const n of parts) { const d = F.at(r, F.by[n], x, y, z, null); if (d > 0) return z + d; } return 0; }
/** something square in both arms: palms flat on its sides, never inside the jacket. size = [w,h,d].
    h.put = {p, q, k}: blend towards a place in the world (bottom centre), 0 = in the arms, 1 = there; on the way it passes in front of the knees.
    o.turn: held by its narrow sides; h.open = 1: hands beside it, not on it yet */
export function boxCarry(p, mesh, size = [.38, .24, .28], o = {}) {
  p.held?.drop(); if (o.turn) size = [size[2], size[1], size[0]]; const qt = new THREE.Quaternion().setFromAxisAngle(Y, o.turn ? Math.PI / 2 : 0), h = { p, m: mesh, s: 'B', sz: size, open: 0, cl: 0, off: { x: 0, y: 0, z: 0 }, put: null }, rig = p.human.rig, i = rig.i('chest') * 3, W = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), .10); let fr = 0; mesh.matrixAutoUpdate = false; p.human.group.add(mesh); p.held = h; const def = p.human.model.def, arm = (def.p('armL').distanceTo(def.p('foreL')) + def.p('foreL').distanceTo(def.p('handL'))) * .97 + .075; h.fn = dt => {
    const g = p.human.group, yc = rig.wp[i + 1] - .19 + h.off.y, cx = rig.wp[i] * .5 + h.off.x; let z = 0; for (const x of [-.13, 0, .13]) for (const y of [-.55, 0, .5]) z = Math.max(z, belly(p, cx + x, yc + y * size[1])); fr = Math.max(z, fr + (z - fr) * Math.min(1, dt * 8)); u.set(cx, yc, fr + .016 + size[1] * .05 + size[2] / 2 + h.off.z); h.at = u; P.copy(u); Q.copy(tilt);
    if (h.put?.k > 0) { q3.copy(g.quaternion).invert(); w.set(h.put.p.x, h.put.p.y + size[1] / 2, h.put.p.z).sub(g.position).applyQuaternion(q3); const k = h.put.k; P.lerp(w, k); Q.slerp(q2.copy(q3).multiply(h.put.q), k); if (k < 1 && h.put.legs) { for (let n = 0; n < 2; n++) { let e = 0; for (const s of 'LR') { const j = rig.i('arm' + s) * 3, dx = P.x + (s === 'L' ? 1 : -1) * size[0] / 2 - rig.wp[j], dy = P.y - rig.wp[j + 1], dz = P.z - rig.wp[j + 2], d = Math.hypot(dx, dy, dz); if (d > arm && dy < 0) e = Math.max(e, (d - arm) * d / -dy); } P.y += Math.min(e, .5); } let z = 0; for (const x of [-1, -.5, 0, .5, 1]) for (const y of [-.5, 0, .5, 1, 1.5]) z = Math.max(z, belly(p, P.x + x * size[0] / 2, P.y + y * size[1], KNEES, .6) - Math.max(0, y - .5) * size[1] * .5); h.cl = Math.max(z, h.cl - dt * .7); P.z = Math.max(P.z, h.cl + .012 + size[2] / 2); } }
    M.compose(P, Q, one); mesh.matrix.copy(M).multiply(W.makeRotationFromQuaternion(qt).setPosition(0, -size[1] / 2, 0)); mesh.matrixWorldNeedsUpdate = true; if (h.loose) return;
    for (const s of 'LR') { if (o.only && o.only !== s) continue; const k = s === 'L' ? 1 : -1, f = h.put?.legs ? smooth(.25, 1, h.put.k) : 0; a.set(k * (size[0] / 2 + h.open * .10), size[1] * lerp(-.18, .06, f) + h.open * h.open * .30, size[2] * .06 + h.open * .03).applyMatrix4(M).applyQuaternion(g.quaternion).add(g.position); q3.copy(g.quaternion).multiply(Q); b.set(-k, 0, 0).applyQuaternion(q3); c.set(0, lerp(-.30, -.80, f), lerp(.95, .60, f)).normalize().applyQuaternion(q3); p.anim.reach(s, a, gripQuat(b, c, q2), { off: [0, 0, 0], pose: grip(def, s, 'flat'), speed: 12 }); }
  }; h.attach = () => { };
  /** hands off; the thing stays where it is (in the scene) */
  h.leave = to => { mesh.updateWorldMatrix(true, false); const m = mesh.matrixWorld.clone(); h.drop(true); mesh.removeFromParent(); mesh.matrix.copy(m); mesh.matrixAutoUpdate = false; to.add(mesh); mesh.matrixWorldNeedsUpdate = true; };
  h.drop = keep => { if (!keep) mesh.removeFromParent(); if (p.held === h) { p.held = null; if (p.anim.hold === h.fn) p.anim.hold = null; p.anim.release('L', 7); p.anim.release('R', 7); } }; p.anim.hold = h.fn; return h;
}

/** a ratchet: round grip in the fist, chrome shaft, head at the thumb end */
export function wrenchMesh(side = 'R') {
  const T = side === 'L' ? 1 : -1, g = new THREE.Group(), chrome = patch(new THREE.MeshStandardMaterial({ color: 0xc9cdd2, roughness: .22, metalness: .85 }), { key: 'bag' }), red = patch(new THREE.MeshStandardMaterial({ color: 0xb4201c, roughness: .55 }), { key: 'bag' }), add = (geo, m, x) => { const o = new THREE.Mesh(geo.rotateZ(Math.PI / 2), m); o.position.set(x * T, .021, -.008); o.castShadow = true; g.add(o); return o; };
  add(new THREE.CapsuleGeometry(.0108, .128, 6, 16), red, 0); add(new THREE.CylinderGeometry(.0062, .0062, .10, 14), chrome, .118); { const h = new THREE.Mesh(new THREE.CylinderGeometry(.0185, .0185, .024, 24), chrome); h.rotation.x = Math.PI / 2; h.position.set(.180 * T, .021, -.008); h.castShadow = true; g.add(h); const n = new THREE.Mesh(new THREE.CylinderGeometry(.011, .0125, .034, 6), chrome); n.rotation.x = Math.PI / 2; n.position.set(.180 * T, .021, .020); g.add(n); } return g;
}
let card = null;
/** Kane's parcel: cardboard, tape, a stamp. Bottom centre at the origin, 38 x 24 x 28 cm */
export function parcelMesh() {
  if (!card) { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d'); x.fillStyle = '#b98d5a'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '60,35,10' : '255,225,180'},${.02 + rnd() * .05})`; x.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 40, 1); } x.fillStyle = 'rgba(226,205,160,.92)'; x.fillRect(226, 0, 60, 512); x.strokeStyle = 'rgba(120,85,45,.5)'; x.strokeRect(226, 0, 60, 512); const wall = cv.cloneNode(); const y = wall.getContext('2d'); y.fillStyle = '#b08551'; y.fillRect(0, 0, 512, 512); for (let i = 0; i < 1400; i++) { y.fillStyle = `rgba(${rnd() < .5 ? '60,35,10' : '255,225,180'},${.02 + rnd() * .05})`; y.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 40, 1); } y.fillStyle = 'rgba(226,205,160,.92)'; y.fillRect(226, 0, 60, 150); y.save(); y.translate(150, 330); y.rotate(-.07); y.strokeStyle = y.fillStyle = 'rgba(120,22,18,.85)'; y.lineWidth = 7; y.strokeRect(-118, -62, 236, 124); y.font = '44px Bungee,sans-serif'; y.textAlign = 'center'; y.fillText('KANE', 0, -6); y.font = '26px Bungee,sans-serif'; y.fillText('IMPORT', 0, 34); y.restore(); y.fillStyle = '#f0eadc'; y.fillRect(320, 260, 130, 90); y.fillStyle = '#222'; for (let i = 0; i < 26; i++) y.fillRect(332 + i * 4.2, 300, rnd() < .5 ? 1.5 : 3, 38); y.fillRect(332, 274, 90, 5); y.fillRect(332, 285, 64, 5); const T = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return patch(new THREE.MeshStandardMaterial({ map: t, roughness: .9 }), { key: 'board' }); }, top = T(cv), side = T(wall); card = [side, side, top, side, side, side]; }
  const m = new THREE.Mesh(new THREE.BoxGeometry(.38, .24, .28).translate(0, .12, 0), card); m.castShadow = m.receiveShadow = true; return m;
}
