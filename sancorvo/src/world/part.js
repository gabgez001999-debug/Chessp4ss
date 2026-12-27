// Plants give way. Whoever stands, walks or drives in a bush pushes its leaves aside (flora.js bends them and keeps them out of the body),
// makes it rustle and is slowed down a little; what a car ran over stays low and gets up again slowly.
import * as THREE from '../../vendor/three.js';
import { shove } from './flora.js';
import { clamp, damp, rnd } from '../core/m.js';
import { ground } from './layout.js';

const WIDE = { bush: 1.25, grasstuft: .75, pine: 2.1, tree: 2.3 }, FROM = { pine: 1.9, tree: 1.6 }, SEE = 45, MAX = 8, v = new THREE.Vector3(), w = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
export class Parting {
  constructor(g) { this.g = g; this.near = []; this.L = []; this.t = 0; this.at = new THREE.Vector3(1e9, 0, 0); this.down = new Set(); }
  /** the closest plant that reaches (x, z), y .. y + top being the height of whoever asks; out.k = how deep in it */
  touch(x, z, y, top, far, out) { out.it = null; out.k = 0; for (const it of this.near) { const s = it.s, d = Math.hypot(it.x - x, it.z - z) - far - WIDE[it.type_] * s; if (d > 0 || it.y > y + top || it.y + 2.6 < y && !FROM[it.type_] || FROM[it.type_] && it.y + FROM[it.type_] * s > y + top) continue; if (!out.it || -d > out.k) { out.it = it; out.k = -d; } } return out.it; }
  update(dt) {
    const g = this.g, I = g.phys.items, c = g.cam.position, L = this.L, o = this.o ??= {}; if (!I) return;
    if ((this.t -= dt) < 0 || this.at.distanceToSquared(c) > 9) { this.t = .5; this.at.copy(c); this.near.length = 0; for (const t in WIDE) for (const it of I[t] || []) if (!it.gone && !it.body && (it.x - c.x) ** 2 + (it.z - c.z) ** 2 < SEE * SEE) { it.type_ = t; this.near.push(it); } }
    L.length = 0; if (this.near.length) {
      for (const p of g.people) {
        const P = p.pos, d = (P.x - c.x) ** 2 + (P.z - c.z) ** 2, was = p.brush || 0; p.brush = 0; if (d > SEE * SEE || p.inside || p.gone) continue; const flat = p.state === 'rag' && p.rag?.b, it = this.touch(P.x, P.z, P.y - .3, 2, flat ? 1.1 : .4, o); if (!it) continue;
        if (flat) { const h = p.rag.b[0].translation(), q = p.rag.b[2]?.translation() || h, a = Math.atan2(q.x - h.x, q.z - h.z); L.push({ d, x: h.x, z: h.z, s: Math.sin(a), c: Math.cos(a), X: 0, Z: .62, a: h.y - .3, b: Math.max(h.y, q.y) + .28 }); }
        else { const gun = !!p.weapon?.m, s = Math.sin(p.yaw), k = Math.cos(p.yaw), f = gun ? .16 : .04; L.push({ d, x: P.x + s * f, z: P.z + k * f, s, c: k, X: 0, Z: gun ? .22 : .08, a: P.y - .25, b: P.y + (p.state === 'swim' ? 1.4 : 1.86) }); }
        if (it.type_ !== 'bush' && it.type_ !== 'grasstuft') continue; const V = p.vel, sp = Math.hypot(V?.x || 0, V?.z || 0); p.brush = it.type_ === 'bush' ? clamp(o.k / .8) : .25; p.brushD = (was ? p.brushD || 0 : .3) + sp * dt; if (p.brushD > .45) { p.brushD = rnd() * .15; if (d < 900) g.sfx('st_grass', P, clamp(.12 + sp * .07) * (it.type_ === 'bush' ? 1 : .5), .72 + rnd() * .25, 3); if (sp > 3.5 && it.type_ === 'bush') g.fx.leaves({ x: P.x, y: P.y + .7, z: P.z }, V, 2); }
      }
      for (const k of g.cars) {
        const P = k.p, d = (P.x - c.x) ** 2 + (P.z - c.z) ** 2; if (d > (SEE + 4) ** 2 || k.dead) continue; const H = k.half, it = this.touch(P.x, P.z, P.y - .4, 2.6, Math.hypot(H[0], H[2]), o); if (!it) { k.brush = null; continue; }
        const q = k.q, fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), l = Math.hypot(fx, fz) || 1, y0 = k.toWorld(0, .16, 0, v).y; L.push({ d: d * .5, x: P.x, z: P.z, s: fx / l, c: fz / l, X: H[0] - .03, Z: H[2] - .03, a: y0 - .5, b: k.toWorld(0, k.h.dim[1], 0, w).y + .03 });
        const V = k.v, sp = Math.abs(k.speed ?? 0); for (const b of this.near) { if (b.type_ !== 'bush' && b.type_ !== 'grasstuft') continue; v.set(b.x, b.y, b.z); const n = k.toLocal(v, w), in_ = Math.abs(n.x) < H[0] + .15 && Math.abs(n.z) < H[2] + .15 && Math.abs(n.y) < 1.4; if (!in_) { if (b.by === k) b.by = null; continue; } if (b.by !== k) { b.by = k; if (sp > 2 && b.type_ === 'bush') { g.sfx('st_grass', b, clamp(.4 + sp * .05), .55, 6); g.sfx('cloth', b, clamp(.2 + sp * .03), .7, 5); g.fx.leaves({ x: b.x, y: b.y + .6, z: b.z }, V, 4 + Math.min(12, sp | 0)); const m = k.s?.m || 1400; if (!k.net) k.b?.applyImpulse({ x: -V.x * m * .025, y: 0, z: -V.z * m * .025 }, true); if (k.driver === g.player) g.shake?.(clamp(sp * .006, .03, .12)); } } if (!b.down) { b.down = 1; b.ht ??= 1; this.down.add(b); /* pressed flat it follows the slope */ const e = .7; w.set(ground(b.x - e, b.z) - ground(b.x + e, b.z), e * 2, ground(b.x, b.z - e) - ground(b.x, b.z + e)).normalize(); b.lie = q0.setFromUnitVectors(Y, w).multiply(q1.setFromAxisAngle(Y, b.ry)).toArray(); } b.wait = 6; }
      }
      // the lens itself: no leaf goes through it
      if (this.touch(c.x, c.z, c.y - .4, .8, .4, o)) L.push({ d: -1, x: c.x, z: c.z, s: 0, c: 1, X: 0, Z: 0, a: c.y - .5, b: c.y + .5 });
    } else for (const p of g.people) p.brush = 0;
    for (const b of this.down) { b.wait -= dt; const to = b.by ? .30 : b.wait > 0 ? .42 : .8, h = b.ht; b.ht = damp(h, to, b.by ? 12 : to > .5 ? .05 : 1.2, dt); if (Math.abs(b.ht - (b.hd ?? 1)) > .006) { b.hd = b.ht; b.wd = 1 + (1 - b.ht) * .22; this.fix(b); } if (!b.by && b.wait < -60) { b.down = 0; this.down.delete(b); } }
    if (L.length > MAX) { L.sort((a, b) => a.d - b.d); L.length = MAX; } shove.n.value = L.length; L.forEach((e, i) => { shove.a.value[i].set(e.x, e.z, e.s, e.c); shove.b.value[i].set(e.X, e.Z, e.a, e.b); });
  }
  fix(it) { const b = this.g.props?.batches?.[it.type_]; if (b) { b.fix(it); this.g.props.dirty = true; } }
}
