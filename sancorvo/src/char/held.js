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
  attach() { const r = this.p.human.rig, i = r.i('hand' + this.s) * 4, j = r.i('mi1' + this.s) * 3, F = this.p.human.model.def.hand[this.s]; q.set(r.wq[i], r.wq[i + 1], r.wq[i + 2], r.wq[i + 3]).multiply(q2.fromArray(F.q)); this.m.matrix.compose(a.set(r.wp[j], r.wp[j + 1], r.wp[j + 2]), q, one); this.m.matrixWorldNeedsUpdate = true; }
  drop() { this.m.removeFromParent(); if (this.p.held === this) { this.p.held = null; if (this.p.anim.hold === this.fn) this.p.anim.hold = null; this.p.anim.release(this.s, 7); } }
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
