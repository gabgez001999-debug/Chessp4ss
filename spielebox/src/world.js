import * as T from 'three';
import { MB, mat, vcMat, bakedMat, bake, canvasTex, rnd, clamp, sm, lerp } from './mesh.js';
import { Statics, Body } from './physics.js';

export const SIZE = 800, STEP = 4, N = SIZE / STEP, HALF = SIZE / 2;
const H = new Float32Array((N + 1) * (N + 1));
const SURF = new Uint8Array(400 * 400); // 2-m-Raster: 0 Wiese, 1 Asphalt, 2 Schotter, 3 Pflaster
export const GRIP = [0.62, 1.05, 0.68, 0.86];
export const HAZE = 0xf0cfa4;
export const roads = []; export let ring = [];
export const statics = new Statics();
const feats = new Map();

const hills = (x, z) => 9 * Math.sin(x * 0.013 + 1) * Math.cos(z * 0.0115) + 5 * Math.sin(x * 0.027 + z * 0.02) + 2 * Math.sin(z * 0.05 - x * 0.03) + 5;
const h0 = (x, z) => { const r = Math.hypot(x, z); return hills(x, z) * sm(125, 215, r) + 45 * sm(335, 400, Math.max(Math.abs(x), Math.abs(z))); };

function road(pts, w, type, closed) {
  const P = pts.map(([x, z]) => ({ x, z, y: h0(x, z) })), n = P.length;
  for (let k = 0; k < 14; k++) { const y = P.map(p => p.y); for (let i = 0; i < n; i++) if (closed || (i && i < n - 1)) P[i].y = (y[(i + n - 1) % n] + 2 * y[i] + y[(i + 1) % n]) / 4; }
  roads.push({ P, w, type, closed }); return P;
}
function line(x0, z0, x1, z1) { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4), o = []; for (let i = 0; i <= n; i++) o.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n)]); return o; }

function layout() {
  const c = [], R = [270, 255, 285, 300, 262, 240, 268, 305, 280, 250, 230, 262, 300, 290, 250, 262];
  R.forEach((r, i) => { const a = i / 16 * Math.PI * 2; c.push(new T.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); });
  const cv = new T.CatmullRomCurve3(c, true), len = cv.getLength();
  ring = road(cv.getSpacedPoints(Math.round(len / 4)).slice(0, -1).map(p => [p.x, p.z]), 9, 1, true);
  const at = i => c[i];
  // Verbindungen enden auf Höhe der Ringstraße
  [[90, 0, 0, 1], [0, 90, 4, 2], [-90, 0, 8, 3], [0, -90, 12, 1]].forEach(([x, z, i, t]) => {
    const e = at(i), P = road(line(x, z, e.x, e.z), 8, t);
    let y = 1e9, b = 1e9; for (const p of ring) { const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < b) { b = d; y = p.y; } }
    const dy = y - P[P.length - 1].y; P.forEach((p, k) => p.y += dy * sm(0.35, 0.93, k / (P.length - 1)));
  });
  for (const s of [-90, 0, 90]) { road(line(s, -94.5, s, 94.5), 9, 1).flat = 1; road(line(-94.5, s, 94.5, s), 9, 1).flat = 1; }
}
export const HOF = { x: -185, z: -24, r: 25, y: 0 }, lerpH = (x, z) => base(x, z);
function heights() {
  const best = new Float32Array(H.length).fill(1e9), ry = new Float32Array(H.length);
  for (const { P, w } of roads) for (const p of P) {
    const i0 = Math.round((p.x + HALF) / STEP), j0 = Math.round((p.z + HALF) / STEP);
    for (let j = Math.max(0, j0 - 7); j <= Math.min(N, j0 + 7); j++) for (let i = Math.max(0, i0 - 7); i <= Math.min(N, i0 + 7); i++) {
      const d = Math.hypot(i * STEP - HALF - p.x, j * STEP - HALF - p.z), k = j * (N + 1) + i;
      if (d < best[k]) { best[k] = d; ry[k] = p.y; }
    }
  }
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const k = j * (N + 1) + i; H[k] = lerp(ry[k], h0(i * STEP - HALF, j * STEP - HALF), sm(9, 27, best[k])); }
  // Kralls Hof: ebener Schotterplatz an der Weststraße
  const py = HOF.y = lerpH(HOF.x, -2);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const k = j * (N + 1) + i, d = Math.hypot(i * STEP - HALF - HOF.x, j * STEP - HALF - HOF.z); if (d < HOF.r + 18) H[k] = lerp(py, H[k], sm(HOF.r, HOF.r + 18, d)); }
  for (let j = 0; j < 400; j++) for (let i = 0; i < 400; i++) if (Math.hypot(i * 2 + 1 - HALF - HOF.x, j * 2 + 1 - HALF - HOF.z) < HOF.r) SURF[j * 400 + i] = 2;
  for (const { P, w, type } of roads) for (const p of P) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
    const i = Math.floor((p.x + a * 1.5 + HALF) / 2), j = Math.floor((p.z + b * 1.5 + HALF) / 2);
    if (Math.hypot(i * 2 + 1 - HALF - p.x, j * 2 + 1 - HALF - p.z) < w / 2 + 0.9) { const k = j * 400 + i; if (SURF[k] !== 1) SURF[k] = type; }
  }
}
export function surface(x, z) {
  if (Math.abs(x) < 94 && Math.abs(z) < 94) return 1;
  const i = Math.floor((x + HALF) / 2), j = Math.floor((z + HALF) / 2); return i < 0 || j < 0 || i > 399 || j > 399 ? 0 : SURF[j * 400 + i];
}
function base(x, z) {
  const fx = clamp((x + HALF) / STEP, 0, N - 0.001), fz = clamp((z + HALF) / STEP, 0, N - 0.001), i = fx | 0, j = fz | 0, u = fx - i, w = fz - j, k = j * (N + 1) + i;
  const a = H[k], b = H[k + 1], c = H[k + N + 1], d = H[k + N + 2];
  return u + w < 1 ? a + (b - a) * u + (c - a) * w : d + (c - d) * (1 - u) + (b - d) * (1 - w);
}
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// Zusätzliche Oberflächen: Bodenwellen, Schlaglöcher, Rampen
function feat(f) { // {x,z,yaw,hx,hz,h(lx,lz), top}
  f.c = Math.cos(f.yaw || 0); f.s = Math.sin(f.yaw || 0); const R = Math.hypot(f.hx, f.hz);
  for (let i = Math.floor((f.x - R) / 16); i <= Math.floor((f.x + R) / 16); i++) for (let j = Math.floor((f.z - R) / 16); j <= Math.floor((f.z + R) / 16); j++) { const k = i * 4096 + j; if (!feats.has(k)) feats.set(k, []); feats.get(k).push(f); }
}
export const ground = {
  max(x, z) { return base(x, z) + 3; },
  height(x, z, y = 1e9) {
    let h = base(x, z); const ax = Math.abs(x), az = Math.abs(z);
    if (ax > 4.5 && ax < 85.5 && az > 4.5 && az < 85.5) h += 0.13 * smooth(Math.min(ax - 4.5, 85.5 - ax, az - 4.5, 85.5 - az) / 0.35);
    const l = feats.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16));
    if (l) for (const f of l) {
      const dx = x - f.x, dz = z - f.z, lx = dx * f.c - dz * f.s, lz = dx * f.s + dz * f.c;
      if (Math.abs(lx) < f.hx && Math.abs(lz) < f.hz) { const q = f.h(lx, lz); if (!f.ramp || h + q <= y + 0.25) h += q; }
    }
    return h;
  },
  normal(x, z, n, y) { const e = 0.25, a = this.height(x - e, z, y), b = this.height(x + e, z, y), c = this.height(x, z - e, y), d = this.height(x, z + e, y); return n.set(a - b, 2 * e, c - d).normalize(); },
};

