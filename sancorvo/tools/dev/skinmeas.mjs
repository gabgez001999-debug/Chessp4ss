// How deep is one part of the skin inside another? Uses the skinned vertices and normals themselves, not the coarse map of flesh.js.
import { fleshOf } from '../../src/char/flesh.js'; import * as THREE from '../../vendor/three.js';
const SKIN = ['head', 'skin', 'hand', 'body'], cache = new WeakMap(), Q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3();
const norms = m => { let N = cache.get(m); if (N) return N; const o = []; for (const k in m.geo) if (SKIN.includes(k) || k.startsWith('wear')) { const g = m.geo[k].attributes.normal; for (let i = 0; i < g.count; i++) o.push(g.getX(i), g.getY(i), g.getZ(i)); } cache.set(m, N = new Float32Array(o)); return N; };
/** skinned points and normals (model space) of the named parts, every n-th vertex; keep(v) filters bind positions */
export function skinOf(p, names, every = 1, keep = null) {
  const F = fleshOf(p.human.model), N = norms(p.human.model), rig = p.human.rig, W = rig.wq, V = []; for (const n of names) for (const [k, i] of F.by[n].V.entries()) if (k % every === 0 && (!keep || keep(F.p[i * 3], F.p[i * 3 + 1], F.p[i * 3 + 2], n))) V.push(i);
  const P = F.skin(rig, V, new Float32Array(V.length * 3)), R = new Float32Array(V.length * 3); for (let k = 0; k < V.length; k++) { const i = V[k]; b.set(0, 0, 0); for (let q = 0; q < 4; q++) { const w = F.w[i * 4 + q]; if (!w) continue; const j = F.j[i * 4 + q] * 4; b.addScaledVector(a.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyQuaternion(Q.set(W[j], W[j + 1], W[j + 2], W[j + 3])), w); } b.normalize(); R[k * 3] = b.x; R[k * 3 + 1] = b.y; R[k * 3 + 2] = b.z; } return { V, P, N: R, n: V.length };
}
const C = .04, key = (x, y, z) => (Math.floor(x / C) + 512) * 1048576 + (Math.floor(y / C) + 512) * 1024 + Math.floor(z / C) + 512;
export function hash(S) { const H = new Map(); for (let k = 0; k < S.n; k++) { const q = key(S.P[k * 3], S.P[k * 3 + 1], S.P[k * 3 + 2]); let l = H.get(q); if (!l) H.set(q, l = []); l.push(k); } S.H = H; return S; }
/** depth of a point in a hashed skin: > 0 inside, < 0 outside, -1 when nothing is near. Looks at the three nearest vertices. */
export function depth(S, x, y, z) {
  const B = [[9], [9], [9]]; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const l = S.H.get(key(x + i * C, y + j * C, z + k * C)); if (l) for (const v of l) { const dx = S.P[v * 3] - x, dy = S.P[v * 3 + 1] - y, dz = S.P[v * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < B[2][0]) { const e = [d, dx * S.N[v * 3] + dy * S.N[v * 3 + 1] + dz * S.N[v * 3 + 2]]; if (d < B[0][0]) { B.pop(); B.unshift(e); } else if (d < B[1][0]) { B.pop(); B.splice(1, 0, e); } else B[2] = e; } } } if (B[0][0] > 8) return -1; const n = B.filter(q => q[0] < 8), ins = n.every(q => q[1] > 0); return ins ? Math.min(...n.map(q => q[1])) : -Math.sqrt(B[0][0]);
}
/** deepest point of the parts A inside the parts B: [depth, part, point] */
export function deepest(p, A, B, o = {}) { const S = hash(skinOf(p, B, 1, o.keepB)); let m = [-9, '', null]; for (const n of A) { const T = skinOf(p, [n], o.every || 2, o.keepA); for (let k = 0; k < T.n; k++) { const d = depth(S, T.P[k * 3], T.P[k * 3 + 1], T.P[k * 3 + 2]); if (d > m[0]) m = [d, n, [T.P[k * 3], T.P[k * 3 + 1], T.P[k * 3 + 2]]]; } } return m; }
