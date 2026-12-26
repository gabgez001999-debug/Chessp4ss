// The street graph: lanes, turns, stop lines, parking bays, routes. Works in (u,v) town coordinates and hands out world points.
import { AU, SV, AW, SW, WALK, CITY, PIER, warp, unwarp, ground, hillRoad } from '../world/layout.js';
import { clamp, lerp, hash, rnd } from '../core/m.js';
export const NA = AU.length, NS = SV.length;
// directions: 0 east, 1 north, 2 west, 3 south; row j counts northwards
const DU = [1, 0, -1, 0], DJ = [0, 1, 0, -1];
export const nid = (i, j) => j * NA + i;
export const nodeW = (i, j) => warp(AU[i], SV[j]);
export const step = (i, j, d) => { const a = i + DU[d], b = j + DJ[d]; return a >= 0 && a < NA && b >= 0 && b < NS ? [a, b] : null; };
const edges = new Map();
/** the street leaving node (i,j) in direction d */
export function edge(i, j, d) {
  const k = nid(i, j) * 4 + d; if (edges.has(k)) return edges.get(k); const n = step(i, j, d); let e = null;
  if (n) { const ew = d % 2 === 0, w = ew ? SW[j] : AW[i], L = ew ? Math.abs(AU[n[0]] - AU[i]) - AW[n[0]] / 2 - AW[i] / 2 : Math.abs(SV[n[1]] - SV[j]) - SW[n[1]] / 2 - SW[j] / 2; const H = w / 2, wide = w >= 15; e = { k, i, j, d, to: n, L, H, wide, lanes: wide ? [1.85, ((H - 1) * .5 + .2 + H - .45) / 2] : [(H - 2.3) / 2], ph: ew ? 1 : 0 }; }
  edges.set(k, e); return e;
}
/** town coordinates of a point on a lane, s metres after the junction */
export function lanePt(e, off, s, out = [0, 0]) {
  const { i, j, d } = e; if (d === 0) { out[0] = AU[i] + AW[i] / 2 + s; out[1] = SV[j] + off; } else if (d === 2) { out[0] = AU[i] - AW[i] / 2 - s; out[1] = SV[j] - off; } else if (d === 1) { out[0] = AU[i] + off; out[1] = SV[j] - SW[j] / 2 - s; } else { out[0] = AU[i] - off; out[1] = SV[j] + SW[j] / 2 + s; } return out;
}
export const laneYaw = (e, s = 0) => { const a = warp(...lanePt(e, 0, s)), b = warp(...lanePt(e, 0, s + 1)); return Math.atan2(b[0] - a[0], b[1] - a[1]); };
/** nearest street to a world point: {e, s, off} with e chosen so that `yaw` (if given) runs along it */
export function nearest(x, z, yaw) {
  const [u, v] = unwarp(x, z); let best = null, bd = 1e9; for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) for (const d of [0, 1]) { const e = edge(i, j, d); if (!e) continue; let s, o; if (d === 0) { s = u - AU[i] - AW[i] / 2; o = v - SV[j]; } else { s = SV[j] - SW[j] / 2 - v; o = u - AU[i]; } const c = clamp(s, 0, e.L), D = Math.hypot(s - c, o); if (D < bd) { bd = D; best = { e, s: c, off: o, d: D }; } }
  if (yaw !== undefined && best) { const y = laneYaw(best.e, best.s), diff = Math.cos(y - yaw); if (diff < 0) { const n = best.e.to, r = edge(n[0], n[1], (best.e.d + 2) % 4); best = { e: r, s: best.e.L - best.s, off: -best.off, d: best.d }; } } return best;
}
/** a path that keeps growing at its head: lanes joined by smooth turns, with stop lines on it */
export class Path {
  /** plan: the streets to take, one after the other; without one it wanders for ever */
  constructor(e, lane, s = 0, plan = null) { this.plan = plan && [...plan]; this.p = []; this.stops = []; this.len = 0; this.e = e; this.lane = lane; this.turns = []; this.addLane(e, lane, s, this.pickNext(e, lane)); }
  push(u, v) { const [x, z] = warp(u, v), n = this.p.length; if (n) { const q = this.p[n - 1], d = Math.hypot(x - q.x, z - q.z); if (d < .05) return; this.len += d; } this.p.push({ x, z, s: this.len }); }
  pickNext(e, lane) { if (this.plan) return this.plan.shift() || null; const [i, j] = e.to, L = []; for (const [t, w] of [[0, 5], [3, lane === 0 && e.wide ? .4 : 3], [1, lane === 1 ? .15 : 2.2]]) { const d = (e.d + t) % 4, n = edge(i, j, d); if (n) L.push([n, w]); } if (!L.length) { return edge(i, j, (e.d + 2) % 4); } let r = rnd() * L.reduce((a, b) => a + b[1], 0); for (const [n, w] of L) if ((r -= w) <= 0) return n; return L[0][0]; }
  addLane(e, lane, s0, next) {
    const off = e.lanes[Math.min(lane, e.lanes.length - 1)], trim = next && next.d !== e.d ? 3 : 0, end = e.L - trim, q = [0, 0], n = Math.max(1, Math.ceil((end - s0) / 5)); for (let i = 0; i <= n; i++) { lanePt(e, off, lerp(s0, end, i / n), q); this.push(q[0], q[1]); if (s0 < e.L - 6 && i === n) this.stops.push({ s: this.len - (e.L - trim - (e.L - 5.6)) , ph: e.ph, e }); }
    const st = this.stops[this.stops.length - 1]; if (st && st.e === e) { st.s = this.len - Math.max(0, 5.6 - trim); } this.last = { e, lane, next };
  }
  extend() {
    const { e, lane, next } = this.last; if (!next) return false; const turn = (next.d - e.d + 4) % 4, nl = next.lanes.length > 1 ? (turn === 3 ? 1 : turn === 1 ? 0 : lane) : 0, a = lanePt(e, e.lanes[Math.min(lane, e.lanes.length - 1)], e.L - (turn ? 3 : 0)), b = lanePt(next, next.lanes[nl], turn ? 3 : 0); const c = lanePt(e, e.lanes[Math.min(lane, e.lanes.length - 1)], e.L + 1), f = lanePt(next, next.lanes[nl], -1); const da = [c[0] - a[0], c[1] - a[1]], db = [b[0] - f[0], b[1] - f[1]], na = Math.hypot(...da) || 1, nb = Math.hypot(...db) || 1, D = Math.hypot(b[0] - a[0], b[1] - a[1]) * (turn ? .62 : .33);
    const s0 = this.len; const n = turn ? 9 : 4; for (let i = 1; i <= n; i++) { const t = i / n, w = 1 - t, k0 = w * w * w, k1 = 3 * w * w * t, k2 = 3 * w * t * t, k3 = t * t * t; this.push(k0 * a[0] + k1 * (a[0] + da[0] / na * D) + k2 * (b[0] - db[0] / nb * D) + k3 * b[0], k0 * a[1] + k1 * (a[1] + da[1] / na * D) + k2 * (b[1] - db[1] / nb * D) + k3 * b[1]); } if (turn) this.turns.push({ s0: s0 - 3, s1: this.len + 1, side: turn === 1 ? 1 : turn === 3 ? -1 : 0 });
    this.addLane(next, nl, turn ? 3 : 0, this.pickNext(next, nl)); return true;
  }
  /** point at distance s; needs s inside the known length */
  at(s, out = {}) { while (s > this.len - 1 && this.extend()); const p = this.p; let i = this.hint || 0; if (i >= p.length || p[i].s > s) i = 0; while (i < p.length - 2 && p[i + 1].s < s) i++; const a = p[i], b = p[i + 1] || a, t = clamp((s - a.s) / ((b.s - a.s) || 1)); out.x = lerp(a.x, b.x, t); out.z = lerp(a.z, b.z, t); out.dx = b.x - a.x; out.dz = b.z - a.z; const l = Math.hypot(out.dx, out.dz) || 1; out.dx /= l; out.dz /= l; return out; }
  /** move s to the closest point near the old one; forget what lies behind */
  track(s, x, z) { const p = this.p; let i = Math.max(0, (this.hint || 0) - 2), best = 1e9, r = s, bi = i; for (let n = 0; n < 9 && i < p.length - 1; n++, i++) { const a = p[i], b = p[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / L2), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; r = a.s + t * Math.sqrt(L2); bi = i; } } this.off = best; this.hint = bi; if (this.hint > 14) { p.splice(0, 8); this.hint -= 8; while (this.stops.length && this.stops[0].s < r - 20) this.stops.shift(); while (this.turns.length && this.turns[0].s1 < r - 5) this.turns.shift(); } return r; }
}
/** a fixed line of world points with the same interface */
export class Line { constructor(pts, loop) { this.p = []; this.stops = []; this.turns = []; this.len = 0; this.loop = loop; for (const [x, z] of pts) { const n = this.p.length; if (n) this.len += Math.hypot(x - this.p[n - 1].x, z - this.p[n - 1].z); this.p.push({ x, z, s: this.len }); } } extend() { return false; } }
/** a drivable line through town points [u, v, corner radius], with the corners rounded */
export function track(uv, step = 6) {
  const o = [], add = (u, v) => o.push(warp(u, v)), run = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let i = 1; i <= n; i++) add(lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)); }; let c = uv[0]; add(c[0], c[1]);
  for (let i = 1; i < uv.length - 1; i++) { const p = uv[i], q = uv[i + 1], a = uv[i - 1], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(q[0] - p[0], q[1] - p[1]), r = Math.min(p[2] ?? 11, la / 2, lb / 2), s = [p[0] + (a[0] - p[0]) / la * r, p[1] + (a[1] - p[1]) / la * r], e = [p[0] + (q[0] - p[0]) / lb * r, p[1] + (q[1] - p[1]) / lb * r]; run(c, s); for (let k = 1; k <= 7; k++) { const t = k / 7, w = 1 - t; add(w * w * s[0] + 2 * w * t * p[0] + t * t * e[0], w * w * s[1] + 2 * w * t * p[1] + t * t * e[1]); } c = e; }
  run(c, uv[uv.length - 1]); return new Line(o);
}
Line.prototype.at = Path.prototype.at; Line.prototype.track = function (s, x, z) { const p = this.p; let i = Math.max(0, (this.hint || 0) - 2), best = 1e9, r = s, bi = i; for (let n = 0; n < 12 && i < p.length - 1; n++, i++) { const a = p[i], b = p[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / L2), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; r = a.s + t * Math.sqrt(L2); bi = i; } } this.off = best; this.hint = bi; return r; };

