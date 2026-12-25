// Small things in hands. A held thing lives in the grip frame of its hand (x to the thumb, y out of the palm, z to the finger tips), so fingers close around the real object.
import * as THREE from '../../vendor/three.js';
import { patch } from '../render/common.js';
import { grip } from './person.js';
import { gripQuat } from './anim.js';
import { fleshOf } from './flesh.js';
import { HANDS } from './rig.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), T = new Float32Array(4);
export class Held {
  constructor(p, side, mesh) { p.held?.drop(); this.p = p; this.s = side; this.m = mesh; mesh.matrixAutoUpdate = false; mesh.castShadow = true; mesh.frustumCulled = false; p.human.group.add(mesh); p.held = this; }
  attach() { const r = this.p.human.rig, i = r.i('hand' + this.s) * 4, j = r.i('mi1' + this.s) * 3, F = this.p.human.model.def.hand[this.s]; q.set(r.wq[i], r.wq[i + 1], r.wq[i + 2], r.wq[i + 3]).multiply(q2.fromArray(F.q)); b.set(0, this.p.anim.hands[this.s].pose?.lift || 0, 0).applyQuaternion(q); this.m.matrix.compose(a.set(r.wp[j], r.wp[j + 1], r.wp[j + 2]).add(b), q, one); this.after?.(q); this.m.matrixWorldNeedsUpdate = true; }
  drop() { this.m.removeFromParent(); this.end?.(); if (this.p.held === this) { this.p.held = null; if (this.p.anim.hold === this.fn) this.p.anim.hold = null; this.p.anim.release(this.s, 7); } }
}
const PC = [.01, .027, .002], TURN = .55; let geo = null, mats = null;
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
    const k = i * 4; q.set(rig.wq[k], rig.wq[k + 1], rig.wq[k + 2], rig.wq[k + 3]); a.copy(spot).applyQuaternion(q); a.x += rig.wp[i * 3]; a.y += rig.wp[i * 3 + 1]; a.z += rig.wp[i * 3 + 2]; b.set(1, 0, 0).applyQuaternion(q); c.set(0, .148, .989).applyQuaternion(q); const g = p.human.group; a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion);
    p.anim.reach('R', a, gripQuat(b, c, q2), { off: PC, pose: grip(p.human.model.def, 'R', 'phone'), speed: 7 });
  }; p.anim.hold = h.fn; return h;
}
/** telephone in front of the chest, eyes on it */
export function phoneLook(p) {
  const h = p.held?.m.screen ? p.held : new Held(p, 'R', phoneMesh()), rig = p.human.rig, i = rig.i('chest'); h.fn = () => { a.set(-.06, rig.wp[i * 3 + 1] - .02, rig.wp[i * 3 + 2] + .33); const g = p.human.group; b.set(.18, .55, -.82).normalize(); c.set(.35, .75, .56).normalize(); a.applyQuaternion(g.quaternion).add(g.position); b.applyQuaternion(g.quaternion); c.applyQuaternion(g.quaternion); p.anim.reach('R', a, gripQuat(b, c, q2), { off: PC, pose: grip(p.human.model.def, 'R', 'phone'), speed: 7 }); (h.eye ??= V()).copy(a); p.anim.look = h.eye; }; p.anim.hold = h.fn; return h;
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
/** something square in both arms: palms flat on its sides. size = [w,h,d] */
export function boxCarry(p, mesh, size = [.38, .24, .28], o = {}) {
  p.held?.drop(); const h = { p, m: mesh, s: 'B', sz: size, off: { x: 0, y: 0, z: 0 }, k: 1 }, rig = p.human.rig, i = rig.i('chest') * 3, hold = { th: [-.05, .05, .12, .10], in: [-.06, -.06, .10, .06], mi: [-.01, -.05, .11, .06], ri: [.03, -.05, .11, .06], pi: [.09, -.04, .10, .06] }; mesh.matrixAutoUpdate = false; p.human.group.add(mesh); p.held = h; h.fn = () => {
    const g = p.human.group; h.at = u.set(rig.wp[i] * .5 + h.off.x, rig.wp[i + 1] - .20 + h.off.y, rig.wp[i + 2] + .17 + size[2] / 2 + h.off.z); M.makeRotationX(.10); M.setPosition(u.x, u.y, u.z); mesh.matrix.copy(M).multiply(new THREE.Matrix4().makeTranslation(0, -size[1] / 2, 0)); mesh.matrixWorldNeedsUpdate = true; for (const s of 'LR') { if (o.only && o.only !== s) continue; const k = s === 'L' ? 1 : -1; a.set(k * size[0] / 2, -size[1] * .20, .01).applyMatrix4(M).applyQuaternion(g.quaternion).add(g.position); b.set(-k, 0, 0).applyQuaternion(g.quaternion); c.set(0, -.34, .94).normalize().applyQuaternion(g.quaternion); p.anim.reach(s, a, gripQuat(b, c, q2), { off: [0, .0135, 0], pose: hold, speed: 10 }); }
  }; h.attach = () => { }; h.drop = keep => { if (!keep) mesh.removeFromParent(); if (p.held === h) { p.held = null; if (p.anim.hold === h.fn) p.anim.hold = null; p.anim.release('L', 7); p.anim.release('R', 7); } }; p.anim.hold = h.fn; return h;
}
