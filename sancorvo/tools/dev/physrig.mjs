// Node harness: real town, real physics, no renderer.
import fs from 'fs'; import zlib from 'zlib';
import { Phys } from '../../src/phys/phys.js'; import { Vehicle } from '../../src/phys/vehicle.js'; import { City } from '../../src/world/city.js'; import { sea } from '../../src/render/wave.js'; import { terrain, unwarp, warp, ground } from '../../src/world/layout.js';
const root = new URL('../../', import.meta.url); const inf = f => zlib.inflateRawSync(Buffer.from(JSON.parse(fs.readFileSync(new URL(f, root))), 'base64'));
export const head = n => { const b = inf('assets/car/' + n + '.z.json'); return JSON.parse(b.subarray(8, 8 + b.readUInt32LE(4)).toString()); };
export async function rig() { const t0 = performance.now(), ph = await Phys.create(inf('vendor/rapier.wasm.z.json')), c = new City().build(); ph.ground(c.chunks.filter(q => q.kind === 'ground').map(q => ({ pos: q.k.positions(), idx: q.k.indices() }))); ph.solids(c.solids); ph.props(c.items); sea.depth = (x, z) => -terrain(...unwarp(x, z)); ph.step(); console.log('world ready', (performance.now() - t0 | 0) + ' ms', 'colliders', ph.w.colliders.len()); return { ph, c }; }
export { Vehicle, warp, ground, unwarp };
