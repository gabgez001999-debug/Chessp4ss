// What the others are doing, shown here with real bodies: a figure that walks after the newest word from its owner, a car that is driven by it.
// Both stay inside the physics of this device, so nobody passes through a wall, a car or somebody else on the way.
import * as THREE from '../../vendor/three.js';
import { Vehicle } from '../phys/vehicle.js';
import { Weapon, bullet, Rocket } from '../game/weapons.js';
import { ground } from '../world/layout.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, damp, wrap, rnd } from '../core/m.js';
import { S, MODELS, CARS, ARMS, TEL } from './snap.js';
import { Cell, phoneLamp } from '../char/held.js';
import { MOOD } from '../char/anim.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), now = () => performance.now();
/** the longest we guess ahead when no news arrive, in seconds */
const REACH = .5;
const lead = (T, max = REACH) => clamp((now() - T) / 1000, 0, max);

export class Puppet {
  constructor(net, own, s) { this.net = net; this.own = own; this.n = s.n; this.s = s; this.T = now(); this.off = 0; this.far = 0; this.lost = 0; this.p = null; this.fallT = 0; this.kind = 1; this.d = 0; }
  feed(s, T) { this.s = s; this.T = T; this.seen = now(); this.dead = false; }
  get player() { return this.s.role === 'player'; }
  get peer() { return this.net.peers.get(this.own); }
  async make() {
    if (this.busy || this.p) return; this.busy = true; const { net, s } = this, g = net.g; try {
      const P = this.peer, look = this.player ? P?.ava : null, k = s.car && net.byRef(s.car); if (s.car && s.st === S.seat && !k) return; const p = await g.person(look?.m && MODELS.includes(look.m) ? look.m : MODELS[s.m], { x: s.x, y: s.y, z: s.z, yaw: s.yaw, voice: s.voice, hero: undefined, name: this.player ? P?.name || '' : '' }); if (this.gone) { g.removePerson(p); return; }
      if (look) p.human.dress?.(look.c); this.take(p); if (!p.hero && p.female) p.anim.style = p.gait = 'walk_f'; else if (!this.player) p.gait = 'walk';
      p.place(s.x, s.y, s.z, s.yaw); if (s.st === S.seat && k && !k.seat[s.seat]) p.sit(k, s.seat); else if (s.st === S.rag || s.st === S.dead) this.fall(); this.arm();
    } finally { this.busy = false; }
  }
  /** this figure moves as somebody else says from now on */
  take(p) { const { net, s } = this; this.p = p; p.net = this; p.keep = true; p.civil = false; p.brain = null; p.role = s.role || undefined; p.exact = true; p.hurt = (dmg, o = {}) => net.hurt(p, dmg, o); p.held?.drop(); if (this.player) { p.friend = !net.rules.pvp; p.mate = this.own; } p.hostile = s.role === 'goon'; }
  /** the gun (or fist) the owner has out */
  arm() { const { p, s } = this, k = ARMS[s.arm]; if (!p || p.state === 'rag' || (p.weapon?.kind ?? '') === k) return; if (k === 'fist' && !this.player && !p.weapon) return; p.weapon?.dispose(); const w = new Weapon(this.net.g, p, k, 999); w.mag = 99; if (p.inCar || this.cell) w.hide(true); }
  /** the telephone in their hand: at the chest, at the eye, at arm's length or at the ear, just as over there */
  tel(dt) {
    const { p, s } = this, g = this.net.g, m = TEL[s.tel || 0]; let c = this.cell; if (c && p.held !== c) { c.end(); c = this.cell = null; this.telT = g.t + .6; this.lk = 0; if (!p.inCar) p.weapon?.hide(false); p.face?.set(p.mood || {}); }
    if (c && p.state !== 'foot' && p.state !== 'air') { c.end(); c.drop(); return; } if (!c) { if (!m || p.state !== 'foot' || p.busy || p.inCar || p.held || p.dead || g.t < (this.telT || 0)) return; p.weapon?.hide(true); if (p.weapon) p.weapon.want = false; c = this.cell = new Cell(p, phoneLamp()); c.pitch = s.tp; g.sfx?.('cloth', p.pos, .25); }
    if (!m || c.back) { c.away(); this.lk = 0; } else { if (c.mode !== m) { p.face?.set(m === 'self' ? MOOD.smile : p.mood || {}); c.mode = m; } c.pitch = damp(c.pitch, s.tp, 14, dt); c.wide = s.wide; c.sign = m === 'self' ? s.sign : 0; this.lk = damp(this.lk || 0, s.lamp, 14, dt); } c.m.led.visible = this.lk > .3; const e = c.back ? null : c.sight || (c.mode === 'cam' ? c.eye : null); if (e) p.anim.look = e;
  }
  beam(U, night) { const { cell: c, s, p } = this, cam = c.mode === 'cam', y = cam ? s.yaw + (s.ey || 0) : p.yaw, k = cam ? Math.cos(s.tp) : 1; U.uBeam.value.set(c.eye.x, c.eye.y, c.eye.z, this.lk * (.16 + .34 * night)); U.uBeamD.value.set(Math.sin(y) * k, cam ? .06 - Math.sin(s.tp) : -.2, Math.cos(y) * k).normalize(); return true; }
  fall() { const { p, s } = this; if (s.st === S.dead) { this.net.died(this); p.dead = true; p.hp = 0; } p.vel.set(s.vx, s.vy, s.vz); if (p.state !== 'rag') p.ragdoll({ tone: s.st === S.dead ? .25 : .9 }); }
  update(dt) {
    const { p, s, net } = this, g = net.g; if (!p) return; if (p.gone) { this.p = null; return; } const L = lead(this.T), X = s.x + s.vx * L, Y = s.y + (s.st === S.air || s.st === S.rag ? 0 : s.vy * L), Z = s.z + s.vz * L, st = s.st, w = p.want, dx = X - p.pos.x, dy = Y - p.pos.y, dz = Z - p.pos.z, D = Math.hypot(dx, dz); this.d = D; p.max = 100; if (!p.dead) p.hp = Math.max(1, s.hp * 100); w.speed = 0; w.yaw = null; p.exact = this.player || p.cd < 50; p.under = false;
    if (this.cell && (st !== S.foot || p.state !== 'foot' || p.dead)) this.tel(dt);
    if (p.dead && st !== S.dead) { this.drop(); return; }   // up again somewhere else: a new body is built from the next word
    if (st === S.rag || st === S.dead) { if (p.inCar && st === S.rag && !p.ent && (this.off += dt) < .4) return; this.off = 0; if (p.state !== 'rag' || st === S.dead && !p.dead) { if (p.state === 'rag') { this.net.died(this); p.dead = true; p.hp = 0; p.rag.dead = true; } else this.fall(); } this.drag(dt, X, Y, Z, L); return; }
    if (p.state === 'rag') { p.rag.stay = 99; if (g.t < this.fallT) return; if (p.rag.t > .5) { p.getUp(); this.off = 0; } return; }
    if (st === S.seat) return this.ride(dt, X, Y, Z);
    if (p.inCar) { if (!p.ent) { if (!p.leave() || (this.off += dt) > 1.2) this.jump(X, Y, Z); } else if ((this.off += dt) > (p.ent.out ? 4 : 3)) this.jump(X, Y, Z); return; }
    if (st === S.enter) { if (p.state !== 'enter' && p.state === 'foot' && (this.off += dt) > .35) { const k = net.byRef(s.car); this.off = 0; if (k) p.enter(k, s.seat); } if (p.state === 'enter') { this.far = D > 5 ? this.far + dt : 0; if (this.far > 1.5) { p.cancelEnter(); this.jump(X, Y, Z); } return; } } else if (p.state === 'enter') { if ((this.off += dt) > .8) { p.cancelEnter(); this.off = 0; } return; } else this.off = 0;
    this.arm(); const h = p.weapon; if (h) { h.want = !!s.at; if (s.at) { h.at.x = damp(h.at.x, s.at.x, h.at.lengthSq() ? 22 : 999, dt); h.at.y = damp(h.at.y, s.at.y, h.at.lengthSq() ? 22 : 999, dt); h.at.z = damp(h.at.z, s.at.z, h.at.lengthSq() ? 22 : 999, dt); } }
    if (s.low) p.landK = .92; if (this.player && s.ey !== undefined) { const y = s.ey + s.yaw; p.anim.look = s.at ? h?.at : Math.abs(s.ey) < 1.5 ? (this.eye ??= V()).set(p.pos.x + Math.sin(y) * 9, p.pos.y + 1.5 - Math.sin(s.ep) * 9, p.pos.z + Math.cos(y) * 9) : null; }
    if (this.player && p.state === 'foot' && st === S.foot) this.tel(dt);
    if (p.state === 'act') { this.far = D > 3.5 ? this.far + dt : 0; if (this.far > .8 && !p.actD?.ladder) { p.actD = null; p.anim.release('L'); p.anim.release('R'); p.state = 'foot'; this.jump(X, Y, Z); } return; }
    const wet = p.state === 'swim'; p.wantDown = wet && !!s.dive && dy < -.12; p.wantUp = wet && s.dive && dy > .12 ? .2 : 0; p.dive = wet ? p.dive : 0;
    // how far behind are we? a little is made up on the way, a lot by a jump nobody sees coming anyway
    this.far = D > 1.6 || Math.abs(dy) > 1.1 && p.state !== 'air' && !wet ? this.far + dt * (D > 6 ? 5 : 1) : Math.max(0, this.far - dt * 2); if (D > 14 || this.far > 1.6) { this.jump(X, Y, Z); return; }
    const near = D < .05 && Math.hypot(s.vx, s.vz) < .15; let vx = s.vx, vz = s.vz; const k = st === S.air ? 2 : 4.5; if (!near) { vx += clamp(dx * k, -3.5, 3.5); vz += clamp(dz * k, -3.5, 3.5); } else vx = vz = 0; const v = Math.hypot(vx, vz); if (v > .04) { w.x = vx / v; w.z = vz / v; w.speed = Math.min(v, wet ? 9 : 7.6); if (!wet && p.grounded) { const f = 1 - Math.exp(-14 * dt); p.vel.x += (w.x * w.speed - p.vel.x) * f; p.vel.z += (w.z * w.speed - p.vel.z) * f; } if (wet) w.speed = v > 2 ? 5 : 2; } else w.x = w.z = 0; w.yaw = wet ? null : s.yaw;
  }
  /** straight to where they are; the way there was not possible here */
  jump(x, y, z) { const { p, s } = this; if (p.inCar) p.leave(true); if (p.state === 'act') p.state = 'foot'; p.place(x, y, z, s.yaw); if (p.state !== 'swim') p.state = 'foot'; p.busy = false; p.going = null; this.far = this.off = 0; }
  ride(dt, X, Y, Z) {
    const { p, s, net } = this, k = net.byRef(s.car); this.far = 0; if (!k) { if ((this.off += dt) > 1.5) this.drop(); return; } if (p.inCar === k) { if (p.ent) { if ((this.off += dt) > 5) { p.leave(true); p.sit(k, s.seat); this.off = 0; } } else { this.off = 0; if (p.seatS !== s.seat && !k.seat[s.seat]) { p.leave(true); p.sit(k, s.seat); } } return; }
    if (p.state === 'enter' || p.ent) { if ((this.off += dt) < 4.5) return; } this.off = 0; if (k.seat[s.seat] && k.seat[s.seat] !== p) { const o = k.seat[s.seat]; if (o === net.g.player || o.ent) return; if (o.net) o.net.drop(); else o.leave(true); } if (p.inCar) p.leave(true); p.state = 'foot'; p.busy = false; p.going = null; p.held?.drop(); p.sit(k, s.seat); if (s.seat === 1) k.driver = p;
  }
  /** a falling body follows the one that really falls */
  drag(dt, X, Y, Z, L) {
    const { p, s } = this, r = p.rag; if (!r) return; r.stay = 99; if (r.t > 6) r.t = 6; r.still = Math.min(r.still, s.st === S.dead ? 9 : .3); if (s.st === S.dead && r.t > 6 && this.d < .5) return; r.center(a); const ex = X - a.x, ey = Y + .3 - a.y, ez = Z - a.z, d = Math.hypot(ex, ey, ez); if (d > 5) { for (const B of r.b) { const t = B.translation(); B.setTranslation({ x: t.x + ex, y: t.y + ey, z: t.z + ez }, true); B.setLinvel({ x: s.vx, y: s.vy, z: s.vz }, true); } return; } if (d < .08) return;
    const k = Math.min(1, 9 * dt), lv = r.b[1].linvel(), vx = clamp(s.vx + ex * 5, -20, 20) - lv.x, vy = ey > .25 ? clamp(s.vy + ey * 5, -9, 9) - lv.y : 0, vz = clamp(s.vz + ez * 5, -20, 20) - lv.z; for (const B of r.b) { const u = B.linvel(); B.setLinvel({ x: u.x + vx * k, y: u.y + vy * k, z: u.z + vz * k }, true); }
  }
  // ------------------------------------------------------------ single events
  /** shots fired by them, seen from here: light, noise, marks; what they hit in flesh is decided over there */
  shoot(L) { const { p, net } = this, g = net.g; if (!p || p.state === 'rag' || p.inCar) return; this.arm(); const w = p.weapon; if (!w?.m || w.hidden) return; w.want = true; w.shown(L, bullet, Rocket); }
  drop() { this.gone = true; const { p, net } = this; if (p) { this.p = null; if (p.inCar) p.leave(true); net.g.removePerson(p); } net.forget(this); }
}