// ---------- Umfahrbare und bewegliche Dinge ----------
const PROP = {};
function defs() {
  const b = () => new MB();
  PROP.laterne = { g: b().cyl(0, 2.6, 0, 0.05, 0.085, 5.2, 0x4d555b, 7).box(0.55, 5.2, 0, 1.25, 0.07, 0.09, 0x4d555b).box(1.05, 5.13, 0, 0.5, 0.09, 0.2, 0xfff0c0).build(), h: [0.1, 2.6, 0.1], m: 70, r: 0.12, breakP: 4200, tall: 5.2 };
  PROP.schild = { g: b().cyl(0, 1.1, 0, 0.035, 0.035, 2.2, 0x9aa0a4, 6).cyl(0, 2.3, 0.04, 0.34, 0.34, 0.03, 0xffffff, 18, Math.PI / 2).add(new T.RingGeometry(0.25, 0.34, 18), mat(0, 2.3, 0.06), 0xc1121c).add(new T.RingGeometry(0.25, 0.34, 18), mat(0, 2.3, 0.06), 0xc1121c).build(), h: [0.3, 1.3, 0.06], m: 14, r: 0.06, breakP: 500, tall: 2.6 };
  PROP.hydrant = { g: b().cyl(0, 0.38, 0, 0.12, 0.14, 0.76, 0xb3261e, 10).ball(0, 0.78, 0, 0.13, 0xb3261e).box(0, 0.55, 0, 0.42, 0.12, 0.12, 0xd9d4c7).build(), h: [0.18, 0.42, 0.14], m: 60, r: 0.16, breakP: 5200, tall: 0.85 };
  PROP.kegel = { g: b().cyl(0, 0.02 - 0.3, 0, 0.21, 0.21, 0.04, 0x33302e, 4, 0, Math.PI / 4).cyl(0, 0, 0, 0.03, 0.15, 0.58, 0xff5a1f, 10).cyl(0, 0.06, 0, 0.082, 0.108, 0.14, 0xffffff, 10).build(), h: [0.15, 0.3, 0.15], m: 3 };
  PROP.fass = { g: b().cyl(0, 0, 0, 0.29, 0.29, 0.88, 0x2e6da4, 14).cyl(0, 0.16, 0, 0.305, 0.305, 0.05, 0x24557f, 14).cyl(0, -0.16, 0, 0.305, 0.305, 0.05, 0x24557f, 14).cyl(0, 0.442, 0, 0.26, 0.26, 0.01, 0x9fb4c4, 14).build(), h: [0.27, 0.44, 0.27], m: 28 };
  PROP.benzin = { g: b().cyl(0, 0, 0, 0.29, 0.29, 0.88, 0xc1121c, 14).cyl(0, 0, 0, 0.297, 0.297, 0.26, 0xffcc00, 14).cyl(0, 0.442, 0, 0.26, 0.26, 0.01, 0x6b1015, 14).build(), h: [0.27, 0.44, 0.27], m: 32, boom: true };
  PROP.palette = { g: (() => { const m = b(); for (let i = -2; i <= 2; i++) m.box(i * 0.24, 0.32, 0, 0.18, 0.04, 1, 0xb98a55).box(i * 0.24, -0.32, 0, 0.18, 0.04, 1, 0xa87a48); for (const y of [-0.3, 0.3]) for (const z of [-0.46, 0.46]) m.box(0, 0, z, 1.1, 0.12, 0.05, 0x8f6538, 0, 0, y); for (const x of [-0.52, 0.52]) for (const z of [-0.46, 0.46]) m.box(x, 0, z, 0.08, 0.64, 0.08, 0x9c7040); return m.build(); })(), h: [0.56, 0.34, 0.5], m: 16, wood: true };
  PROP.tonne = { g: b().box(0, 0, 0, 0.56, 0.96, 0.62, 0x3d4a41).box(0, 0.5, 0.02, 0.6, 0.07, 0.68, 0x5d8a3c).cyl(-0.24, -0.42, 0.3, 0.09, 0.09, 0.05, 0x111111, 10, 0, 0, Math.PI / 2).cyl(0.24, -0.42, 0.3, 0.09, 0.09, 0.05, 0x111111, 10, 0, 0, Math.PI / 2).build(), h: [0.29, 0.53, 0.33], m: 18 };
  PROP.flasche = { g: b().cyl(0, -0.03, 0, 0.04, 0.04, 0.2, 0x3f7d3a, 8).cyl(0, 0.11, 0, 0.014, 0.036, 0.1, 0x3f7d3a, 8).build(), h: [0.04, 0.15, 0.04], m: 0.5, glass: true };
}
export const props = []; // {mesh, body|null, st|null, def, dead}
let scene, phys;
export function addProp(kind, x, z, yaw = 0, y) {
  const d = PROP[kind], me = new T.Object3D(), o = { kind, d, mesh: me, x, z }; me.rotation.y = yaw;
  const gy = y !== undefined ? y : ground.height(x, z);
  if (d.breakP) { me.position.set(x, gy, z); o.st = statics.add({ x, z, r: d.r, y0: gy - 1, y1: gy + d.tall, breakP: d.breakP, prop: o }); }
  else dyn(o, x, gy + d.h[1] + 0.005, z, yaw);
  props.push(o); return o;
}
function dyn(o, x, y, z, yaw) { const h = o.d.h, b = o.body = new Body(o.d.m, h[0], h[1], h[2]); b.pos.set(x, y, z); b.q.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw); b.sleep = true; b.prop = o; b.debris = o.d.m < 1; phys.add(b); return b; }
export function breakProp(o, p, vel) {
  if (!o.st) return; statics.remove(o.st); o.st = null; const h = o.d.h;
  const b = dyn(o, o.x, o.mesh.position.y + h[1] + 0.03, o.z, o.mesh.rotation.y); b.wake(); o.yoff = h[1]; b.debris = true;
  b.v.copy(vel).multiplyScalar(0.55); b.v.y += 1.5; b.w.set(vel.z * 0.25, rnd(-1, 1), -vel.x * 0.25);
}
const tmp = new T.Vector3();
export function syncProps(cam) {
  for (const k of chunks) k.m.visible = (k.x - cam.x) ** 2 + (k.z - cam.z) ** 2 < (view.fog + 75) ** 2; // hinter dem Dunst nichts zeichnen
  for (const g of groves) { const d = (g.c.x - cam.x) ** 2 + (g.c.z - cam.z) ** 2, far = d > view.tree; g.lo.visible = far && d < (view.fog + 40) ** 2; g.hi.visible = !far; }
  // Alle gleichen Dinge in einem einzigen Zeichenaufruf
  for (const k in PROP) { const d = PROP[k]; if (!d.im) { d.im = new T.InstancedMesh(d.g, vcMat, 90); d.im.frustumCulled = false; scene.add(d.im); } d.n = 0; }
  for (const o of props) {
    if (o.dead) continue; const m = o.mesh, d = o.d;
    if (!o.mx || (o.body && !(o.body.sleep && o.synced))) { if (o.body) { m.position.copy(o.body.pos); m.quaternion.copy(o.body.q); if (o.yoff) m.position.sub(tmp.set(0, o.yoff, 0).applyQuaternion(o.body.q)); o.synced = o.body.sleep; } m.updateMatrix(); o.mx = true; }
    const dx = m.position.x - cam.x, dz = m.position.z - cam.z; if (d.n < 90 && dx * dx + dz * dz < (d.tall ? view.tall : view.small)) d.im.setMatrixAt(d.n++, m.matrix);
  }
  for (const k in PROP) { const d = PROP[k]; d.im.count = d.n; d.im.visible = d.n > 0; if (d.n) { const a = d.im.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, d.n * 16); a.needsUpdate = true; } }
}
export function killProp(o) { if (o.dead) return; o.dead = true; if (o.body) phys.remove(o.body); if (o.st) statics.remove(o.st); }

