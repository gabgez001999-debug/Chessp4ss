import { Vector3 as V3, Quaternion } from 'three';
// Kleine Starrkörper-Physik: Quader-Körper, Impulse mit Reibung, statische Hindernisse im Raster.
const a = new V3(), b = new V3(), c = new V3(), d = new V3(), e = new V3(), t1 = new V3(), rA = new V3(), rB = new V3(), vr = new V3(), J = new V3();
const qi = new Quaternion(), dq = new Quaternion();
export const G = 9.81;

export class Body {
  constructor(m, hx, hy, hz, inertia) {
    this.m = m; this.im = 1 / m; this.half = new V3(hx, hy, hz); this.off = new V3();
    const k = m / 3;
    this.I = inertia || new V3(k * (hy * hy + hz * hz), k * (hx * hx + hz * hz), k * (hx * hx + hy * hy));
    this.pos = new V3(); this.q = new Quaternion(); this.v = new V3(); this.w = new V3();
    this.rad = Math.sqrt(hx * hx + hy * hy + hz * hz);
    this.sleep = false; this.still = 0; this.mu = 0.6; this.bounce = 0.15; this.hit = null; this.car = null;
    this.pts = [];
    for (let i = 0; i < 8; i++) this.pts.push(new V3(i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz));
  }
  toWorld(l, out) { return out.copy(l).applyQuaternion(this.q).add(this.pos); }
  toLocal(p, out) { return out.copy(p).sub(this.pos).applyQuaternion(qi.copy(this.q).conjugate()); }
  dirLocal(p, out) { return out.copy(p).applyQuaternion(qi.copy(this.q).conjugate()); }
  invI(vec) { qi.copy(this.q).conjugate(); vec.applyQuaternion(qi); vec.x /= this.I.x; vec.y /= this.I.y; vec.z /= this.I.z; return vec.applyQuaternion(this.q); }
  velAt(p, out) { t1.copy(p).sub(this.pos); return out.copy(this.w).cross(t1).add(this.v); }
  impulse(j, p) { this.v.addScaledVector(j, this.im); t1.copy(p).sub(this.pos).cross(j); this.w.add(this.invI(t1)); }
  wake() { this.sleep = false; this.still = 0; }
  integrate(dt) {
    this.pos.addScaledVector(this.v, dt);
    const w = this.w, l = w.length();
    if (l > 25) w.multiplyScalar(25 / l);
    if (l > 1e-5) { dq.setFromAxisAngle(t1.copy(w).multiplyScalar(1 / l), Math.min(l, 25) * dt); this.q.premultiply(dq).normalize(); }
  }
}

// Kontakt lösen. n zeigt auf A. B = null: unbewegliche Welt. Liefert Aufprallgeschwindigkeit.
export function contact(A, B, p, n, depth, mu, bounce) {
  A.velAt(p, vr); if (B) vr.sub(B.velAt(p, e));
  const vn = vr.dot(n);
  const corr = Math.max(0, depth - 0.01) * 0.3;
  if (B) { const s = A.im / (A.im + B.im); A.pos.addScaledVector(n, corr * s); B.pos.addScaledVector(n, -corr * (1 - s)); }
  else A.pos.addScaledVector(n, corr);
  if (vn >= 0) return 0;
  rA.copy(p).sub(A.pos); let k = A.im + A.invI(a.copy(rA).cross(n)).cross(rA).dot(n);
  if (B) { rB.copy(p).sub(B.pos); k += B.im + B.invI(a.copy(rB).cross(n)).cross(rB).dot(n); }
  const jn = -(1 + (vn < -1 ? bounce : 0)) * vn / k;
  J.copy(n).multiplyScalar(jn);
  // Reibung
  b.copy(vr).addScaledVector(n, -vn); const vt = b.length();
  if (vt > 1e-3) {
    b.multiplyScalar(1 / vt);
    let kt = A.im + A.invI(a.copy(rA).cross(b)).cross(rA).dot(b);
    if (B) kt += B.im + B.invI(a.copy(rB).cross(b)).cross(rB).dot(b);
    J.addScaledVector(b, -Math.min(mu * jn, vt / kt));
  }
  A.impulse(J, p); if (B) { J.negate(); B.impulse(J, p); }
  return -vn;
}

