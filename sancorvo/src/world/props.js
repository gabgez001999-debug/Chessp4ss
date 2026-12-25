// Street furniture. Models come from the kit, instances are sorted around the camera, and everything that can be hit can fly.
import * as THREE from '../../vendor/three.js';
import { Kit, LAY, FLAG } from './kit.js';
import { worldMaterial } from '../render/tiles.js';
import { FLORA, leafMaterial } from './flora.js';
import { TAU, clamp } from '../core/m.js';
import { HIT } from './hit.js';
export { HIT, P as MODELS };

const M = LAY.metal, P = {};
P.lamp = k => { k.mat(LAY.concrete, 0xa8a49a); k.cyl(.16, .15, .18, 8); k.mat(M, 0x2c3136); k.cyl(.10, .055, 6.4, 8, ''); k.tube([[0, 6.3, 0], [0, 6.75, .22], [0, 6.92, .8], [0, 6.92, 1.6]], .045, 6); k.box(0, 6.86, 1.9, .26, .12, .72, 'fblrt'); k.mat(M, 0xffd9a0, FLAG.NIGHT); k.quad([-.11, 6.855, 1.6], [.11, 6.855, 1.6], [.11, 6.855, 2.2], [-.11, 6.855, 2.2]); };
P.globe = k => { k.mat(M, 0x20332f); k.lathe([[.17, 0], [.15, .25], [.07, .4], [.05, 3.1], [.12, 3.2]], 8); k.mat(M, 0xffe6bc, FLAG.NIGHT); k.at(0, 3.42, 0); k.ball(.24, 10); k.pop(); };
P.mast = k => { k.mat(M, 0x9a9ea2); k.cyl(.28, .12, 17, 8, ''); k.box(0, 17, 0, 2.6, .2, .3, 'fblrtd'); for (const s of [-1, 0, 1]) { k.at(s, 16.8, 0, 0, .5); k.mat(M, 0x33363a); k.box(0, 0, .05, .6, .5, .3); k.mat(M, 0xfff0d0, FLAG.NIGHT); k.quad([-.25, .05, .21], [.25, .05, .21], [.25, .45, .21], [-.25, .45, .21]); k.pop(); } };
P.signal = k => { k.mat(M, 0x2e3338); k.cyl(.11, .08, 5.6, 8, 't'); k.tube([[0, 5.4, 0], [0, 5.6, 1.5], [0, 5.6, 5.4]].map(p => [p[2] * -1, p[1], 0]), .055, 6); const head = (x, y, z) => { k.at(x, y, z); k.mat(M, 0x16181a); k.box(0, -.5, 0, .36, 1.02, .24, 'fblrtd'); [[.30, 0xff2418, 0], [0, 0xffb020, 1], [-.30, 0x28ff70, 2]].forEach(([h, c, i]) => { k.mat(M, c, 9, i); k.at(0, h, .125, 0, Math.PI / 2); k.disc(.115, 0, 10); k.pop(); k.mat(M, 0x101214); k.at(0, h, .12, 0, Math.PI / 2); k.lathe([[.13, 0], [.13, .16]], 8, Math.PI * .5, Math.PI * 1.5); k.pop(); }); k.pop(); }; head(-5.1, 5.55, .1); head(-2.9, 5.55, .1); head(0, 3.2, .2); k.mat(M, 0x1a5f3a); k.box(-1.5, 5.75, 0, 1.6, .32, .04, 'fblrtd'); };
P.hydrant = k => { k.mat(M, 0xd8311f); k.lathe([[.16, 0], [.16, .06], [.11, .08], [.11, .5], [.14, .52], [.14, .58], [.10, .68], [.03, .74], [.001, .76]], 10); for (const [x, z, r] of [[1, 0, 0], [-1, 0, 0], [0, 1, 1]]) { k.at(x * .1, .42, z * .1, Math.atan2(x, z), Math.PI / 2); k.cyl(.055, .055, .09, 8); k.pop(); } };
P.bench = k => { k.mat(M, 0x24282b); for (const s of [-.75, .75]) { k.tube([[s, 0, .22], [s, .42, .2], [s, .42, -.2], [s, 0, -.24]], .025, 5); k.tube([[s, .42, -.2], [s, .9, -.34]], .025, 5); } k.mat(LAY.planks, 0xffffff); for (let i = 0; i < 4; i++) k.box(0, .43, .19 - i * .13, 1.9, .035, .11, 'fblrtd'); for (let i = 0; i < 3; i++) { k.at(0, .55 + i * .13, -.25 - i * .038, 0, -.28); k.box(0, 0, 0, 1.9, .11, .03, 'fblrtd'); k.pop(); } };
P.bin = k => { k.mat(M, 0x2f4f45); k.lathe([[.24, 0], [.28, .85], [.30, .87], [.30, .93], [.22, .97]], 12); k.mat(M, 0x0c0e0d); k.disc(.22, .94, 12); };
P.box = k => { k.mat(M, 0x1f4f9a); k.box(0, .12, 0, .55, .85, .5); k.at(0, .97, 0, 0, 0, 0); k.lathe([[.001, 0], [.27, 0]].reverse(), 4); k.pop(); k.at(-.275, .97, 0, 0, 0, -Math.PI / 2); k.lathe([[.25, 0], [.25, .55]], 10, -Math.PI / 2, Math.PI / 2); k.pop(); k.box(0, 0, 0, .45, .12, .4); k.mat(M, 0xe8ecf4); k.box(0, .62, .252, .3, .12, .01, 'f'); };
P.news = k => { k.mat(M, 0xd8a21f); k.box(0, .28, 0, .48, .85, .42, 'fblrt'); k.mat(M, 0x15181b, FLAG.SHINY); k.box(0, .72, .213, .38, .32, .005, 'f'); k.mat(M, 0x33373a); for (const s of [-.2, .2]) k.box(s, 0, 0, .05, .3, .36); };
P.meter = k => { k.mat(M, 0x6a6f74); k.cyl(.035, .035, 1.15, 6, ''); k.at(0, 1.15, 0); k.lathe([[.07, 0], [.085, .1], [.085, .25], [.05, .34], [.001, .36]], 8); k.pop(); };
P.planter = k => { k.mat(LAY.concrete, 0xe4ded2); k.lathe([[.55, 0], [.72, .55], [.64, .55], [.62, .46]], 10); k.mat(LAY.grass, 0x9ab070); k.at(0, .5, 0); k.ball(.6, 8, .7); k.pop(); };
P.bollard = k => { k.mat(M, 0x24282c); k.cyl(.09, .08, .8, 8); k.mat(M, 0xffe0b0, FLAG.NIGHT); k.at(0, .8, 0); k.cyl(.075, .075, .10, 8); k.pop(); };
P.dockpost = k => { k.mat(M, 0x2a2622); k.lathe([[.28, 0], [.2, .08], [.17, .4], [.30, .5], [.30, .62], [.001, .68]], 10); };
P.parasol = k => { k.mat(M, 0xe8e4da); k.cyl(.03, .025, 2.2, 6, ''); k.at(0, 0, 0, 0, .12); for (let i = 0; i < 8; i++) { k.mat(LAY.fabric, i & 1 ? 0xf6f2e8 : 0xe0402f); const a = i / 8 * TAU, b = (i + 1) / 8 * TAU, p = a => [Math.sin(a) * 1.35, 1.95, Math.cos(a) * 1.35]; const t = [0, 2.42, 0], A = p(a), B = p(b); k.quad(A, B, t, t); k.quad(B, A, t, t); } k.pop(); k.mat(LAY.fabric, 0x2f9fc0); k.box(1.1, .01, .3, .8, .03, 1.8); };
P.lounger = k => { k.at(0, 0, .19); k.mat(LAY.planks, 0xffffff); for (let i = 0; i < 9; i++) k.box(0, .3, -.5 + i * .14, .62, .03, .11, 'fblrtd'); k.at(0, .31, -.55, 0, .7); for (let i = 0; i < 5; i++) k.box(0, 0, -.12 - i * .14, .62, .03, .11, 'fblrtd'); k.pop(); for (const x of [-.28, .28]) for (const z of [-.45, .6]) k.box(x, 0, z, .05, .3, .05); k.mat(LAY.fabric, 0x3fb0a8); k.box(0, .33, .1, .55, .02, 1.1, 'fblrt'); k.pop(); };
P.cone = k => { k.mat(M, 0x22252a); k.box(0, 0, 0, .42, .04, .42); k.mat(M, 0xff5a14); k.lathe([[.16, .04], [.105, .30]], 10); k.mat(M, 0xf4f4f0); k.lathe([[.105, .30], [.075, .45]], 10); k.mat(M, 0xff5a14); k.lathe([[.075, .45], [.03, .70], [.001, .71]], 10); };
P.barrier = k => { for (let i = 0; i < 6; i++) { k.mat(M, i & 1 ? 0xf2f2ee : 0xe2401f); k.box(-1.0 + i * .4, .72, 0, .4, .28, .04, 'fblrtd'); k.box(-1.0 + i * .4, .30, 0, .4, .22, .04, 'fblrtd'); } k.mat(M, 0x55595d); for (const s of [-1, 1]) { k.box(s, 0, 0, .06, 1.05, .06); k.box(s, 0, 0, .08, .05, .7); } k.mat(M, 0xffb020, FLAG.BLINK, 40); for (const s of [-1, 1]) { k.at(s, 1.12, 0); k.ball(.09, 8); k.pop(); } };
P.crate = k => { k.mat(LAY.planks, 0xe8d8b8); k.box(0, 0, 0, .9, .8, .9, 'fblrtd'); k.mat(LAY.planks, 0xb09a78); for (const s of [-1, 1]) for (const y of [0, .7]) { k.box(0, y, s * .455, .94, .1, .03, 'fblrtd'); k.box(s * .455, y, 0, .03, .1, .94, 'fblrtd'); } };
P.barrel = k => { k.mat(M, 0xb8281c); k.lathe([[.28, 0], [.29, .02], [.29, .28], [.30, .30], [.29, .32], [.29, .58], [.30, .60], [.29, .62], [.29, .88], [.27, .9]], 14); k.disc(.27, .885, 14); k.mat(M, 0xf0d020); k.lathe([[.294, .38], [.294, .52]], 14); };
P.pallet = k => { k.mat(LAY.planks, 0xffffff); for (let i = 0; i < 6; i++) k.box(0, .11, -.5 + i * .2, 1.2, .025, .14, 'fblrtd'); for (const x of [-.52, 0, .52]) k.box(x, 0, 0, .1, .11, 1.12, 'fblrtd'); };
const FAR = { lamp: 420, signal: 420, globe: 320, mast: 700, parasol: 260, bench: 170, planter: 170, barrier: 200 };

