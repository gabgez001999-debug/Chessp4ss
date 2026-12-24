import * as T from 'three';
// Geometrie-Sammler: viele Teile -> ein Mesh (wenige Draw Calls)
const col = new T.Color(), m4 = new T.Matrix4(), eul = new T.Euler(), qu = new T.Quaternion(), v = new T.Vector3(), one = new T.Vector3(1, 1, 1), P = new T.Vector3(), nm = new T.Matrix3();
export const mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), one);
export class MB {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  add(g, m, color) {
    const i = g.index, q = g.attributes.position, nn = g.attributes.normal, uv = g.attributes.uv, N = i ? i.count : q.count;
    const vc = color === null && g.attributes.color; col.set(color || 0); m = m || m4.identity(); nm.getNormalMatrix(m);
    for (let k = 0; k < N; k++) {
      const j = i ? i.getX(k) : k;
      v.fromBufferAttribute(q, j).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nn, j).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      if (vc) this.c.push(vc.getX(j), vc.getY(j), vc.getZ(j)); else this.c.push(col.r, col.g, col.b);
      this.u.push(uv ? uv.getX(j) : 0, uv ? uv.getY(j) : 0);
    }
    return this;
  }
  box(x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) { return this.add(BOX, m4.compose(P.set(x, y, z), qu.setFromEuler(eul.set(rx, ry, rz)), v.set(sx, sy, sz).clone()), color); }
  cyl(x, y, z, r1, r2, h, color, seg = 10, rx = 0, ry = 0, rz = 0) { return this.add(new T.CylinderGeometry(r1, r2, h, seg), mat(x, y, z, rx, ry, rz), color); }
  ball(x, y, z, r, color, sy = 1, d = 1) { return this.add(new T.IcosahedronGeometry(r, d), m4.compose(P.set(x, y, z), qu.identity(), new T.Vector3(1, sy, 1)), color); }
  quad(a, b, c, d, color, uv) {
    col.set(color);
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), l = Math.hypot(nx, ny, nz) || 1;
    uv = uv || [0, 0, 1, 0, 1, 1, 0, 1]; const Q = [a, b, c, d];
    for (const k of [0, 1, 2, 0, 2, 3]) { this.p.push(...Q[k]); this.n.push(nx / l, ny / l, nz / l); this.c.push(col.r, col.g, col.b); this.u.push(uv[k * 2], uv[k * 2 + 1]); }
    return this;
  }
  tri(a, b, c, color) { return this.quad(a, b, c, c, color); }
  build(uv = false) {
    const g = new T.BufferGeometry(), f = (a, k) => new T.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); if (uv) g.setAttribute('uv', f(this.u, 2));
    return g;
  }
}
const BOX = new T.BoxGeometry(1, 1, 1);
export const vcMat = new T.MeshLambertMaterial({ vertexColors: true });
// Licht fest in die Eckfarben rechnen: sieht aus wie vorher, kostet die Grafikeinheit fast nichts
export const bakedMat = new T.MeshBasicMaterial({ vertexColors: true });
const SUNV = new T.Vector3(-0.62, 0.55, 0.45).normalize(), HS = new T.Color(0xdfe9ff), HG = new T.Color(0x9c8460), SC = new T.Color(0xffdcae);
export function bake(g) {
  const n = g.attributes.normal, N = n.count; let c = g.attributes.color; if (!c) { c = new T.BufferAttribute(new Float32Array(N * 3).fill(1), 3); g.setAttribute('color', c); }
  for (let i = 0; i < N; i++) { const x = n.getX(i), y = n.getY(i), z = n.getZ(i), k = 0.5 * y + 0.5, d = Math.max(0, x * SUNV.x + y * SUNV.y + z * SUNV.z) * 2.7, f = q => ((HG[q] + (HS[q] - HG[q]) * k) * 1.75 + SC[q] * d) / Math.PI; c.setXYZ(i, c.getX(i) * f('r'), c.getY(i) * f('g'), c.getZ(i) * f('b')); }
  g.deleteAttribute('normal'); return g;
}
export function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; return t;
}
let seed = 7;
export const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;
