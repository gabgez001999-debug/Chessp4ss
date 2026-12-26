// Works out how a hand closes around an object, using the real skin of the hand. Only run by tools/build_grips.mjs; the game reads the result.
import * as THREE from '../../vendor/three.js';
import { fleshOf } from './flesh.js';
import { HANDS, SHAPES } from './rig.js';
import { HOLD, FRAME, RIM } from './person.js';
import { clamp } from '../core/m.js';
const FI = ['in', 'mi', 'ri', 'pi'], len = Math.hypot;
const quat = (ax, an) => new THREE.Quaternion().setFromAxisAngle(ax, an);
export class Hand {
  constructor(model, s = 'R') {
    const d = this.d = model.def, F = this.F = fleshOf(model), H = this.H = d.hand[s], o = this.o = d.p('mi1' + s); this.s = s; this.sg = s === 'L' ? 1 : -1; this.f = {};
    const near = i => { const x = F.p[i * 3] - o.x, y = F.p[i * 3 + 1] - o.y, z = F.p[i * 3 + 2] - o.z; return x * H.f.x + y * H.f.y + z * H.f.z > -.078; };
    this.palm = F.by['hand' + s].V.filter(near); for (const f of ['th', ...FI]) { const b = d.idx[f + '1' + s]; this.f[f] = { b, V: [0, 1, 2].map(j => [...F.fing[s].V, ...(f === 'th' && !j ? this.palm : [])].filter(i => F.dom[i] === b + j || f === 'th' && !j && F.dom[i] < b && [0, 1, 2, 3].some(q => F.j[i * 4 + q] === b && F.w[i * 4 + q] > .1))), B: [0, 1, 2].map(j => new THREE.Vector3().fromArray(d.bind, (b + j) * 3)), tip: new THREE.Vector3().fromArray(d.tail, (b + 2) * 3) }; }
    this.P = this.palm.map(i => this.g(F.p[i * 3], F.p[i * 3 + 1], F.p[i * 3 + 2]));
  }
  g(x, y, z) { const { H, o } = this; x -= o.x; y -= o.y; z -= o.z; return [x * H.side.x + y * H.side.y + z * H.side.z, x * H.palm.x + y * H.palm.y + z * H.palm.z, x * H.f.x + y * H.f.y + z * H.f.z]; }
  /** bone rotations and joints of one finger */
  pose(f, a) { const K = this.f[f], X = this.H.fingers[f], q = quat(X.spread, a[0] * this.sg).multiply(quat(X.flex, a[1])), Q = [q], J = [K.B[0].clone()]; for (let j = 1; j < 3; j++) { J.push(K.B[j].clone().sub(K.B[j - 1]).applyQuaternion(Q[j - 1]).add(J[j - 1])); Q.push(Q[j - 1].clone().multiply(quat(X.flex, a[j + 1]))); } J.push(K.tip.clone().sub(K.B[2]).applyQuaternion(Q[2]).add(J[2])); return { Q, J, b: K.b }; }
  /** skinned vertices of phalanx j.. in the grip frame, handed to fn(x,y,z,j) */
  verts(f, T, j0, fn, step = 1) {
    const { p, j: J, w } = this.F, K = this.f[f], v = new THREE.Vector3(); for (let j = j0; j < 3; j++) { const V = K.V[j]; for (let n = 0; n < V.length; n += step) { const i = V[n]; let X = 0, Y = 0, Z = 0; for (let q = 0; q < 4; q++) { const k = w[i * 4 + q]; if (!k) continue; const e = J[i * 4 + q] - T.b; if (e >= 0 && e < 3) { v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).sub(K.B[e]).applyQuaternion(T.Q[e]).add(T.J[e]); X += v.x * k; Y += v.y * k; Z += v.z * k; } else { X += p[i * 3] * k; Y += p[i * 3 + 1] * k; Z += p[i * 3 + 2] * k; } } const g = this.g(X, Y, Z); fn(g[0], g[1], g[2], j); } }
  }
  deep(f, a, S, j0 = 0, step = 1) { let m = 9; this.verts(f, this.pose(f, a), j0, (x, y, z) => { const d = S(x, y, z); if (d < m) m = d; }, step); return m; }
  /** capsules of solved fingers, so the thumb goes around them */
  caps(g, only = FI) { const L = []; for (const f of only) { const T = this.pose(f, g[f]), J = T.J.map(p => this.g(p.x, p.y, p.z)); const R = [[], [], []]; this.verts(f, T, 0, (x, y, z, j) => { const A = J[j], B = J[j + 1], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l2 = u[0] ** 2 + u[1] ** 2 + u[2] ** 2, t = clamp(((x - A[0]) * u[0] + (y - A[1]) * u[1] + (z - A[2]) * u[2]) / l2); R[j].push(len(x - A[0] - u[0] * t, y - A[1] - u[1] * t, z - A[2] - u[2] * t)); }); for (let j = 0; j < 3; j++) { R[j].sort((a, b) => a - b); L.push([J[j], J[j + 1], R[j][Math.floor(R[j].length * .8)] || .009]); } } return (x, y, z) => { let m = 9; for (const [A, B, r] of L) { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], t = clamp(((x - A[0]) * ux + (y - A[1]) * uy + (z - A[2]) * uz) / (ux * ux + uy * uy + uz * uz)); m = Math.min(m, len(x - A[0] - ux * t, y - A[1] - uy * t, z - A[2] - uz * t) - r); } return m; }; }
  /** height of the palm's own skin, as something the finger tips can rest on */
  own() { const C = .004, G = new Map(); for (const [x, y, z] of this.P) { const k = Math.round(x / C) + ',' + Math.round(z / C); G.set(k, Math.max(G.get(k) ?? -9, y)); } const at = (i, j) => { let m = -9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) m = Math.max(m, G.get((i + a) + ',' + (j + b)) ?? -9); return m; }; return (x, y, z) => { if (z > -.012) return .05; const h = at(Math.round(x / C), Math.round(z / C)); return h < -1 ? .05 : y - h; }; }
  /** how far the thing has to sit out of the palm */
  lift(S, press = .002) { let a = -.02, b = .05; const m = l => { let q = 9; for (const [x, y, z] of this.P) q = Math.min(q, S(x, y - l, z)); return q; }; for (let i = 0; i < 26; i++) { const c = (a + b) / 2; if (m(c) < -press) a = c; else b = c; } return (a + b) / 2; }
  /** curl one finger joint by joint until its skin meets the shape */
  curl(f, S, { start, max = [1.5, 1.75, 1.15], press = .0018, spread } = {}) { const a = (start ?? HANDS.open[f]).slice(); a[0] = spread ?? HANDS.fist[f][0]; for (let j = 0; j < 3; j++) { let d0 = this.deep(f, a, S, j); for (let n = 0; n < 160 && a[j + 1] < max[j]; n++) { a[j + 1] += .015; const d = this.deep(f, a, S, j); if (d < -press && d < d0 - 1e-6) { a[j + 1] -= .015; break; } d0 = d; } } return a.map(x => +x.toFixed(3)); }
  /** the thumb looks for a pose whose skin touches near one of the goals without entering anything */
  thumb(S, goals, { press = .0018, lim = [[-1.3, 1.2], [-.7, 1.2], [-.1, .95], [-.1, 1.15]], bend = .8 } = {}) {
    const cost = (a, step) => { const T = this.pose('th', a), t = this.g(T.J[3].x, T.J[3].y, T.J[3].z); let c = 0, n = 0, m = 9; this.verts('th', T, 0, (x, y, z, j) => { const d = S(x, y, z); if (j === 2 && d < m) m = d; n++; if (d < -press) c += ((-d - press) * 1000) ** 2 * (j ? 1 : .5); }, step); c = c / n * 60; let g = 9; for (const G of goals) g = Math.min(g, (t[0] - G[0]) ** 2 + (t[1] - G[1]) ** 2 + (t[2] - G[2]) ** 2); return c + g * 1e6 * .03 + Math.min(Math.abs(m + .001) * 1000, 15) * .5 + (Math.abs(a[0]) * 1.2 + a[2] * a[2] + a[3] * a[3] * .7) * bend + Math.max(0, -a[1] - .35) * 3; };
    const C = []; for (let i = lim[0][0]; i <= lim[0][1] + .01; i += .25) for (let j = lim[1][0]; j <= lim[1][1] + .01; j += .24) for (let k = 0; k <= .91; k += .3) for (let l = 0; l <= 1.01; l += .33) { const a = [i, j, k, l]; C.push([cost(a, 7), a]); } C.sort((x, y) => x[0] - y[0]); let best = 1e9, a = null;
    for (const [, s0] of C.slice(0, 10)) { let q0 = s0.slice(), c0 = cost(q0, 2); for (let st = .12; st > .008; st *= .6) for (let n = 0; n < 4; n++) for (let j = 0; j < 4; j++) for (const d of [-st, st]) { const q = q0.slice(); q[j] = clamp(q[j] + d, ...lim[j]); const c = cost(q, 2); if (c < c0) { c0 = c; q0 = q; } } if (c0 < best) { best = c0; a = q0; } } a = a.map(x => +x.toFixed(3)); a.cost = best; return a;
  }
}
const up = (S, l) => (x, y, z) => S(x, y - l, z), join = SHAPES.union;
/** all grips of one model */
export function solveGrips(model, kinds, s = 'R') {
  const h = new Hand(model, s), k = model.def.hipH / .94, out = {}; for (const kind of kinds) {
    if (kind === 'fist') { const S = h.own(), g = { lift: 0 }; for (const f of FI) g[f] = h.curl(f, S, { max: [1.42, 1.72, 1.12] }); g.th = h.thumb(h.caps(g), [[.002, .062, -.012], [.010, .060, -.010]]); out[kind] = g; continue; }
    const S0 = HOLD[kind], lift = kind === 'pistol' ? Math.max(h.lift(HOLD.pistol, .0022), h.lift(FRAME, .0032)) : h.lift(S0, .0022), S = up(S0, lift), g = { lift: +lift.toFixed(4) }, bar = { bar: [.011, .010, -.008, .25], tube: [.016, .012, -.005, .2] }[kind];
    for (const f of FI) g[f] = kind === 'pistol' && f === 'in' ? null : h.curl(f, S, kind === 'flat' || kind === 'thigh' || kind === 'cheek' ? { spread: { in: -.10, mi: -.02, ri: .05, pi: .14 }[f], start: HANDS.flat[f], max: [.6, .5, .4] } : {});
    let goals, T = S; if (kind === 'wheel') { const ct = Math.cos(RIM.tilt), st = Math.sin(RIM.tilt), ca = Math.cos(RIM.al), sa = Math.sin(RIM.al); goals = [.056, .064, .072].flatMap(u0 => [-2.2, -1.9, -2.5].map(ph => { const u = u0 * k, R = .177, sag = Math.sqrt(R * R - u * u) - R, rr = sag + Math.cos(ph) * .024, ax = Math.sin(ph) * .024, y = -rr * sa + ax * ca, w = rr * ca + ax * sa; return [u * ct - w * st, RIM.y + lift + y, RIM.z + u * st + w * ct]; })); } else if (bar) { const y = bar[1] + 2 * bar[0] + lift; T = join(S, h.caps(g, ['in', 'mi'])); goals = [[.026, y + .024, .002], [.018, y + .026, -.002], [.034, y + .016, -.002]]; }
    else if (kind === 'pistol') { const U = up(FRAME, lift); g.in = h.curl('in', up(SHAPES.box(.014, .0045, .004, .032, .0275, .0365, .002), lift), { start: [0, .02, .30, .20], max: [.30, 1.35, .75], spread: -.02 }); T = join(U, h.caps(g, ['mi'])); goals = [[.030, .0515 + lift, -.002], [.038, .051 + lift, .006]]; }
    else if (kind === 'phone') { const R = .55, c = Math.cos(R), s = Math.sin(R); goals = [-.01, .01, .03, .05].flatMap(X => [[-.01 + X * c - -.043 * s, .029 + lift, .002 + X * s + -.043 * c], [-.01 + X * c - -.034 * s, .038 + lift, .002 + X * s + -.034 * c]]); }
    else if (kind === 'tap') { const R = .55, c = Math.cos(R), s = Math.sin(R), pt = (X, Z) => [-.01 + X * c - Z * s, .0325 + lift + .0075, .002 + X * s + Z * c]; goals = [pt(.030, -.012), pt(.020, -.008), pt(.040, -.010)]; }
    else if (kind === 'limb') goals = [[.044, .066 + lift, -.049], [.052, .060 + lift, -.049], [.036, .078 + lift, -.044]];   // an upper arm in its sleeve
    else if (kind === 'fore') goals = [[.050, .034 + lift, -.024], [.062, .034 + lift, -.024]]; else if (kind === 'knob') { const u = new THREE.Vector3(.55, .30, -.78).normalize().multiplyScalar(.033); goals = [[.004 + u.x, .038 + lift + u.y, -.004 + u.z]]; } else if (kind === 'edge') goals = [[.052 * k, .026 + lift, -.032], [.060 * k, .030 + lift, -.032], [.044 * k, .022 + lift, -.034]]; else if (kind === 'cheek') goals = [[.066 * k, lift + .026, -.026], [.070 * k, lift + .030, -.014], [.062 * k, lift + .022, -.034]]; else if (kind === 'flat' || kind === 'thigh') goals = [[.070 * k, lift - .012, -.026], [.076 * k, lift - .012, -.010], [.066 * k, lift - .016, -.018]];
    g.th = h.thumb(T, goals); out[kind] = g;
  } return out;
}
