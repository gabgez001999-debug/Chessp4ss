// Small maths kit. Quaternions/vectors live in flat Float32Arrays, `o` = offset.
export const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = t => t * t * (3 - 2 * t);
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const wrap = a => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
export const dampAngle = (a, b, k, dt) => a + wrap(b - a) * (1 - Math.exp(-k * dt));
export const sign = x => x < 0 ? -1 : 1;
export const hyp = Math.hypot;

/** Deterministic random generator (mulberry32). */
export function rng(seed = 1) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = a => a[Math.floor(f() * a.length)];
  f.chance = p => f() < p;
  return f;
}
export const rnd = rng((Date.now() & 0xffffff) || 1);
export const hash = (x, y = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

/** Smooth 1D noise, handy for camera shake and idle motion. */
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i, seed), hash(i + 1, seed), u) * 2 - 1;
}
export function noise2(x, y, seed = 0) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const h = (a, b) => hash(a + seed * 131, b);
  return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) * 2 - 1;
}
export function fbm2(x, y, oct = 4, seed = 0) { let a = .5, s = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, y, seed + i); x *= 2.03; y *= 2.03; a *= .5; } return s; }

// ---- quaternion helpers on flat arrays
export function qMul(r, ro, a, ao, b, bo) {
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  r[ro] = ax * bw + aw * bx + ay * bz - az * by;
  r[ro + 1] = ay * bw + aw * by + az * bx - ax * bz;
  r[ro + 2] = az * bw + aw * bz + ax * by - ay * bx;
  r[ro + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** r = conj(a) * b */
export function qInvMul(r, ro, a, ao, b, bo) {
  const ax = -a[ao], ay = -a[ao + 1], az = -a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  r[ro] = ax * bw + aw * bx + ay * bz - az * by;
  r[ro + 1] = ay * bw + aw * by + az * bx - ax * bz;
  r[ro + 2] = az * bw + aw * bz + ax * by - ay * bx;
  r[ro + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qRot(r, ro, q, qo, x, y, z) {
  const qx = q[qo], qy = q[qo + 1], qz = q[qo + 2], qw = q[qo + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  r[ro] = x + qw * tx + qy * tz - qz * ty;
  r[ro + 1] = y + qw * ty + qz * tx - qx * tz;
  r[ro + 2] = z + qw * tz + qx * ty - qy * tx;
}
export function qAxis(r, ro, x, y, z, ang) {
  const s = Math.sin(ang / 2); r[ro] = x * s; r[ro + 1] = y * s; r[ro + 2] = z * s; r[ro + 3] = Math.cos(ang / 2);
}
/** Shortest rotation from unit vector a to unit vector b. */
export function qFromTo(r, ro, ax, ay, az, bx, by, bz) {
  let w = ax * bx + ay * by + az * bz + 1, x, y, z;
  if (w < 1e-5) { w = 0; if (Math.abs(ax) > Math.abs(az)) { x = -ay; y = ax; z = 0; } else { x = 0; y = -az; z = ay; } }
  else { x = ay * bz - az * by; y = az * bx - ax * bz; z = ax * by - ay * bx; }
  const l = 1 / Math.hypot(x, y, z, w); r[ro] = x * l; r[ro + 1] = y * l; r[ro + 2] = z * l; r[ro + 3] = w * l;
}
export function qNlerp(r, ro, a, ao, b, bo, t) {
  const d = a[ao] * b[bo] + a[ao + 1] * b[bo + 1] + a[ao + 2] * b[bo + 2] + a[ao + 3] * b[bo + 3];
  const u = 1 - t, v = d < 0 ? -t : t;
  let x = a[ao] * u + b[bo] * v, y = a[ao + 1] * u + b[bo + 1] * v, z = a[ao + 2] * u + b[bo + 2] * v, w = a[ao + 3] * u + b[bo + 3] * v;
  const l = 1 / (Math.hypot(x, y, z, w) || 1); r[ro] = x * l; r[ro + 1] = y * l; r[ro + 2] = z * l; r[ro + 3] = w * l;
}
/** Rotation from an orthonormal basis (columns x,y,z). */
export function qBasis(r, ro, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
  const t = xx + yy + zz; let x, y, z, w;
  if (t > 0) { const s = .5 / Math.sqrt(t + 1); w = .25 / s; x = (yz - zy) * s; y = (zx - xz) * s; z = (xy - yx) * s; }
  else if (xx > yy && xx > zz) { const s = 2 * Math.sqrt(1 + xx - yy - zz); w = (yz - zy) / s; x = .25 * s; y = (yx + xy) / s; z = (zx + xz) / s; }
  else if (yy > zz) { const s = 2 * Math.sqrt(1 + yy - xx - zz); w = (zx - xz) / s; x = (yx + xy) / s; y = .25 * s; z = (zy + yz) / s; }
  else { const s = 2 * Math.sqrt(1 + zz - xx - yy); w = (xy - yx) / s; x = (zx + xz) / s; y = (zy + yz) / s; z = .25 * s; }
  r[ro] = x; r[ro + 1] = y; r[ro + 2] = z; r[ro + 3] = w;
}

/** Critically damped spring for scalars. */
const O_ = [0, 0];
/** damped spring back to rest, exact for a step of any length (far away people move in long ones, and Euler would blow up). k stiffness, c damping; gives [x, v] */
export function ring(x, v, k, c, dt) { const h = c / 2, w = Math.sqrt(Math.max(k - h * h, 1e-6)), e = Math.exp(-h * dt), s = Math.sin(w * dt), q = Math.cos(w * dt), b = (v + h * x) / w; O_[0] = e * (x * q + b * s); O_[1] = e * ((b * w - h * x) * q - (x * w + h * b) * s); return O_; }
export class Spring {
  constructor(x = 0, f = 4, z = 1) { this.x = x; this.v = 0; this.f = f; this.z = z; }
  step(t, dt) { const w = this.f * TAU, a = -w * w * (this.x - t) - 2 * this.z * w * this.v; this.v += a * dt; this.x += this.v * dt; return this.x; }
}
