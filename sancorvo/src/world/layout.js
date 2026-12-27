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
/** KN: the kerb line of the last street, where the hill road begins; RISE: how high it is when it has crossed the pavement */
export const hillRoad = [], KN = V0 + WALK, RISE = .165, HILL_W = 4.6, VERGE = .55;   // VERGE: the gravel edge beside the asphalt, this wide and 40 cm down
{
  const P = HILL, L = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4)); for (let k = 0; k < n; k++) L.push({ u: cat(a[0], b[0], c[0], d[0], k / n), v: cat(a[1], b[1], c[1], d[1], k / n) }); }
  L.push({ u: 190, v: -404 }); L.forEach((p, i) => { const q = L[i - 1]; if (q) for (const v of p.v < q.v ? [KN, V0] : [V0, KN]) if ((q.v - v) * (p.v - v) < 0) hillRoad.push({ u: lerp(q.u, p.u, (v - q.v) / (p.v - q.v)), v }); hillRoad.push(p); });
  const H = hillRoad, N = H.length, l = H.map((p, i) => i ? Math.hypot(p.u - H[i - 1].u, p.v - H[i - 1].v) : 0); for (const p of H) p.h = elev(p.u, Math.max(p.v, V0)) + rawHill(p.u, p.v) * .8;
  // flush with the street where it begins, then up to the height of the pavement
  for (const p of H) if (p.v > V0 - .01) p.h = elev(p.u, p.v) + lerp(-.05, RISE, clamp((KN - p.v) / WALK));
  for (let q = 0; q < 2600; q++) for (let i = 1; i < N - 1; i++) if (H[i].v < V0 - .01) H[i].h += ((H[i - 1].h * l[i + 1] + H[i + 1].h * l[i]) / (l[i] + l[i + 1]) - H[i].h) * .8;
  // as it is drawn: one row across the road at every point, the first and the last one along the kerb line. s = way along the asphalt
  let s = 0; for (const p of H) [p.x, p.z] = warp(p.u, p.v); H.forEach((p, i) => { const a = H[Math.max(0, i - 1)], b = H[Math.min(N - 1, i + 1)], k = 1 / Math.hypot(b.x - a.x, b.z - a.z); p.dx = (b.x - a.x) * k; p.dz = (b.z - a.z) * k; if (p.v > KN - .01) { const [x, z] = warp(p.u + 1, p.v), e = (i < N / 2 ? 1 : -1) / Math.hypot(x - p.x, z - p.z); p.dx = (z - p.z) * e; p.dz = -(x - p.x) * e; } if (i && p.v < KN + .01) s += Math.hypot(p.x - a.x, p.z - a.z) * (a.v < KN + .01 ? 1 : 0); p.s = s; });
  // the streets lean a little to one side: so does the road where it leaves them, k = metres up for each metre to the right
  for (const e of [0, 1]) { const L = e ? [...H].reverse() : H, n = L.findIndex(p => p.v < V0 + .01); for (let i = 0; i < n + 6; i++) { const p = L[i], q = L[Math.min(i, n)], h = o => elev(...unwarp(q.x - q.dz * o, q.z + q.dx * o)); p.k = (h(HILL_W) - h(-HILL_W)) / (2 * HILL_W) * clamp((n + 6 - i) / 6); } }
}
/** height of the asphalt or its gravel edge at a world position, exactly as drawn; i = the part of the road nearest to it */
function paved(x, z, i) {
  let h = null; for (let n = Math.max(0, i - 2); n < Math.min(hillRoad.length - 1, i + 3); n++) {
    const a = hillRoad[n], b = hillRoad[n + 1]; if (a.v > KN + .01 || b.v > KN + .01) continue; const edge = Math.max(a.v, b.v) < V0 + .01;
    for (const [o, q, c, d] of [[-HILL_W, 0, HILL_W, 0], ...(edge ? [[-HILL_W - VERGE, .4, -HILL_W, 0], [HILL_W, 0, HILL_W + VERGE, .4]] : [])]) {
      const P = (p, w, y) => [p.x - p.dz * w, p.z + p.dx * w, p.h + .05 - y + w * (p.k || 0)], A = P(a, o, q), B = P(a, c, d), C = P(b, o, q), D = P(b, c, d);
      for (const [e, f, g] of [[A, B, C], [B, D, C]]) { const t = (f[0] - e[0]) * (g[1] - e[1]) - (g[0] - e[0]) * (f[1] - e[1]), m = ((x - e[0]) * (g[1] - e[1]) - (g[0] - e[0]) * (z - e[1])) / t, r = ((f[0] - e[0]) * (z - e[1]) - (x - e[0]) * (f[1] - e[1])) / t; if (m >= -1e-4 && r >= -1e-4 && m + r <= 1.0002) { const y = e[2] + m * (f[2] - e[2]) + r * (g[2] - e[2]); if (h === null || y > h) h = y; } }
    }
  } return h;
}
const HG = new Map(), hk = (a, b) => (a + 200) * 1000 + b + 200, REACH = 96;
hillRoad.forEach((p, i) => { const a = Math.floor(p.u / 48), b = Math.floor(p.v / 48); for (let x = -2; x < 3; x++) for (let y = -2; y < 3; y++) { const k = hk(a + x, b + y); (HG.get(k) || HG.set(k, []).get(k)).push(i); } });
/** the hill road seen from here: d = how far to its middle, h = its height there, i = which part of it, m = a mean over all its parts nearby, the closest counting most, so that the ground between two bends has no step */
export function nearHill(u, v) {
  const L = HG.get(hk(Math.floor(u / 48), Math.floor(v / 48))); if (!L) return null; let best = 1e9, h = 0, W = 0, M = 0, n = 0;
  for (const i of L) { const a = hillRoad[i], b = hillRoad[i + 1]; if (!b) continue; const dx = b.u - a.u, dz = b.v - a.v, t = clamp(((u - a.u) * dx + (v - a.v) * dz) / (dx * dx + dz * dz)), x = u - a.u - dx * t, z = v - a.v - dz * t, d2 = x * x + z * z, H = a.h + (b.h - a.h) * t, w = 1 / (d2 * d2 * d2 + .02); W += w; M += w * H; if (d2 < best) { best = d2; h = H; n = i; } } best = Math.sqrt(best); return best > REACH ? null : { d: best, h, m: M / W, i: n };
}
/** the hills make room for the road: a flat shoulder, then gently up and gently down. o: raw height */
function shoulder(u, v, o, r) { const e = Math.max(0, r.d - HILL_W - 3.4), q = e * (1 + .3 * noise2(u / 26, v / 26, 6) * clamp(e / 12)), hi = r.m + q * (.40 + q * .009), lo = r.m - q * (.44 + q * .006), k = Math.min(7, e * .45) + 1e-6, t = clamp(.5 + .5 * (hi - o) / k), a = lerp(hi, o, t) - k * t * (1 - t), s = clamp(.5 + .5 * (a - lo) / k); return lerp(lerp(lo, a, s) + k * s * (1 - s), o, smooth(70, REACH, r.d)); }
/** the two gaps in the pavement where the hill road leaves the town: their middle (u) and half their width */
export const MOUTH = [0, 1].map(e => { const [a, b] = e ? hillRoad.slice(-3) : hillRoad.slice(1).filter(p => p.v < KN + .01).slice(0, 2); return (a.u + b.u) / 2; }), MOUTH_W = 5.5;
/** the asphalt between the hill road and the pavement there */
export const mouth = (u, v) => { const m = Math.min(...MOUTH.map(a => Math.abs(u - a))); const q = 1 - clamp((m - 4.55) / (MOUTH_W - 4.55)); return elev(u, v) + (RISE + .05 * q) * clamp((KN - v) / WALK) - .03 * q; };
const BEACH = [[126, 2.0], [134, 1.75], [152, 1.35], [172, .5], [183, 0], [196, -.95], [215, -2.4], [260, -6], [340, -11], [430, -15], [900, -26]];
function beach(v) { for (let i = 1; i < BEACH.length; i++) if (v < BEACH[i][0]) { const a = BEACH[i - 1], b = BEACH[i]; return lerp(a[1], b[1], inv(a[0], b[0], v)); } return -26; }
const inv = (a, b, x) => clamp((x - a) / (b - a));

