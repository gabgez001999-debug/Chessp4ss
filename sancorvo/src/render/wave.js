// Sea surface shared by shader and physics.
import { clamp } from '../core/m.js';
//            heading  amp   length steep
export const WAVES = [[-1.45, .20, 26, .55], [-1.85, .13, 17, .6], [-1.05, .085, 10.5, .65], [-2.2, .05, 6.4, .7], [-.7, .032, 4.1, .7], [-1.6, .02, 2.6, .7]].map(([a, A, L, Q]) => { const k = Math.PI * 2 / L; return { dx: Math.cos(a), dz: Math.sin(a), A, k, w: Math.sqrt(9.81 * k), Q }; });
export const sea = { amp: { value: 1 }, level: 0, depth: null };   // depth(x,z) -> metres of water
const shal = d => clamp(d / 3.2, .10, 1);
/** surface height, slope and vertical speed for buoyancy */
export function wave(x, z, t, out = {}) {
  const s = shal(sea.depth ? sea.depth(x, z) : 9) * sea.amp.value; let px = x, pz = z; for (let i = 0; i < 2; i++) { let ox = 0, oz = 0; for (const w of WAVES) { const c = Math.cos(w.k * (w.dx * px + w.dz * pz) - w.w * t) * w.Q * w.A * s; ox += w.dx * c; oz += w.dz * c; } px = x - ox; pz = z - oz; }
  let y = 0, nx = 0, nz = 0, vy = 0; for (const w of WAVES) { const p = w.k * (w.dx * px + w.dz * pz) - w.w * t, c = Math.cos(p), A = w.A * s; y += A * Math.sin(p); nx -= w.dx * w.k * A * c; nz -= w.dz * w.k * A * c; vy -= A * w.w * c; } out.y = y + sea.level; out.nx = nx; out.nz = nz; out.vy = vy; return out;
}
