// Town plan. Streets form a grid in (u,v) space that is bent into the world by a smooth warp, so nothing runs perfectly straight.
import { clamp, lerp, smooth, fbm2, noise2 } from '../core/m.js';
export const SEA = 0, WALK = 4, CURB = .15;
export const AU = [-455, -345, -235, -125, -20, 85, 190, 300, 410], SV = [96, 8, -72, -152, -236, -320, -404];
export const AW = [11, 11, 15, 11, 16, 11, 15, 11, 13], SW = [18, 11, 11, 15, 11, 11, 13];
export const HARB = { u0: 440, u1: 640, v0: -60, v1: 190, y: 2.3 };
const NA = AU.length, NS = SV.length, W0 = AU[0] - AW[0] / 2 - WALK, W1 = AU[NA - 1] + AW[NA - 1] / 2 + WALK, V0 = SV[NS - 1] - SW[NS - 1] / 2 - WALK, V1 = SV[0] + SW[0] / 2;
export const CITY = { u0: W0, u1: W1, v0: V0, v1: V1, prom: 126 };

export const warp = (u, v) => [u + 10 * Math.sin(v / 95), v + 9 * Math.sin(u / 120 + .6)];
export function unwarp(x, z) { let u = x, v = z; for (let i = 0; i < 4; i++) { const a = x - 10 * Math.sin(v / 95); v = z - 9 * Math.sin(u / 120 + .6); u = a; } return [u, v]; }
/** rotation.y of something aligned with +u at (u,v) */
export const turnU = u => -Math.atan(9 / 120 * Math.cos(u / 120 + .6));
export const turnV = v => Math.atan(10 / 95 * Math.cos(v / 95));

/** streets level, before kerbs */
export function elev(u, v) { const k = smooth(60, -60, v); return 2.4 + 7 * smooth(60, -420, v) + (k ? 1.3 * Math.sin(u / 75 + 1) * Math.sin(v / 70) * k : 0); }

// ---- the hill road
const HILL = [[-235, -404], [-236, -432], [-214, -478], [-160, -503], [-128, -543], [-170, -583], [-232, -608], [-216, -653], [-142, -668], [-62, -652], [8, -690], [70, -662], [62, -602], [108, -560], [166, -522], [184, -472], [190, -434], [190, -404]];
const cat = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function rawHill(u, v) {
  const dn = V0 - v, dw = W0 - u, a = Math.min(1, smooth(0, 300, dn) * 1 + .62 * smooth(0, 250, dw) * smooth(130, -30, v)); if (a <= 0) return 0;
  const n = fbm2(u / 190 + 3, v / 190, 4, 7) * .5 + .5, r = 1 - Math.abs(noise2(u / 120, v / 120 + 5, 3)); return a * (22 + 95 * n * (.55 + .6 * r));
}
export const hillRoad = [];
{
  const P = HILL; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4)); for (let k = 0; k < n; k++) hillRoad.push({ u: cat(a[0], b[0], c[0], d[0], k / n), v: cat(a[1], b[1], c[1], d[1], k / n) }); }
  hillRoad.push({ u: 190, v: -404 }); const N = hillRoad.length; for (const p of hillRoad) p.h = elev(p.u, Math.max(p.v, V0)) + rawHill(p.u, p.v) * .8;
  for (let q = 0; q < 2600; q++) for (let i = 1; i < N - 1; i++) { if (hillRoad[i].v > V0) { hillRoad[i].h = elev(hillRoad[i].u, hillRoad[i].v); continue; } hillRoad[i].h += ((hillRoad[i - 1].h + hillRoad[i + 1].h) / 2 - hillRoad[i].h) * .8; }
}
const HG = new Map(), hk = (a, b) => (a + 200) * 1000 + b + 200;
hillRoad.forEach((p, i) => { const a = Math.floor(p.u / 24), b = Math.floor(p.v / 24); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) { const k = hk(a + x, b + y); (HG.get(k) || HG.set(k, []).get(k)).push(i); } });
/** distance to the hill road and its height there */
export function nearHill(u, v) {
  const L = HG.get(hk(Math.floor(u / 24), Math.floor(v / 24))); if (!L) return null; let best = 1e9, h = 0;
  for (const i of L) { const a = hillRoad[i], b = hillRoad[i + 1]; if (!b) continue; const dx = b.u - a.u, dz = b.v - a.v, t = clamp(((u - a.u) * dx + (v - a.v) * dz) / (dx * dx + dz * dz)), d = Math.hypot(u - a.u - dx * t, v - a.v - dz * t); if (d < best) { best = d; h = lerp(a.h, b.h, t); } }
  return { d: best, h };
}
export const HILL_W = 4.6;
const BEACH = [[126, 2.0], [134, 1.75], [152, 1.35], [172, .5], [183, 0], [196, -.95], [215, -2.4], [260, -6], [340, -11], [430, -15], [900, -26]];
function beach(v) { for (let i = 1; i < BEACH.length; i++) if (v < BEACH[i][0]) { const a = BEACH[i - 1], b = BEACH[i]; return lerp(a[1], b[1], inv(a[0], b[0], v)); } return -26; }
const inv = (a, b, x) => clamp((x - a) / (b - a));