const CELL = 16;
export class Statics {
  constructor() { this.map = new Map(); this.stamp = 0; }
  key(i, j) { return i * 4096 + j; }
  // Quader: {x,z,yaw,hx,hz,y0,y1}  Zylinder: {x,z,r,y0,y1}
  add(o) {
    if (o.r === undefined) { o.c = Math.cos(o.yaw || 0); o.s = Math.sin(o.yaw || 0); o.R = Math.hypot(o.hx, o.hz); } else o.R = o.r;
    o.st = 0; o.cells = [];
    for (let i = Math.floor((o.x - o.R) / CELL); i <= Math.floor((o.x + o.R) / CELL); i++)
      for (let j = Math.floor((o.z - o.R) / CELL); j <= Math.floor((o.z + o.R) / CELL); j++) {
        const k = this.key(i, j); if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push(o); o.cells.push(k);
      }
    return o;
  }
  remove(o) { for (const k of o.cells) { const l = this.map.get(k), i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } }
  near(x, z, R, out) {
    out.length = 0; const st = ++this.stamp;
    for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++)
      for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) {
        const l = this.map.get(this.key(i, j)); if (!l) continue;
        for (const o of l) if (o.st !== st) { o.st = st; const q = R + o.R, dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz < q * q) out.push(o); }
      }
    return out;
  }
}
// Punkt in Hindernis? Setzt n (nach außen) und liefert Eindringtiefe, sonst 0
export function pointIn(o, p, n) {
  if (p.y > o.y1 || p.y < o.y0) return 0;
  const dx = p.x - o.x, dz = p.z - o.z;
  if (o.r !== undefined) { const l = Math.hypot(dx, dz); if (l >= o.r) return 0; n.set(dx / (l || 1), 0, dz / (l || 1)); return o.r - l; }
  const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  const px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz); if (px <= 0 || pz <= 0) return 0;
  const py = o.y1 - p.y;
  if (py < 0.35 && py < px && py < pz) { n.set(0, 1, 0); return py; }
  let nx = 0, nz = 0, dep; if (px < pz) { nx = Math.sign(lx) || 1; dep = px; } else { nz = Math.sign(lz) || 1; dep = pz; }
  n.set(nx * o.c + nz * o.s, 0, -nx * o.s + nz * o.c); return dep;
}
const n = new V3(), p = new V3(), l = new V3(), near = [];

// Punkt (Welt) im Quader des Körpers? n = Richtung aus dem Körper heraus
function pointInBody(B, p, n) {
  B.toLocal(p, l).sub(B.off);
  const dx = B.half.x - Math.abs(l.x), dy = B.half.y - Math.abs(l.y), dz = B.half.z - Math.abs(l.z);
  if (dx <= 0 || dy <= 0 || dz <= 0) return 0;
  if (dx < dy && dx < dz) n.set(Math.sign(l.x), 0, 0); else if (dy < dz) n.set(0, Math.sign(l.y), 0); else n.set(0, 0, Math.sign(l.z));
  n.applyQuaternion(B.q); return Math.min(dx, dy, dz);
}

export class World {
  constructor(ground, statics) { this.ground = ground; this.statics = statics; this.bodies = []; this.onBreak = null; }
  add(b) { this.bodies.push(b); return b; }
  remove(b) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  report(A, B, p, n, v, obj) { if (v > 0.6) { if (A.hit) A.hit(p, n, v, B, obj); if (B && B.hit) { d.copy(n).negate(); B.hit(p, d, v, A, null); } } }

