// Small things in hands. A held thing lives in the grip frame of its hand (x to the thumb, y out of the palm, z to the finger tips), so fingers close around the real object.
import * as THREE from '../../vendor/three.js';
import { patch } from '../render/common.js';
import { grip } from './person.js';
import { gripQuat } from './anim.js';
import { fleshOf } from './flesh.js';
import { HANDS } from './rig.js';
import { rnd, lerp, smooth } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), T = new Float32Array(4);
export class Held {
  constructor(p, side, mesh) { p.held?.drop(); this.p = p; this.s = side; this.m = mesh; mesh.matrixAutoUpdate = false; mesh.castShadow = true; mesh.frustumCulled = false; p.human.group.add(mesh); p.held = this; }
  attach() { const r = this.p.human.rig, i = r.i('hand' + this.s) * 4, j = r.i('mi1' + this.s) * 3, F = this.p.human.model.def.hand[this.s]; q.set(r.wq[i], r.wq[i + 1], r.wq[i + 2], r.wq[i + 3]).multiply(q2.fromArray(F.q)); b.set(0, this.p.anim.hands[this.s].pose?.lift || 0, 0).applyQuaternion(q); this.m.matrix.compose(a.set(r.wp[j], r.wp[j + 1], r.wp[j + 2]).add(b), q, one); this.after?.(q); this.m.matrixWorldNeedsUpdate = true; }
  drop() { this.m.removeFromParent(); this.end?.(); if (this.p.held === this) { this.p.held = null; if (this.p.anim.hold === this.fn) this.p.anim.hold = null; this.p.anim.release(this.s, 7); } }
}
const PC = [.01, .027, .002], TURN = .55, L0 = V();   // the phone lies slanted across the palm: fingers = .52 long axis + .85 (palm x long axis)
let geo = null, mats = null;
const round = (w, h, r) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
/** a telephone, 148 x 72 x 9 mm, screen away from the palm */
export function phoneMesh() {
  if (!geo) { const g = new THREE.ExtrudeGeometry(round(.148, .072, .010), { depth: .0066, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0012, bevelOffset: -.0012, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -.0033).rotateX(-Math.PI / 2), s = new THREE.ShapeGeometry(round(.140, .064, .008), 5).rotateX(-Math.PI / 2).translate(0, .00456, 0); for (const k of [g, s]) k.rotateY(TURN).translate(...PC); geo = [g, s]; mats = [patch(new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .35, metalness: .5 }), { key: 'gun0' }), patch(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: .08, metalness: 0, emissive: 0x3a78c8, emissiveIntensity: .8 }), { key: 'gun0' })]; }
  const m = new THREE.Mesh(geo[0], mats[0]), s = new THREE.Mesh(geo[1], mats[1]); s.matrixAutoUpdate = false; m.add(s); m.screen = s; return m;
}
const spots = new WeakMap();
/** where the middle of the phone sits in the head's own frame so that its glass just touches the ear */
function earSpot(model) {
  let s = spots.get(model); if (s) return s; const F = fleshOf(model), d = model.def, h = d.p('head'), ax = [.770, -.638], C = [.012, .030]; let out = 0; for (const i of F.by.head.V) { const x = F.p[i * 3] - h.x, y = F.p[i * 3 + 1] - h.y - C[0] - .02, z = F.p[i * 3 + 2] - h.z - C[1]; if (x > 0) continue; const u = y * ax[0] + z * ax[1], v = -y * ax[1] + z * ax[0]; if (Math.abs(u) < .074 && Math.abs(v) < .036 && -x > out) out = -x; } s = new THREE.Vector3(-out - .0062, C[0] + .02, C[1]); spots.set(model, s); return s;
}
/** telephone at the right ear, held there while the head moves */
export function phoneCall(p) {
  const h = new Held(p, 'R', phoneMesh()), spot = earSpot(p.human.model), rig = p.human.rig, i = rig.i('head'); h.fn = () => {
    const k = i * 4; q.set(rig.wq[k], rig.wq[k + 1], rig.wq[k + 2], rig.wq[k + 3]); a.copy(spot).applyQuaternion(q); a.x += rig.wp[i * 3]; a.y += rig.wp[i * 3 + 1]; a.z += rig.wp[i * 3 + 2]; b.set(1, 0, 0).applyQuaternion(q); c.set(0, .942, .335).applyQuaternion(q); const g = p.human.group; a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion);
    p.anim.reach('R', a, gripQuat(b, c, q2), { off: PC, pose: grip(p.human.model.def, 'R', 'phone'), speed: 7 });
  }; p.anim.hold = h.fn; return h;
}
/** telephone in front of the chest, eyes on it */
export function phoneLook(p) {
  const h = p.held?.m.screen ? p.held : new Held(p, 'R', phoneMesh()), rig = p.human.rig, i = rig.i('chest'); h.fn = () => { a.set(-.06, rig.wp[i * 3 + 1] - .02, rig.wp[i * 3 + 2] + .33); const g = p.human.group; b.set(.18, .55, -.82).normalize(); c.set(0, 1, 0).addScaledVector(b, -b.y).normalize(); c.multiplyScalar(.5227).add(L0.crossVectors(b, c).multiplyScalar(.8525 / .5227)).normalize(); a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion); p.anim.reach('R', a, gripQuat(b, c, q2), { off: PC, pose: grip(p.human.model.def, 'R', 'phone'), speed: 7 }); (h.eye ??= V()).copy(a); p.anim.look = h.eye; }; p.anim.hold = h.fn; return h;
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
