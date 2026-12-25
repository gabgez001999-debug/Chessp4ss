// Runs people, cars and game logic in Node: files instead of fetch, dummy images instead of textures.
import fs from 'fs'; import { fileURLToPath } from 'url';
const of = globalThis.fetch; globalThis.fetch = async u => { u = String(u).split('?')[0]; if (!u.startsWith('file:')) return of(u); const p = fileURLToPath(u); if (!fs.existsSync(p)) return new Response(null, { status: 404 }); return new Response(fs.readFileSync(p)); };
const el = () => { const L = {}; const e = { width: 4, height: 4, style: {}, addEventListener: (t, f) => (L[t] = f), removeEventListener() {}, set src(v) { setTimeout(() => L.load?.call(e, {})); }, getContext: () => new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}, set: () => true }) }; return e; };
globalThis.document ??= { createElement: el, createElementNS: el, addEventListener() {}, body: { append() {} } }; globalThis.window ??= globalThis; globalThis.self ??= globalThis;
const { rig, head, Vehicle, warp, ground, unwarp } = await import('./physrig.mjs'); const { Person } = await import('../../src/char/person.js'); const { loadClips } = await import('../../src/char/anim.js'); const THREE = await import('../../vendor/three.js');
export async function game() {
  const [{ ph, c }] = await Promise.all([rig(), loadClips()]); const g = { phys: ph, city: c, scene: new THREE.Scene(), cars: [], people: [], t: 0, frame: 0, log: [], water: { touch() {} } };
  for (const k of ['onRunOver', 'onDeath', 'onThump', 'onSplash', 'onLand', 'onHurt', 'onClimb', 'onJump']) g[k] = (p, a) => g.log.push(k.slice(2) + '@' + g.t.toFixed(2) + (typeof a === 'number' ? ' ' + a.toFixed(1) : ''));
  g.car = (n, x, y, z, ry) => { const v = new Vehicle(ph, head(n), x, y, z, ry); g.cars.push(v); return v; }; g.person = async (m, o) => { const p = await Person.create(g, m, o); g.people.push(p); return p; };
  g.run = (s, f, dt = 1 / 60) => { for (let i = 0, n = Math.round(s / dt); i < n; i++) { f?.(g.t); ph.step(dt); g.frame++; for (const r of [1, 0]) for (const p of g.people) if ((p.state === 'rag') == r) p.update(dt); g.settle?.(g.people); g.t += dt; } }; g.reset = () => { for (const p of g.people) p.dispose(); for (const v of g.cars) v.dispose(); g.people.length = g.cars.length = 0; g.t = 0; g.log.length = 0; }; return g;
}
export { THREE, warp, ground, unwarp, head };
