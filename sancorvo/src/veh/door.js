// Doors are solid. A leaf turns until something stands in its way, gets pushed shut or torn off,
// and people, limbs and the camera bump into it while it is open.
import { RP, G, mask, ALL } from '../phys/phys.js';
import { clamp, damp } from '../core/m.js';
export const MAX = 1.12, WIDE = 1.03, ROOM = .68, STAND = [.40, -.36, -.80];   // doors[i] = 1 is MAX radians; how far a hand opens it; the least a body needs; where one stands: beside the car, behind the edge of the door, turned towards it
const WALL = mask(ALL, G.WORLD | G.PROP | G.VEH), FOLK = mask(ALL, G.CHAR), P = { x: 0, y: 0, z: 0 }, R = { x: 0, y: 0, z: 0, w: 1 }, C = { x: 0, y: 0, z: 0 }, NONE = {}, cap = [], UP = { x: 0, y: 0, z: 0, w: 1 };
const DIRS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) { const l = Math.hypot(x, y, z); DIRS.push([x / l, y / l, z / l]); }
/** the outline of a leaf from its own mesh: panel, window frame and mirror as three convex hulls around the hinge, a centimetre of air included */
export function outline(P, info, n, part, H, belt) {
  const all = []; let low = -9; for (let i = 0; i < n; i++) if (info[i * 4 + 1] === part) { const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; all.push(p); if (p[1] <= belt) low = Math.max(low, p[0]); } if (!all.length) return null;
  const up = all.filter(p => p[1] > belt + .05), rail = up.length ? Math.max(...up.filter(p => p[1] > belt + .22).map(p => p[0]), .3) + .10 : 0, sets = [all.filter(p => p[1] <= belt + .01 && p[0] > low - .17), up.filter(p => p[0] <= rail), up.filter(p => p[0] > rail)];
  return sets.filter(S => S.length > 5).map(S => { const o = new Map(); for (const d of DIRS) { let b = null, m = -1e9; for (const p of S) { const v = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (v > m) { m = v; b = p; } } const q = [b[0] + d[0] * .010 - H[0], b[1] + d[1] * .010, b[2] + d[2] * .010 - H[2]]; o.set(q.map(v => v.toFixed(3)).join(), q); } return [...o.values()]; });
}
/** hulls of door i as physics shapes; the right side is the left one mirrored */
function leaf(h, i) { const L = h._leaf ??= {}; if (L[i]) return L[i]; const s = i % 2 ? 1 : -1, S = h.leaf?.[i % 2 ? i : i - 1] || []; const F = pts => new Float32Array(pts.flatMap(p => [p[0] * s, p[1], p[2]])); const l = S.map(p => RP.ColliderDesc.convexHull(F(p))?.shape).filter(Boolean); l.all = F(S.slice(0, 2).flat()); return L[i] = l; }
export const DOORS = {
  /** what does door i touch at angle th (radians)? `who` = the person using it, does not count */
  leafHit(i, th, who, groups = WALL, soft = false) {
    const H = this.h.hinge[i], an = th * H[4] / 2, s = Math.sin(an), c = Math.cos(an), q = this.q, w = this.phys.w, tags = this.phys.tags; R.x = q.x * c - q.z * s; R.y = q.w * s + q.y * c; R.z = q.x * s + q.z * c; R.w = q.w * c - q.y * s; this.toWorld(H[0], 0, H[2], P);
    const ok = who || soft || groups & G.CHAR ? k => { const t = tags.get(k.handle); return !(t && (who && t.ref === who || soft && t.dyn || t.kind === 'char' && t.ref.inCar === this)); } : undefined; for (const S of leaf(this.h, i)) { const col = w.intersectionWithShape(P, R, S, undefined, groups, undefined, this.b, ok); if (col) return tags.get(col.handle) ?? NONE; } return null;
  },
  /** turn door i from a to b as far as nothing is in the way; the last free angle comes back, this.stop says what was met */
  swing(i, a, b, who, groups = WALL, soft) {
    this.stop = null; const n = Math.max(1, Math.ceil(Math.abs(b - a) / .07)); let ok = a; for (let k = 1; k <= n; k++) { const t = a + (b - a) * k / n, m = this.leafHit(i, t, who, groups, soft); if (!m) { ok = t; continue; } this.stop = m; let hi = t; for (let j = 0; j < 5; j++) { const c = (ok + hi) / 2; if (this.leafHit(i, c, who, groups, soft)) hi = c; else ok = c; } return ok; } return b;
  },
  /** a hand moves the door: returns the angle it really got to */
  turnDoor(i, to, who) { const a = this.doors[i] * MAX; to = clamp(to, 0, WIDE + .05); (this.heldF ??= [])[i] = this.g.frame; if (Math.abs(to - a) < 1e-4) return a; const r = this.swing(i, a, to, who, WALL | FOLK); if (this.stop) this.meet(i, this.stop, Math.sign(to - a)); this.setDoor(i, r / MAX); this.doorT[i] = this.doors[i]; return r; },
  setDoor(i, v) { const was = this.doors[i]; if (v < .025 && was >= .025 && was > v) { v = 0; this.doorT[i] = 0; this.doorV[i] = 0; if (i < 5) this.g.sfx?.('door_close', this.toWorld(this.h.hinge[i][0], .8, this.h.handle[2], {}), .9); } this.doors[i] = v; this.look.setOpen(i, v); if (i < 5) this.leafPose(i); },
  /** the open leaf as something to bump into */
  leafPose(i) {
    const K = this.leafC ??= {}, a = this.doors[i] * MAX, on = a > .06 && this.look.hasPart(i); let c = K[i]; if (!on) { if (c?.isEnabled()) c.setEnabled(false); return; } const H = this.h.hinge[i], L = leaf(this.h, i); if (!L.length) return;
    if (!c) { const d = RP.ColliderDesc.convexHull(L.all); if (!d) return; d.setMass(0).setFriction(.3).setCollisionGroups(mask(G.VEH, G.CHAR | G.RAG | G.DEB)); c = K[i] = this.phys.tag(this.phys.w.createCollider(d, this.b), { kind: 'veh', ref: this, mat: 'metal', door: i }); } else if (!c.isEnabled()) c.setEnabled(true);
    C.x = H[0]; C.y = 0; C.z = H[2]; c.setTranslationWrtParent(C); const an = a * H[4] / 2; UP.x = UP.z = 0; UP.y = Math.sin(an); UP.w = Math.cos(an); c.setRotationWrtParent(UP);
  },
  /** somebody or something light stands in the way of the leaf: it gets a push */
  meet(i, t, dir) { const s = i % 2 ? 1 : -1, a = this.doors[i] * MAX, x = Math.cos(a) * s * dir, z = Math.sin(a) * dir, L = this.left, F = this.fwd, wx = L.x * x + F.x * z, wz = L.z * x + F.z * z; if (t.dyn && t.ref?.body) { const m = Math.min(t.ref.mass ?? 10, 60); t.ref.body.applyImpulse({ x: wx * m * .5, y: m * .06, z: wz * m * .5 }, true); } else if (t.kind === 'char' && t.ref?.state === 'foot' && !t.ref.lunge) { t.ref.lunge = { x: wx * 1.3, z: wz * 1.3, t: .14 }; if (this.g.t - (t.ref.doorT ?? -9) > 3) { t.ref.doorT = this.g.t; this.g.sfx?.('cloth', t.ref.pos, .5); if (!t.ref.player) this.g.bark?.(t.ref, 'pushed'); } } },
  /** all six flaps, once per frame: moved by hands, by their own weight once the lock is gone, by walls and by the wind */
  turnDoors(dt) {
    const k = this.look, h = this.h, v = this.v, ax = (v.x - (this.lv?.x ?? v.x)) / Math.max(dt, .005), az = (v.z - (this.lv?.z ?? v.z)) / Math.max(dt, .005); this.lv = { x: v.x, y: v.y, z: v.z }; const af = ax * this.fwd.x + az * this.fwd.z, fr = this.g.frame ?? 0;
    for (let i = 1; i < 7; i++) {
      if (!h.hinge[i]) continue; if (!k.hasPart(i)) { if (this.leafC?.[i]?.isEnabled()) this.leafPose(i); continue; } const was = this.doors[i], lose = this.loose >> i & 1; if (!was && !lose && !(this.doorT[i] > 0)) { if (k.open[i]) this.setDoor(i, 0); continue; } let to = was;
      if (this.heldF?.[i] >= fr - 1) { /* a hand is on it */ }
      else if (lose) { const sw = i < 5 ? -af * .05 : i === 5 ? clamp(this.vf * .05, 0, 2) - 3 * was : -2 * was; this.doorV[i] += (sw + (i < 5 ? (this.doorT[i] - was) * .6 : 0)) * dt * 5; this.doorV[i] *= .985; to = clamp(was + this.doorV[i] * dt, .04, 1); if (i === 5 && this.vf > 26 && to > .8) this.tear(5); }
      else { if (i < 5 && this.vf > 3 && this.doorT[i] > 0) this.doorT[i] = 0; to = damp(was, this.doorT[i], this.doorT[i] > was ? 9 : 13, dt); if (Math.abs(to - this.doorT[i]) < .004) to = this.doorT[i]; }
      if (i < 5 && leaf(h, i).length) { if (was > .03 && this.pressed(i, dt)) continue; if (to !== was) { const a = this.swing(i, was * MAX, to * MAX, null, WALL | FOLK) / MAX; if (this.stop) { const hard = Math.abs(to - was) / Math.max(dt, .004); this.meet(i, this.stop, Math.sign(to - was)); if (this.stop.kind !== 'char' && !this.stop.dyn) { if (hard > 1.4 && this.g.t - (this.knockT ?? -9) > .5) { this.knockT = this.g.t; this.g.sfx?.('metal', this.p, clamp(hard * .12, .1, .4)); } this.doorV[i] *= -.25; if (!lose && this.doorT[i] > a) this.doorT[i] = a; } } to = a; } }
      if (to !== was || k.open[i] !== was) this.setDoor(i, to);
    }
  },
  /** the car, or something else, moved the open leaf into an obstacle: it gives way, or it comes off */
  pressed(i, dt) {
    const a = this.doors[i] * MAX, moving = this.speed > .3; let t = this.leafHit(i, a, null); if (!t && moving) { t = this.leafHit(i, a, null, FOLK); if (t) { const p = t.ref; if (p?.state === 'foot' && this.speed > 4) { p.hurt?.(6 + this.speed, { kind: 'car', by: this.driver, dir: { x: this.v.x / this.speed, y: .2, z: this.v.z / this.speed }, silent: true }); p.vel?.set(this.v.x * .5, 1, this.v.z * .5); p.ragdoll?.({ tone: .9 }); } else if (p) this.meet(i, t, -1); } } if (!t) return false; const o = t.kind === 'veh' && t.ref?.v, rel = o ? Math.hypot(this.v.x - o.x, this.v.z - o.z) : this.speed; if (t.dyn) { this.meet(i, t, 1); return false; }
    if (rel > 3.2 && a > .2 && t.kind !== 'char') { this.rip(i); return true; } for (let d = .03; ; d += .03) { const b = a - d; if (b <= .03) { this.setDoor(i, 0); return true; } if (d > .40) break; if (!this.leafHit(i, b, null)) { let lo = b, hi = a; for (let j = 0; j < 4; j++) { const c = (lo + hi) / 2; if (this.leafHit(i, c, null)) hi = c; else lo = c; } if (!(this.loose >> i & 1)) this.doorT[i] = Math.min(this.doorT[i], lo / MAX); this.doorV[i] = Math.min(0, this.doorV[i]); this.setDoor(i, lo / MAX); return true; } }
    for (let d = .04; a + d < MAX + .06; d += .04) if (!this.leafHit(i, a + d, null)) { this.setDoor(i, (a + d) / MAX); this.doorT[i] = Math.min(1, this.doors[i]); return true; } this.rip(i); return true;
  },
  rip(i) { const H = this.h.hinge[i], p = this.toWorld(H[0], .7, H[2] - .5, {}); this.g.fx?.sparks?.(p, { x: this.v.x * .4, y: 1.5, z: this.v.z * .4 }, 14); this.doors[i] = this.doorT[i] = 0; this.tear(i); this.leafPose(i); },
  /** where a person stands to open the door on side s (1 left, -1 right): behind the swing of the leaf */
  standPoint(s, out = {}) { const h = this.h; return this.toWorld(s * (h.dim[0] / 2 + STAND[0]), 0, h.doorZ[0] + STAND[1], out); },
  /** can somebody get in or out on side s? the angle the door reaches, or 0 */
  access(s, who) {
    const i = s > 0 ? 1 : 2, a = !this.h.hinge[i] || !this.look.hasPart(i) ? WIDE : this.swing(i, this.doors[i] * MAX, WIDE, who, WALL, true); this.stop = null; if (a < ROOM) return 0; const w = this.phys.w, tags = this.phys.tags; cap[0] ??= new RP.Capsule(.42, .19);
    const free = k => { const t = tags.get(k.handle); return !(t && t.dyn); }, p = this.standPoint(s, {}), c = this.toWorld(s * (this.h.dim[0] / 2 + .26), 0, this.h.seats[0][2] + .14, {}); for (const q of [p, c]) { q.y += .98; if (w.intersectionWithShape(q, { x: 0, y: 0, z: 0, w: 1 }, cap[0], undefined, WALL, undefined, this.b, free)) return 0; } return a;
  },
};