const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), ps = new THREE.Vector3(), sc = new THREE.Vector3(), eu = new THREE.Euler(), fr = new THREE.Frustum(), sp = new THREE.Sphere(), Y = new THREE.Vector3(0, 1, 0);
class Batch {
  constructor(type, items, geos, mat, o) {
    this.type = type; this.items = items; this.o = o; this.max = Math.min(items.length + 48, 512); this.levels = geos.map((g, i) => { const G = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) G.setAttribute(k, g.attributes[k]); G.setIndex(g.index); G.boundingSphere = g.boundingSphere; const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute('inst', a); const m = new THREE.InstancedMesh(G, mat, this.max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = o.cast ?? true; m.receiveShadow = true; m.count = 0; if (o.depth) m.customDepthMaterial = o.depth; m.name = type; return m; });
    this.rad = geos[0].boundingSphere.radius; this.cy = geos[0].boundingSphere.center.y; for (const it of items) this.fix(it);
  }
  fix(it) { it.m = new THREE.Matrix4().compose(ps.set(it.x, it.y, it.z), qt.setFromAxisAngle(Y, it.ry), sc.setScalar(it.s)); }
  update(cam) {
    const n = this.levels.map(() => 0), cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, F2 = this.o.far ** 2, M2 = (this.o.mid || 1e9) ** 2;
    for (const it of this.items) { if (it.gone) continue; const e = it.m.elements, x = e[12], y = e[13], z = e[14], d = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2; if (d > F2) continue; const near = d < 900; if (!near) { sp.center.set(x, y + this.cy, z); sp.radius = this.rad * it.s + (d < 12000 ? 9 : 1); if (!fr.intersectsSphere(sp)) continue; } const l = d > M2 && this.levels.length > 1 ? 1 : 0, m = this.levels[l]; if (n[l] >= this.max) continue; m.instanceMatrix.array.set(e, n[l] * 16); const a = m.geometry.attributes.inst.array, o = n[l] * 4; a[o] = it.k || 0; a[o + 1] = it.x; n[l]++; }
    this.levels.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; if (n[i]) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n[i] * 16); m.instanceMatrix.needsUpdate = true; const a = m.geometry.attributes.inst; a.clearUpdateRanges(); a.addUpdateRange(0, n[i] * 4); a.needsUpdate = true; } });
  }
}
export class Props {
  constructor(scene, items) {
    this.batches = {}; this.group = new THREE.Group(); scene.add(this.group); this.mat = worldMaterial('kit', { inst: true, double: true }); const leaf = leafMaterial();
    for (const t of ['cone', 'barrier', 'crate', 'barrel', 'pallet']) items[t] ??= [];
    for (const t in items) { let b; if (P[t]) { const k = new Kit(512); P[t](k); b = new Batch(t, items[t], [k.geometry()], this.mat, { far: FAR[t] || 130 }); } else if (FLORA[t]) { const f = FLORA[t]; b = new Batch(t, items[t], f.mid > 1e8 ? [f.g(0)] : [f.g(0), f.g(1)], leaf.mat, { far: f.far, mid: f.mid, depth: leaf.depth, cast: t !== 'grasstuft' }); } else { console.warn('no model for', t); continue; } this.batches[t] = b; b.levels.forEach(m => this.group.add(m)); }
    this.last = new THREE.Matrix4(); this.n = 0; this.dirty = true;
  }
  add(type, x, y, z, ry = 0, s = 1) { const it = { x, y, z, ry, s, k: 0, type }; const b = this.batches[type]; b.fix(it); b.items.push(it); this.dirty = true; return it; }
  update(cam, force) { if (!force && !this.dirty && this.n++ % 5) return; mtx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (!force && !this.dirty) { let d = 0; for (let i = 0; i < 16; i++) d += Math.abs(mtx.elements[i] - this.last.elements[i]); if (d < .02) return; } this.last.copy(mtx); fr.setFromProjectionMatrix(mtx); for (const t in this.batches) this.batches[t].update(cam); this.dirty = false; }
}
/** same cycle as the shader: 'g' | 'y' | 'r' */
export const signal = (k, t) => { const c = (t + k * 12) % 24; return c < 10 ? 'g' : c < 12 ? 'y' : 'r'; };

