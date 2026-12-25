// Everybody else on the road: drivers who keep their lane, stop at red, swear, panic, or give chase.
import { Path, Line, edge, nearest, lanePt, laneYaw, baysNear, NA, NS } from './roads.js';
import { signal } from '../world/props.js';
import { warp, ground } from '../world/layout.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, lerp, damp, rnd, wrap, hash } from '../core/m.js';
const A = {}, B = {}, C = {}, BEND = [4, 8, 12, 17, 23, 30, 38, 48];
export const FOLK = ['f1', 'f2', 'f3', 'f4', 'm1', 'm2', 'm3', 'm4'];
const MIX = [['sedan', 4], ['piko', 3], ['suv', 2], ['van', 1.1], ['pickup', 1.3], ['taxi', 1.6], ['gt', .5]], pick = (L, r = rnd()) => { r *= L.reduce((a, b) => a + b[1], 0); for (const [k, w] of L) if ((r -= w) <= 0) return k; return L[0][0]; };
/** is this spot on screen right now? */
export function seen(g, x, y, z, far = 170) { const c = g.cam, p = c.position, dx = x - p.x, dy = y + 1 - p.y, dz = z - p.z, d = Math.hypot(dx, dy, dz); if (d > far) return false; if (d < 14) return true; const e = c.matrixWorld.elements, dot = -(e[8] * dx + e[9] * dy + e[10] * dz) / d; if (dot < Math.cos(Math.min(1.45, c.fov * .0087 * Math.max(1, c.aspect) + .22))) return false; return !g.phys.ray(p.x, p.y, p.z, dx / d, dy / d, dz / d, d - 2, mask(ALL, G.WORLD)); }
export class Driver {
  constructor(g, k, path, o = {}) { Object.assign(this, { g, k, path, s: 0, cruise: 10 + rnd() * 3.5, grip: 3.2, dec: 3.2, foot: .62, law: 1, off: 0, offT: 0, wait: 0, stuck: 0, back: 0, panic: 0, halt: 0, t: rnd(), horn: 0, side: 0 }, o); k.ai = this; }
  /** what stands or moves in front of us on our own line: distance to the bumper, its speed along it, who it is */
  ahead(max) {
    const { g, k, path: P } = this, f = k.fwd, L = k.half[2], hw = k.half[0]; let free = 99, vo = 0, who = null; const look = (o, x, z, y, hx, hz, fx, fz, vx, vz) => {
      const dx = x - k.p.x, dz = z - k.p.z, d2 = dx * dx + dz * dz; if (d2 > max * max || Math.abs(y - k.p.y) > 3.5) return; const al = dx * f.x + dz * f.z; if (al < L * .4) return; P.at(this.s + Math.min(al, 60), C); const lx = C.dz, lz = -C.dx, side = (x - C.x - lx * this.off) * lx + (z - C.z - lz * this.off) * lz, c = Math.abs(fx * C.dx + fz * C.dz), s = Math.sqrt(Math.max(0, 1 - c * c)), ew = hx * c + hz * s, el = hz * c + hx * s; if (Math.abs(side) > hw + ew + .22) return; const gap = Math.sqrt(d2) - L - el, v = vx * C.dx + vz * C.dz; if (gap - Math.max(v, 0) * .6 < free - Math.max(vo, 0) * .6) { free = gap; vo = v; who = o; }
    };
    for (const o of g.cars) if (o !== k && !o.dead && o !== this.skip) { look(o, o.p.x, o.p.z, o.p.y, o.half[0], o.half[2], o.fwd.x, o.fwd.z, o.v.x, o.v.z); if (o.speed > 2 && (this.side === 1 || o.id > k.id)) { const t = .9; look(o, o.p.x + o.v.x * t, o.p.z + o.v.z * t, o.p.y, o.half[0], o.half[2], o.fwd.x, o.fwd.z, o.v.x, o.v.z); } } for (const o of g.people) if (!o.inCar && !o.gone) look(o, o.pos.x + o.vel.x * .5, o.pos.z + o.vel.z * .5, o.pos.y, .4, .4, 1, 0, o.vel.x, o.vel.z); return { free, vo, who };
  }
  /** which side has more space: 1 left, -1 right */
  room() { const { g, k } = this, f = k.fwd, l = k.left; let L = 0, R = 0; for (const o of g.cars) { if (o === k || o.dead) continue; const dx = o.p.x - k.p.x, dz = o.p.z - k.p.z, a = dx * f.x + dz * f.z, s = dx * l.x + dz * l.z; if (a < -4 || a > 34) continue; if (s > 1 && s < 5) L++; else if (s < -1 && s > -5) R++; } const y = k.p.y + .7, w = s => g.phys.ray(k.p.x, y, k.p.z, l.x * s, 0, l.z * s, 4.6, mask(ALL, G.WORLD | G.PROP), k.b); if (w(1)) L += 2; if (w(-1)) R += 2; return L <= R ? 1 : -1; }
  steer(x, z, sp) { const k = this.k, l = k.toLocal({ x, y: k.p.y, z }, B), wb = k.h.axle[0] - k.h.axle[1]; l.z -= k.h.axle[1]; const d2 = Math.max(l.x * l.x + l.z * l.z, 1), a = l.z > .3 ? Math.atan(2 * wb * l.x / d2) : Math.sign(l.x || 1) * .6, lat = k.v.x * k.left.x + k.v.z * k.left.z, slide = sp > 6 ? Math.atan2(lat, sp) : 0; k.aim = clamp(a * (1 + sp * sp * .0011) + slide * .7, -k.s.st, k.s.st); k.steer = clamp(k.aim / k.s.st, -1, 1); }
  /** pedals: reach speed v, hold still without rolling */
  go(v) { const k = this.k, u = k.vf; k.hand = 0; if (v < .35 && Math.abs(u) < 1.5) { k.throttle = 0; k.brake = 0; k.hand = 1; return; } const e = v - u, tan = Math.abs(Math.tan(k.steerA)); k.throttle = e > -.3 ? Math.min(clamp(e * .33 + .10 + u * .006), this.foot * (1 - Math.min(.6, tan * 1.1)), k.slip > .25 ? .3 : 1) : 0; k.brake = e < -.6 && u > 1.3 ? clamp(-e * .22) : 0; if (e < -.6 && u <= 1.3) k.hand = 1; }
  update(dt) {
    const { g, k, path: P } = this, m = k.driver; if (!m || m.dead || k.wrecked || k.dead) { if (!k.dead && !m) k.throttle = 0; return; } this.t += dt; const u = k.vf, sp = Math.abs(u), L = k.half[2]; this.panic = Math.max(0, this.panic - dt); this.halt = Math.max(0, this.halt - dt); if (k.up.y < .35) { this.over = (this.over || 0) + dt; k.throttle = k.brake = 0; if (this.over > 3 && k.speed < 1) this.out?.(m); return; } this.over = 0;
    this.s = P.track(this.s, k.p.x, k.p.z); if (P.off > 9 && this.law) { const n = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)); if (n) { this.path = new Path(n.e, n.e.wide && n.off < 0 ? 0 : 0, clamp(n.s, 0, Math.max(0, n.e.L - 7))); this.s = 0; } return; }
    if (this.back > 0) { this.back -= dt; k.throttle = 0; k.hand = 0; k.brake = .7; k.steer = this.backS; k.aim = null; return; }
    let v = this.cruise * (this.panic ? 1.75 : 1), a = this.panic ? 6 : this.grip; P.at(this.s, A); let h0 = Math.atan2(A.dx, A.dz), d0 = 0; for (const d of BEND) { P.at(this.s + d, B); const h = Math.atan2(B.dx, B.dz), t = Math.abs(wrap(h - h0)); if (t > .025) v = Math.min(v, Math.sqrt(a * (d - d0) / t + 2 * this.dec * Math.max(0, d0 - 1))); h0 = h; d0 = d; if (d > 8 + sp * sp / 5) break; } { const t = Math.abs(Math.tan(k.steerA)); if (t > .08) v = Math.min(v, Math.sqrt(a * 1.25 * (k.h.axle[0] - k.h.axle[1]) / t)); }
    const T = P.turns.find(q => q.s1 > this.s); this.side = T && T.s0 - this.s < 20 ? T.side : 0; k.turnSig = this.law && T && T.s0 - this.s < 26 ? T.side : 0;
    if (this.law && !this.panic) { const st = P.stops.find(q => q.s > this.s + L - 1); if (st) { const d = st.s - this.s - L; if (d < 48) { const c = signal(st.ph, g.phys.t); if (c === 'r' || c === 'y' && d > sp * sp / 9) { v = Math.min(v, Math.sqrt(2 * 2.7 * Math.max(0, d - .4))); this.red = d < 3; } else this.red = false; } } }
    const O = this.o = this.ahead(12 + sp * 2.4), want = 1.7 + sp * .3; if (O.who) { v = Math.min(v, Math.sqrt(Math.max(O.vo, 0) ** 2 + 2 * 3.6 * Math.max(0, O.free - want))); if (O.free < 6 && sp < .8 && O.vo < 1) { this.wait += dt; } else this.wait = Math.max(0, this.wait - dt * 2); } else this.wait = Math.max(0, this.wait - dt * 2);
    if (this.halt > 0) v = 0; const pl = g.player, mine = O.who && (O.who === pl || O.who === pl?.inCar || O.who.state); this.horn -= dt; if (mine && this.wait > 1.6 && this.horn < 0 && this.law) { this.horn = 2.6 + rnd() * 4; k.horn = .25 + rnd() * .5; if (rnd() < .6) g.bark?.(m, 'road'); } else if (O.who && O.free < sp * .55 && sp > 5 && this.horn < 0) { this.horn = 2; k.horn = .5; }
    if (this.wait > (mine ? 5 : 9) && !this.red && this.offT <= 0) { this.offT = 5; this.offW = 3.1; this.wait = 2; } if (this.pushy && O.who && O.free < 7 + sp * 1.1 && O.vo < v + 4 && this.offT <= 0) { this.offT = 1.5; this.offW = 3.1 * this.room(); } this.offT -= dt; this.off = damp(this.off, this.offT > 0 ? this.offW || 0 : 0, 1.6, dt); const la = clamp(1.4 + sp * .36 + sp * sp * .012, 2.4, 24), q = P.at(this.s + la, A); this.steer(q.x + q.dz * this.off, q.z - q.dx * this.off, sp); this.go(this.vt = v);
    if (k.throttle > .25 && sp < .35 && v > 1) { this.stuck += dt; if (this.stuck > 2) { this.stuck = 0; this.back = 1.1 + rnd() * .8; this.backS = -Math.sign(k.steer || 1) * .8; } } else this.stuck = Math.max(0, this.stuck - dt);
  }
}
const EDGES = []; for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) for (let d = 0; d < 4; d++) { const e = edge(i, j, d); if (e) { const [x, z] = warp(...lanePt(e, 0, e.L / 2)); EDGES.push({ e, x, z }); } }
export class Traffic {
  constructor(g) { this.g = g; this.T = 0; this.busy = false; this.on = true; this.k = 1; this.bay = new Map(); this.used = new Set(); g.traffic = this; }
  get cars() { return this.g.cars.filter(k => k.ai && k.civil); }
  /** free of cars, cops and missions: for scenes */
  clear(x, z, r) { for (const k of [...this.g.cars]) if ((k.civil || k.parked) && k !== this.g.player?.inCar && Math.hypot(k.p.x - x, k.p.z - z) < r) this.drop(k); }
  drop(k) { if (k.bay !== undefined) this.bay.delete(k.bay); this.g.removeCar(k); }
  update(dt) {
    const g = this.g; for (const k of g.cars) if (k.ai && k.civil && !k.dead) k.ai.update(dt); if ((this.T -= dt) > 0 || !this.on) return; this.T = .2; const c = g.player ? g.player.pos : g.cam.position;
    for (const k of [...g.cars]) { if (!k.civil && !k.parked || k === g.player?.inCar || k.keep) continue; const d = Math.hypot(k.p.x - c.x, k.p.z - c.z), lim = k.parked ? 125 : 175; if (d > lim || k.wrecked && k.age > k.wreckT + 40 && d > 40 && !seen(g, k.p.x, k.p.y, k.p.z) || !k.parked && d > 95 && k.speed < 1 && !k.ai?.red && k.age > 20 && !seen(g, k.p.x, k.p.y, k.p.z)) this.drop(k); }
    if (this.busy) return; const n = g.cars.filter(k => k.civil && !k.dead).length, want = Math.round(g.set.traffic * this.k * (g.night > .6 ? .7 : 1)); if (n < want) for (let q = 0; q < 6; q++) if (this.spawn(c, n < want * .4)) break; if (g.cars.length < want + 14) this.park(c);
  }
  spawn(c, hurry) {
    const g = this.g, E = EDGES[rnd() * EDGES.length | 0], d = Math.hypot(E.x - c.x, E.z - c.z); if (d > 170 || d < 40) return false; const e = E.e, lane = rnd() * e.lanes.length | 0, s = 4 + rnd() * Math.max(1, e.L - 16), [x, z] = warp(...lanePt(e, e.lanes[lane], s)), D = Math.hypot(x - c.x, z - c.z); if (D < (hurry ? 45 : 70) || D > 160) return false; for (const k of g.cars) if (Math.hypot(k.p.x - x, k.p.z - z) < 13) return false; const y = ground(x, z); if (seen(g, x, y, z)) return false;
    this.make(pick(MIX), e, lane, s, x, y, z); return true;
  }
  async make(name, e, lane, s, x, y, z, o = {}) { const g = this.g; this.busy = true; try { const k = await g.car(name, x, y + .04, z, laneYaw(e, s), o), p = await g.person(o.who || FOLK[rnd() * 8 | 0], { x, z, voice: rnd() * 2 | 0 }); p.sit(k, 1); k.civil = true; k.engOn = true; const D = new Driver(g, k, new Path(e, lane, s), { ...o.ai }); D.out = m => g.folk?.leaveCar(m, 'flee'); const v = D.cruise * .7; k.b.setLinvel({ x: k.fwd.x * v, y: 0, z: k.fwd.z * v }, true); for (const w of k.w) w.om = v / w.r; return k; } finally { this.busy = false; } }
  park(c) { const g = this.g; let b = null, bd = 100; baysNear(c.x, c.z, 100, q => { if (this.bay.has(q.k) || this.used.has(q.k)) return; const d = Math.hypot(q.x - c.x, q.z - c.z); if (d > bd || d < 62 && seen(g, q.x, 0, q.z)) return; for (const k of g.cars) if (Math.hypot(k.p.x - q.x, k.p.z - q.z) < 5.6) return; bd = d; b = q; }); if (!b) return; const h = b.h, name = pick([['sedan', 3], ['piko', 3], ['suv', 2], ['pickup', 1.4], ['van', .8], ['gt', .6]], h); this.bay.set(b.k, 1); this.busy = true; g.car(name, b.x, undefined, b.z, b.yaw + (h * 77 % 1 < .1 ? Math.PI : 0), { color: undefined }).then(k => { k.parked = true; k.bay = b.k; k.hand = 1; this.busy = false; }); }
  // ---------------------------------------------------------------- the world talks back
  onEntered(p, k) { if (p === this.g.player) { if (k.bay !== undefined) { this.used.add(k.bay); this.bay.delete(k.bay); k.bay = undefined; } k.parked = false; k.civil = false; k.ai = null; k.mine = true; k.hand = 0; } }
  /** cars you leave behind stay for a while; the oldest go the way of all parked cars */
  onLeft(p, k) { if (p !== this.g.player) return; const L = this.left ??= []; const i = L.indexOf(k); if (i >= 0) L.splice(i, 1); L.push(k); while (L.length > 3) { const o = L.shift(); if (!o.dead && !o.driver && !o.ai) o.parked = true; } }
  onJack(p, o, k) { k.ai = null; k.civil = false; k.throttle = 0; this.g.folk?.adopt(o, rnd() < .25 && !o.female ? 'fight' : 'flee', p); }
  onCrash(k, o, hard) { const g = this.g, me = g.player; for (const c of [k, o]) { const D = c?.ai; if (!D || !c.civil || !c.driver || hard < 1.6) continue; const by = (c === k ? o : k)?.driver; D.halt = Math.max(D.halt, 1 + rnd() * 2); if (hard > 2.5) D.k.horn = .3; if (by === me && hard > 2.2 && this.angry !== D) { this.angry = D; const r = rnd(), m = c.driver; g.after(.8 + rnd() * .8, () => { if (c.dead || c.driver !== m || m.dead) return; if (r < .28 && c.speed < 2) g.folk?.leaveCar(m, 'fight', me); else if (r < .6) { D.panic = 9; D.halt = 0; } else g.bark?.(m, 'road'); }); } } }
  onNoise(p, R, by) { for (const k of this.g.cars) if (k.ai && k.civil && k.driver && Math.hypot(k.p.x - p.x, k.p.z - p.z) < R * .8 && !k.ai.panic) { k.ai.panic = 6 + rnd() * 8; k.ai.halt = 0; if (rnd() < .3) this.g.bark?.(k.driver, 'scared'); } }
  onBlast(p) { this.onNoise(p, 90); }
  onHurt(p, dmg, kind, by) { const k = p.inCar; if (k?.ai && k.civil) { k.ai.panic = 12; k.ai.halt = 0; } }
}