// ---------------------------------------------------------------- parking bays
export const bays = [];
for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) for (const d of [0, 1]) {
  const e = edge(i, j, d); if (!e || e.wide) continue; const off = e.H - 1.18; for (let n = 2; n * 6.2 < e.L - 13; n++) { const s0 = n * 6.2; for (const side of [1, -1]) { const s = d === 0 ? s0 : e.L - s0, [u, v] = lanePt(e, off * side, s), h = hash(i * 97 + n * 13 + (side > 0 ? 7 : 0), j * 31 + d * 101); if (h > .42) continue; const [x, z] = warp(u, v); bays.push({ x, z, yaw: laneYaw(e, s) + (side > 0 ? 0 : Math.PI), h: h / .42, k: bays.length }); } }
}
const baygrid = new Map(); bays.forEach(b => { const k = Math.floor(b.x / 40) + ',' + Math.floor(b.z / 40); (baygrid.get(k) || baygrid.set(k, []).get(k)).push(b); });
export function baysNear(x, z, r, f) { const a0 = Math.floor((x - r) / 40), a1 = Math.floor((x + r) / 40), b0 = Math.floor((z - r) / 40), b1 = Math.floor((z + r) / 40); for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (const q of baygrid.get(a + ',' + b) || []) if (Math.hypot(q.x - x, q.z - z) < r) f(q); }

