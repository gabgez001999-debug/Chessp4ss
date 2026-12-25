// Mesh kit for everything built from code: one vertex layout, one material, so a whole block is a single draw call.
import * as THREE from '../../vendor/three.js';

export const LAY = Object.fromEntries('asphalt,sidewalk,concrete,sand,grass,rock,planks,pavers,roof,plaster,corrugated,rooftiles,metal,scrub,brick,fabric,f_curtain,f_ribbon,f_stone,f_brick,f_deco,f_balcony,f_hotel,f_ware,f_fins,f_villa,f_shopA,f_shopB,f_lobby,f_panel,f_blank,container,sign0,sign1,sign2,sign3,ad0,ad1,ad2,misc'.split(',').map((k, i) => [k, i]));
//                 w, h metres per tile, rooms across, rooms up
export const TILE = [[5, 5], [3, 3], [4, 4], [4, 4], [3, 3], [9, 9], [3, 3], [2.4, 2.4], [5, 5], [4, 4], [2.4, 2.4], [2.4, 2.4], [2, 2], [12, 12], [2, 1.95], [1.2, 1.2], [6, 7.2, 2, 2], [7.2, 7, 2, 2], [7.2, 7.6, 3, 2], [6, 6.4, 3, 2], [6.4, 6.6, 2, 2], [7.2, 6.4, 2, 2], [8, 6.4, 2, 2], [9.6, 6, 2, 1], [6, 8, 2, 2], [8, 6.4, 2, 2], [8, 4.2, 1, 1], [8, 4.2, 1, 1], [9, 6, 1, 1], [6.4, 5.8, 2, 2], [8, 8], [2.4, 2.4], [6, 6], [6, 6], [6, 6], [6, 6], [8, 8], [8, 8], [8, 8], [1, 1]].map(a => [a[0], a[1], a[2] || 1, a[3] || 1]);
export const FLAG = { NONE: 0, METAL: 1, NIGHT: 2, GLOW: 3, ROAD: 4, LEAF: 5, SHOP: 6, SHINY: 7, BLINK: 8 };

