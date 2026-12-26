// Do people get over kerbs and steps at every frame rate?  node tools/dev/t_kerb.mjs [crossings] [fps,fps…]
import { game, ground } from './noderig.mjs';
import { G, ALL, mask } from '../../src/phys/phys.js';
const N = +process.argv[2] || 24, FPS = (process.argv[3] || '30,60,120,144,240').split(',').map(Number), g = await game(), p = await g.person('milo', { x: 0, y: 5, z: 80, hero: false }); let S = 7; const rnd = () => (S = (S * 16807) % 2147483647) / 2147483647;
const free = (x, z, y) => { const n = g.phys.near(x, y + .9, z, mask(ALL, G.WORLD | G.PROP | G.VEH)); return !n || n.tag?.kind === 'ground' || !n.inside && n.d > .75; }, T = [];
for (let i = 0; T.length < N && i < 4e5; i++) {
  const x = -430 + rnd() * 820, z = -380 + rnd() * 480, a = rnd() * 6.283, sx = Math.sin(a), sz = Math.cos(a); let ok = true, up = 0, h0 = ground(x, z, 12), y0 = h0; if (!(h0 > 1)) continue;
  for (let k = 1; k <= 24 && ok; k++) { const h = ground(x + sx * k * .25, z + sz * k * .25, h0 + .6); if (Math.abs(h - h0) > .36) ok = false; if (h - h0 > .10) up++; h0 = h; } if (!ok || up !== 1) continue; for (let k = 0; k <= 12 && ok; k++) ok = free(x + sx * k * .5, z + sz * k * .5, ground(x + sx * k * .5, z + sz * k * .5, y0 + 1)); if (ok) T.push({ x, y: y0, z, sx, sz });
}
console.log(T.length, 'crossings'); for (const fps of FPS) for (const sp of [1.4, 3.3, 5.4]) { let bad = 0, slow = 0, tm = 0; const L = [];
  for (const t of T) { p.place(t.x, t.y, t.z, Math.atan2(t.sx, t.sz)); p.exact = true; p.state = 'foot'; p.vel.set(0, 0, 0); Object.assign(p.want, { x: t.sx, z: t.sz, speed: sp, yaw: null }); let s = 0, d = 0; const max = 6 / sp + 6; while (s < max && d < 5.7) { g.run(1 / fps, null, 1 / fps); s += 1 / fps; d = (p.pos.x - t.x) * t.sx + (p.pos.z - t.z) * t.sz; } if (d < 5.7) { bad++; L.push(`${t.x.toFixed(1)},${t.z.toFixed(1)}@${d.toFixed(1)}`); } else { tm += s; if (s > 6 / sp + 1.2) slow++; } }
  console.log(`${String(fps).padStart(4)} fps ${sp} m/s: stuck ${bad}/${T.length}, slow ${slow}, mean ${(tm / Math.max(1, T.length - bad)).toFixed(2)} s`, L.slice(0, 4).join('  ')); }
process.exit(0);