// ---------------------------------------------------------------- routes
const HILL = [nid(2, 6), nid(6, 6)], hillL = hillRoad.reduce((a, p, i) => i ? a + Math.hypot(p.u - hillRoad[i - 1].u, p.v - hillRoad[i - 1].v) : 0, 0);
// the harbour has no streets, only a road that leads there and room to drive: points to pass through
const QUAY = [[warp(420, 97)], [warp(474, 98)], [warp(560, 146), warp(567, 176)]], SEAM = warp(409, 96), [PX, PZ] = warp(PIER.u, PIER.v0), onPier = (x, z, m = 0) => z > PZ - m && Math.abs(x - PX) < PIER.w / 2 + m * .4, quay = (x, z) => { const [u, v] = unwarp(x, z); return u < 424 ? 0 : v > 184 ? 3 : u < 476 ? 1 : 2; };   // street, land bridge, yard, Pier 9
/** shortest way between two world points along the streets: [[x,z],...] */
export function route(ax, az, bx, bz) {
  const a = quay(ax, az), b = quay(bx, bz), via = a < b ? QUAY.slice(a, b).flat() : QUAY.slice(b, a).flat().reverse(), pa = onPier(ax, az, 22), pb = onPier(bx, bz); if (pa && pb) return [[ax, az], [bx, bz]]; if (pb) return [...route(ax, az, PX, PZ - 24), [PX, PZ], [bx, bz]]; if (onPier(ax, az)) return [[ax, az], [PX, PZ - 6], ...route(PX, PZ - 28, bx, bz)]; if (!a && !b) return streets(ax, az, bx, bz); return [...a ? [[ax, az]] : streets(ax, az, ...SEAM), ...via, ...b ? [[bx, bz]] : streets(...SEAM, bx, bz)];
}
function streets(ax, az, bx, bz) {
  const A = nearest(ax, az), B = nearest(bx, bz); if (!A || !B) return [[ax, az], [bx, bz]]; const pt = (q) => warp(...lanePt(q.e, 0, q.s)); if (A.e === B.e) return [[ax, az], pt(A), ...span(A.e, A.s, B.s), pt(B), [bx, bz]]; const N = NA * NS, D = new Float32Array(N).fill(1e9), P = new Int16Array(N).fill(-1), done = new Uint8Array(N); const ends = q => [[nid(q.e.i, q.e.j), q.s], [nid(...q.e.to), q.e.L - q.s]]; for (const [n, d] of ends(A)) D[n] = d + 6;
  const T = new Map(ends(B).map(([n, d]) => [n, d])); for (let c = 0; c < N; c++) { let b = -1; for (let n = 0; n < N; n++) if (!done[n] && D[n] < 1e8 && (b < 0 || D[n] < D[b])) b = n; if (b < 0) break; done[b] = 1; const i = b % NA, j = b / NA | 0; for (let d = 0; d < 4; d++) { const e = edge(i, j, d); if (!e) continue; const n = nid(...e.to), w = D[b] + e.L + 14; if (w < D[n]) { D[n] = w; P[n] = b; } } if (b === HILL[0] || b === HILL[1]) { const n = b === HILL[0] ? HILL[1] : HILL[0], w = D[b] + hillL; if (w < D[n]) { D[n] = w; P[n] = b; } } }
  let best = -1, bd = 1e9; for (const [n, d] of T) if (D[n] + d < bd) { bd = D[n] + d; best = n; } const seq = []; for (let n = best; n >= 0; n = P[n]) seq.unshift(n); const o = [[ax, az], pt(A)]; const f = seq[0], fs = nid(A.e.i, A.e.j) === f ? 0 : A.e.L; o.push(...span(A.e, A.s, fs)); seq.forEach((n, k) => { o.push(nodeW(n % NA, n / NA | 0)); const m = seq[k + 1]; if (m === undefined) return; if (HILL.includes(n) && HILL.includes(m)) { const L = n === HILL[0] ? hillRoad : [...hillRoad].reverse(); for (let q = 3; q < L.length - 3; q += 3) o.push(warp(L[q].u, L[q].v)); return; } const i = n % NA, j = n / NA | 0; for (let d = 0; d < 4; d++) { const e = edge(i, j, d); if (e && nid(...e.to) === m) o.push(...span(e, 0, e.L)); } }); const l = best, ls = nid(B.e.i, B.e.j) === l ? 0 : B.e.L; o.push(...span(B.e, ls, B.s), pt(B), [bx, bz]); return o;
}
function span(e, a, b) { const n = Math.ceil(Math.abs(b - a) / 12), o = []; for (let i = 1; i < n; i++) o.push(warp(...lanePt(e, 0, lerp(a, b, i / n)))); return o; }

