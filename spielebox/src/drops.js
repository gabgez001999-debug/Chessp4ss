import * as T from 'three';
import { MB, vcMat, clamp } from './mesh.js';
import { Body } from './physics.js';
import { ground, isFree } from './world.js';
import { ITEMS } from './hands.js';
import { play, synth } from './audio.js';
import * as fx from './fx.js';
// Versorgungskisten am Fallschirm und lose Gegenstände
export const crates = [], loose = []; let scene, phys, G;
export function initDrops(s, p) {
  scene = s; phys = p; const c = 0xb98652, d = 0xa07040, b = new MB(), q = 0.42;
  b.box(0, -q + 0.02, 0, q * 2, 0.04, q * 2, d); for (const k of [-1, 1]) b.box(k * (q - 0.02), 0, 0, 0.04, q * 2, q * 2, c).box(0, 0, k * (q - 0.02), q * 2 - 0.08, q * 2, 0.04, c).box(k * q, 0, 0, 0.012, 0.3, 0.44, 0xc1121c).box(k * (q + 0.002), 0, 0, 0.012, 0.09, 0.3, 0xffffff).box(k * (q + 0.002), 0, 0, 0.012, 0.24, 0.09, 0xffffff).box(0, 0, k * q, 0.44, 0.3, 0.012, 0xc1121c).box(0, 0, k * (q + 0.002), 0.3, 0.09, 0.012, 0xffffff).box(0, 0, k * (q + 0.002), 0.09, 0.24, 0.012, 0xffffff);
  const f = new MB().box(0, 0, q / 2, q * 2, 0.018, q, c).box(0, 0.011, q - 0.05, 0.16, 0.004, 0.1, 0xd8c08a), ch = new MB(), R = 2.1, N = 12;
  for (let i = 0; i < N; i++) { const a = i / N * 6.283, e = (i + 1) / N * 6.283, P = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r], col = i % 2 ? 0xff5a1f : 0xfff3df; ch.quad(P(a, R, 3.1), P(e, R, 3.1), P(e, R * 0.72, 3.95), P(a, R * 0.72, 3.95), col).tri(P(a, R * 0.72, 3.95), P(e, R * 0.72, 3.95), [0, 4.35, 0], col); if (i % 2) { const m = P(a, R / 2, 1.75), L = Math.hypot(R, 2.7); ch.box(m[0], m[1], m[2], 0.012, L, 0.012, 0x4a4038, 0, -a, -Math.atan2(R, 2.7)); } }
  G = { b: b.build(), f: f.build(), ch: ch.build(), cm: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }) };
}
export function dropCrate(x, z, near) {
  let k = 0, X = x, Z = z; if (near) do { const a = Math.random() * 6.283, r = 9 + Math.random() * 16; X = clamp(x + Math.cos(a) * r, -330, 330); Z = clamp(z + Math.sin(a) * r, -330, 330); } while (!isFree(X, Z, k > 30 ? -3 : 0.5) && k++ < 60);
  const g = new T.Group(), c = { g, state: 'fall', t: 0, items: [], flaps: [], open: 0 }; g.add(new T.Mesh(G.b, vcMat)); for (let i = 0; i < 4; i++) { const p = new T.Group(); p.rotation.y = i * Math.PI / 2; const h = new T.Mesh(G.f, vcMat); h.position.set(0, 0.42 + (i % 2 ? 0.012 : 0), -0.42); p.add(h); g.add(p); c.flaps.push(h); }
  c.chute = new T.Mesh(G.ch, G.cm); g.add(c.chute); const b = c.body = new Body(42, 0.42, 0.42, 0.42); b.pos.set(X, ground.height(X, Z) + (near ? 42 : 0.44), Z); b.q.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.random() * 6); b.crate = c; b.mu = 0.8; phys.add(b); scene.add(g); if (!near) { c.state = 'zu'; g.remove(c.chute); c.chute = null; } else synth('flugzeug', 1);
  const food = ['burger', 'apfel', 'brezel'], dr = ['wasser', 'cola'], r = a => a[Math.floor(Math.random() * a.length)]; c.kinds = [r(food), r(dr), 'munition']; if (Math.random() < 0.4) c.kinds[Math.floor(Math.random() * 3)] = r(food.concat(dr)); crates.push(c); return c;
}
export function fallschirm(c) { c.state = 'fall'; c.t = 0; c.chute = new T.Mesh(G.ch, G.cm); c.g.add(c.chute); synth('flugzeug', 1); }
export function openCrate(c) {
  if (c.state !== 'zu') return; c.state = 'offen'; c.t = 0; const n = c.kinds.length; c.kinds.forEach((k, i) => { const m = ITEMS[k].m(); m.scale.setScalar(1.75); m.position.set((i - (n - 1) / 2) * 0.25, 0.1, (i % 2) * 0.12 - 0.05); m.rotation.y = i; c.g.add(m); c.items.push({ kind: k, m, crate: c }); });
}
export function takeItem(it) { if (it.crate) { const l = it.crate.items; l.splice(l.indexOf(it), 1); it.crate.g.remove(it.m); it.crate.t = 0; } else { loose.splice(loose.indexOf(it), 1); scene.remove(it.m); phys.remove(it.body); } }
export function throwItem(kind, p, v) { const m = ITEMS[kind].m(); m.scale.setScalar(1.35); scene.add(m); const b = new Body(1.2, 0.055, 0.06, 0.055); b.pos.copy(p); b.v.copy(v); b.w.set(3, 2, 1); b.debris = true; phys.add(b); loose.push({ kind, m, body: b }); if (loose.length > 14) takeItem(loose[0]); }
const w = new T.Vector3(); export const itemPos = it => it.m.getWorldPosition(w);
export function updateDrops(dt, cam) {
  for (let i = crates.length - 1; i >= 0; i--) {
    const c = crates[i], b = c.body; c.t += dt; if (c.state === 'fall') { if (b.v.y < -5.2) b.v.y += (-5.2 - b.v.y) * Math.min(1, dt * 6); b.w.multiplyScalar(1 - Math.min(1, dt * 3)); b.wake(); c.chute.rotation.z = Math.sin(c.t * 1.3) * 0.08; if (Math.random() < dt * 14) fx.smoke(b.pos, 0xff5a1f, 1.2, 0.4, 0.4); if (b.pos.y - ground.height(b.pos.x, b.pos.z) < 0.52) { c.state = 'zu'; c.t = 0; play('landen', 1); synth('holz', 1); for (let k = 0; k < 10; k++) fx.dust(b.pos.x, b.pos.y - 0.4, b.pos.z, 0xcbb48c, 1.4); } }
    else if (c.chute) { const u = c.t / 1.6; c.chute.scale.set(1 + u * 0.4, Math.max(0.04, 1 - u), 1 + u * 0.4); c.chute.position.x = u * 1.6; if (u > 1.6) { c.g.remove(c.chute); c.chute = null; } }
    if (c.state === 'zu' && Math.random() < dt * 5) fx.smoke(b.pos, 0xff7a3a, 0.8, 0.3, 1.6);
    if (c.state === 'offen') { c.open = Math.min(1, c.open + dt * 2.6); const u = c.open * c.open * (3 - 2 * c.open); c.flaps.forEach((f, k) => f.rotation.x = -u * (3.4 - (k % 2) * 0.35)); c.items.forEach((it, k) => { it.m.position.y = 0.1 + u * 0.38 + Math.sin(c.t * 2 + k) * 0.015; it.m.rotation.y += dt * 0.8; }); if (!c.items.length && c.t > 8 || c.t > 120) { removeCrate(c); continue; } }
    c.g.position.copy(b.pos); c.g.quaternion.copy(b.q); c.g.visible = b.pos.distanceToSquared(cam) < 60000;
  }
  for (const l of loose) if (!l.body.sleep) { l.m.position.copy(l.body.pos); l.m.quaternion.copy(l.body.q); }
}
function removeCrate(c) { crates.splice(crates.indexOf(c), 1); scene.remove(c.g); phys.remove(c.body); }
export function resetDrops() { while (crates.length) removeCrate(crates[0]); while (loose.length) takeItem(loose[0]); }