  vsGround(A) {
    if (A.pos.y - A.rad - 0.6 > this.ground.max(A.pos.x, A.pos.z)) return;
    for (const lp of A.pts) {
      A.toWorld(lp, p); const h = this.ground.height(p.x, p.z, p.y + 0.6);
      if (p.y < h) { this.ground.normal(p.x, p.z, n); const v = contact(A, null, p, n, (h - p.y) * n.y, A.mu, A.bounce); this.report(A, null, p, n, v, 'boden'); }
    }
  }
  vsStatics(A) {
    this.statics.near(A.pos.x, A.pos.z, A.rad + 0.2, near);
    for (let i = near.length - 1; i >= 0; i--) {
      const o = near[i];
      if (A.pos.y - A.rad > o.y1 || A.pos.y + A.rad < o.y0) continue;
      let gone = false;
      const hit = (dep) => {
        // Umfahrbare Dinge (Laternen, Schilder) geben ab einer bestimmten Wucht nach
        if (o.breakP) {
          A.velAt(p, c); const vn = -c.dot(n);
          if (vn > 0 && vn * A.m > o.breakP) {
            J.copy(n).multiplyScalar(o.breakP * 0.45); A.impulse(J, p);
            this.report(A, null, p, n, Math.min(vn, 7) * 0.75, o); this.onBreak(o, p, c); gone = true; return;
          }
        }
        this.report(A, null, p, n, contact(A, null, p, n, dep, 0.45, 0.12), o);
      };
      if (o.r === undefined) {
        for (const lp of A.pts) { A.toWorld(lp, p); const dep = pointIn(o, p, n); if (dep) { hit(dep); if (gone) break; } }
        if (A.car && !gone) for (let k = 0; k < 4 && !gone; k++) {
          const lx = k & 1 ? o.hx : -o.hx, lz = k & 2 ? o.hz : -o.hz;
          p.set(o.x + lx * o.c + lz * o.s, Math.min(A.pos.y + 0.15, o.y1), o.z - lx * o.s + lz * o.c);
          const dep = pointInBody(A, p, n); if (dep) { n.negate(); n.y = 0; n.normalize(); hit(dep); }
        }
      } else {
        // Mast gegen Karosserie: nächster Punkt auf dem Quader
        const y = Math.min(A.pos.y + 0.1, o.y1);
        p.set(o.x, y, o.z); A.toLocal(p, l).sub(A.off);
        const H = A.half, cx = Math.max(-H.x, Math.min(H.x, l.x)), cy = Math.max(-H.y, Math.min(H.y, l.y)), cz = Math.max(-H.z, Math.min(H.z, l.z));
        let dep = 0;
        if (cx === l.x && cz === l.z) { dep = pointInBody(A, p, n); if (dep) { n.negate(); dep += o.r; } }
        else { n.set(cx - l.x, 0, cz - l.z); const L = n.length(); if (L < o.r && Math.abs(cy - l.y) < 0.1) { dep = o.r - L; n.multiplyScalar(1 / L).applyQuaternion(A.q); p.set(cx, cy, cz).add(A.off); A.toWorld(p, p); } }
        if (dep) { n.y = 0; n.normalize(); hit(dep); }
      }
    }
  }
  vsBody(A, B) {
    const R = A.rad + B.rad; if (d.copy(A.pos).sub(B.pos).lengthSq() > R * R) return;
    let any = false;
    for (const lp of A.pts) { A.toWorld(lp, p); const dep = pointInBody(B, p, n); if (dep) { any = true; this.wakeBoth(A, B); this.report(A, B, p, n, contact(A, B, p, n, dep, 0.4, 0.12), null); } }
    for (const lp of B.pts) { B.toWorld(lp, p); const dep = pointInBody(A, p, n); if (dep) { any = true; this.wakeBoth(A, B); this.report(B, A, p, n, contact(B, A, p, n, dep, 0.4, 0.12), null); } }
    return any;
  }
  wakeBoth(A, B) { if (A.v.lengthSq() + A.w.lengthSq() + B.v.lengthSq() + B.w.lengthSq() > 0.05) { if (A.sleep) A.wake(); if (B.sleep) B.wake(); } }

  step(dt) {
    const L = this.bodies;
    for (const A of L) {
      if (A.sleep) continue;
      A.v.y -= G * dt;
      if (A.car) A.car.forces(dt);
      A.v.multiplyScalar(1 - 0.02 * dt); A.w.multiplyScalar(1 - (A.car ? 0.15 : 0.6) * dt);
      A.integrate(dt);
      this.vsGround(A); this.vsStatics(A);
      const e = A.v.lengthSq() + A.w.lengthSq();
      if (e < 0.03) { A.still += dt; if (A.still > 0.7 && !(A.car && A.car.driver)) { A.sleep = true; A.v.set(0, 0, 0); A.w.set(0, 0, 0); } } else A.still = 0;
    }
    const W = this.wach || (this.wach = []); W.length = 0; for (let i = 0; i < L.length; i++) { L[i].ix = i; if (!L[i].sleep) W.push(L[i]); }
    for (const A of W) for (let j = 0; j < L.length; j++) { const B = L[j]; if (B === A || (!B.sleep && j < A.ix) || (A.debris && B.debris)) continue; const dx = A.pos.x - B.pos.x, R = A.rad + B.rad; if (dx < R && dx > -R) this.vsBody(A, B); }
  }
}
// Strahl gegen Quader-Körper; liefert Entfernung oder Infinity
const ro = new V3(), rd = new V3();
export function rayBody(B, o, dir, max) {
  B.toLocal(o, ro).sub(B.off); B.dirLocal(dir, rd); let t0 = 0, t1_ = max;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(rd[k]) < 1e-6) { if (Math.abs(ro[k]) > B.half[k]) return Infinity; continue; }
    let u = (-B.half[k] - ro[k]) / rd[k], v = (B.half[k] - ro[k]) / rd[k]; if (u > v) { const q = u; u = v; v = q; }
    t0 = Math.max(t0, u); t1_ = Math.min(t1_, v); if (t0 > t1_) return Infinity;
  }
  return t0;
}