// ---------------------------------------------------------------- pavements
/** closed walking loop round block (i,j), d metres from the kerb: returns f(s) -> {u,v,yaw} and its length */
export class Loop {
  constructor(i, j, d = 2.6) { const u0 = AU[i] + AW[i] / 2 + d, u1 = AU[i + 1] - AW[i + 1] / 2 - d, v1 = SV[j] - SW[j] / 2 - d, v0 = SV[j + 1] + SW[j + 1] / 2 + d; this.c = [u0, u1, v0, v1]; this.a = u1 - u0; this.b = v1 - v0; this.L = 2 * (this.a + this.b); this.i = i; this.j = j; }
  at(s, o = 0, out = {}) { s = ((s % this.L) + this.L) % this.L; const [u0, u1, v0, v1] = this.c, { a, b } = this; let u, v; if (s < a) { u = u0 + s; v = v0 + o; } else if (s < a + b) { u = u1 - o; v = v0 + s - a; } else if (s < 2 * a + b) { u = u1 - (s - a - b); v = v1 - o; } else { u = u0 + o; v = v1 - (s - 2 * a - b); } const [x, z] = warp(clamp(u, u0 + Math.max(o, 0) * 0, u1), v); out.x = x; out.z = z; return out; }
  near(x, z) { const [u, v] = unwarp(x, z), [u0, u1, v0, v1] = this.c, { a, b } = this, c = [[clamp(u - u0, 0, a), Math.abs(v - v0)], [a + clamp(v - v0, 0, b), Math.abs(u - u1)], [a + b + clamp(u1 - u, 0, a), Math.abs(v - v1)], [2 * a + b + clamp(v1 - v, 0, b), Math.abs(u - u0)]]; c.sort((p, q) => p[1] - q[1]); return c[0][0]; }
}
/** straight walks: seafront and pier, there and back */
export class Walk { constructor(pts) { this.l = new Line(pts); this.L = this.l.len * 2; } at(s, o = 0, out = {}) { s = ((s % this.L) + this.L) % this.L; const f = s > this.l.len; const q = this.l.at(clamp(f ? this.L - s : s, 0, this.l.len - .01), out), k = f ? -1 : 1; q.x += q.dz * -o * k; q.z += q.dx * o * k; return q; } near(x, z) { let b = 0, bd = 1e9; for (const p of this.l.p) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = p.s; } } return rnd() < .5 ? b : this.L - b; } }
export const walks = []; { const a = [], b = []; for (let u = -440; u <= 424; u += 12) a.push(warp(u, 113)); for (let v = PIER.v0 + 2; v < PIER.v1 - 24; v += 12) b.push([warp(PIER.u, PIER.v0)[0], warp(PIER.u, PIER.v0)[1] + v - PIER.v0]); walks.push(new Walk(a), new Walk(b)); }
export const loops = []; for (let i = 0; i < NA - 1; i++) for (let j = 0; j < NS - 1; j++) loops.push(new Loop(i, j));
export function loopsNear(x, z, r) { const [u, v] = unwarp(x, z), o = []; for (const l of loops) { const [u0, u1, v0, v1] = l.c, d = Math.hypot(u < u0 ? u0 - u : u > u1 ? u - u1 : Math.min(u - u0, u1 - u) * .5, v < v0 ? v0 - v : v > v1 ? v - v1 : Math.min(v - v0, v1 - v) * .5); if (d < r) o.push(l); } if (Math.abs(v - 113) < r && u > -470 && u < 450) o.push(walks[0], walks[0]); if (v > 100 && Math.abs(u - PIER.u) < r) o.push(walks[1]); return o; }
