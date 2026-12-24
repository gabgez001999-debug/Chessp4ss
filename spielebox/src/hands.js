import * as T from 'three';
import { MB, mat, vcMat, clamp, lerp, canvasTex } from './mesh.js';
import { play, synth } from './audio.js';
// Hände: Ursprung am Handgelenk, Finger nach -Z, Handfläche nach -Y, Daumen innen.
const SKIN = 0xd9a07c, SKIN2 = 0xcf9370, NAIL = 0xf0c8b0, SLEEVE = 0x2f4a5a;
let G;
function geos() {
  if (G) return G; const seg = (r, l, nail) => { const m = new MB().add(new T.CapsuleGeometry(r, l, 3, 8), mat(0, 0, -l / 2, Math.PI / 2), SKIN); if (nail) m.box(0, r * 0.86, -l * 0.86, r * 1.25, 0.002, r * 1.4, NAIL); return m.build(); };
  const palm = new MB().add(new T.SphereGeometry(1, 12, 9), new T.Matrix4().compose(new T.Vector3(0, 0, -0.052), new T.Quaternion(), new T.Vector3(0.046, 0.0185, 0.06)), SKIN).add(new T.SphereGeometry(1, 8, 6), new T.Matrix4().compose(new T.Vector3(-0.024, -0.009, -0.04), new T.Quaternion(), new T.Vector3(0.022, 0.015, 0.034)), SKIN2);
  for (let i = 0; i < 4; i++) palm.add(new T.SphereGeometry(0.0115, 7, 5), mat(-0.031 + i * 0.0207, 0.006, -0.094), SKIN);
  palm.cyl(0, 0, 0.02, 0.024, 0.027, 0.08, SKIN, 10, Math.PI / 2).cyl(0, 0, 0.07, 0.036, 0.034, 0.035, 0x263c49, 12, Math.PI / 2).cyl(0, 0, 0.25, 0.052, 0.036, 0.34, SLEEVE, 12, -Math.PI / 2, 0, Math.PI);
  return G = { palm: palm.build(), a: seg(0.0098, 0.036), b: seg(0.0092, 0.024), c: seg(0.0085, 0.016, true), t1: seg(0.0125, 0.034), t2: seg(0.0112, 0.02, true) };
}
export class Hand {
  constructor(side) {
    const g = geos(); this.g = new T.Group(); this.inner = new T.Group(); this.inner.scale.x = side; this.g.add(this.inner); this.side = side; this.inner.add(new T.Mesh(g.palm, vcMat)); this.f = [];
    for (let i = 0; i < 4; i++) { const k = [0.96, 1.06, 1, 0.82][i], a = new T.Mesh(g.a, vcMat), b = new T.Mesh(g.b, vcMat), c = new T.Mesh(g.c, vcMat); a.position.set(-0.031 + i * 0.0207, 0.002, -0.096); a.scale.set(1, 1, k); b.position.z = -0.04; c.position.z = -0.028; a.add(b); b.add(c); this.inner.add(a); this.f.push([a, b, c, (i - 1.4) * -0.07]); }
    this.t = [new T.Mesh(g.t1, vcMat), new T.Mesh(g.t2, vcMat)]; this.t[0].position.set(-0.036, -0.006, -0.036); this.t[1].position.z = -0.037; this.t[0].add(this.t[1]); this.inner.add(this.t[0]);
    this.hold = new T.Group(); this.hold.position.set(0, -0.033, -0.088); this.hold.rotation.z = side * Math.PI / 2; this.g.add(this.hold); this.baked = {}; this.still = 0; this.bm = new T.Mesh(new T.BufferGeometry(), vcMat); this.curl(0.35);
  }
  // Hält die Hand still, wird sie zu einem einzigen Mesh zusammengefasst
  curl(c, th = c) {
    if (Math.abs(c - this.c0) < 0.004 && Math.abs(th - this.t0) < 0.004) { if (this.still < 4 && ++this.still === 4) this.freeze(); return; }
    this.c0 = c; this.t0 = th; this.still = 0; if (this.bm.parent) { this.g.remove(this.bm); this.g.add(this.inner); } this.bend(c, th);
  }
  freeze() {
    const k = this.c0.toFixed(2) + this.t0.toFixed(2); if (!this.baked[k]) { const M = new MB(), walk = (o, m) => { for (const x of o.children) { x.updateMatrix(); const w = m.clone().multiply(x.matrix); if (x.geometry) M.add(x.geometry, w, null); walk(x, w); } }; this.inner.updateMatrix(); walk(this.inner, this.inner.matrix.clone()); this.baked[k] = M.build(); if (this.side < 0) { const p = this.baked[k].attributes; for (const a of [p.position, p.normal, p.color]) for (let i = 0; i < a.count; i += 3) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z); } } }
    this.bm.geometry = this.baked[k]; this.bm.frustumCulled = false; this.g.remove(this.inner); this.g.add(this.bm);
  }
  bend(c, th) { for (let i = 0; i < 4; i++) { const [a, b, d, s] = this.f[i], k = c + i * 0.03; a.rotation.set(-k * 1.45, s * (1 - c), 0); b.rotation.x = -k * 1.65; d.rotation.x = -k * 1.05; } this.t[0].rotation.set(-0.25 - th * 0.55, 0.85 - th * 0.5, 0); this.t[1].rotation.set(-th * 0.6, -th * 0.55, 0); }
}
const pose = (x, y, z, rx, ry, rz, c, th) => [x, y, z, rx, ry, rz, c, th === undefined ? c : th], H = Math.PI / 2;
export const POSE = {
  frei: pose(0.17, -0.165, -0.33, 0.42, 0.22, -0.55, 0.32, 0.2), pistole: pose(0.125, -0.12, -0.34, 0.03, 0.03, -H, 0.8, 0.45), hammer: pose(0.19, -0.17, -0.33, 0.3, 0.08, -H + 0.15, 0.86, 0.8), ding: pose(0.13, -0.135, -0.33, 0.28, 0.1, -H + 0.25, 0.55, 0.45),
  weg: pose(0.24, -0.46, -0.2, -0.5, 0, -1, 0.5), Lweg: pose(-0.24, -0.46, -0.2, -0.5, 0, 1, 0.5),
};
// ---------- Werkzeuge und Gegenstände ----------
const M = b => new T.Mesh(b.build(), vcMat);
export function makePistol() {
  const g = new T.Group(), d = 0x2a2c2f, e = 0x3b3e42; g.add(M(new MB().box(0, -0.005, 0.004, 0.026, 0.105, 0.044, 0x211f1f, 0.2).box(0, 0.052, -0.05, 0.026, 0.024, 0.15, d).box(0, 0.028, -0.052, 0.008, 0.004, 0.05, d).box(0, 0.038, -0.076, 0.008, 0.024, 0.004, d).box(0, 0.036, -0.04, 0.005, 0.016, 0.006, 0x101010, 0.3)));
  const s = g.slide = M(new MB().box(0, 0.077, -0.05, 0.027, 0.028, 0.175, e).box(0, 0.077, 0.012, 0.0285, 0.022, 0.003, 0x1a1b1c).box(0, 0.077, 0.02, 0.0285, 0.022, 0.003, 0x1a1b1c).box(0, 0.077, 0.028, 0.0285, 0.022, 0.003, 0x1a1b1c).box(0, 0.094, -0.13, 0.004, 0.007, 0.007, 0xff5a1f).box(0.007, 0.094, 0.03, 0.006, 0.007, 0.006, 0x111111).box(-0.007, 0.094, 0.03, 0.006, 0.007, 0.006, 0x111111).cyl(0, 0.077, -0.139, 0.007, 0.007, 0.004, 0x050505, 10, H).box(0.0125, 0.083, -0.045, 0.004, 0.012, 0.032, 0x141414)); g.add(s);
  const m = g.mag = makeMag(); m.position.set(0, -0.012, 0.006); m.rotation.x = 0.2; g.add(m); g.flash = new T.Mesh(new T.PlaneGeometry(0.16, 0.16), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, map: canvasTex(64, 64, c => { const r = c.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, '#fffbe0'); r.addColorStop(0.3, '#ffb347'); r.addColorStop(1, 'rgba(255,90,0,0)'); c.fillStyle = r; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, R = i % 2 ? 12 : 32; c.lineTo(32 + Math.cos(a) * R, 32 + Math.sin(a) * R); } c.fill(); }, false) })); g.flash.position.set(0, 0.077, -0.2); g.flash.visible = false; g.add(g.flash); return g;
}
export const makeMag = () => M(new MB().box(0, 0, 0, 0.018, 0.1, 0.03, 0x4a4e52).box(0, -0.052, 0, 0.024, 0.008, 0.04, 0x1c1c1c).cyl(0, 0.053, -0.002, 0.0045, 0.0045, 0.024, 0xd2a24a, 7, H));
export const makeHammer = () => M(new MB().cyl(0, 0.05, 0, 0.0125, 0.015, 0.3, 0xb07a45, 8).cyl(0, -0.06, 0, 0.0165, 0.017, 0.1, 0x1d1d1d, 8).box(0, 0.215, 0, 0.03, 0.034, 0.05, 0x7d8387).cyl(0, 0.215, -0.045, 0.019, 0.019, 0.045, 0x9ba1a5, 12, H).cyl(0, 0.215, -0.069, 0.021, 0.021, 0.008, 0xb9bec1, 12, H).box(0, 0.213, 0.048, 0.026, 0.009, 0.06, 0x8a9094, 0.25));
export const ITEMS = {
  burger: { name: 'Burger', art: 'essen', hunger: 38, m: () => M(new MB().cyl(0, -0.022, 0, 0.048, 0.043, 0.018, 0xd99a4e, 16).cyl(0, -0.008, 0, 0.051, 0.051, 0.012, 0x5b3320, 16).box(0, 0.001, 0, 0.082, 0.004, 0.082, 0xf4b92f, 0, 0.5).cyl(0, 0.006, 0, 0.054, 0.052, 0.006, 0x7bb23a, 11).cyl(0, 0.011, 0, 0.045, 0.045, 0.006, 0xc93a2a, 14).add(new T.SphereGeometry(0.05, 16, 8, 0, 6.283, 0, H), new T.Matrix4().makeScale(1, 0.75, 1).setPosition(0, 0.014, 0), 0xdd9c4d)) },
  apfel: { name: 'Apfel', art: 'essen', hunger: 18, durst: 8, m: () => M(new MB().ball(0, 0, 0, 0.04, 0xc92a1e, 0.94, 2).cyl(0, 0.042, 0, 0.002, 0.003, 0.02, 0x5a3a1c, 5, 0, 0, 0.2).box(0.012, 0.047, 0, 0.022, 0.002, 0.011, 0x5c8f2e, 0, 0.4, 0.4)) },
  brezel: { name: 'Brezel', art: 'essen', hunger: 26, m: () => { const m = new MB(), c = 0x8d4a1c; m.add(new T.TorusGeometry(0.036, 0.0095, 7, 16, 4.6), mat(0, 0.008, 0, 0, 0, -0.73), c).cyl(-0.012, -0.018, 0.004, 0.007, 0.009, 0.066, c, 7, 0, 0, 0.75).cyl(0.012, -0.018, -0.004, 0.007, 0.009, 0.066, c, 7, 0, 0, -0.75); for (let i = 0; i < 9; i++) { const a = -0.6 + i * 0.52; m.box(Math.cos(a) * 0.036, 0.008 + Math.sin(a) * 0.036, 0.009, 0.004, 0.004, 0.003, 0xffffff); } return M(m); } },
  wasser: { name: 'Wasser', art: 'trinken', durst: 45, m: () => M(new MB().cyl(0, -0.005, 0, 0.029, 0.029, 0.14, 0x7fc3dc, 12).cyl(0, 0.08, 0, 0.012, 0.028, 0.032, 0x7fc3dc, 12).cyl(0, 0.102, 0, 0.0135, 0.0135, 0.014, 0x1f5fae, 10).cyl(0, 0, 0, 0.0297, 0.0297, 0.05, 0xf2f6f8, 12).cyl(0, 0, 0, 0.0301, 0.0301, 0.014, 0x1f5fae, 12)) },
  cola: { name: 'Cola', art: 'trinken', durst: 32, hunger: 5, m: () => M(new MB().cyl(0, 0, 0, 0.032, 0.032, 0.1, 0xb8141b, 14).cyl(0, 0.055, 0, 0.026, 0.032, 0.012, 0xc8ccd0, 14).cyl(0, -0.055, 0, 0.032, 0.026, 0.01, 0xc8ccd0, 14).box(0, 0.063, 0.006, 0.012, 0.002, 0.02, 0x9aa0a5).cyl(0, 0.004, 0, 0.0325, 0.0325, 0.018, 0xffffff, 14)) },
  paket: { name: 'Paket', art: 'paket', m: () => M(new MB().box(0, 0, 0, 0.16, 0.075, 0.12, 0xb98652).box(0, 0.001, 0, 0.164, 0.079, 0.02, 0xc1121c).box(0, 0.001, 0, 0.02, 0.079, 0.124, 0xc1121c)) },
  munition: { name: 'Magazin', art: 'munition', m: makeMag },
};
// ---------- Ansicht zu Fuß ----------
export class ViewModel {
  constructor() {
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(52, 1, 0.01, 5); this.root = new T.Group(); this.scene.add(this.root); this.scene.add(new T.HemisphereLight(0xdfe9ff, 0xb89a78, 2)); const s = new T.DirectionalLight(0xffdcae, 2.2); s.position.set(-0.6, 0.9, 0.7); this.scene.add(s);
    this.R = new Hand(1); this.L = new Hand(-1); this.root.add(this.R.g, this.L.g); this.pistol = makePistol(); this.hammer = makeHammer(); this.R.hold.add(this.pistol, this.hammer); this.tool = 'frei'; this.item = null; this.cr = POSE.weg.slice(); this.cl = POSE.Lweg.slice(); this.anim = null; this.sway = new T.Vector2(); this.rec = 0; this.bob = 0; this.falls = []; this.show();
  }
  show() { this.pistol.visible = this.tool === 'pistole' && !this.item; this.hammer.visible = this.tool === 'hammer' && !this.item; }
  base() { return this.item ? POSE.ding : POSE[this.tool]; }
  give(kind) { this.item = kind; this.im = ITEMS[kind].m(); this.R.hold.add(this.im); this.im.rotation.set(kind === 'munition' ? 0.2 : 0, 0, 0); this.show(); }
  clear() { if (this.im) { this.im.parent.remove(this.im); this.im = null; } this.item = null; this.show(); }
  // keys: [zeit, {R,L}, funktion]
  run(dur, keys, done) { this.anim = { t: 0, dur, keys, i: 0, done, r0: this.cr.slice(), l0: this.cl.slice() }; }
  get busy() { return !!this.anim; }
  sample(h, a, rest) { let p = [0, h === 'R' ? a.r0 : a.l0], n = [a.dur, rest]; for (const [t, o] of a.keys) if (o && o[h]) { if (t <= a.t) p = [t, o[h]]; else { n = [t, o[h]]; break; } } let u = clamp((a.t - p[0]) / Math.max(0.001, n[0] - p[0]), 0, 1); u = u * u * (3 - 2 * u); return p[1].map((v, i) => lerp(v, n[1][i], u)); }
  switchTo(tool) { const w = POSE.weg; this.run(0.5, [[0.22, { R: w }, () => { this.tool = tool; this.show(); if (tool !== 'frei') play('waffe', 0.5, tool === 'hammer' ? 0.7 : 1.1); }]]); }
  take(kind, cb) { this.run(0.62, [[0.2, { R: pose(0.06, -0.15, -0.47, 0, 0.1, -0.5, 0.05) }, () => { cb(); this.give(kind); play('klick', 0.6, 0.7); }]]); }
  open(cb) { const q = 0.4; synth('karton', 0.6); this.run(1.5, [[0.25, { R: pose(0.1, -0.13, -0.4, -0.06, 0.25, -0.2, 0.25), L: pose(-0.1, -0.13, -0.4, -0.06, -0.25, 0.2, 0.25) }], [0.55, { R: pose(0.04, -0.15, -0.42, -0.1, 0.3, -0.3, 0.6), L: pose(-0.04, -0.15, -0.42, -0.1, -0.3, 0.3, 0.6) }, () => synth('karton', 1)], [0.85, { R: pose(0.1, -0.12, -0.42, 0.1, 0.2, -0.9, 0.5), L: pose(-0.09, -0.09, -0.44, -0.2, -0.2, 0.9, 0.5) }, () => { cb(); synth('karton', 1); }], [1.15, { R: pose(0.27, -0.1, -0.4, 0, -0.3, -1.3, 0.25), L: pose(-0.27, -0.1, -0.4, 0, 0.3, 1.3, 0.25) }]]); }
  eat(cb) { const m = pose(0.035, -0.105, -0.2, 0.75, 0.35, -H + 0.3, 0.55), b = pose(0.06, -0.135, -0.24, 0.55, 0.3, -H + 0.3, 0.55), bite = k => () => { synth('biss', 1); if (this.im) { this.im.scale.setScalar(1 - k * 0.24); this.im.position.y = k * 0.006; } }; this.run(2.3, [[0.35, { R: m }, bite(1)], [0.62, { R: b }], [0.95, { R: m }, bite(2)], [1.22, { R: b }], [1.55, { R: m }, bite(3)], [1.85, { R: b }, () => { this.clear(); play('schluck1', 0.7); cb(); }]]); }
  drink(cb) { const m = pose(0.045, -0.075, -0.2, 1.55, 0.25, -H + 0.15, 0.6), g = () => play(Math.random() < 0.5 ? 'schluck1' : 'schluck2', 0.9, 0.85 + Math.random() * 0.2); if (this.item === 'cola') synth('ablassen', 1.6); this.run(2.4, [[0.45, { R: pose(0.05, -0.11, -0.21, 0.8, 0.25, -H + 0.15, 0.6) }], [0.65, { R: m }, g], [1.0, null, g], [1.35, null, g], [1.65, { R: m }, () => cb()], [1.95, { R: POSE.weg }, () => { this.clear(); }]]); }
  reload(cb) {
    // Magazin wandert in die linke Hand, rechte zieht die Pistole, altes Magazin fällt, neues rein, durchladen
    const P = this.pistol, up = pose(0.085, -0.075, -0.33, 0.35, 0.35, -H + 0.35, 0.8, 0.4), under = pose(0.02, -0.235, -0.27, 0.6, -0.25, H, 0.5), inn = pose(0.028, -0.148, -0.275, 0.6, -0.25, H, 0.5), sl = pose(-0.01, -0.075, -0.37, 0.62, -0.62, 0.3, 0.62), slb = pose(-0.005, -0.08, -0.33, 0.62, -0.62, 0.3, 0.62);
    this.clear(); const nm = makeMag(); nm.rotation.x = 0.2; this.L.hold.add(nm); this.cl = POSE.weg.map((v, i) => i === 0 || i === 4 || i === 5 ? -v : v); nm.visible = true;
    this.run(3.3, [
      [0.25, { R: POSE.weg, L: pose(-0.12, -0.17, -0.31, 0.3, -0.2, H - 0.2, 0.55) }, () => { this.tool = 'pistole'; this.show(); play('waffe', 0.7); }],
      [0.7, { R: up, L: pose(-0.13, -0.2, -0.3, 0.3, -0.2, H - 0.2, 0.55) }],
      [0.85, { R: up }, () => { play('klick', 1, 0.8); P.mag.visible = false; const o = makeMag(); P.mag.getWorldPosition(o.position); P.mag.getWorldQuaternion(o.quaternion); this.scene.add(o); this.falls.push({ o, v: -0.15, t: 0 }); }],
      [1.45, { L: under }], [1.75, { L: inn, R: up }, () => { this.L.hold.remove(nm); P.mag.visible = true; play('schlitten', 1, 1.15); play('klick', 1, 0.6); }],
      [1.9, { L: pose(0.0, -0.21, -0.27, 0.6, -0.25, H, 0.4) }], [2.3, { L: sl, R: pose(0.1, -0.1, -0.33, 0.15, 0.2, -H + 0.1, 0.8, 0.4) }, () => { this.rack = 1; play('waffe', 0.9, 1.3); }],
      [2.5, { L: slb }], [2.56, { L: slb, R: pose(0.1, -0.1, -0.33, 0.15, 0.2, -H + 0.1, 0.8, 0.4) }, () => { this.rack = 0; play('schlitten', 1.1); cb(); }], [2.9, { L: POSE.Lweg }],
    ]);
  }
  shoot() { this.rec = 1; const f = this.pistol.flash; f.visible = true; f.rotation.z = Math.random() * 6; this.ft = 0.045; }
  swing(cb) { this.run(0.55, [[0.16, { R: pose(0.17, -0.02, -0.28, 1.15, 0.1, -H + 0.1, 0.9, 0.9) }], [0.27, { R: pose(0.07, -0.15, -0.46, -0.75, 0.15, -H + 0.1, 0.9, 0.9) }, cb]]); }
  punch(cb) { this.run(0.42, [[0.12, { R: pose(0.04, -0.09, -0.52, 0.05, 0.12, -0.3, 1) }, cb]]); }
  update(dt, walk, turn, look) {
    const a = this.anim; if (a) { a.t += dt; while (a.i < a.keys.length && a.keys[a.i][0] <= a.t) { const f = a.keys[a.i++][2]; if (f) f(); if (this.anim !== a) return; } this.cr = this.sample('R', a, this.base()); this.cl = this.sample('L', a, POSE.Lweg); if (a.t >= a.dur) { this.anim = null; if (a.done) a.done(); } }
    else { const k = Math.min(1, dt * 12), b = this.base(); this.cr = this.cr.map((v, i) => lerp(v, b[i], k)); this.cl = this.cl.map((v, i) => lerp(v, POSE.Lweg[i], k)); }
    const ap = (h, c) => { h.g.position.set(c[0], c[1], c[2]); h.g.rotation.set(c[3], c[4], c[5]); h.curl(c[6], c[7]); }; ap(this.R, this.cr); ap(this.L, this.cl); this.L.g.visible = this.cl[1] > -0.44;
    this.bob += dt * walk * 2.1; this.sway.x += (turn * 0.018 - this.sway.x) * Math.min(1, dt * 8); this.sway.y += (look * 0.012 - this.sway.y) * Math.min(1, dt * 8); const w = Math.min(1, walk / 3); this.root.position.set(this.sway.x + Math.sin(this.bob) * 0.008 * w, this.sway.y - Math.abs(Math.cos(this.bob)) * 0.009 * w + Math.sin(performance.now() * 0.0016) * 0.002, 0);
    this.rec = Math.max(0, this.rec - dt * 6.5); const r = this.rec * this.rec; if (this.tool === 'pistole' && r) { this.R.g.position.z += r * 0.035; this.R.g.position.y += r * 0.012; this.R.g.rotation.x += r * 0.3; } this.rackv = lerp(this.rackv || 0, this.rack ? 1 : 0, Math.min(1, dt * 14)); this.pistol.slide.position.z = Math.max(r > 0.25 ? 0.034 : 0, this.rackv * 0.036, this.empty ? 0.034 : 0); this.ft -= dt; if (this.ft < 0) this.pistol.flash.visible = false;
    for (let i = this.falls.length - 1; i >= 0; i--) { const f = this.falls[i]; f.v -= 3 * dt; f.o.position.y += f.v * dt; f.o.rotation.z += dt * 2; if ((f.t += dt) > 1) { this.scene.remove(f.o); this.falls.splice(i, 1); play('klick', 0.7, 0.5); } }
  }
}
// ---------- Cockpit: Lenkrad, Hände, Schalthebel, Tacho ----------
export class Cockpit {
  constructor() {
    const g = this.g = new T.Group(); this.wheel = new T.Group(); this.wheel.position.set(-0.36, 0.265, -0.27); this.wheel.rotation.order = 'XZY'; this.wheel.rotation.x = -0.42;
    this.wheel.add(M(new MB().add(new T.TorusGeometry(0.17, 0.0135, 8, 28), null, 0x1d1b1b).cyl(0, 0, -0.012, 0.045, 0.05, 0.03, 0x2a2727, 14, H).box(-0.1, 0, -0.008, 0.13, 0.026, 0.012, 0x35302e).box(0.1, 0, -0.008, 0.13, 0.026, 0.012, 0x35302e).box(0, -0.1, -0.008, 0.028, 0.13, 0.012, 0x35302e).cyl(0, 0, 0.006, 0.017, 0.017, 0.006, 0xc9ccd0, 12, H))); g.add(this.wheel, M(new MB().cyl(-0.36, 0.25, -0.41, 0.028, 0.034, 0.26, 0x201e1e, 10, H - 0.42)));
    this.R = new Hand(1); this.L = new Hand(-1); g.add(this.R.g, this.L.g); this.R.curl(0.84, 0.6); this.L.curl(0.84, 0.6);
    this.lever = new T.Group(); this.lever.position.set(0.01, -0.06, -0.12); this.lever.add(M(new MB().cyl(0, 0.08, 0, 0.007, 0.009, 0.16, 0xaab0b4, 8).ball(0, 0.175, 0, 0.024, 0x1a1919, 1, 2).cyl(0, 0.01, 0, 0.016, 0.045, 0.05, 0x262222, 10))); g.add(this.lever);
    const dial = (max, st, red, lab) => canvasTex(128, 128, c => { c.fillStyle = '#121314'; c.beginPath(); c.arc(64, 64, 63, 0, 7); c.fill(); c.strokeStyle = '#cfd3d5'; c.lineWidth = 3; c.stroke(); c.font = '700 17px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let v = 0; v <= max; v += st) { const a = (-225 + 270 * v / max) * Math.PI / 180; c.strokeStyle = c.fillStyle = v >= red ? '#ff4a30' : '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); c.lineTo(64 + Math.cos(a) * 49, 64 + Math.sin(a) * 49); c.stroke(); c.fillText(v, 64 + Math.cos(a) * 37, 64 + Math.sin(a) * 37); } c.fillStyle = '#c9ccd0'; c.font = '700 13px "Barlow Condensed",sans-serif'; c.fillText(lab, 64, 96); }, false);
    this.n = [[dial(240, 40, 999, 'km/h'), -0.428], [dial(7, 1, 6, '×1000'), -0.292]].map(([t, x]) => { const d = new T.Group(); d.position.set(x, 0.45, -0.485); d.rotation.x = -0.32; const m = new T.Mesh(new T.CircleGeometry(0.062, 28), new T.MeshBasicMaterial({ map: t })); const n = M(new MB().box(0, 0.021, 0, 0.0045, 0.054, 0.002, 0xff5a1f).cyl(0, 0, 0, 0.007, 0.007, 0.004, 0x222222, 10, H)); n.position.z = 0.004; d.add(m, n); g.add(d); return n; }); g.add(M(new MB().box(-0.36, 0.445, -0.505, 0.3, 0.15, 0.03, 0x1c1a1a, -0.32).box(-0.36, 0.53, -0.485, 0.31, 0.015, 0.09, 0x1c1a1a, -0.2)));
    g.add(M(new MB().box(0, 0.79, -0.2, 0.21, 0.055, 0.02, 0x1a1919, 0.1, -0.25).box(0, 0.79, -0.188, 0.195, 0.043, 0.005, 0x93aab8, 0.1, -0.25))); this.sh = 0; this.rot = 0; this.q = new T.Quaternion(); this.v = new T.Vector3();
  }
  attach(car) { if (this.car === car) return; if (this.g.parent) this.g.parent.remove(this.g); this.car = car; if (car) car.g.add(this.g); }
  shift() { this.sh = 0.62; }
  update(dt, first) {
    const c = this.car; if (!c) return; this.g.visible = first || c.g.position.distanceTo(this.camPos || c.g.position) < 12; const near = first; this.R.g.visible = this.L.g.visible = near; this.lever.visible = true;
    this.rot += (c.steer * 2.9 - this.rot) * Math.min(1, dt * 14); const z = clamp(this.rot, -1.45, 1.45); this.wheel.rotation.z = this.rot; this.n[0].rotation.z = (135 - 270 * clamp(Math.abs(c.speed()) * 3.6 / 240, 0, 1)) * Math.PI / 180; this.n[1].rotation.z = (135 - 270 * clamp(c.rpm / 7000, 0, 1)) * Math.PI / 180;
    this.sh = Math.max(0, this.sh - dt); const k = this.sh > 0 ? Math.sin(Math.min(1, (0.62 - this.sh) / 0.62) * Math.PI) : 0, kk = clamp(k * 1.7, 0, 1), gr = Math.max(0, c.gear < 0 ? 1 : c.gear), tz = c.gear < 0 ? 0.25 : gr % 2 ? -0.22 : 0.22, tx = c.gear < 0 ? 0.3 : (Math.floor((gr - 1) / 2) - 1) * -0.18; this.lever.rotation.x += (tz - this.lever.rotation.x) * Math.min(1, dt * 18); this.lever.rotation.z += (tx - this.lever.rotation.z) * Math.min(1, dt * 18);
    if (!near) return; for (const [h, s] of [[this.R, 1], [this.L, -1]]) {
      const a = z * 0.92, v = this.v.set(s * 0.17 * Math.cos(a) - s * -0.033 * Math.cos(a), s * 0.17 * Math.sin(a) + s * 0.033 * Math.sin(a), 0.088).applyAxisAngle(XA, -0.42).add(this.wheel.position); let rx = -0.12, ry = s * 0.12, rz = -s * H + a * 0.75;
      if (s > 0 && kk) { const lx = 0.055, ly = 0.15, lz = -0.03; v.x = lerp(v.x, lx, kk); v.y = lerp(v.y, ly, kk) + Math.sin(kk * Math.PI) * 0.03; v.z = lerp(v.z, lz + this.lever.rotation.x * 0.12, kk); rz = lerp(rz, -0.35, kk); rx = lerp(rx, 0.15, kk); h.curl(lerp(0.84, 0.62, kk), lerp(0.6, 0.4, kk)); } else h.curl(0.84, 0.6);
      h.g.position.copy(v); h.g.rotation.set(rx, ry, rz);
    }
  }
}
const XA = new T.Vector3(1, 0, 0);