// ---------- Aufbau ----------
export function buildWorld(sc, ph) {
  scene = sc; phys = ph; layout(); heights(); defs();
  terrain(); roadMeshes(); town(); nature(); sky(); tests(); street();
}
function terrain() {
  const C = 25, g1 = new T.Color(0x8d9b4a), g2 = new T.Color(0xb3a658), g3 = new T.Color(0x6f8440), g4 = new T.Color(0x9c8260), c = new T.Color();
  for (let cj = 0; cj < N; cj += C) for (let ci = 0; ci < N; ci += C) {
    const p = [], col = [], ix = [];
    for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) {
      const x = (ci + i) * STEP - HALF, z = (cj + j) * STEP - HALF, h = H[(cj + j) * (N + 1) + ci + i]; p.push(x, h, z);
      const n = 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.09); c.copy(g1).lerp(n > 0.5 ? g2 : g3, Math.abs(n - 0.5) * 1.5); c.lerp(g4, 1 - sm(HOF.r - 5, HOF.r + 2, Math.hypot(x - HOF.x, z - HOF.z))); c.offsetHSL(0, 0, rnd(-0.018, 0.018)); col.push(c.r, c.g, c.b);
    }
    const W = C + 1; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals();
    const m = new T.Mesh(bake(g), bakedMat); m.matrixAutoUpdate = false; scene.add(m); chunks.push({ m, x: (ci + C / 2) * STEP - HALF, z: (cj + C / 2) * STEP - HALF });
  }
}
function grain(c, w, h, base, amt, n) { c.fillStyle = base; c.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const s = Math.random(); c.fillStyle = `rgba(${s > 0.5 ? '255,245,230' : '0,0,0'},${Math.random() * amt})`; c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } }
function roadMeshes() {
  const tex = [null,
    canvasTex(128, 256, (c, w, h) => { grain(c, w, h, '#5d5a58', 0.13, 5000); c.fillStyle = 'rgba(30,28,28,.14)'; c.fillRect(24, 0, 14, h); c.fillRect(52 - 14, 0, 8, h); c.fillRect(82, 0, 14, h); c.fillStyle = '#e9e3d6'; c.fillRect(62, 0, 4, 128); c.fillRect(5, 0, 3, h); c.fillRect(120, 0, 3, h); }),
    canvasTex(128, 128, (c, w, h) => { grain(c, w, h, '#a58a63', 0.2, 6000); c.fillStyle = 'rgba(80,60,35,.22)'; c.fillRect(26, 0, 18, h); c.fillRect(84, 0, 18, h); }),
    canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#5b524c'; c.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) { const s = 118 + Math.random() * 46; c.fillStyle = `rgb(${s},${s * 0.94 | 0},${s * 0.87 | 0})`; c.fillRect(x * 16 + (y % 2) * 8 + 1, y * 16 + 1, 14, 14); } })];
  const aniso = 4;
  roads.forEach(({ P, w, type, closed, }, ri) => {
    const town = ri > 4, p = [], u = [], ix = [], n = P.length, M = closed ? n + 1 : n, L = 6; let d = 0;
    for (let i = 0; i < M; i++) {
      const a = P[(i + n) % n], q = P[closed ? (i + 1) % n : Math.min(i + 1, n - 1)], o = P[closed ? (i + n - 1) % n : Math.max(i - 1, 0)];
      const tx = q.x - o.x, tz = q.z - o.z, l = Math.hypot(tx, tz);
      for (let k = 0; k <= L; k++) { const s = (k / L - 0.5) * w, x = a.x - tz / l * s, z = a.z + tx / l * s; p.push(x, base(x, z) + (town ? 0.03 : 0.07) + (ri % 2) * 0.004, z); u.push(k / L, d / (type === 1 ? 12 : 4)); }
      d += 4;
    }
    for (let i = 0; i < M - 1; i++) for (let k = 0; k < L; k++) { const a = i * (L + 1) + k; ix.push(a, a + 1, a + L + 1, a + 1, a + L + 2, a + L + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals();
    if (type === 1 || 1) { const nn = g.attributes.normal; if (nn.getY(0) < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.setIndex(ix); g.computeVertexNormals(); } }
    tex[type].anisotropy = aniso;
    const me = new T.Mesh(bake(g), new T.MeshBasicMaterial({ vertexColors: true, map: tex[type], polygonOffset: true, polygonOffsetFactor: -2 - ri * 0.1, polygonOffsetUnits: -4 - ri })); me.matrixAutoUpdate = false; me.renderOrder = 1; scene.add(me);
  });
  // Kreuzungen
  const m = new MB(); for (const x of [-90, 0, 90]) for (const z of [-90, 0, 90]) m.box(x, 0.028, z, 9, 0.03, 9, 0x5d5a58);
  const k = new T.Mesh(bake(m.build()), new T.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20 })); k.renderOrder = 2; scene.add(k);
  const z = new MB(); for (const x of [-90, 0, 90]) for (const y of [-90, 0, 90]) for (let i = -3; i <= 3; i++) { z.box(x + i * 1.15, 0.05, y + 6, 0.55, 0.01, 2.4, 0xe9e3d6); z.box(x + 6, 0.05, y + i * 1.15, 2.4, 0.01, 0.55, 0xe9e3d6); }
  const zm = new T.Mesh(bake(z.build()), new T.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -30 })); zm.renderOrder = 3; scene.add(zm);
}
const NM = [], shadows = []; // für die gebackene Stadt-Schattenkarte
const SUN = new T.Vector3(-0.62, 0.55, 0.45).normalize();
export { SUN };
function facadeTex(glow) {
  return canvasTex(256, 256, (c, w, h) => {
    const lit = () => { c.globalCompositeOperation = 'multiply'; c.fillStyle = '#5c6ca0'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over'; for (let x = 0; x < 2; x++) { const X = x * 128 + 36, Y = x * 128 + 26; c.fillStyle = '#ffb45e'; c.fillRect(X, Y + 29, 26, 43); c.fillRect(X + 30, Y + 29, 26, 43); c.fillRect(X, Y, 26, 26); c.fillRect(X + 30, Y, 26, 26); } };
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { c.fillStyle = `rgba(90,70,50,${Math.random() * 0.07})`; c.fillRect(Math.random() * w, Math.random() * h, 5, 3); }
    c.fillStyle = 'rgba(90,75,60,.28)'; c.fillRect(0, 122, w, 5); c.fillRect(0, 250, w, 5);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const X = x * 128 + 36, Y = y * 128 + 26; c.fillStyle = '#efe9df'; c.fillRect(X - 6, Y - 6, 68, 84); c.fillStyle = 'rgba(60,45,35,.45)'; c.fillRect(X - 9, Y + 78, 74, 6);
      const g = c.createLinearGradient(X, Y, X + 56, Y + 72); g.addColorStop(0, '#4b5d6e'); g.addColorStop(0.5, x === y ? '#e6b378' : '#6d8193'); g.addColorStop(1, '#2f3d4b'); c.fillStyle = g; c.fillRect(X, Y, 56, 72);
      c.fillStyle = '#efe9df'; c.fillRect(X + 26, Y, 4, 72); c.fillRect(X, Y + 26, 56, 3); if (x !== y) { c.fillStyle = 'rgba(250,240,225,.55)'; c.fillRect(X, Y, 11, 72); c.fillRect(X + 45, Y, 11, 72); }
    }
    if (glow) lit();
  });
}
function shopTex(glow) {
  return canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#f2ece2'; c.fillRect(0, 0, w, h); c.fillStyle = '#7b2d26'; c.fillRect(0, 8, w, 24); c.fillStyle = '#f7e7c3'; for (let i = 0; i < 9; i++) c.fillRect(28 + i * 11, 15, 7, 10);
    c.fillStyle = '#2d3a44'; c.fillRect(12, 40, 150, 76); c.fillStyle = '#f0b868'; c.fillRect(18, 46, 138, 36); c.fillStyle = 'rgba(40,45,50,.65)'; for (let i = 0; i < 6; i++) c.fillRect(24 + i * 22, 62 + (i % 3) * 6, 14, 54 - (i % 3) * 6);
    c.fillStyle = '#4a3527'; c.fillRect(184, 40, 50, 88); c.fillStyle = '#9fb2bd'; c.fillRect(191, 48, 36, 44); c.fillStyle = '#6b625a'; c.fillRect(0, 118, 184, 10); c.fillRect(234, 118, 22, 10);
    if (glow) { c.globalCompositeOperation = 'multiply'; c.fillStyle = '#5c6ca0'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over'; c.fillStyle = '#ffbe6b'; c.fillRect(18, 46, 138, 36); c.fillStyle = '#f7e7c3'; for (let i = 0; i < 9; i++) c.fillRect(28 + i * 11, 15, 7, 10); }
  });
}
const PAINT = [0xe8c9a0, 0xd98f6a, 0xe9dcc4, 0xc9b28d, 0xd9b36c, 0xb9c0b5, 0xc97f63, 0xe6d6b0];
function town() {
  const wall = new MB(), shop = new MB(), etc = new MB();
  const block = (x, z, w, d, h, roof) => {
    const c = PAINT[Math.floor(rnd(PAINT.length))], y0 = ground.height(x, z) - 0.05, s = 3.2, f = 3.3;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    for (const [a, b, L] of [[[x0, z1], [x1, z1], w], [[x1, z1], [x1, z0], d], [[x1, z0], [x0, z0], w], [[x0, z0], [x0, z1], d]]) {
      const n = Math.max(1, Math.round(L / (2 * s))), r = Math.max(1, Math.round((h - f) / 3.1)) / 2;
      if (!roof) shop.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + f, b[1]], [a[0], y0 + f, a[1]], 0xffffff, [0, 0, n, 0, n, 1, 0, 1]);
      const lo = roof ? 0 : f, rr = roof ? Math.round(h / 3.1) / 2 : r;
      wall.quad([a[0], y0 + lo, a[1]], [b[0], y0 + lo, b[1]], [b[0], y0 + h, b[1]], [a[0], y0 + h, a[1]], c, [0, 0, n, 0, n, rr, 0, rr]);
    }
    if (roof) {
      const o = 0.5, e = y0 + h - 0.15, t = y0 + h + d * 0.42, R = rnd() > 0.5 ? 0xa14a32 : 0x86402f;
      etc.quad([x0 - o, e, z1 + o], [x1 + o, e, z1 + o], [x1 + o, t, z], [x0 - o, t, z], R).quad([x1 + o, e, z0 - o], [x0 - o, e, z0 - o], [x0 - o, t, z], [x1 + o, t, z], R);
      etc.tri([x1, e, z1], [x1, e, z0], [x1, t - 0.25, z], c).tri([x0, e, z0], [x0, e, z1], [x0, t - 0.25, z], c).box(x + w * 0.25, t - 0.2, z + d * 0.16, 0.7, 1.6, 0.7, 0x8a4a3a);
    } else { etc.quad([x0, y0 + h, z1], [x1, y0 + h, z1], [x1, y0 + h, z0], [x0, y0 + h, z0], 0x8d857b); for (const [a, b, q, r] of [[x, z0, w + 0.5, 0.3], [x, z1, w + 0.5, 0.3], [x0, z, 0.3, d + 0.5], [x1, z, 0.3, d + 0.5]]) etc.box(a, y0 + h + 0.15, b, q, 0.7, r, 0xf1e6d2); etc.box(x + w * 0.2, y0 + h + 0.8, z, 2.2, 1.6, 2, 0xb9aea0); }
    statics.add({ x, z, yaw: 0, hx: w / 2, hz: d / 2, y0: y0 - 1, y1: y0 + h, wall: true }); shadows.push([x0, z0, x1, z1, h + (roof ? d * 0.2 : 0)]);
  };
  // Zwei Häuserblöcke
  for (const [sx, sz] of [[-1, -1], [1, 1]]) {
    const cx = sx * 45, cz = sz * 45;
    for (const side of [0, 1, 2, 3]) {
      let t = -36.5; const end = side < 2 ? 36.5 : 23;
      if (side >= 2) t = -23;
      while (t < end - 6) { let w = Math.min(rnd(12, 19), end - t); if (end - t - w < 7) w = end - t; const h = 3.3 + 3.1 * Math.floor(rnd(1, 5)); const m = t + w / 2; if (side < 2) block(cx + m, cz + (side ? 30 : -30), w, 13, h); else block(cx + (side === 2 ? 30 : -30), cz + m, 13, w, h); t += w; }
    }
  }
  // Wohnhäuser außen herum
  for (const s of [-1, 1]) for (let t = -84; t <= 84; t += 21) { if (Math.abs(t) < 12) continue; const j = rnd(-1.5, 1.5); block(t, s * (108 + j), rnd(10, 14), 9, 6.2, true); block(s * (109 - j), t, rnd(10, 13), 9, 6.2, true); }
  // Maras Werkstatt: offene Halle mit Einrichtung
  const wx = -15, wz = 75, W = 0xd8cdb8, wy = 0.13, wand = (x, z, sx, sz) => { etc.box(x, wy + 2.2, z, sx, 4.4, sz, W); etc.box(x, wy + 0.6, z, sx + 0.04, 1.2, sz + 0.04, 0x2f6f73); statics.add({ x, z, yaw: 0, hx: sx / 2, hz: sz / 2, y0: -1, y1: 4.6, wall: true }); };
  wand(wx, 79.9, 16, 0.3); wand(-22.9, wz, 0.3, 9.8); wand(-7.1, wz, 0.3, 9.8); wand(-22.4, 70.2, 1.2, 0.35); wand(-7.6, 70.2, 1.2, 0.35); etc.box(wx, wy + 4.5, wz, 16.6, 0.25, 11, 0x6a625b).box(wx, wy + 0.015, wz, 15.6, 0.03, 9.6, 0x8b867f).box(wx, wy + 4.05, 69.95, 16, 1.0, 0.4, 0x2f6f73); shadows.push([-23, 70, -7, 80, 4.6]);
  for (const s of [-1, 1]) etc.box(-18.4 + s * 1.5, wy + 1.4, 76, 0.28, 2.8, 0.36, 0xf0b400).box(-18.4 + s * 0.8, wy + 0.5, 76, 1.2, 0.1, 0.2, 0x4a4d50); for (let i = 0; i < 3; i++) { etc.box(-10.6, wy + 0.5 + i * 0.75, 79.3, 5, 0.06, 0.7, 0x7a5a3a); for (let j = 0; j < 7; j++) etc.box(-12.6 + j * 0.65, wy + 0.7 + i * 0.75, 79.3, 0.35, 0.3 + (j * 7 % 3) * 0.06, 0.4, [0xc1121c, 0x2e6da4, 0x8a8f93, 0xf0b400][(i + j) % 4]); }
  for (let i = 0; i < 4; i++) etc.cyl(-21.8, wy + 0.13 + i * 0.22, 78.6, 0.36, 0.36, 0.2, 0x1d1c1c, 14).cyl(-21, wy + 0.13 + i * 0.22, 77.9, 0.36, 0.36, 0.2, i % 2 ? 0x262424 : 0x1d1c1c, 14); etc.box(-9, wy + 0.5, 74.5, 0.8, 1, 1.4, 0xb3261e).box(-9.42, wy + 0.5, 74.5, 0.02, 0.8, 1.2, 0xd8d3c8); statics.add({ x: -9, z: 74.5, yaw: 0, hx: 0.4, hz: 0.7, y0: -1, y1: 1.1 });
  const sch = new T.Mesh(new T.PlaneGeometry(9, 0.8), new T.MeshBasicMaterial({ map: canvasTex(1024, 92, (c, w, h) => { c.fillStyle = '#2f6f73'; c.fillRect(0, 0, w, h); c.fillStyle = '#fdf2d8'; c.font = '700 84px "Barlow Condensed",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('KFZ-WERKSTATT MARA', w / 2, h / 2 + 6); }, false) })); sch.position.set(wx, wy + 4.05, 69.73); sch.rotation.y = Math.PI; scene.add(sch);
  // Kralls Hof: Schuppen, Container, Zaun
  { const X = HOF.x, Zz = HOF.z, Y = HOF.y, box = (x, z, sx, h, sz, c, wall) => { etc.box(x, Y + h / 2, z, sx, h, sz, c); statics.add({ x, z, yaw: 0, hx: sx / 2, hz: sz / 2, y0: Y - 1, y1: Y + h, wall }); };
    box(X, Zz - 17, 17, 4.6, 7, 0x7d6a5a, true); etc.box(X, Y + 4.75, Zz - 17, 18, 0.3, 8, 0x4a3f38).box(X, Y + 1.7, Zz - 13.45, 4.6, 3.4, 0.1, 0x3a3634); for (let i = 0; i < 6; i++) etc.box(X, Y + 0.4 + i * 0.55, Zz - 13.38, 4.6, 0.04, 0.06, 0x57514d);
    for (const [x, z, c] of [[13, -5, 0x2e6da4], [-15, 3, 0xa6402c], [-15, -5.5, 0x5d7a45]]) { box(X + x, Zz + z, 2.5, 2.6, 6.2, c); for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) etc.box(X + x + s * 1.27, Y + 1.3, Zz + z + i * 0.68, 0.05, 2.4, 0.12, c); }
    for (let i = 0; i < 26; i++) { const a = Math.PI * (0.98 + i / 25 * 1.04), x = X + Math.cos(a) * 23, z = Zz + Math.sin(a) * 23; etc.box(x, base(x, z) + 1, z, 0.1, 2.2, 0.1, 0x6b6157); if (i < 25) { const b = Math.PI * (0.98 + (i + 0.5) / 25 * 1.04), q = X + Math.cos(b) * 23, r = Zz + Math.sin(b) * 23; for (const h of [0.6, 1.2, 1.8]) etc.box(q, base(q, r) + h, r, 3.05, 0.14, 0.05, 0x8d8071, 0, -b + Math.PI / 2); statics.add({ x: q, z: r, yaw: -b + Math.PI / 2, hx: 1.5, hz: 0.08, y0: Y - 2, y1: Y + 2 }); } }
    for (const s of [-1, 1]) etc.cyl(X + s * 9, Y + 3, Zz - 11.5, 0.07, 0.1, 6, 0x4d555b, 7).box(X + s * 9, Y + 6, Zz - 11.2, 0.7, 0.4, 0.3, 0xfff0c0); }
  // Gehwege und Plätze
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 45, z = sz * 45, park = sx > 0 && sz < 0, lot = sx < 0 && sz > 0;
    etc.box(x, 0.06, z, 81.1, 0.14, 81.1, 0xb9b0a4); etc.box(x, 0.0665, z, park || lot ? 72 : 56, 0.14, park || lot ? 72 : 56, park ? 0x8a9a48 : lot ? 0x67625f : 0xa1978b);
    if (lot) for (let i = -5; i <= 5; i++) { etc.box(x + i * 3, 0.069, z - 31, 0.12, 0.14, 5.2, 0xe9e3d6); }
    if (park) { etc.box(x, 0.069, z, 4, 0.14, 72, 0xcbb48c); etc.box(x, 0.0692, z, 72, 0.14, 4, 0xcbb48c); etc.cyl(x, 0.35, z, 4.2, 4.4, 0.6, 0xcfc5b6, 20).cyl(x, 0.63, z, 3.8, 3.8, 0.06, 0x5f9db0, 20).cyl(x, 1.1, z, 0.3, 0.5, 1.6, 0xcfc5b6, 10).cyl(x, 1.9, z, 1.1, 0.3, 0.3, 0xcfc5b6, 12); statics.add({ x, z, r: 4.4, y0: -1, y1: 0.68 }); }
  }
  // Leitplanken an der Ringstraße
  for (const [a, b] of [[20, 44], [120, 146], [225, 250], [330, 356]]) for (let i = a; i < b; i++) {
    const n = ring.length, p = ring[i % n], q = ring[(i + 1) % n], l = Math.hypot(q.x - p.x, q.z - p.z), ox = (q.z - p.z) / l, oz = -(q.x - p.x) / l; const sg = (p.x * ox + p.z * oz) > 0 ? 1 : -1, x = (p.x + q.x) / 2 + ox * 6 * sg, z = (p.z + q.z) / 2 + oz * 6 * sg, y = base(x, z), yaw = Math.atan2(q.x - p.x, q.z - p.z);
    etc.box(x, y + 0.62, z, 0.08, 0.3, l + 0.15, 0xc3c8ca, 0, yaw).box(x + ox * 0.1 * sg, y + 0.35, z + oz * 0.1 * sg, 0.1, 0.8, 0.12, 0x8b9194, 0, yaw); statics.add({ x, z, yaw, hx: 0.09, hz: l / 2 + 0.08, y0: y - 1, y1: y + 0.8 });
  }
  scene.add(new T.Mesh(bake(wall.build(true)), NM[0] = new T.MeshBasicMaterial({ vertexColors: true, map: facadeTex() })), new T.Mesh(bake(shop.build(true)), NM[1] = new T.MeshBasicMaterial({ vertexColors: true, map: shopTex() })), new T.Mesh(bake(etc.build()), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })));
}
function bakeShadows() {
  // Schlagschatten der Häuser in eine Textur backen: weich, ohne Echtzeit-Kosten
  const S = 1024, W = 260, k = S / W, sx = -SUN.x / SUN.y, sz = -SUN.z / SUN.y;
  const t = canvasTex(S, S, c => {
    c.fillStyle = '#000'; c.save(); if ('filter' in c) c.filter = 'blur(1.6px)'; c.beginPath();
    for (const [x0, z0, x1, z1, h] of shadows) {
      const a = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], all = a.concat(a.map(([x, z]) => [x + sx * h, z + sz * h])); all.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
      for (const p of all) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (const p of all.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
      lo.pop(); up.pop(); lo.concat(up).forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo']((x + W / 2) * k, (z + W / 2) * k)); c.closePath();
    }
    c.fill(); c.restore();
  }, false);
  const g = new T.PlaneGeometry(W, W); g.rotateX(-Math.PI / 2);
  const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.42, depthWrite: false, color: 0x2a1c3a, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 })); m.position.y = 0.16; m.renderOrder = 4; scene.add(m);
}
function clear(x, z, r) { if (Math.hypot(x - HOF.x, z - HOF.z) < HOF.r + 3) return false; for (const { P, w } of roads) for (const p of P) { const dx = p.x - x, dz = p.z - z, q = w / 2 + r; if (dx * dx + dz * dz < q * q) return false; } return !statics.near(x, z, r, []).length; }
export const isFree = clear;
const groves = [], chunks = []; export const view = { fog: 330, tree: 8100, tall: 12000, small: 3600 };
export function setView(q) { Object.assign(view, [{ fog: 175, tree: 900, tall: 6400, small: 1600 }, { fog: 240, tree: 3000, tall: 9000, small: 2500 }, { fog: 330, tree: 8100, tall: 12000, small: 3600 }][q]); scene.fog.near = view.fog * 0.33; scene.fog.far = view.fog; }
function trees(d) {
  const A = new MB().cyl(0, 1, 0, 0.14, 0.24, 2.4, 0x6b4a30, d ? 6 : 3).ball(0, 3.6, 0, 1.75, 0x7f9238, 0.95, d).ball(0.8, 2.9, 0.4, 1.1, 0x6b7f30, 1, d).ball(-0.7, 4.5, -0.2, 1.05, 0x9aa644, 1, d).build();
  const B = new MB().cyl(0, 0.7, 0, 0.13, 0.2, 1.6, 0x5c4029, d ? 6 : 3).cyl(0, 2.2, 0, 0.9, 1.75, 2, 0x4f6a35, d ? 8 : 5).cyl(0, 3.7, 0, 0.5, 1.35, 1.9, 0x58753a, d ? 8 : 5).cyl(0, 5.2, 0, 0, 0.95, 1.9, 0x648243, d ? 8 : 5).build();
  const C = new MB().cyl(0, 1, 0, 0.13, 0.2, 2.2, 0x7a5638, d ? 6 : 3).ball(0, 3.5, 0, 1.6, 0xc9762b, 1.05, d).ball(0.6, 2.8, -0.5, 1, 0xb5612a, 1, d).ball(-0.5, 4.4, 0.3, 0.95, 0xdb9238, 1, d).build();
  return [A, B, C];
}
function nature() {
  const S = {}, put = (x, z, k) => { const a = Math.floor((x + 400) / 90) + ',' + Math.floor((z + 400) / 90); (S[a] = S[a] || []).push([x, z, k, rnd(0.8, 1.35), rnd(6)]); statics.add({ x, z, r: 0.26, y0: ground.height(x, z) - 1, y1: ground.height(x, z) + 5, tree: true }); };
  let n = 0, t = 0; while (n < 250 && t++ < 4000) { const x = rnd(-370, 370), z = rnd(-370, 370); if (Math.hypot(x, z) < 135 || !clear(x, z, 5)) continue; put(x, z, rnd() < 0.45 ? 1 : rnd() < 0.75 ? 0 : 2); n++; }
  for (let i = 0; i < 30; i++) { const x = rnd(12, 78), z = -rnd(12, 78); if (Math.abs(x - 45) > 4 && Math.abs(z + 45) > 4 && Math.hypot(x - 45, z + 45) > 9 && clear(x, z, 2)) put(x, z, i % 3 ? 0 : 2); }
  const m = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
  for (const a in S) { // je Feld ein Mesh, in der Ferne eine einfache Fassung
    const l = S[a], mk = G => { const b = new MB(); l.forEach(([x, z, k, s, r], i) => b.add(G[k], m.compose(new T.Vector3(x, base(x, z) - 0.1, z), q.setFromAxisAngle(up, r), new T.Vector3(s, s * rndless(i), s)), null)); const e = new T.Mesh(bake(b.build()), bakedMat); e.matrixAutoUpdate = false; scene.add(e); return e; };
    const hi = mk(trees(1)), lo = mk(trees(0)); hi.geometry.computeBoundingSphere(); groves.push({ hi, lo, c: hi.geometry.boundingSphere.center });
  }
  bakeShadows();
}
const rndless = i => 0.9 + (i * 37 % 10) / 40;
function sky() {
  scene.fog = new T.Fog(HAZE, 110, 330); scene.background = new T.Color(HAZE);
  const g = new T.SphereGeometry(700, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), p = g.attributes.position, c = [], a = new T.Color(0x4f8fbd), b = new T.Color(HAZE), m = new T.Color(0xf6dcb4), k = new T.Color(), v = new T.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const h = Math.max(0, v.y); k.copy(b).lerp(m, sm(0, 0.12, h)).lerp(a, sm(0.08, 0.75, h)); const s = Math.max(0, v.dot(SUN)); k.lerp(new T.Color(0xffe9bd), Math.pow(s, 12) * 0.75); c.push(k.r, k.g, k.b); }
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); const d = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })); d.renderOrder = -10; d.frustumCulled = false; d.name = 'sky';
  const M = new MB(); for (let L = 0; L < 2; L++) { const col = L ? 0xc79a86 : 0xdcb498, R = L ? 560 : 620; for (let i = 0; i < 64; i++) { const h = j => (L ? 34 : 62) + (L ? 16 : 26) * Math.sin(j * 0.9 + L) + 14 * Math.sin(j * 2.3) , e = j => { const a = j / 64 * Math.PI * 2; return [Math.cos(a) * R, Math.sin(a) * R]; }, a = e(i), b = e((i + 1) % 64); M.quad([a[0], -30, a[1]], [b[0], -30, b[1]], [b[0], h((i + 1) % 64), b[1]], [a[0], h(i), a[1]], col); } }
  const mm = new T.Mesh(M.build(), new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide, depthWrite: false })); mm.renderOrder = -9; mm.frustumCulled = false; d.add(mm);
  const cl = new MB(); for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, R = 480, y = 120 + (i * 53 % 90); for (let j = 0; j < 4; j++) cl.ball(Math.cos(a + j * 0.05) * R, y + (j % 2) * 5, Math.sin(a + j * 0.05) * R, 20 + (j * 7 % 12), j % 2 ? 0xfff1dc : 0xfbe2c4, 0.32); }
  const cm = new T.Mesh(cl.build(), new T.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, transparent: true, opacity: 0.85 })); cm.renderOrder = -8; cm.frustumCulled = false; d.add(cm);
  scene.add(d); Li.hemi = new T.HemisphereLight(0xdfe9ff, 0x9c8460, 1.75); scene.add(Li.hemi); const s = Li.sun = new T.DirectionalLight(0xffdcae, 2.7); s.position.copy(SUN); scene.add(s); Li.sky = [d.material, mm.material, cm.material];
}
// Tageszeit: 'abend' (Standard) oder 'nacht' mit Laternen und Scheinwerfer
const Li = {}; export let night = false;
export function setTime(n) {
  night = n === 'nacht'; const f = night ? 0x1b2742 : HAZE; scene.fog.color.set(f); scene.background.set(f);  Li.hemi.intensity = night ? 0.95 : 1.75; Li.hemi.color.set(night ? 0x8ea6dc : 0xdfe9ff); Li.sun.intensity = night ? 0.75 : 2.7; Li.sun.color.set(night ? 0x9fb8ff : 0xffdcae);
  Li.sky[0].color.set(night ? 0x1f2d55 : 0xffffff); Li.sky[1].color.set(night ? 0x2b3860 : 0xffffff); Li.sky[2].color.set(night ? 0x35426a : 0xffffff); 
  if (!Li.baked) { Li.baked = []; scene.traverse(o => { const m = o.material; if (m && m.isMeshBasicMaterial && m.vertexColors && !Li.sky.includes(m) && !NM.includes(m) && !Li.baked.includes(m)) Li.baked.push(m); }); }
  for (const m of Li.baked) m.color.set(night ? 0x6a7ab0 : 0xffffff);
  if (night && !Li.nt) Li.nt = [facadeTex(true), shopTex(true)]; NM.forEach((m, i) => { if (!m.tag) m.tag = m.map; m.map = night ? Li.nt[i] : m.tag; });
  if (night && !Li.glow) { const M = new MB(), G = new T.BufferGeometry(), P = []; const add = (x, y, z, r) => { P.push(x, y, z); M.add(new T.CircleGeometry(r, 20), mat(x, ground.height(x, z) + 0.07, z, -Math.PI / 2), 0xffffff); }; for (const o of props) if (o.kind === 'laterne') add(o.x + Math.cos(o.mesh.rotation.y) * 1.05, 5.05, o.z - Math.sin(o.mesh.rotation.y) * 1.05, 5.5); for (const s of [-1, 1]) add(HOF.x + s * 9, HOF.y + 6, HOF.z - 11, 8); add(-15, 3.6, 73, 6);
    const c = canvasTex(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(0.35, 'rgba(255,190,110,.42)'); g.addColorStop(1, 'rgba(255,170,90,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }, false); G.setAttribute('position', new T.Float32BufferAttribute(P, 3)); const pt = new T.Points(G, new T.PointsMaterial({ map: c, size: 3.2, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })), pool = new T.Mesh(M.build(true), new T.MeshBasicMaterial({ map: c, transparent: true, opacity: 0.3, depthWrite: false, blending: T.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -70 })); pool.renderOrder = 5; pt.renderOrder = 7; pool.frustumCulled = pt.frustumCulled = false; Li.glow = [pt, pool]; scene.add(pt, pool); }
  if (Li.glow) Li.glow.forEach(o => o.visible = night);
}
function tests() {
  // Stoßdämpfer-Teststrecke auf der Schotterstraße Richtung Süden + Bodenwellen in der Stadt
  const vis = new MB(), bump = (x, z, yaw, w, len, h, color) => {
    feat({ x, z, yaw, hx: w, hz: len, h: (a, b) => h * (0.5 + 0.5 * Math.cos(Math.PI * b / len)) }); if (!color) return;
    const M = 6, y = base(x, z) + 0.02; for (let i = 0; i < M; i++) { const a = -len + 2 * len * i / M, b = -len + 2 * len * (i + 1) / M, q = t => h * (0.5 + 0.5 * Math.cos(Math.PI * t / len)), c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => [x + lx * c + lz * s, y + q(lz), z - lx * s + lz * c]; for (let k = 0; k < 8; k++) vis.quad(P(-w + 2 * w * k / 8, b), P(-w + 2 * w * (k + 1) / 8, b), P(-w + 2 * w * (k + 1) / 8, a), P(-w + 2 * w * k / 8, a), k % 2 ? 0xffcc00 : 0x2b2927); }
  };
  bump(0, 45, 0, 4.2, 0.45, 0.085, 1); bump(0, -45, 0, 4.2, 0.45, 0.085, 1); bump(45, 0, Math.PI / 2, 4.2, 0.45, 0.085, 1); bump(-45, 90, Math.PI / 2, 4.2, 0.45, 0.085, 1);
  for (let i = 0; i < 16; i++) bump(0, 112 + i * 1.6, 0, 4, 0.8, 0.075); // Waschbrett
  for (let i = 0; i < 12; i++) feat({ x: (i % 2 ? 1 : -1) * 1.1, z: 146 + i * 3.4, hx: 0.75, hz: 0.75, h: (a, b) => -0.13 * smooth((0.75 - Math.hypot(a, b)) / 0.5) });
  const hole = new MB(); for (let i = 0; i < 12; i++) hole.cyl((i % 2 ? 1 : -1) * 1.1, base(0, 146 + i * 3.4) + 0.085, 146 + i * 3.4, 0.55, 0.6, 0.012, 0x6e5838, 12); vis.add(hole.build(), null, 0x6e5838);
  for (let i = 0; i < 16; i++) { const z = 112 + i * 1.6; vis.box(0, base(0, z) + 0.1, z, 7, 0.09, 0.5, 0x92774f); }
  // Rampen: Auffahrt lang, Absprungkante
  const ramp = (x, z, yaw, w, L, h) => {
    feat({ x, z, yaw, hx: w, hz: L, ramp: true, h: (a, b) => h * Math.pow(clamp((L - b) / (2 * L), 0, 1), 1.25) });
    const c = Math.cos(yaw), s = Math.sin(yaw), y = ground.height(x + L * 1.1 * s, z + L * 1.1 * c), P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c], q = t => h * Math.pow(t, 1.25), M = 8;
    for (let i = 0; i < M; i++) { const a = i / M, b = (i + 1) / M, za = L - 2 * L * a, zb = L - 2 * L * b; vis.quad(P(-w, q(a), za), P(w, q(a), za), P(w, q(b), zb), P(-w, q(b), zb), i % 2 ? 0xc99a5f : 0xb98a50); vis.quad(P(w, 0, za), P(w, 0, zb), P(w, q(b), zb), P(w, q(a), za), 0x8a6238).quad(P(-w, 0, zb), P(-w, 0, za), P(-w, q(a), za), P(-w, q(b), zb), 0x8a6238); }
    vis.quad(P(w, 0, -L), P(-w, 0, -L), P(-w, h, -L), P(w, h, -L), 0x7a5530); const e = P(0, 0, -L + 0.2); statics.add({ x: e[0], z: e[2], yaw, hx: w, hz: 0.12, y0: y - 1, y1: y + h - 0.45 });
  };
  ramp(-45, 52, 0, 2.6, 4.5, 1.5); ramp(-62, 40, Math.PI / 2, 2.6, 3.5, 0.9);
  const f = k => { const p = ring[k], q = ring[k + 1]; return [p.x, p.z, Math.atan2(p.x - q.x, p.z - q.z)]; }; const [rx, rz, ry] = f(70); ramp(rx + Math.cos(ry) * 7.2, rz - Math.sin(ry) * 7.2, ry, 1.9, 5, 1.25);
  const me = new T.Mesh(bake(vis.build()), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 })); me.renderOrder = 2; scene.add(me);
}
function street() {
  for (const s of [-90, 0, 90]) for (let t = -72; t <= 72; t += 24) { if (Math.abs(t) < 8) continue; addProp('laterne', s + 5.3, t, Math.PI); if (s) addProp('laterne', t, s - 5.3, -Math.PI / 2); }
  for (const [x, z, y] of [[5.4, 36, 0], [-5.4, -36, Math.PI], [36, -5.4, Math.PI / 2], [-5.4, 100, Math.PI], [5.4, -100, 0], [100, 5.6, Math.PI / 2], [-100, -5.6, -Math.PI / 2]]) addProp('schild', x, z, y);
  for (const [x, z] of [[-6, 12], [6, -14], [84, 14], [-84, -30], [30, 84], [14, 6]]) addProp('hydrant', x, z);
  for (const [x, z] of [[-14, -6.5], [-15, -6.5], [20, 7], [84, 40], [83.9, 41], [-84, -50], [40, 84], [41, 83.8]]) addProp('tonne', x, z, rnd(6));
  resetPlay();
}
// Alles Bewegliche neu aufstellen (Rundenstart)
const play = []; export const addPlay = (k, x, z, y) => { const o = addProp(k, x, z, y || 0); play.push(o); return o; };
export function resetPlay(arena) {
  while (play.length) { const o = play.pop(); killProp(o); const i = props.indexOf(o); if (i >= 0) props.splice(i, 1); }
  const P = (k, x, z, y, h) => play.push(addProp(k, x, z, y || 0, h)), gy = 0.137;
  for (let i = 0; i < 7; i++) P('kegel', -45 + (i % 2 ? 1.6 : -1.6), 74 - i * 2.2);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) P('fass', -33 + i * 0.68 + r * 0.34, 27, 0, gy + r * 0.885);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) P('palette', -48 + i * 1.18 + r * 0.59, 27, 0, gy + r * 0.69);
  for (const [x, z] of [[-24, 60], [-22.8, 61], [-70, 70], [-69, 71], [-60, 20], [30, -24], [12, 10], [60, -40], [-12, -7]]) P('benzin', x, z);
  for (let i = 0; i < 5; i++) P('flasche', -33.4 + i * 0.35, 33, 0, gy + 0.69); P('palette', -33, 33, 0, gy); P('palette', -31.8, 33, 0, gy);
  for (const k of [60, 150, 240, 310]) { const p = ring[k], q = ring[k + 1], l = Math.hypot(q.x - p.x, q.z - p.z), ox = (q.z - p.z) / l, oz = -(q.x - p.x) / l; for (let i = 0; i < 3; i++) P('kegel', p.x + ox * (5 + i), p.z + oz * (5 + i)); }
  if (arena) for (let i = 0; i < 26; i++) { const s = [-90, 0, 90][i % 3], t = -80 + (i * 37 % 160); if (Math.abs(Math.abs(t) - 45) < 3 || Math.abs(t) < 8) continue; P(['fass', 'palette', 'benzin', 'tonne'][i % 4], i % 2 ? s + ((i * 13) % 5) - 2 : t, i % 2 ? t : s + ((i * 13) % 5) - 2, i); }
}