/** everything that is not street or block */
export function terrain(u, v) {
  const { u0, u1, v0, v1 } = HARB;
  if (v > CITY.v1) { const land = beach(v) + (v < 185 ? noise2(u / 9, v / 9, 2) * .10 + noise2(u / 31, v / 31, 4) * .16 : noise2(u / 14, v / 14, 5) * .25); if (v < CITY.prom && u < u0) return u < 432 ? elev(u, v) + CURB : lerp(elev(432, v) + CURB, HARB.y, (u - 432) / (u0 - 432)); if (u < 418) return land + (u < W0 ? rawHill(u, v) * smooth(150, 105, v) : 0); if (u < u0 || v > v1 || u > u1) return Math.min(land, lerp(land, -9, smooth(418, u0, u))); return HARB.y; }
  if (u > W1) { if (u > u1 + 0) return -9 + smooth(-180, -330, v) * 14 + rawHill(u, v); const b = lerp(elev(W1, v) + CURB, HARB.y, smooth(W1, u0, u)); if (v > v0) return b; return lerp(b, elev(W1, v) + CURB, smooth(v0, v0 - 60, v)) + (v < V0 ? rawHill(u, v) : 0); }
  const b = elev(clamp(u, W0, W1), Math.max(v, V0)) + CURB + rawHill(u, v), r = v < V0 + 2 ? nearHill(u, v) : null;
  return r ? r.d <= HILL_W ? r.h + .05 : shoulder(u, v, b, r) : b;
}
/** the ground under and beside the hill road: it stays a little below the asphalt */
export function bed(u, v) { const r = nearHill(u, v); return r && r.d < HILL_W + .5 ? r.m - (v < V0 - 1 ? .3 : .02) : terrain(u, v); }
/** the ground outside the town as it is drawn. Feet and things stand on these triangles, not on the formula behind them. {u,v = corner, a,b = cell, nu,nv, H = heights with one row more all round, F = fine cells: 5 x 5 heights} */
export const relief = [];
const tri = (p, q, r, s, x, y, odd) => odd ? y > x ? p + y * (r - p) + x * (s - r) : p + x * (q - p) + y * (s - q) : x + y <= 1 ? p + x * (q - p) + y * (r - p) : s + (1 - x) * (r - s) + (1 - y) * (q - s);
function drawn(u, v) {
  for (const P of relief) {
    let x = (u - P.u) / P.a, y = (v - P.v) / P.b; if (x < 0 || y < 0 || x > P.nu || y > P.nv) continue; const i = Math.min(P.nu - 1, x | 0), j = Math.min(P.nv - 1, y | 0), F = P.F?.get(j * P.nu + i); x -= i; y -= j;
    if (F) { x *= 4; y *= 4; const a = Math.min(3, x | 0), b = Math.min(3, y | 0), n = b * 5 + a; return tri(F[n], F[n + 1], F[n + 5], F[n + 6], x - a, y - b, (a + b) & 1); }
    const W = P.nu + 3, n = (j + 1) * W + i + 1, H = P.H; return tri(H[n], H[n + 1], H[n + W], H[n + W + 1], x, y, (i + j) & 1);
  }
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
  const r = v < KN ? nearHill(u, v) : null, h = r && r.d < HILL_W + VERGE + 1 ? paved(...warp(u, v), r.i) : null;
  if (u >= W0 && u <= W1 && v >= V0 && v <= V1) {
    if (h !== null) return h; const e = elev(u, v); if (v < KN) return MOUTH.some(m => Math.abs(u - m) < MOUTH_W) ? mouth(u, v) : e + CURB; const p = place(u, v); if (p.road) return e; const R = 4, du = Math.abs(u - AU[p.i]) - AW[p.i] / 2, dv = Math.abs(v - SV[p.j]) - SW[p.j] / 2; if (du < R && dv < R && du > 0 && dv > 0 && u > W0 + WALK && u < W1 - WALK && Math.hypot(R - du, R - dv) > R) return e; return e + CURB;
  }
  const g = drawn(u, v) ?? terrain(u, v); return h !== null && h > g ? h : g;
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