/** a car whose driver sits at another screen. It keeps its own wheels, springs and dents; the owner's word pulls it gently to the right place */
export class Ghost {
  constructor(net, own, s) { this.net = net; this.own = own; this.n = s.n; this.s = s; this.T = now(); this.k = null; this.soft = 0; this.far = 0; this.kind = 2; this.Q = new THREE.Quaternion(); }
  feed(s, T) { this.s = s; this.T = T; this.seen = now(); this.dead = false; if (this.k) this.wear(); }
  get civil() { return this.s.civil || this.s.parked; }
  async make() {
    if (this.busy || this.k) return; const { net, s } = this, g = net.g; if (!this.free(s)) return; this.busy = true; try { const k = await g.car(CARS[s.m], s.x, s.y, s.z, 0, { color: s.color, dirt: s.dirt }); if (this.gone) { g.removeCar(k); return; } this.take(k); this.put(); this.wear(true); } finally { this.busy = false; }
  }
  /** this car is theirs from now on */
  take(k) { this.k = k; k.net = this; k.keep = true; k.ai = null; k.civil = k.parked = k.mine = false; k.unit = null; k.boom = 0; if (k.bay !== undefined) { this.net.g.traffic?.bay.delete(k.bay); k.bay = undefined; } }
  /** nothing of ours in the way? two towns meet: the car of the lower name stays */
  free(s) { const { net } = this, g = net.g; for (const k of [...g.cars]) { if (k.net === this || k.dead) continue; const d = Math.hypot(k.p.x - s.x, k.p.z - s.z); if (d > 5 || Math.abs(k.p.y - s.y) > 2.2) continue; const r = (k.half[2] + 2.4) * .72; if (d > r) continue; if (k.net) { if (k.net.stale) { k.net.drop(); continue; } return false; } if ((k.civil || k.parked) && !k.mine && k !== g.player?.inCar && !Object.values(k.seat).some(m => m === g.player || m.net) && this.own < net.id) { g.traffic?.drop(k); continue; } return false; } return true; }
  put() { const { k, s } = this, B = k.b, L = lead(this.T); B.setTranslation({ x: s.x + s.vx * L, y: s.y + .01, z: s.z + s.vz * L }, true); B.setRotation(s.q, true); B.setLinvel({ x: s.vx, y: s.vy, z: s.vz }, true); B.setAngvel({ x: s.wx, y: s.wy, z: s.wz }, true); for (const w of k.w) w.om = (s.vx * k.fwd.x + s.vz * k.fwd.z) / w.r; k.steerA = s.steer; k.sync(); this.far = 0; }
  /** everything that shows on the outside */
  wear(first) {
    const { k, s } = this, h = k.h; k.engine = !!s.engine; k.engOn = s.engOn; k.lights = s.lights; k.siren = s.siren; if (s.horn) k.horn = .14; k.hand = s.hand; k.hazard = s.hazard; k.turnSig = s.sig; k.throttle = s.thr; k.brake = s.brk; k.aim = s.steer; k.steer = clamp(s.steer / k.s.st, -1, 1); k.fill = Math.max(k.fill, s.fill); k.open = !!s.open; k.cab = !!s.cab; k.locked = !!s.locked; if (!s.wrecked || first) k.hp = s.hp; if (k.wrecked && !s.wrecked) { this.drop(); return; }
    for (let i = 0; i < 4; i++) { k.w[i].flat = !!(s.flat >> i & 1); if (s.gone >> i & 1 && !k.gone[i + 1]) k.breakGlass(i + 1); } for (let i = 1; i < 7; i++) if (s.torn >> i & 1 && h.hinge[i] && k.look.hasPart(i)) first ? k.look.drop(i) : k.tear(i); if (s.wrecked && !k.wrecked) k.wreck(true);
  }
  /** called after the springs and tyres in every physics step: closes the gap to where the owner has it */
  pull(dt) {
    const { k, s } = this, B = k.b, L = lead(this.T, .35), p = k.p, ex = s.x + s.vx * L - p.x, ey = s.y + s.vy * L - p.y, ez = s.z + s.vz * L - p.z, d = Math.hypot(ex, ez), W = Math.hypot(s.wx, s.wy, s.wz), Q = this.Q.set(s.q.x, s.q.y, s.q.z, s.q.w); if (W > .02) { const an = W * L; Q.premultiply(q.set(s.wx / W * Math.sin(an / 2), s.wy / W * Math.sin(an / 2), s.wz / W * Math.sin(an / 2), Math.cos(an / 2))); }
    q2.set(k.q.x, k.q.y, k.q.z, k.q.w).invert().premultiply(Q); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); const an = 2 * Math.acos(clamp(q2.w, -1, 1)), si = Math.sqrt(Math.max(1e-9, 1 - q2.w * q2.w)), still = Math.hypot(s.vx, s.vy, s.vz) < .12 && W < .06; if (B.isSleeping() && d < .05 && Math.abs(ey) < .08 && an < .03) return; if (still && d < .025 && an < .012 && k.speed < .1) return;
    this.soft = Math.max(0, this.soft - dt); const bad = d > 2.2 || an > .9 || Math.abs(ey) > 1.6; this.far = bad ? this.far + dt * (d > 9 ? 9 : 1) : 0; if (this.far > .9) { this.put(); return; }
    const g = this.soft > 0 ? .25 : 1, f = Math.min(1, (still ? 12 : 9) * g * dt), kp = still ? 5 : 3.4, v = k.v, up = Math.abs(ey) > .10 || !k.on, w = B.angvel(), cl = (x, m) => clamp(x, -m, m); B.setLinvel({ x: v.x + (s.vx + cl(ex * kp, 9) - v.x) * f, y: v.y + (up ? (s.vy + cl(ey * kp, 6) - v.y) * f * .7 : 0), z: v.z + (s.vz + cl(ez * kp, 9) - v.z) * f }, true);
    const r = an / si * kp, yaw = 1, tilt = k.on > 2 && an < .25 ? .25 : 1; B.setAngvel({ x: w.x + (s.wx + q2.x * r - w.x) * f * tilt, y: w.y + (s.wy + q2.y * r - w.y) * f * yaw, z: w.z + (s.wz + q2.z * r - w.z) * f * tilt }, true);
  }
  drop() { this.gone = true; const { k, net } = this; if (k) { this.k = null; k.net = null; net.g.removeCar(k); } net.forget(this); }
}