const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), M3 = new THREE.Matrix3(), C = new THREE.Color();
const q8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));
export class Kit {
  constructor(cap = 2048) { this.n = 0; this.ni = 0; this.P = new Float32Array(cap * 3); this.N = new Int8Array(cap * 4); this.T = new Float32Array(cap * 2); this.C = new Uint8Array(cap * 4); this.I = new Uint8Array(cap * 4); this.X = new Uint32Array(cap * 2); this.cap = cap; this.m = null; this.stack = []; this.c = [255, 255, 255, 255]; this.i = [LAY.metal, 0, 0, 255]; this.uvs = 1; }
  grow() { const g = (k, s) => { const a = new this[k].constructor(this.cap * 2 * s); a.set(this[k]); this[k] = a; }; g('P', 3); g('N', 4); g('T', 2); g('C', 4); g('I', 4); this.cap *= 2; }
  /** take over everything another kit has drawn */
  join(k) { while (this.n + k.n > this.cap) this.grow(); const o = this.n, m = this.ni; this.P.set(k.P.subarray(0, k.n * 3), o * 3); this.N.set(k.N.subarray(0, k.n * 4), o * 4); this.T.set(k.T.subarray(0, k.n * 2), o * 2); this.C.set(k.C.subarray(0, k.n * 4), o * 4); this.I.set(k.I.subarray(0, k.n * 4), o * 4); if (m + k.ni > this.X.length) { const x = new Uint32Array((m + k.ni) * 2); x.set(this.X); this.X = x; } for (let i = 0; i < k.ni; i++) this.X[m + i] = k.X[i] + o; this.n += k.n; this.ni += k.ni; return this; }
  positions() { return this.P.slice(0, this.n * 3); }
  indices() { return this.X.slice(0, this.ni); }
  /** paint for the following faces: tile layer, tint, flag, seed */
  mat(layer, color = 0xffffff, flag = 0, seed = 0) { C.set(color); const s = Math.sqrt; this.c = [q8(s(C.r)), q8(s(C.g)), q8(s(C.b)), 255]; this.i = [layer, seed, flag, 255]; return this; }
  push(m) { this.stack.push(this.m); this.m = this.m ? this.m.clone().multiply(m) : m.clone(); return this; }
  at(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { return this.push(new THREE.Matrix4().compose(v0.set(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), v1.set(s, s, s))); }
  pop() { this.m = this.stack.pop(); return this; }
  v(x, y, z, nx, ny, nz, u, v, ao = 1) {
    if (this.n >= this.cap) this.grow(); const i = this.n++; if (this.m) { v0.set(x, y, z).applyMatrix4(this.m); x = v0.x; y = v0.y; z = v0.z; const e = this.m.elements; v1.set(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz).normalize(); nx = v1.x; ny = v1.y; nz = v1.z; }
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.N[i * 4] = nx * 127; this.N[i * 4 + 1] = ny * 127; this.N[i * 4 + 2] = nz * 127; this.T[i * 2] = u; this.T[i * 2 + 1] = v; this.C.set(this.c, i * 4); if (ao < 1) this.C[i * 4 + 3] = this.c[3] * ao; this.I.set(this.i, i * 4); return i;
  }
  tri(a, b, c) { if (this.ni + 3 > this.X.length) { const x = new Uint32Array(this.X.length * 2); x.set(this.X); this.X = x; } this.X[this.ni++] = a; this.X[this.ni++] = b; this.X[this.ni++] = c; }
  /** four corners counter-clockwise seen from outside; uv in metres unless given */
  quad(a, b, c, d, uv, ao) {
    v0.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); v1.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); const w = v0.length(), h = v1.length(); v2.crossVectors(v0, v1); if (v2.lengthSq() < 1e-12) { v1.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); v2.crossVectors(v0, v1); } v2.normalize(); const { x, y, z } = v2; uv ??= [0, 0, w, h]; const A = ao || [1, 1, 1, 1];
    const i = this.v(a[0], a[1], a[2], x, y, z, uv[0], uv[1], A[0]); this.v(b[0], b[1], b[2], x, y, z, uv[2], uv[1], A[1]); this.v(c[0], c[1], c[2], x, y, z, uv[2], uv[3], A[2]); this.v(d[0], d[1], d[2], x, y, z, uv[0], uv[3], A[3]); this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3); return this;
  }
  /** box with base centre at x,y,z; faces: string of f b l r t d */
  box(x, y, z, w, h, l, faces = 'fblrt', ao = 1) {
    const X = w / 2, Z = l / 2, a = x - X, b = x + X, c = z - Z, d = z + Z, t = y + h, q = ao < 1 ? [ao, ao, 1, 1] : undefined;
    if (faces.includes('f')) this.quad([a, y, d], [b, y, d], [b, t, d], [a, t, d], undefined, q); if (faces.includes('b')) this.quad([b, y, c], [a, y, c], [a, t, c], [b, t, c], undefined, q);
    if (faces.includes('r')) this.quad([b, y, d], [b, y, c], [b, t, c], [b, t, d], undefined, q); if (faces.includes('l')) this.quad([a, y, c], [a, y, d], [a, t, d], [a, t, c], undefined, q);
    if (faces.includes('t')) this.quad([a, t, d], [b, t, d], [b, t, c], [a, t, c]); if (faces.includes('d')) this.quad([a, y, c], [b, y, c], [b, y, d], [a, y, d]); return this;
  }
  /** surface of revolution around y: pts = [[r, y], ...] from bottom to top (outside = right hand side) */
  lathe(pts, seg = 12, a0 = 0, a1 = Math.PI * 2) {
    const L = pts.length, s0 = this.n; let len = [0]; for (let j = 1; j < L; j++) len.push(len[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1])); const rm = Math.max(...pts.map(p => p[0]));
    for (let j = 0; j < L; j++) { const p = pts[j], a = pts[Math.max(0, j - 1)], b = pts[Math.min(L - 1, j + 1)]; let nr = b[1] - a[1], ny = a[0] - b[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; for (let i = 0; i <= seg; i++) { const t = a0 + (a1 - a0) * i / seg, s = Math.sin(t), c = Math.cos(t); this.v(p[0] * s, p[1], p[0] * c, nr * s, ny, nr * c, rm * t, len[j]); } }
    for (let j = 0; j < L - 1; j++) for (let i = 0; i < seg; i++) { const a = s0 + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; if (pts[j][0] > 1e-5) this.tri(a, b, d); if (pts[j + 1][0] > 1e-5) this.tri(a, d, c); } return this;
  }
  cyl(r0, r1, h, seg = 10, caps = 't') { this.lathe([[r0, 0], [r1, h]], seg); if (caps.includes('t')) this.disc(r1, h, seg, 1); if (caps.includes('d')) this.disc(r0, 0, seg, -1); return this; }
  disc(r, y, seg, s = 1) { const c = this.v(0, y, 0, 0, s, 0, 0, 0); for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2; this.v(r * Math.sin(t), y, r * Math.cos(t), 0, s, 0, r * Math.sin(t), r * Math.cos(t)); if (i) s > 0 ? this.tri(c, c + i, c + i + 1) : this.tri(c, c + i + 1, c + i); } return this; }
  ball(r, seg = 10, sy = 1) { const p = []; for (let j = 0; j <= seg >> 1; j++) { const a = -Math.PI / 2 + Math.PI * j / (seg >> 1); p.push([Math.cos(a) * r, Math.sin(a) * r * sy]); } p[0][0] = p[p.length - 1][0] = 1e-6; return this.lathe(p, seg); }
  /** round bar along points */
  tube(pts, r, seg = 6, close = false, r1 = r) {
    const L = pts.length, s0 = this.n, t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); let len = 0; const last = new THREE.Vector3(); let have = false;
    for (let j = 0; j < L; j++) { const a = pts[close ? (j - 1 + L) % L : Math.max(0, j - 1)], b = pts[close ? (j + 1) % L : Math.min(L - 1, j + 1)], p = pts[j], R = r + (r1 - r) * j / (L - 1); t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); if (!have) { up.set(0, 1, 0); if (Math.abs(t.y) > .95) up.set(1, 0, 0); u.crossVectors(up, t).normalize(); have = true; } else u.addScaledVector(t, -u.dot(t)).normalize(); w.crossVectors(t, u); if (j) len += last.distanceTo(v2.set(...p)); last.set(...p);
      for (let i = 0; i <= seg; i++) { const q = i / seg * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s; this.v(p[0] + nx * R, p[1] + ny * R, p[2] + nz * R, nx, ny, nz, q * R, len); } }
    const E = close ? L : L - 1; for (let j = 0; j < E; j++) for (let i = 0; i < seg; i++) { const a = s0 + j * (seg + 1) + i, c = s0 + ((j + 1) % L) * (seg + 1) + i; this.tri(a, a + 1, c + 1); this.tri(a, c + 1, c); } return this;
  }
  bar(a, b, r, seg = 6) { return this.tube([a, b], r, seg); }
  geometry(center = false) {
    const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.T.slice(0, n * 2), 2)); g.setAttribute('tint', new THREE.BufferAttribute(this.C.slice(0, n * 4), 4, true)); g.setAttribute('info', new THREE.BufferAttribute(this.I.slice(0, n * 4), 4));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(this.X.subarray(0, this.ni)) : this.X.slice(0, this.ni), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