/** the big wheel on the pier */
export class Wheel {
  constructor(scene, at, mat) {
    const { R } = at; this.at = at; this.g = new THREE.Group(); this.g.position.set(at.x, at.y + R + 2.6, at.z); this.g.rotation.y = 0; scene.add(this.g); const k = new Kit(4096), N = this.N = 16; k.mat(LAY.metal, 0xf6f2ea); for (const s of [-1.5, 1.5]) for (const r of [R, R * .9]) { const p = []; for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; p.push([s, Math.sin(a) * r, Math.cos(a) * r]); } k.tube(p, .09, 5, true); }
    for (let i = 0; i < N; i++) { const a = i / N * TAU, c = Math.cos(a), s = Math.sin(a); for (const x of [-1.5, 1.5]) k.bar([x * .5, 0, 0], [x, s * R, c * R], .055, 4); k.bar([-1.5, s * R, c * R], [1.5, s * R, c * R], .07, 5); for (let q = 0; q < 6; q++) { const b = (i + q / 6) / N * TAU; k.mat(LAY.metal, [0xff4a8a, 0x4ae0ff, 0xffd24a][q % 3], FLAG.NIGHT); for (const x of [-1.62, 1.62]) { k.at(x, Math.sin(b) * R, Math.cos(b) * R); k.box(0, -.09, 0, .1, .18, .18, 'fblrtd'); k.pop(); } } k.mat(LAY.metal, 0xffe0a0, FLAG.NIGHT); for (let q = 2; q < 9; q++) for (const x of [-1.5, 1.5]) { k.at(x * (.5 + q / 18), s * R * q / 9, c * R * q / 9); k.box(0, -.05, 0, .08, .1, .1, 'fblrtd'); k.pop(); } k.mat(LAY.metal, 0xf6f2ea); } k.at(-1.6, 0, 0, 0, 0, -Math.PI / 2); k.cyl(.7, .7, 3.2, 14, 'td'); k.pop();
    this.rim = new THREE.Mesh(k.geometry(), mat); this.rim.castShadow = true; this.rim.receiveShadow = true; this.g.add(this.rim); const c = new Kit(512); c.mat(LAY.metal, 0xffffff); c.at(0, -2.5, 0); c.lathe([[.3, 0], [.95, .12], [1.05, .5], [1.05, .95], [.98, .95], [.96, .4], [.2, .2]], 14); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .78; c.bar([Math.sin(a), .9, Math.cos(a)], [Math.sin(a) * .95, 1.95, Math.cos(a) * .95], .03, 4); } c.mat(LAY.fabric, 0xe84a5a); c.lathe([[1.25, 1.95], [.05, 2.5]], 10); c.lathe([[.05, 2.45], [1.25, 1.94]], 10); c.pop();
    this.cab = new THREE.InstancedMesh(c.geometry(), mat, N); this.cab.castShadow = true; this.cab.frustumCulled = false; this.g.add(this.cab); const f = new Kit(512); f.mat(LAY.metal, 0xe8e4da); for (const x of [-2.6, 2.6]) { for (const z of [-9, 9]) f.bar([x * 1.35, 0, z], [x * .75, R + 2.6, 0], .32, 8); f.bar([x * 1.15, 8, -5.8], [x * 1.15, 8, 5.8], .12, 6); } f.bar([-2.2, R + 2.6, 0], [2.2, R + 2.6, 0], .3, 8); f.mat(LAY.concrete, 0xe4ded2); f.box(0, 0, 0, 5, .5, 4.4); this.frame = new THREE.Mesh(f.geometry(), mat); this.frame.position.set(at.x, at.y, at.z); this.frame.castShadow = this.frame.receiveShadow = true; scene.add(this.frame); this.a = .2; this.update(0);
    const t = this.cab.geometry; const col = new Float32Array(N * 4); this.cab.geometry.setAttribute('inst', new THREE.InstancedBufferAttribute(col, 4));
  }
  update(dt) { this.a = (this.a + dt * .06) % TAU; this.rim.rotation.x = -this.a; const { R } = this.at; for (let i = 0; i < this.N; i++) { const a = i / this.N * TAU + this.a; mtx.makeRotationX(Math.sin(performance.now() * .0009 + i * 1.7) * .05); mtx.setPosition(0, Math.sin(a) * R, Math.cos(a) * R); this.cab.setMatrixAt(i, mtx); } this.cab.instanceMatrix.needsUpdate = true; }
}