/** everything that is not street or block */
export function terrain(u, v) {
  const { u0, u1, v0, v1 } = HARB;
  if (v > CITY.v1) { const land = beach(v) + (v < 185 ? noise2(u / 9, v / 9, 2) * .10 + noise2(u / 31, v / 31, 4) * .16 : noise2(u / 14, v / 14, 5) * .25); if (v < CITY.prom && u < u0) return u < 432 ? elev(u, v) + CURB : lerp(elev(432, v) + CURB, HARB.y, (u - 432) / (u0 - 432)); if (u < 418) return land + (u < W0 ? rawHill(u, v) * smooth(150, 105, v) : 0); if (u < u0 || v > v1 || u > u1) return Math.min(land, lerp(land, -9, smooth(418, u0, u))); return HARB.y; }
  if (u > W1) { if (u > u1 + 0) return -9 + smooth(-180, -330, v) * 14 + rawHill(u, v); const b = lerp(elev(W1, v) + CURB, HARB.y, smooth(W1, u0, u)); if (v > v0) return b; return lerp(b, elev(W1, v) + CURB, smooth(v0, v0 - 60, v)) + (v < V0 ? rawHill(u, v) : 0); }
  const b = elev(clamp(u, W0, W1), Math.max(v, V0)) + CURB + rawHill(u, v), r = v < V0 + 2 ? nearHill(u, v) : null;
  if (r) { if (r.d < HILL_W + .8) return r.h; return lerp(r.h, b, smooth(HILL_W + .8, 24, r.d)); } return b;
}
/** extra floors: piers, quays, ramps. {x,z,ry,hx,hz,top(lx,lz)} */
/** land behind an upright quay wall: the sea in front of it is deep right up to the stone, so no surf there */
export const behindQuay = (u, v) => u > HARB.u0 - 1 && u < HARB.u1 + 1 && v > HARB.v0 - 120 && v < HARB.v1 + 1 || u > 416 && u < HARB.u0 && v > 96 && v < 127;
export const decks = [];
/** ladders on the quay walls: {x,z = the wall, nx,nz = out over the water, y = top of the quay, n = number of rungs} */
export const ladders = [], STEP = .30, OUT = .17, HALF = .27, TOP = .14, rungY = (L, i) => L.y - TOP - (L.n - 1 - i) * STEP;
const near = (a, x) => { let k = 0, d = 1e9; for (let i = 0; i < a.length; i++) { const q = Math.abs(a[i] - x); if (q < d) { d = q; k = i; } } return k; };
/** where am I in the grid: {i,j} = block, road = 'a' | 's' | 'x' | null */
export function place(u, v) {
  if (u < W0 || u > W1 || v < V0 || v > CITY.prom) return { out: true, road: null }; const i = near(AU, u), j = near(SV, v), a = Math.abs(u - AU[i]) < AW[i] / 2 && v < SV[0] + SW[0] / 2 && v > SV[NS - 1] - SW[NS - 1] / 2, s = Math.abs(v - SV[j]) < SW[j] / 2 && u > AU[0] - AW[0] / 2 && u < AU[NA - 1] + AW[NA - 1] / 2;
  return { i, j, road: a && s ? 'x' : a ? 'a' : s ? 's' : null };
}
export function groundUV(u, v) {
  if (u >= W0 && u <= W1 && v >= V0 && v <= V1) { const p = place(u, v), e = elev(u, v); if (p.road) return e; const R = 4, du = Math.abs(u - AU[p.i]) - AW[p.i] / 2, dv = Math.abs(v - SV[p.j]) - SW[p.j] / 2; if (du < R && dv < R && du > 0 && dv > 0 && Math.hypot(R - du, R - dv) > R) return e; return e + CURB; }
  return terrain(u, v);
}
/** height of the walkable surface at a world position; y limits which deck counts (under a pier the sea bed is the floor) */
export function ground(x, z, y = 1e9) {
  const [u, v] = unwarp(x, z); let h = groundUV(u, v);
  for (const d of decks) { const dx = x - d.x, dz = z - d.z; if (Math.abs(dx) > d.r || Math.abs(dz) > d.r) continue; const c = Math.cos(d.ry), s = Math.sin(d.ry), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) <= d.hx && Math.abs(lz) <= d.hz) { const t = d.top ? d.top(lx, lz) : d.y; if (t < y + .6 && t > h) h = t; } }
  return h;
}
export const PIER = { u: -20, v0: 126, v1: 352, w: 24, y: 4.6 }, PIER9 = { u: 565, v0: 190, v1: 330, w: 34, y: HARB.y };
/** zone of block i,j */
export const ZONES = [ // rows j = 0 (beach) .. 5 (north), columns west -> east
  ['deco', 'deco', 'deco', 'plaza', 'deco', 'deco', 'deco', 'park2'],
  ['flat', 'deco', 'shops', 'tower', 'tower', 'shops', 'shops', 'depot'],
  ['villa', 'flat', 'park', 'tower', 'tower', 'tower', 'shops', 'depot'],
  ['villa', 'flat', 'shops', 'tower', 'city', 'tower', 'flat', 'depot'],
  ['villa', 'villa', 'flat', 'city', 'city', 'shops', 'flat', 'depot'],
  ['villa', 'villa', 'flat', 'shops', 'flat', 'shops', 'flat', 'flat']];
