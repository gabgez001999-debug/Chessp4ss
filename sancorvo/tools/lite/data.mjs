// The town as plain numbers for the light version: walls, obstacles, street furniture, lanes, pavements. node tools/lite/data.mjs <out.json>
import fs from 'fs';
import { game, ground, warp, unwarp } from '../dev/noderig.mjs';
import { AU, SV, AW, SW, WALK, HARB, terrain } from '../../src/world/layout.js';
import * as R from '../../src/game/roads.js';
const g = await game(), C = g.city, r2 = (n, k = 100) => Math.round(n * k) / k, out = { box: [], obs: [], items: {}, lanes: [], turns: [], walks: [] };
const gy = (x, z) => ground(x, z), corner = (b, sx, sz) => { const c = Math.cos(b.ry), s = Math.sin(b.ry), lx = sx * b.w / 2, lz = sz * b.d / 2; return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; };
/** sides run round the box: front (+z), right (+x), back, left; each from its left end to its right end as seen from outside */
export const SIDE = [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]];
const near = (a, b, e = .7) => Math.hypot(a.x - b.x, a.z - b.z) < e, used = new Set();
const add = (o, kind) => { const b = { ...o, kind }; b.g = [0, 1, 2, 3].map(k => { const [a, c, d, e] = SIDE[k], p = corner(b, a, c), q = corner(b, d, e), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; return (gy(...p) + gy(...q) + gy(...m) * 2) / 4; }); out.box.push(b); return b; };
for (const h of C.shade) { const s = C.solids.find(s => near(s, h) && Math.abs(s.hx * 2 - h.w) < 1.2 && s.hy > 1.5); if (s) used.add(s); add({ x: h.x, z: h.z, w: h.w, d: h.d, ry: h.ry, top: s ? s.y + s.hy : gy(h.x, h.z) + h.h, h: h.h, solid: !!s }, 'house'); }
for (const s of C.solids) { if (used.has(s) || s.deck || s.set === 'burnt') continue; const G = gy(s.x, s.z), lo = s.y - s.hy, hi = s.y + s.hy; out.obs.push({ x: r2(s.x), z: r2(s.z), w: r2(s.hx * 2), d: r2(s.hz * 2), ry: r2(s.ry || 0, 1e4), lo: r2(lo), hi: r2(hi), g: r2(G), mat: s.mat, set: s.set }); }
for (const t in C.items) out.items[t] = C.items[t].map(i => [r2(i.x), r2(i.z), r2(i.ry, 1000), r2(i.s ?? 1), i.k || 0, r2(i.y), r2(gy(i.x, i.z))]);
out.net = { AU, SV, AW, SW, WALK, HARB }; out.wheel = C.wheelAt; fs.writeFileSync(process.argv[2], JSON.stringify(out)); { const X0 = -540, Z0 = -500, NX = 630, NZ = 450, H = new Int16Array(NX * NZ); const { behindQuay } = await import('../../src/world/layout.js'); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const [u, v] = unwarp(X0 + i * 2, Z0 + j * 2); H[j * NX + i] = Math.max(-3e4, Math.min(3e4, (behindQuay(u, v) ? HARB.y : terrain(u, v)) * 100)); } fs.writeFileSync(process.argv[2].replace('world.json', 'height.bin'), Buffer.from(H.buffer)); }
console.log('boxes', out.box.length, 'without solid', out.box.filter(b => !b.solid).length, 'obstacles', out.obs.length, 'KB', fs.statSync(process.argv[2]).size >> 10); const kinds = {}; for (const b of out.box) { const k = b.h > 40 ? 'tower' : b.h > 20 ? 'high' : b.h > 9 ? 'mid' : 'low'; kinds[k] = (kinds[k] || 0) + 1; } console.log(kinds); process.exit(0);
