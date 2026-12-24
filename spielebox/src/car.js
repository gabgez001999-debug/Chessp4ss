import * as T from 'three';
import { MB, mat, vcMat, canvasTex, clamp, sm, lerp } from './mesh.js';
import { Body, contact } from './physics.js';
import { ground, surface, GRIP, ring, view } from './world.js';
const V = () => new T.Vector3();
const up = V(), fw = V(), rt = V(), p = V(), n = V(), vel = V(), f = V(), t1 = V(), t2 = V(), J = V(), hub = V(), dirv = V();
export const WR = 0.33, DROOP = -0.286, TRAVEL = 0.2;
const WZ = [-1.3, -1.3, 1.25, 1.25], WX = [-0.77, 0.77, -0.77, 0.77];
const GEARS = [3.5, 2.15, 1.5, 1.14, 0.9, 0.74], FINAL = 3.8, REV = -3.3;
const torque = r => r < 900 ? 150 : 300 * (1 - Math.pow((r - 4200) / 5200, 2)) + 20;

// ---------- Aussehen ----------
function envTex() {
  const face = k => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 32);
    if (k === 2) { x.fillStyle = '#7fb0d2'; } else if (k === 3) { x.fillStyle = '#5c5344'; } else { g.addColorStop(0, '#8dbbd8'); g.addColorStop(0.46, '#fbe9cb'); g.addColorStop(0.52, '#7d6d55'); g.addColorStop(1, '#4d463b'); x.fillStyle = g; } x.fillRect(0, 0, 32, 32); return c; };
  const t = new T.CubeTexture([0, 1, 2, 3, 4, 5].map(face)); t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t;
}
let paint, paintHi, paintLo, glassHi, glassLo, glassM, crackM, lightM, wheelG, blobM;
function mats() {
  if (paint) return; const env = envTex();
  paint = new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 70, specular: 0x665544, envMap: env, reflectivity: 0.16, combine: T.MixOperation });
  glassM = new T.MeshPhongMaterial({ color: 0x1c2b33, transparent: true, opacity: 0.38, side: T.DoubleSide, envMap: env, reflectivity: 0.35, combine: T.MixOperation, depthWrite: false, shininess: 100 });
  paintHi = paint; paintLo = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); glassHi = glassM; glassLo = new T.MeshBasicMaterial({ color: 0x31434d, transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false });
  const crack = canvasTex(256, 128, (c, w, h) => { c.clearRect(0, 0, w, h); for (const [x, y] of [[70, 60], [190, 82]]) { for (let i = 0; i < 17; i++) { let a = i / 17 * 6.28 + Math.random() * 0.2, X = x, Y = y; c.strokeStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.45})`; c.beginPath(); c.moveTo(X, Y); for (let k = 0; k < 6; k++) { a += (Math.random() - 0.5) * 0.5; X += Math.cos(a) * 16; Y += Math.sin(a) * 11; c.lineTo(X, Y); } c.stroke(); } for (let r = 7; r < 40; r += 9) { c.strokeStyle = 'rgba(255,255,255,.3)'; c.beginPath(); for (let i = 0; i < 12; i++) c.lineTo(x + Math.cos(i / 12 * 6.28) * (r + Math.random() * 5), y + Math.sin(i / 12 * 6.28) * (r * 0.8 + Math.random() * 4)); c.closePath(); c.stroke(); } } }, false);
  crackM = new T.MeshBasicMaterial({ map: crack, transparent: true, side: T.DoubleSide, depthWrite: false });
  lightM = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  const w = new MB(); w.add(new T.CylinderGeometry(WR, WR, 0.2, 18, 1, true), mat(0, 0, 0, 0, 0, Math.PI / 2), 0x1b1a1a).add(new T.RingGeometry(0.205, WR, 18), mat(0.1, 0, 0, 0, Math.PI / 2), 0x232121).add(new T.RingGeometry(0.205, WR, 18), mat(-0.1, 0, 0, 0, -Math.PI / 2), 0x232121);
  w.cyl(0, 0, 0, 0.21, 0.21, 0.1, 0x37383a, 14, 0, 0, Math.PI / 2); for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; w.box(s * 0.075, Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0.035, 0.2, 0.055, 0xc9ccd0, a); } w.cyl(s * 0.085, 0, 0, 0.05, 0.05, 0.03, 0xdadde0, 8, 0, 0, Math.PI / 2).add(new T.RingGeometry(0.185, 0.215, 18), mat(s * 0.098, 0, 0, 0, s * Math.PI / 2), 0xd5d8db); }
  wheelG = w.build();
  blobM = new T.MeshBasicMaterial({ map: canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 6, 32, 32, 32); g.addColorStop(0, 'rgba(20,10,30,.72)'); g.addColorStop(0.6, 'rgba(20,10,30,.5)'); g.addColorStop(1, 'rgba(20,10,30,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }, false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -60 });
}
export function carQuality(q) { const p = q ? paintHi : paintLo, g = q ? glassHi : glassLo; if (p === paint) return; for (const c of cars) for (const r of [c.full, c.low]) r.traverse(m => { if (m.material === paint) m.material = p; else if (m.material === glassM) m.material = g; }); for (const c of cars) for (const k in c.parts) { const P = c.parts[k]; if (P.holder) P.holder.traverse(m => { if (m.material === paint) m.material = p; }); if (P.m.material === glassM) P.m.material = g; } paint = p; glassM = g; }
export const blobMat = () => { mats(); return blobM; };

const TYPES = {
  limousine: { roofF: -0.1, roofR: 0.72, base: 1.4, tail: 0.36, roof: 0.88 },
  kombi: { roofF: -0.1, roofR: 1.7, base: 2.0, tail: 0.41, roof: 0.92 },
  coupe: { roofF: -0.02, roofR: 0.45, base: 1.62, tail: 0.38, roof: 0.79 },
};
function gridPart(rows) { // rows[i][j] = [x,y,z]; indexiert, glatt schattiert
  const P = [], I = [], w = rows[0].length; rows.forEach(r => r.forEach(q => P.push(...q)));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function join(list) { // [geo, farbe]
  const P = [], N = [], C = [], I = []; let o = 0; const c = new T.Color();
  for (const [g, col] of list) { c.set(col); const p = g.attributes.position, k = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(k.getX(i), k.getY(i), k.getZ(i)); C.push(c.r, c.g, c.b); } if (g.index) for (let i = 0; i < g.index.count; i++) I.push(g.index.getX(i) + o); else for (let i = 0; i < p.count; i++) I.push(i + o); o += p.count; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
const mbg = m => { const g = m.build(); return g; };
function shape(type, color) {
  const K = TYPES[type], parts = {}, dark = 0x1c1b1c, zs = []; for (let z = -2.1; z <= 2.101; z += 0.1) zs.push(+z.toFixed(2));
  const top = z => z < -0.7 ? lerp(0.12, 0.385, Math.pow(sm(-2.35, -0.6, z), 0.8)) : z < 1.3 ? lerp(0.385, 0.41, sm(-0.7, 0, z)) : lerp(0.41, K.tail, sm(1.3, 2.1, z));
  const wid = z => { const a = Math.abs(z); return 0.875 - 0.12 * Math.pow(sm(1.55, 2.25, a), 1.2) - 0.012 * (1 - sm(0, 1.2, a)); };
  const per = z => {
    const w = wid(z), t = top(z), b = -0.3 + 0.08 * sm(1.7, 2.1, Math.abs(z)); let arch = -9;
    for (const c of [-1.3, 1.25]) { const d = Math.abs(z - c); if (d < 0.41) arch = -0.19 + Math.sqrt(0.41 * 0.41 - d * d); }
    const y = (k, e) => Math.min(Math.max(lerp(b, t, k), arch + e), t - 0.02), fl = arch > -1 ? 0.018 : 0;
    const R = [[w * 0.96 + fl, y(0, 0)], [w + fl, y(0.3, 0.02)], [w * 1.005 + fl, y(0.62, 0.045)], [w * 0.965, t - 0.05], [w * 0.88, t], [w * 0.5, t + 0.028], [0, t + 0.036]];
    return R.map(([x, y]) => [x, y, z]).concat(R.slice(0, 6).reverse().map(([x, y]) => [-x, y, z]));
  };
  const cut = (z0, z1, j0, j1) => gridPart(zs.filter(z => z > z0 - 0.01 && z < z1 + 0.01).map(z => per(z).slice(j0, j1 + 1)));
  const cap = z => { const q = per(z), r = []; for (let j = 0; j <= 6; j++) { const a = q[j], row = []; for (let i = 0; i <= 8; i++) row.push([a[0] * (1 - i / 4), a[1], z + (z < 0 ? -1 : 1) * 0.045 * (1 - Math.pow(i / 4 - 1, 2)) * (j < 6 ? 1 : 0)]); r.push(row); } return gridPart(r); };
  const D0 = -0.6, D1 = 0.5, rows = [];
  const body = [[cut(-2.1, D0, 0, 4), color], [cut(-2.1, D0, 8, 12), color], [cut(D1, 2.1, 0, 4), color], [cut(D1, 2.1, 8, 12), color], [cap(-2.1), color], [cap(2.1), color]];
  const sill = new MB(); for (const s of [-1, 1]) sill.box(s * 0.8, -0.27, -0.03, 0.09, 0.09, 1.7, color); body.push([mbg(sill), color]);
  // Dach und Säulen
  const Wb = 0.76, Wr = 0.6, yb = 0.4, yr = K.roof, zf = -0.68, A = s => [s * Wb, yb, zf], B = s => [s * Wr, yr, K.roofF], C = s => [s * Wr, yr, K.roofR], E = s => [s * Wb, yb, K.base];
  const roofRows = []; for (let i = 0; i <= 8; i++) { const r = []; for (let j = 0; j <= 6; j++) { const u = j / 3 - 1, z = lerp(K.roofF, K.roofR, i / 8); r.push([u * (Wr + 0.03), yr + 0.035 * (1 - u * u) + 0.012 * Math.sin(i / 8 * Math.PI), z]); } roofRows.push(r); } body.push([gridPart(roofRows), color]);
  const bar = (a, b, w, d, c) => { const v = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = v.length(), g = new T.BoxGeometry(w, L, d, 1, 5, 1); const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()); g.applyMatrix4(new T.Matrix4().compose(new T.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new T.Vector3(1, 1, 1))); body.push([g, c]); };
  for (const s of [-1, 1]) { bar(A(s), B(s), 0.055, 0.06, color); bar(E(s), C(s), 0.07, 0.13, color); bar([s * Wb, yb, 0.42], [s * Wr, yr, 0.4], 0.05, 0.09, dark); if (K.roofR > 1.2) bar([s * Wb, yb, 1.25], [s * Wr, yr, 1.2], 0.05, 0.1, color); bar(B(s), C(s), 0.045, 0.05, color); }
  if (K.base > 1.45) { const g = gridPart([0, 1, 2, 3].map(i => { const z = lerp(K.base - 0.05, 2.1, i / 3); return per(z).slice(4, 9); })); if (K.base < 1.9) body.push([g, color]); }
  parts.karosserie = join(body);
  parts.haube = join([[cut(-2.0, -0.7, 4, 8), color]]);
  parts.nase = join([[cut(-2.1, -2.0, 4, 8), color]]);
  parts.klappe = join([[cut(Math.min(K.base, 2.0), 2.1, 4, 8), color]]);
  const mir = s => new MB().box(s * 0.94, 0.46, -0.5, 0.16, 0.11, 0.08, color).box(s * 0.94, 0.46, -0.458, 0.13, 0.085, 0.01, 0x9fb6c4).box(s * 0.8, 0.215, 0.32, 0.0, 0.03, 0.14, dark).box(s * 0.875, 0.2, 0.34, 0.02, 0.03, 0.15, dark);
  parts.tuerR = join([[cut(D0, D1, 0, 4), color], [mbg(mir(1)), color]]); parts.tuerL = join([[cut(D0, D1, 8, 12), color], [mbg(mir(-1)), color]]);
  for (const s of [1, -1]) { const g = parts[s > 0 ? 'tuerR' : 'tuerL']; const m = mir(s), c = g.attributes.color, o = c.count - m.c.length / 3; for (let i = 0; i < m.c.length / 3; i++) c.setXYZ(o + i, m.c[i * 3], m.c[i * 3 + 1], m.c[i * 3 + 2]); }
  const bump = (z, s) => { const g = new T.BoxGeometry(1.72, 0.2, 0.13, 10, 2, 1), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i); q.setZ(i, q.getZ(i) - s * 0.2 * Math.pow(Math.abs(x) / 0.86, 3)); } g.translate(0, -0.14, z); g.computeVertexNormals(); return g; };
  const pl = (z, s) => new T.BoxGeometry(0.5, 0.11, 0.012).translate(0, -0.13, z + s * 0.072);
  parts.stossV = join([[bump(-2.17, -1), dark], [pl(-2.17, -1), 0xf4f2ea]]); parts.stossH = join([[bump(2.17, 1), dark], [pl(2.17, 1), 0xf4f2ea]]);
  // Glas
  const G = (a, b, c, d) => { const r = []; for (let i = 0; i <= 5; i++) { const q = []; for (let j = 0; j <= 8; j++) { const u = j / 8, v = i / 5; q.push([0, 1, 2].map(k => lerp(lerp(a[k], b[k], u), lerp(d[k], c[k], u), v))); } r.push(q); } const g = gridPart(r), uv = []; for (let i = 0; i <= 5; i++) for (let j = 0; j <= 8; j++) uv.push(j / 8, i / 5); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); return g; };
  parts.g_vorn = G(A(-1), A(1), B(1), B(-1)); parts.g_hinten = G(E(1), E(-1), C(-1), C(1)); parts.g_rechts = G(A(1), E(1), C(1), B(1)); parts.g_links = G(E(-1), A(-1), B(-1), C(-1));
  const li = m => mbg(m);
  parts.l_VL = li(new MB().box(-0.57, 0.02, -2.115, 0.3, 0.12, 0.03, 0xfff3d2, 0, 0.12)); parts.l_VR = li(new MB().box(0.57, 0.02, -2.115, 0.3, 0.12, 0.03, 0xfff3d2, 0, -0.12));
  parts.l_HL = li(new MB().box(-0.6, 0.14, 2.115, 0.28, 0.12, 0.03, 0xb01217, 0, -0.1)); parts.l_HR = li(new MB().box(0.6, 0.14, 2.115, 0.28, 0.12, 0.03, 0xb01217, 0, 0.1));
  const grill = new MB(); for (let i = 0; i < 4; i++) grill.box(0, -0.02 + i * 0.03, -2.15, 0.74, 0.016, 0.02, i % 2 ? 0x777b7d : 0x26282a); grill.box(0, 0.025, -2.14, 0.78, 0.13, 0.02, 0x141414); parts.grill = li(grill);
  // Innenraum, Motorblock, Radkästen (verformen sich nicht)
  const I = new MB(); I.box(0, -0.24, 0.1, 1.5, 0.06, 1.7, 0x2a2624).box(0, -0.2, -1.35, 1.12, 0.1, 1.4, dark).box(0, -0.18, 1.45, 1.12, 0.1, 1.2, dark);
  I.box(0, 0.27, -0.6, 1.46, 0.22, 0.24, 0x2b2725).box(0, 0.385, -0.63, 1.46, 0.03, 0.34, 0x36302c).box(0, 0.02, -0.7, 1.46, 0.5, 0.05, dark);
  for (const s of [-1, 1]) I.box(s * 0.36, -0.08, 0.24, 0.48, 0.2, 0.5, 0x4a3a30).box(s * 0.36, 0.25, 0.54, 0.46, 0.62, 0.13, 0x544236, 0.16).box(s * 0.36, 0.6, 0.62, 0.26, 0.16, 0.09, 0x544236, 0.1); I.box(0, 0.02, 1.02, 1.3, 0.55, 0.16, 0x4a3a30, 0.18).box(0, -0.13, 0.05, 0.2, 0.14, 0.95, 0x2f2a27).box(0, 0.2, 1.7, 1.5, 0.02, 0.8, dark);
  I.box(0, 0.02, -1.32, 0.52, 0.32, 0.62, 0x55585a).box(0, 0.2, -1.32, 0.3, 0.07, 0.56, 0x8c2a22).box(0.42, 0.06, -1.62, 0.2, 0.2, 0.26, 0x191919).box(-0.42, 0.06, -1.6, 0.2, 0.18, 0.2, 0xd8d6cb).box(0, 0.03, -1.86, 1.1, 0.3, 0.05, 0x2f3234).cyl(0, 0.06, -1.7, 0.14, 0.14, 0.05, 0x222222, 12, Math.PI / 2);
  for (const z of [-1.3, 1.25]) I.box(0, -0.19, z, 1.4, 0.05, 0.06, 0x3c3e40);
  parts.innen = I.build(); return parts;
}
const HP = { haube: 15, klappe: 17, tuerL: 13, tuerR: 13, stossV: 9, stossH: 9, l_VL: 2, l_VR: 2, l_HL: 2, l_HR: 2, g_vorn: 7, g_hinten: 5, g_links: 4, g_rechts: 4, grill: 14 };
export const NAME = { limousine: 'Limousine', kombi: 'Kombi', coupe: 'Coupé' };
export const hooks = { crash() {}, glass() {}, shift() {}, detach() {}, skid() {}, thump() {}, scrape() {}, tyre() {}, dead() {} };
export const cars = [];
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5; return s - Math.floor(s); };

export class Car {
  constructor(scene, phys, type, color, x, z, yaw) {
    mats(); this.scene = scene; this.phys = phys; this.type = type; this.color = color; this.roofK = TYPES[type];
    const b = this.body = new Body(1240, 0.86, 0.36, 2.12, new T.Vector3(1950, 2150, 560)); b.off.set(0, 0.06, 0); b.rad = 2.45; b.car = this; b.mu = 0.42;
    b.pts = []; for (const [px, pz] of [[0.84, -1.98], [0, -2.18], [0.45, -2.14], [0.86, -1.0], [0.86, 0], [0.86, 1.0], [0.84, 1.98], [0.45, 2.14], [0, 2.18]]) for (const s of px ? [-1, 1] : [1]) b.pts.push(new T.Vector3(px * s, -0.27, pz), new T.Vector3(px * s, 0.3, pz));
    for (const s of [-1, 1]) b.pts.push(new T.Vector3(s * 0.6, TYPES[type].roof + 0.02, 0), new T.Vector3(s * 0.6, TYPES[type].roof + 0.02, TYPES[type].roofR));
    b.hit = (p, n, v, B, o) => this.hit(p, n, v, B, o);
    this.home = [x, z, yaw]; this.g = new T.Group(); this.g.rotation.order = 'YXZ'; scene.add(this.g);
    this.full = new T.Group(); this.g.add(this.full); this.parts = {}; const S = shape(type, color), low = [];
    for (const k in S) {
      const isG = k[0] === 'g' && k[1] === '_', isL = k[1] === '_' && !isG, m = new T.Mesh(S[k], isG ? glassM : isL ? lightM : k === 'innen' ? vcMat : paint); if (isG) m.renderOrder = 6;
      this.full.add(m); this.parts[k] = { k, m, rest: k === 'innen' ? null : S[k].attributes.position.array.slice(), hp: HP[k], max: HP[k], off: false, glass: isG, light: isL };
      if (!isG && !isL && k !== 'innen') low.push([S[k].clone(), 0, S[k].attributes.color]);
    }
    const lg = join(low); let o = 0; for (const [g, , c] of low) { for (let i = 0; i < c.count; i++) lg.attributes.color.setXYZ(o + i, c.getX(i), c.getY(i), c.getZ(i)); o += c.count; }
    this.low = new T.Group(); this.low.add(new T.Mesh(lg, paint)); const gl = join(['g_vorn', 'g_hinten', 'g_links', 'g_rechts'].map(k => [S[k], 0])); gl.deleteAttribute('color'); const gm = new T.Mesh(gl, glassM); gm.renderOrder = 6; this.low.add(gm); this.low.add(new T.Mesh(S.innen, vcMat)); const lt = join(['l_VL', 'l_VR', 'l_HL', 'l_HR'].map(k => [S[k], S[k].attributes.color && k[2] === 'V' ? 0xfff3d2 : 0xb01217])); this.low.add(new T.Mesh(lt, lightM)); this.g.remove(this.full); this.g.add(this.low); this.isLow = true;
    this.wheels = WZ.map((z, i) => { const s = new T.Group(), m = new T.Mesh(wheelG, vcMat); s.add(m); this.g.add(s); return { x: WX[i], z, front: i < 2, g: s, m, w: 0, spin: 0, c: 0.096, cv: 0, N: 3000, hp: 1, bend: 0, flat: false, off: false, ground: true, slip: 0, side: 0, lat: 0 }; });
    const bl = new T.PlaneGeometry(2.5, 5, 4, 8); bl.rotateX(-Math.PI / 2); this.blob = new T.Mesh(bl, blobM); this.blob.renderOrder = 5; this.blob.frustumCulled = false; scene.add(this.blob); this.blobRest = bl.attributes.position.array.slice();
    this.inp = { gas: 0, brake: 0, steer: 0, hand: 0 }; this.driver = null; this.dents = []; cars.push(this); phys.add(b); this.reset();
  }
  reset() {
    const [x, z, yaw] = this.home, b = this.body; b.pos.set(x, ground.height(x, z) + 0.53, z); b.q.setFromAxisAngle(up.set(0, 1, 0), yaw); b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.sleep = false; b.still = 0;
    this.engine = 100; this.dmg = 0; this.score = 0; this.steer = 0; this.gear = 1; this.want = 1; this.shiftT = 0; this.rpm = 850; this.pristine = true; this.hood = 0; this.hoodV = 0; this.smoke = 0; this.impact = 0; this.dents.length = 0; this.stuck = 0; this.ai = this.ai || null;
    for (const w of this.wheels) { Object.assign(w, { w: 0, c: 0.096, cv: 0, hp: 1, bend: 0, flat: false, off: false, slip: 0 }); w.g.visible = true; }
    for (const k in this.parts) this.attach(this.parts[k], true);
  }
  attach(P, full) {
    if (P.deb) { this.phys.remove(P.deb); P.holder.remove(P.m); this.scene.remove(P.holder); this.full.add(P.m); P.deb = P.holder = null; P.m.position.set(0, 0, 0); }
    P.off = false; P.hp = P.max; P.m.visible = true; P.crack = false; if (P.glass) P.m.material = glassM; if (P.light) P.m.material = lightM; if (P.k === 'haube') { P.m.rotation.x = 0; P.m.position.set(0, 0, 0); this.hood = 0; }
    if (full && P.rest) { P.m.geometry.attributes.position.array.set(P.rest); P.m.geometry.attributes.position.needsUpdate = true; if (P.m.geometry.index) P.m.geometry.computeVertexNormals(); }
  }
  detach(P, v) {
    if (P.off) return; P.off = true; this.pristine = false; const g = P.m.geometry; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new T.Vector3()), s = g.boundingBox.getSize(new T.Vector3()).multiplyScalar(0.45);
    this.full.remove(P.m); P.m.rotation.set(0, 0, 0); P.holder = new T.Group(); P.holder.add(P.m); P.m.position.copy(c).negate(); this.scene.add(P.holder);
    const b = P.deb = new Body(12, Math.max(0.05, s.x), Math.max(0.04, s.y), Math.max(0.05, s.z)); b.debris = true; this.body.toWorld(c, b.pos); b.q.copy(this.body.q); b.v.copy(this.body.v).multiplyScalar(0.8); b.v.x += (Math.random() - 0.5) * 3; b.v.y += 2 + Math.random() * 2; b.v.z += (Math.random() - 0.5) * 3; b.w.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3); this.phys.add(b); hooks.detach(b.pos, v);
  }
  breakGlass(P) { if (P.off) return; P.off = true; P.m.visible = false; this.pristine = false; P.m.geometry.computeBoundingSphere(); this.body.toWorld(P.m.geometry.boundingSphere.center, t1); hooks.glass(t1, this.body.v); }
  flat(i) { const w = this.wheels[i]; if (w.flat) return; w.flat = true; this.pristine = false; this.body.wake(); hooks.tyre(w.g.getWorldPosition(t1)); }

  // Aufprall: Verformung, Teile, Technik
  hit(pw, nw, v, B, o) {
    const gnd = o === 'boden'; if (v < (gnd ? 2.2 : 1.3)) { if (gnd && this.body.v.lengthSq() > 9) hooks.scrape(pw, this); return; }
    const lp = this.body.toLocal(pw, V()), ln = this.body.dirLocal(nw, V()); if (B && B.m < 60) v *= clamp(B.m / 60, 0.08, 1); if (v < 1.1) return;
    this.impact = Math.max(this.impact, v); hooks.crash(this, pw, v, gnd); if (gnd) v *= 0.45; this.damage(lp, ln, v);
  }
  damage(lp, ln, v) {
    this.dents.push({ p: lp.clone(), n: ln.clone(), v }); if (this.dents.length > 6) { this.dents.sort((a, b) => b.v - a.v); this.dents.length = 6; }
    v *= this.armor || 1; const e = Math.max(0, v - 1.1); this.dmg = Math.min(100, this.dmg + e * (0.9 + e * 0.05)); this.score += e;
    if (lp.z < -1.1) { this.engine = Math.max(0, this.engine - Math.max(0, v - 4) * (1.4 + v * 0.07)); if (this.engine === 0) hooks.dead(this); }
    this.wheels.forEach((w, i) => { const d = Math.hypot(w.x - lp.x, w.z - lp.z); if (d < 0.85 && lp.y < 0.25) { w.hp -= e * 0.035; w.bend = clamp(w.bend + (Math.random() - 0.5) * e * 0.012, -0.12, 0.12); if (e > 8 && Math.random() < 0.3) this.flat(i); if (w.hp <= 0 && !w.off) { w.off = true; w.g.visible = false; this.lostWheel(w); } } });
    for (const k in this.parts) {
      const P = this.parts[k]; if (P.off || P.max === undefined) continue; if (!P.c) { P.m.geometry.computeBoundingBox(); P.c = P.m.geometry.boundingBox.clone(); }
      const d = P.c.distanceToPoint(lp); if (d > 0.75) continue; P.hp -= e * (1 - d / 0.75) * (P.glass ? 0.8 : 1);
      if (P.glass) { if (P.hp <= 0) this.breakGlass(P); else if (k === 'g_vorn' && P.hp < P.max - 1.2 && !P.crack) { P.crack = true; P.m.material = crackM; hooks.glass(null); } }
      else if (P.light) { if (P.hp <= 0) { P.off = true; P.m.visible = false; this.body.toWorld(lp, t1); hooks.glass(t1, this.body.v, 0.3); } }
      else if (P.hp <= 0) this.detach(P, v); else if (k === 'haube' && P.hp < P.max * 0.62) this.hood = Math.max(this.hood, 0.01);
    }
    if (this.parts.g_vorn.hp > 0 && v > 9 && lp.z < -1.5 && !this.parts.g_vorn.crack) { this.parts.g_vorn.crack = true; this.parts.g_vorn.hp -= 2; this.parts.g_vorn.m.material = crackM; hooks.glass(null); }
    this.pristine = false;
  }
  lostWheel(w) { const h = new T.Mesh(wheelG, vcMat); const b = new Body(18, 0.1, 0.3, 0.3); b.debris = true; b.pos.copy(w.g.getWorldPosition(t1)); b.q.copy(this.body.q); b.v.copy(this.body.v); b.v.y += 2; b.w.set(-this.speed() * 2, 1, 1); this.scene.add(h); this.phys.add(b); (this.lost = this.lost || []).push({ h, b, w }); hooks.detach(b.pos, 8); }
  applyDents() {
    if (!this.dents.length) return; const list = this.dents.splice(0, 3);
    for (const k in this.parts) {
      const P = this.parts[k]; if (!P.rest || P.off) continue; const at = P.m.geometry.attributes.position, a = at.array, r = P.rest; let ch = false;
      for (const d of list) {
        const R = clamp(0.38 + d.v * 0.045, 0.4, 1.25), dep = clamp(d.v * 0.021, 0.02, 0.42);
        for (let i = 0; i < a.length; i += 3) {
          const dx = r[i] - d.p.x, dy = (r[i + 1] - d.p.y) * 0.75, dz = r[i + 2] - d.p.z, q = dx * dx + dy * dy + dz * dz; if (q > R * R) continue;
          const g = 1 - Math.sqrt(q) / R, h = hash(r[i], r[i + 1], r[i + 2]), s = dep * g * Math.sqrt(g) * (0.55 + h * 0.9), cr = dep * g * 0.35;
          a[i] += d.n.x * s + (hash(r[i + 1], r[i + 2], r[i]) - 0.5) * cr; a[i + 1] += d.n.y * s + (h - 0.45) * cr; a[i + 2] += d.n.z * s + (hash(r[i + 2], r[i], r[i + 1]) - 0.5) * cr * 0.6;
          const ex = a[i] - r[i], ey = a[i + 1] - r[i + 1], ez = a[i + 2] - r[i + 2], L = Math.hypot(ex, ey, ez), M = Math.abs(r[i + 2]) > 1.2 ? 0.62 : 0.3; if (L > M) { const u = M / L; a[i] = r[i] + ex * u; a[i + 1] = r[i + 1] + ey * u; a[i + 2] = r[i + 2] + ez * u; } ch = true;
        }
      }
      if (ch) { at.needsUpdate = true; P.m.geometry.computeVertexNormals(); }
    }
  }
  repair(k = 0.16) {
    if (this.pristine && this.dmg <= 0) return false; this.dmg = Math.max(0, this.dmg - k * 60); this.engine = Math.min(100, this.engine + k * 90);
    const done = this.dmg <= 0; for (const w of this.wheels) { w.hp = Math.min(1, w.hp + k); w.bend *= 1 - k * 2; if (done || this.dmg < 30) { w.flat = false; if (w.off) { w.off = false; w.hp = 1; w.g.visible = true; if (this.lost) { const i = this.lost.findIndex(l => l.w === w); if (i >= 0) { const l = this.lost.splice(i, 1)[0]; this.scene.remove(l.h); this.phys.remove(l.b); } } } } }
    for (const n in this.parts) {
      const P = this.parts[n]; if (!P.rest) continue; if (done) { this.attach(P, true); continue; } if (P.off && this.dmg < 45 && Math.random() < 0.35) this.attach(P, false); if (P.hp !== undefined) P.hp = Math.min(P.max, P.hp + P.max * k);
      if (P.off) continue; const a = P.m.geometry.attributes.position.array, r = P.rest; for (let i = 0; i < a.length; i++) a[i] += (r[i] - a[i]) * k * 1.6; P.m.geometry.attributes.position.needsUpdate = true; if (P.m.geometry.index) P.m.geometry.computeVertexNormals();
    }
    if (done) { this.pristine = true; this.hood = 0; this.engine = 100; } this.body.wake(); return true;
  }
  speed() { fw.set(0, 0, -1).applyQuaternion(this.body.q); return this.body.v.dot(fw); }
  upY() { return t2.set(0, 1, 0).applyQuaternion(this.body.q).y; }
  flip() { const b = this.body; fw.set(0, 0, -1).applyQuaternion(b.q); const y = Math.atan2(-fw.x, -fw.z); b.pos.y = ground.height(b.pos.x, b.pos.z) + 0.9; b.q.setFromAxisAngle(up.set(0, 1, 0), y); b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.wake(); }

  forces(dt) {
    const b = this.body, I = this.inp; up.set(0, 1, 0).applyQuaternion(b.q); fw.set(0, 0, -1).applyQuaternion(b.q); const v = b.v.dot(fw), av = Math.abs(v), run = this.driver && this.engine > 0;
    // Gas/Bremse nach Fahrtrichtung
    let gas = 0, brake = I.brake; if (I.gas > 0) { if (v < -0.8) brake = 1; else gas = I.gas; } else if (I.gas < 0) { if (v > 0.9) brake = Math.max(brake, 0.9); else gas = v < -11 ? 0 : -I.gas; }
    const rev = I.gas < 0 && v < 0.9; if (rev && this.gear > 0) { this.gear = this.want = -1; if (this.driver === 'spieler') hooks.shift(this); } else if (!rev && I.gas > 0 && this.gear < 0 && v > -0.8) { this.gear = this.want = 1; if (this.driver === 'spieler') hooks.shift(this); }
    if (!run) gas = 0; if (!this.driver) brake = Math.max(brake, 0.35);
    if (this.driver && !I.gas && av < 0.35) brake = 1;
    // Lenkung: Einschlag nach Tempo begrenzt
    const lim = Math.min(0.6, Math.atan(2.55 * 10.5 / Math.max(v * v, 4)) + 0.075); const tgt = I.steer * lim, rate = (I.steer ? 1.5 : 2.4) * dt; this.steer += clamp(tgt - this.steer, -rate, rate);
    // Getriebe
    let ws = 0, wn = 0; for (const w of this.wheels) if (!w.off) { ws += w.w * (w.front ? 0.4 : 0.6); wn += w.front ? 0.4 : 0.6; } ws /= wn || 1;
    if (this.shiftT > 0) { this.shiftT -= dt; if (this.shiftT <= 0.13) this.gear = this.want; }
    const ratio = (this.gear < 0 ? REV : GEARS[this.gear - 1]) * FINAL, wr = Math.abs(ws * ratio) * 9.549;
    const launch = gas ? Math.min(2600, 1000 + av * 400 + gas * 1300) : 850; const rT = run ? Math.max(wr, launch) : 0; this.rpm += (Math.min(rT, 6900) - this.rpm) * Math.min(1, dt * (this.shiftT > 0 ? 9 : 16));
    if (this.gear > 0 && this.shiftT <= 0 && run) {
      const u = gas ? 6150 : 3000; let g = this.gear; const rs = Math.max(0, v) / WR * FINAL * 9.549;
      if (rs * GEARS[g - 1] > u && g < 6) g++; else if (g > 1 && rs * GEARS[g - 2] < (gas ? 4700 : 1900)) g--;
      if (g !== this.gear) { this.want = g; this.shiftT = 0.3; hooks.shift(this); }
    }
    let Te = 0; if (run) { Te = gas ? torque(this.rpm) * gas * lerp(0.35, 1, this.engine / 100) : -28 * clamp((wr - 900) / 3000, 0, 1); if (this.rpm > 6750 && gas) Te = 0; if (this.engine < 30 && Math.random() < 0.12) Te *= 0.1; if (this.shiftT > 0) Te = 0; }
    this.load = gas * (this.shiftT > 0 ? 0 : 1);
    const drive = Te * ratio * 0.88; rt.crossVectors(fw, up);
    // Luftwiderstand
    const sp = b.v.length(); b.v.addScaledVector(b.v, -0.43 * sp * dt * b.im); 
    let slipMax = 0, any = 0; const cs = [];
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]; if (w.off) { w.ground = false; w.N = 0; continue; } const r = w.flat ? WR - 0.075 : WR;
      b.toWorld(t1.set(w.x, 0, w.z), hub); const h = ground.height(hub.x, hub.z, hub.y - 0.25), s = (hub.y - h) / Math.max(up.y, 0.25); let c = up.y > 0.25 ? r - DROOP - s : -1;
      const old = w.c; if (c <= 0) { w.c = Math.max(0, old - dt * 2.2); w.cv = 0; w.ground = false; w.N = 0; w.slip *= 0.9; w.p = null; continue; }
      c = Math.min(c, 0.42); w.cv = clamp((c - old) / dt, -4, 4); w.c = c; if (!w.ground && w.cv > 1.6) hooks.thump(this, w.cv); w.ground = true; any++; w.h = h; w.s = s;
    }
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]; const o = this.wheels[i ^ 1], drv = drive * (w.front ? 0.4 : 0.6) / 2; let brk = brake * (w.front ? 2100 : 1250) + (I.hand && !w.front ? 2600 : 0) + (w.bend ? 60 : 0) + 12;
      const Iw = 1.3 + 0.05 * ratio * ratio * 0.25;
      if (!w.ground) { w.w += drv / Iw * dt; const bb = brk / Iw * dt; w.w -= clamp(w.w, -bb, bb); w.spin += w.w * dt; continue; }
      // Feder + Stoßdämpfer (Druckstufe weich, Zugstufe hart) + Anschlagpuffer + Stabilisator
      const kS = w.front ? 32500 : 31000, dS = w.cv > 0 ? 2300 : 3900; let N = kS * w.c + dS * w.cv + (w.c > TRAVEL ? (w.c - TRAVEL) * 150000 : 0) + (o.off ? 0 : (w.c - (o.ground ? o.c : 0)) * (w.front ? 15000 : 11000)); N = clamp(N, 0, 42000); w.N = N;
      if (w.c > TRAVEL && w.cv > 1.4) hooks.thump(this, w.cv);
      p.copy(up).multiplyScalar(-w.s); b.toWorld(t1.set(w.x, 0, w.z), hub); p.add(hub); ground.normal(p.x, p.z, n, hub.y - 0.25); b.impulse(J.copy(n).multiplyScalar(N * dt), p);
      // Reifen: kombinierter Schlupf mit Sättigung
      const st = (w.front ? this.steer : 0) + w.bend, c = Math.cos(st), s = Math.sin(st); dirv.copy(fw).multiplyScalar(c).addScaledVector(rt, -s); dirv.addScaledVector(n, -dirv.dot(n)).normalize(); t2.crossVectors(dirv, n);
      b.velAt(p, vel); const vx = vel.dot(dirv), vy = vel.dot(t2), r = WR, sf = surface(p.x, p.z); const mu = GRIP[sf] * (w.flat ? 0.6 : 1) * (1 - clamp((N - 3000) * 0.000022, -0.05, 0.22)); w.sf = sf;
      const ref = Math.max(Math.abs(vx), 2.5), pk = sf === 1 ? 0.11 : 0.17, sx = (w.w * r - vx) / ref / pk, sy = -vy / Math.max(Math.abs(vx), 2.5) / (pk * 1.25), S = Math.hypot(sx, sy) + 1e-6, D = mu * N, F = D * Math.sin(1.5 * Math.atan(1.73 * S));
      // Längs implizit lösen, damit das Rad nicht schwingt
      const K = F / S / (ref * pk); let w1 = (w.w + dt * (drv + K * r * vx) / Iw) / (1 + dt * K * r * r / Iw); const bd = brk * dt / Iw / (1 + dt * K * r * r / Iw); w1 = Math.abs(w1) <= bd ? 0 : w1 - Math.sign(w1) * bd;
      // ABS: Rad nicht ganz blockieren lassen
      if (brake && !I.hand && Math.abs(vx) > 3 && w1 * r / vx < 0.8) w1 = vx * 0.8 / r;
      let Fx = clamp(K * (w1 * r - vx), -D, D), Fy = F * sy / S; const q = Math.hypot(Fx, Fy); if (q > D) { Fx *= D / q; Fy *= D / q; }
      const ml = 310 / dt * 0.55; Fx = clamp(Fx, -Math.abs(w1 * r - vx) * ml, Math.abs(w1 * r - vx) * ml); Fy = clamp(Fy, -Math.abs(vy) * ml, Math.abs(vy) * ml);
      Fx -= clamp(vx * 60, -1, 1) * N * (sf === 0 ? 0.05 : sf === 1 ? 0.012 : 0.025) * (w.flat ? 5 : 1);
      b.impulse(J.copy(dirv).multiplyScalar(Fx * dt).addScaledVector(t2, Fy * dt), p);
      w.w = w1; w.spin += w1 * dt; w.slip = Math.max(0, S - 0.95) * clamp(sp / 5 + Math.abs(w1 * r - vx) / 6, 0, 1); slipMax = Math.max(slipMax, w.slip * (sf === 1 ? 1 : 0.3)); w.px = p.x; w.py = p.y; w.pz = p.z;
    }
    this.slip = slipMax; this.onGround = any;
    // Dämpft Dauerschleudern (ESP light)
    if (any > 2 && !I.hand && av > 6) { const want = v * Math.tan(this.steer) / 2.55, wy = b.w.dot(up), d = (wy - clamp(want, -9 / av, 9 / av)); b.w.addScaledVector(up, -d * Math.min(1, 1.5 * dt)); }
  }

  frame(dt, cam) {
    const b = this.body, g = this.g; const awake = !b.sleep; if (awake || !this.synced) { g.position.copy(b.pos); g.quaternion.copy(b.q); } const d2 = g.position.distanceToSquared(cam); g.visible = d2 < 60000; this.blob.visible = d2 < 14000;
    this.applyDents(); const lo = this.pristine; if (lo !== this.isLow) { this.isLow = lo; this.g.remove(lo ? this.full : this.low); this.g.add(lo ? this.low : this.full); } const vis = d2 < (view.fog - 60) ** 2; if (vis !== !!this.g.parent) { if (vis) this.scene.add(this.g); else this.scene.remove(this.g); } if (!vis) { this.blob.visible = false; return; }
    if (awake || !this.synced) {
      this.wheels.forEach(w => { const y = DROOP + Math.min(w.c, 0.24); w.g.position.set(w.x, y - (w.flat ? 0.03 : 0), w.z); w.g.rotation.set(0, (w.front ? this.steer : 0) + w.bend, w.bend * 2.5, 'YXZ'); w.m.rotation.x = -w.spin; w.m.scale.y = 1; });
      // Kontaktschatten folgt dem Boden
      if (this.blob.visible) { fw.set(0, 0, -1).applyQuaternion(b.q); const yaw = Math.atan2(-fw.x, -fw.z), c = Math.cos(yaw), s = Math.sin(yaw), a = this.blob.geometry.attributes.position, R = this.blobRest, lift = Math.max(0, b.pos.y - ground.height(b.pos.x, b.pos.z, b.pos.y) - 0.55), k = 1 + lift * 0.25; for (let i = 0; i < a.count; i++) { const x = R[i * 3] * k + 0.12, z = R[i * 3 + 2] * k - 0.08, X = b.pos.x + x * c + z * s, Z = b.pos.z - x * s + z * c; a.setXYZ(i, X, ground.height(X, Z, b.pos.y) + 0.06, Z); } a.needsUpdate = true; }
      this.synced = !awake;
    }
    // Lose Motorhaube klappert und klappt im Fahrtwind hoch
    const H = this.parts.haube; if (this.hood > 0 && !H.off) { const wind = clamp(this.speed() / 26, 0, 1.2); this.hoodV += ((0.1 + wind * 0.9 - this.hood) * 30 - this.hoodV * 4 + b.w.x * 4) * dt; this.hood = clamp(this.hood + this.hoodV * dt, 0.02, 1.2); const a = this.hood; H.m.rotation.x = a; const y0 = 0.38, z0 = -0.7; H.m.position.set(0, y0 - (y0 * Math.cos(a) - z0 * Math.sin(a)), z0 - (y0 * Math.sin(a) + z0 * Math.cos(a))); if (this.hood > 1.1) this.detach(H, 5); }
    for (const k in this.parts) { const P = this.parts[k]; if (P.holder && !P.deb.sleep) { P.holder.position.copy(P.deb.pos); P.holder.quaternion.copy(P.deb.q); } }
    if (this.lost) for (const l of this.lost) { l.h.position.copy(l.b.pos); l.h.quaternion.copy(l.b.q); }
  }
  think(dt, others) {
    // Verkehr: Ringstraße, rechts fahren, bremsen wenn etwas im Weg ist
    const A = this.ai, b = this.body, N = ring.length; if (!A || this.driver === 'spieler') return; if (this.engine <= 0 || this.dmg > 70 || A.stop) { this.inp.gas = 0; this.inp.brake = 1; this.inp.steer = 0; if (b.v.lengthSq() < 0.2) this.driver = null; return; }
    // Weit weg: ohne Physik auf der Straße weiterschieben
    const cam = A.cam; if (cam) { const D = (b.pos.x - cam.x) ** 2 + (b.pos.z - cam.z) ** 2; if (A.fern ? D > 19000 : D > 25000 && this.pristine) { A.fern = true; b.sleep = true; A.f = (A.f === undefined ? A.i : A.f) + dt * 13 / 4 * A.dir; const i0 = ((Math.floor(A.f) % N) + N) % N, u = A.f - Math.floor(A.f), a = ring[i0], z = ring[(i0 + 1) % N], x = a.x + (z.x - a.x) * u, y = a.z + (z.z - a.z) * u, L = Math.hypot(z.x - a.x, z.z - a.z), dx = (z.x - a.x) / L * A.dir, dz = (z.z - a.z) / L * A.dir; b.pos.set(x - dz * 2.1, 0, y + dx * 2.1); b.pos.y = ground.height(b.pos.x, b.pos.z) + 0.53; b.q.setFromAxisAngle(up.set(0, 1, 0), Math.atan2(-dx, -dz)); A.i = i0; this.synced = false; return; } if (A.fern) { A.fern = false; A.f = undefined; b.wake(); b.v.set(0, 0, -13).applyQuaternion(b.q); b.w.set(0, 0, 0); this.gear = this.want = 2; for (const w of this.wheels) { w.w = 13 / WR; w.c = 0.096; } } }
    let bd = 1e9; for (let k = -3; k < 9; k++) { const i = (A.i + k * A.dir + N * 2) % N, q = ring[i], d = (q.x - b.pos.x) ** 2 + (q.z - b.pos.z) ** 2; if (d < bd) { bd = d; A.n = i; } } A.i = A.n;
    const v = this.speed(), la = 3 + Math.floor(Math.max(0, v) / 7), q = ring[(A.i + la * A.dir + N) % N], q2 = ring[(A.i + (la + 1) * A.dir + N) % N], l = Math.hypot(q2.x - q.x, q2.z - q.z), rx = -(q2.z - q.z) / l, rz = (q2.x - q.x) / l;
    b.toLocal(t1.set(q.x + rx * (A.v ? 0.6 : 2.1), b.pos.y, q.z + rz * (A.v ? 0.6 : 2.1)), t2); const ang = Math.atan2(-t2.x, -t2.z); this.inp.steer = clamp(ang * 2.4, -1, 1);
    let lim = (A.v || 13.5) - Math.min(5, Math.abs(ang) * 12); if (!A.v) for (const o of others) { if (o === b) continue; b.toLocal(o.pos, t2); if (t2.z < 0 && t2.z > -(6 + v * 1.4) && Math.abs(t2.x) < 1.9) lim = Math.min(lim, Math.max(0, (-t2.z - 6.5) * 0.7)); }
    this.inp.gas = v < lim - 0.5 ? (A.v ? 1 : 0.55) : 0; this.inp.brake = v > lim + 1 ? clamp((v - lim) * 0.25, 0, 1) : 0; if (Math.abs(v) < 0.4 && lim > 3) { if ((this.stuck += dt) > 7) A.stop = true; } else this.stuck = 0;
  }
}
