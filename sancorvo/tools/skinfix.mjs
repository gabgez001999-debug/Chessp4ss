// skinfix.mjs name… : at the armpits and in the crotch the skin weights jump from one bone to the next between two neighbouring points; a raised arm or a deep squat then
// pulls the cloth into spikes. Smooths them over the welded surface around those jumps. Works in place on assets/char/<name>.z.json, running it again changes (almost) nothing.
import fs from 'fs'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
const V = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
// which bones belong together, from which jump on (plus so much per metre between the points), how many rings around it, how often
const SPOTS = [{ n: 'Achsel', A: /^arm/, B: /^(chest|spine|clav)/, j: .22, m: 7, R: 4, it: 26 }, { n: 'Schritt', A: /^thigh/, B: /^(hips|spine1)/, j: .30, m: 7, R: 3, it: 22 }];
for (const name of process.argv.slice(2)) {
  const file = fileURLToPath(new URL(`../assets/char/${name}.z.json`, import.meta.url)), buf = zlib.inflateRawSync(Buffer.from(JSON.parse(fs.readFileSync(file, 'utf8')), 'base64')), b = new Uint8Array(buf).buffer, n0 = new DataView(b).getUint32(4, true), h = JSON.parse(buf.subarray(8, 8 + n0)), get = a => new V[a[2]](b, 8 + n0 + a[0], a[1]);
  const B = h.bones.map(q => q.n), nb = B.length, say = [];
  for (const S of SPOTS) {
    const use = B.map(q => S.A.test(q) || S.B.test(q) ? 1 : 0), one = B.map(q => S.A.test(q) ? 1 : 0), legs = S.A.test('thighL'); let done = 0, j0 = 0, j1 = 0;
    for (const k in h.prims) {
      const e = h.prims[k]; if (!e.j || !e.w || !e.idx) continue; const q = get(e.pos), J = get(e.j), W = get(e.w), all = get(e.idx), I = e.lods ? all.subarray(e.lods[0][0], e.lods[0][0] + e.lods[0][1]) : all, id = new Int32Array(e.n), at = new Map(), P = []; let m = 0;
      for (let i = 0; i < e.n; i++) { const s = q[i * 3] + ',' + q[i * 3 + 1] + ',' + q[i * 3 + 2]; let g = at.get(s); if (g === undefined) { at.set(s, g = m++); P.push([0, 1, 2].map(a => q[i * 3 + a] * e.sc[a] + e.lo[a])); } id[i] = g; }
      let D = Array.from({ length: m }, () => new Float32Array(nb)); for (let i = 0; i < e.n; i++) for (let a = 0; a < 4; a++) D[id[i]][J[i * 4 + a]] += W[i * 4 + a]; for (const d of D) { let s = 0; for (const v of d) s += v; if (s) for (let a = 0; a < nb; a++) d[a] /= s; }
      const N = Array.from({ length: m }, () => new Set()); for (let i = 0; i < I.length; i += 3) for (let a = 0; a < 3; a++) { const x = id[I[i + a]], y = id[I[i + (a + 1) % 3]]; if (x !== y) { N[x].add(y); N[y].add(x); } }
      const mine = d => { let s = 0; for (let a = 0; a < nb; a++) s += d[a] * use[a]; return s > .8; }, len = (x, y) => Math.hypot(P[x][0] - P[y][0], P[x][1] - P[y][1], P[x][2] - P[y][2]), jump = (c, d) => { if (legs) { let s = 0; for (let a = 0; a < nb; a++) if (use[a]) s += Math.abs(c[a] - d[a]); return s / 2; } let s = 0; for (let a = 0; a < nb; a++) s += (c[a] - d[a]) * one[a]; return Math.abs(s); };
      const worst = () => { let w = 0; for (let x = 0; x < m; x++) if (mine(D[x])) for (const y of N[x]) if (y > x && mine(D[y]) && len(x, y) < .035) w = Math.max(w, jump(D[x], D[y])); return w; };
      const ring = new Int8Array(m).fill(-1); let F = []; for (let x = 0; x < m; x++) if (mine(D[x])) for (const y of N[x]) if (mine(D[y]) && jump(D[x], D[y]) > S.j + len(x, y) * S.m) { ring[x] = 0; F.push(x); break; } if (!F.length) continue; j0 = Math.max(j0, worst());
      for (let r = 1; r <= S.R; r++) { const G = []; for (const x of F) for (const y of N[x]) if (ring[y] < 0 && mine(D[y])) { ring[y] = r; G.push(y); } F = G; }
      for (let it = 0; it < S.it; it++) { const E = D.slice(); for (let x = 0; x < m; x++) { if (ring[x] < 0) continue; const s = new Float32Array(nb); let w = 0; for (const y of N[x]) { const u = 1 / (len(x, y) + .006); w += u; for (let a = 0; a < nb; a++) s[a] += D[y][a] * u; } if (!w) continue; const f = .55 * (1 - ring[x] / (S.R + 1)), d = E[x] = D[x].slice(); for (let a = 0; a < nb; a++) d[a] += (s[a] / w - d[a]) * f; } D = E; }
      for (let i = 0; i < e.n; i++) { if (ring[id[i]] < 0) continue; const d = D[id[i]], L = [...d.keys()].sort((a, c) => d[c] - d[a]).slice(0, 4), s = L.reduce((t, a) => t + d[a], 0); let rest = 255; for (let c = 3; c >= 0; c--) { const v = c ? Math.round(d[L[c]] / s * 255) : rest; J[i * 4 + c] = L[c]; W[i * 4 + c] = v; rest -= v; } done++; } j1 = Math.max(j1, worst());
    }
    if (done) say.push(`${S.n} ${done} Punkte ${j0.toFixed(2)} -> ${j1.toFixed(2)}`);
  }
  fs.writeFileSync(file, JSON.stringify(zlib.deflateRawSync(Buffer.from(b), { level: 9 }).toString('base64'))); console.log(name.padEnd(6), say.join(' | ') || 'nichts zu tun');
}
