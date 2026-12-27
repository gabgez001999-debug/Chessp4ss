// The law. Crimes add heat, heat becomes stars, stars become sirens.
import { Line, edge, lanePt, laneYaw, route, NA, NS } from './roads.js';
import { Driver, seen } from './traffic.js';
import { Shooter, around, cliff } from './npc.js';
import { warp, ground } from '../world/layout.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, lerp, damp, rnd, wrap } from '../core/m.js';
const WLD = mask(ALL, G.WORLD);
export class Cop extends Shooter {
  constructor(g, p, pol, o) { super(g, p, { near: 6, far: 15, err: 3, ...o }); this.pol = pol; p.role = 'cop'; p.max = p.hp = 110; }
  update(dt) {
    const { g, p, pol } = this, T = g.player; if (p.dead || p.inCar || p.state !== 'foot') return super.update(dt); if (!pol.stars) { p.weapon.want = false; p.want.speed = 0; p.want.yaw = null; p.anim.look = null; return; } const heavy = pol.stars > 1 && !pol.mild; this.alert = true; this.err = p.aimErr = pol.stars > 3 ? 2.2 : pol.stars > 2 ? 2.8 : 3.4; if (heavy) { this.peace = false; return super.update(dt); }
    // one star: run after him and put a hand on his shoulder
    this.peace = true; super.update(dt); const dx = T.pos.x - p.pos.x, dz = T.pos.z - p.pos.z, d = Math.hypot(dx, dz); p.weapon.want = d < 15 && d > 1.6 && this.sight; const a = around(p, Math.atan2(dx, dz), Math.min(1.4, Math.max(.3, d - .6))); if (d > 1.05 && !cliff(p, a)) { p.want.x = Math.sin(a); p.want.z = Math.cos(a); p.want.speed = d > 9 ? 5.7 : p.weapon.want ? 3 : 4.4; } else p.want.speed = 0; p.want.yaw = d < 12 ? Math.atan2(dx, dz) : null; p.anim.look = T.head;
  }
}
class Unit {
  constructor(pol, k, crew) { this.pol = pol; this.g = pol.g; this.k = k; this.crew = crew; this.mode = 'drive'; this.t = 0; this.T = 0; const D = this.D = new Driver(this.g, k, new Line([[k.p.x, k.p.z], [k.p.x + k.fwd.x * 30, k.p.z + k.fwd.z * 30]]), { law: 0, grip: 8.5, dec: 6, foot: 1, pushy: true, cruise: 24 }); k.unit = this; k.siren = true; k.engOn = true; D.out = () => this.out(); }
  get alive() { return this.crew.filter(p => !p.dead && !p.gone); }
  out() { if (this.mode === 'foot') return; this.mode = 'foot'; this.k.throttle = 0; this.k.brake = 0; this.k.hand = 1; this.alive.forEach((p, i) => { if (p.inCar) this.g.after(i * .25, () => { if (p.inCar && !p.dead) p.leave(); }); }); if (rnd() < .8) this.g.after(.9, () => { const p = this.alive[0]; if (p && !p.inCar) this.pol.shout(p); }); }
  update(dt) {
    const { g, k, pol, D } = this, T = g.player; this.t += dt; if (k.dead) return; const tx = pol.stars ? pol.last.x : k.p.x, tz = pol.stars ? pol.last.z : k.p.z, d = Math.hypot(T.pos.x - k.p.x, T.pos.z - k.p.z), tv = T.inCar ? T.inCar.speed : Math.hypot(T.vel.x, T.vel.z); if (k.wrecked) { this.mode = 'foot'; return; }
    if (this.mode === 'drive') {
      const m = k.driver; if (!m || m.dead) { this.out(); return; } D.pushy = pol.stars > 0; if (!pol.stars) { k.siren = false; D.cruise = 9; if ((this.T -= dt) < 0 || D.path.len - D.s < 12) { this.T = 12; const a = rnd() * 6.28, r = route(k.p.x, k.p.z, k.p.x + Math.sin(a) * 260, k.p.z + Math.cos(a) * 260); D.path = new Line(r); D.s = 0; } D.grip = 3; D.update(dt); return; } D.grip = 8.5;
      const see = pol.eyes > 0, close = d < 42 && see && !g.phys.ray(k.p.x, k.p.y + 1, k.p.z, (T.pos.x - k.p.x) / d, (T.pos.y + .3 - k.p.y) / d * 1, (T.pos.z - k.p.z) / d, d - 2, WLD, k.b); const slow = tv < 4.5 && (!T.inCar || T.inCar.speed < 4);
      if (see && slow && d < (T.inCar ? 15 : 21) && Math.abs(T.pos.y - k.p.y) < 4) { D.halt = .5; k.throttle = 0; k.brake = k.vf > 1.3 ? 1 : 0; k.hand = k.vf > 1.3 ? 0 : 1; k.steer = 0; k.aim = null; if (k.speed < 1.6) this.out(); return; }
      if (close) { const q = T.inCar, lead = clamp(d / (k.speed + 6), 0, 1.2), x = T.pos.x + (q ? q.v.x : T.vel.x) * lead, z = T.pos.z + (q ? q.v.z : T.vel.z) * lead; D.path = new Line([[k.p.x, k.p.z], [x, z], [x + (x - k.p.x) * .4, z + (z - k.p.z) * .4]]); D.s = 0; D.path.hint = 0; const ram = pol.stars > 1 && q && !pol.mild; D.skip = ram ? q : null; D.cruise = clamp((q ? q.speed : 2) + (ram ? 5 + d * .35 : (d - 9) * .7), 3, 44); }
      else { D.skip = null; D.cruise = lerp(19, 28, clamp(pol.stars / 5)); if ((this.T -= dt) < 0 || D.path.len - D.s < 14) { this.T = 1.5 + rnd(); const gx = pol.stars && pol.lost > 4 ? tx + Math.sin(this.t * .3 + k.id) * 60 : tx, gz = pol.stars && pol.lost > 4 ? tz + Math.cos(this.t * .3 + k.id * 2) * 60 : tz; const r = route(k.p.x, k.p.z, gx, gz); while (r.length > 2 && (r[1][0] - k.p.x) * k.fwd.x + (r[1][1] - k.p.z) * k.fwd.z < 2 && Math.hypot(r[1][0] - k.p.x, r[1][1] - k.p.z) < 30) r.splice(1, 1); D.path = new Line(r); D.s = 0; } }
      D.update(dt); return;
    }
    const A = this.alive; if (!A.length) { this.over = true; return; }
    if (this.mode === 'foot') { const free = !k.wrecked && !k.net && k.up.y > .5 && !k.driver && k.hp > 60; if (free && pol.stars && (T.inCar && tv > 7 && d > 26 || d > 70) || free && !pol.stars && this.t > 2) { this.mode = 'back'; this.t = 0; A.forEach((p, i) => { if (!p.inCar && p.state === 'foot') { p.weapon.want = false; p.enter(k, i ? -1 : 1); } }); } return; }
    if (this.mode === 'back') { const L = A.filter(p => !p.inCar || p.ent); if (!L.length && k.driver) { this.mode = 'drive'; this.T = 0; k.siren = pol.stars > 0; k.hand = 0; } else if (this.t > 9 || k.wrecked) { this.mode = k.driver ? 'drive' : 'foot'; this.t = 0; } else if (pol.stars && !T.inCar && d < 14) { for (const p of A) p.cancelEnter(); this.mode = 'foot'; this.t = 0; } }
  }
}
export class Police {
  constructor(g) { this.g = g; this.heat = 0; this.stars = 0; this.units = []; this.last = { x: 0, y: 0, z: 0 }; this.lost = 0; this.eyes = 0; this.T = 0; this.arrest = 0; this.busy = false; this.on = true; this.max = 5; g.police = this; }
  /** crimes */
  add(h, min = 0) { if (!this.on || this.g.cine?.on || this.g.player?.dead) return; this.heat = Math.min(this.max + .9, Math.max(this.heat + h, min)); const n = Math.min(this.max, Math.floor(this.heat)); if (n > this.stars) this.raise(n); else if (this.stars) this.lost = Math.min(this.lost, 1); }
  raise(n) { const g = this.g, was = this.stars; this.stars = n; this.lost = 0; const p = g.player; this.last.x = p.pos.x; this.last.y = p.pos.y; this.last.z = p.pos.z; g.hud?.stars(n); g.sfx('star', null, .7); if (!was || n > was) this.radio(was ? 'disp3' : p.inCar ? 'disp2' : 'disp1'); }
  set(n) { this.heat = n + (n ? .3 : 0); if (n > this.stars) this.raise(n); else { this.stars = n; this.g.hud?.stars(n); } }
  calm(quiet) { if (!this.stars) return; this.stars = 0; this.heat = 0; this.lost = 0; this.g.hud?.stars(0); if (!quiet) { this.radio('disp4'); } this.onCalm?.(); }
  radio(id) { const g = this.g; if (g.t - (this.radT || -99) < 9 || g.cine?.on || g.audio?.cur) return; this.radT = g.t; g.after(.7, () => g.audio?.say(id, null, { sub: 0, main: 0, vol: .55, phone: 1 })); }
  shout(p, id) { const g = this.g; if (g.t - (this.shT || -9) < 2.6 || p.voiceL || p.dead) return; this.shT = g.t; const T = g.player; g.audio?.say(id || (this.stars > 1 ? T.weapon && !T.weapon.d.melee ? 'cop7' : 'cop4' : ['cop1', 'cop2', 'cop3'][rnd() * 3 | 0]), p, { sub: 0, main: 0 }); }
  update(dt, real) {
    const g = this.g, T = g.player; if (!T) return; for (const u of this.units) u.update(dt); if (!this.stars && this.heat) this.heat = Math.max(0, this.heat - dt * .02);
    if ((this.T -= dt) < 0) {
      this.T = .25; this.eyes = 0; if (this.stars && !T.dead) for (const u of this.units) for (const p of u.crew) { if (p.dead || p.gone) continue; const d = Math.hypot(p.pos.x - T.pos.x, p.pos.z - T.pos.z); if (d > (p.inCar ? 85 : 60)) continue; const h = p.head, y = T.pos.y + 1.1, r = d < 5 ? null : g.phys.ray(h.x, h.y + .4, h.z, (T.pos.x - h.x) / d, (y - h.y - .4) / d, (T.pos.z - h.z) / d, d - 1.5, WLD); if (!r && !T.under) this.eyes++; } if (this.eyes) { this.lost = 0; this.last.x = T.pos.x; this.last.y = T.pos.y; this.last.z = T.pos.z; }
      for (const u of [...this.units]) { const far = Math.hypot(u.k.p.x - T.pos.x, u.k.p.z - T.pos.z), vis = far < 170 && seen(g, u.k.p.x, u.k.p.y, u.k.p.z); if ((far > 210 || u.over && far > 60 || !this.stars && far > 80) && !vis && (far > 320 || !g.net?.sees(u.k.p.x, u.k.p.y, u.k.p.z, 30, 90))) { for (const p of u.crew) if (!p.inCar) { if (p.dead) p.civil = true; else g.removePerson(p); } if (!u.k.mine && !u.k.net && u.k !== T.inCar) g.removeCar(u.k); this.units.splice(this.units.indexOf(u), 1); } }
      const want = Math.min([0, 1, 2, 3, 4, 5][this.stars], g.quality === 'low' ? 3 : 5), have = this.units.filter(u => !u.over && !u.k.wrecked).length; if (this.on && have < want && !this.busy && g.t > (this.next || 0)) this.call(T);
    }
    if (this.stars) { this.lost += dt; const lim = 9 + this.stars * 5; g.hud?.searching?.(this.lost > 2.2, clamp(this.lost / lim)); if (this.lost > lim) this.calm(); }
    // a hand on the shoulder
    if (this.stars && !T.dead && !g.cine?.on) { let near = 0; for (const u of this.units) for (const p of u.crew) if (!p.dead && !p.gone && !p.inCar && p.state === 'foot') { const d = Math.hypot(p.pos.x - T.pos.x, p.pos.z - T.pos.z); if (d < (T.inCar ? 2.1 : 1.45) && Math.abs(p.pos.y - T.pos.y) < 1.2) near = p; if (d < 25 && rnd() < dt * .22) this.shout(p); } const still = T.inCar ? T.inCar.speed < 1.2 : Math.hypot(T.vel.x, T.vel.z) < 2.6 || T.state === 'rag'; this.arrest = near && still && this.stars < 3 ? this.arrest + dt : Math.max(0, this.arrest - dt * 2); if (this.arrest > (this.mild ? 7 : 1.25)) { this.arrest = 0; this.shout(near, 'cop8'); g.control?.busted(); } }
  }
  call(T) {
    const g = this.g, fx = T.inCar ? T.inCar.v.x : 0, fz = T.inCar ? T.inCar.v.z : 0; let best = null, bs = -1e9; for (let q = 0; q < 26; q++) { const i = rnd() * NA | 0, j = rnd() * NS | 0, e = edge(i, j, rnd() * 4 | 0); if (!e) continue; const s = 6 + rnd() * Math.max(1, e.L - 20), [x, z] = warp(...lanePt(e, e.lanes[0], s)), dx = x - T.pos.x, dz = z - T.pos.z, d = Math.hypot(dx, dz); if (d < 62 || d > 175) continue; const y = ground(x, z); if (seen(g, x, y, z) || g.net?.sees(x, y, z, 45) || g.cars.some(k => Math.hypot(k.p.x - x, k.p.z - z) < 9)) continue; const yaw = laneYaw(e, s), sc = -d * .5 + (fx * dx + fz * dz) / d * 1.2 - (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d * 30 + rnd() * 10; if (sc > bs) { bs = sc; best = { x, y, z, yaw }; } } if (!best) return; this.next = g.t + (this.units.length ? 3.5 : .5); this.spawn(best.x, best.y, best.z, best.yaw);
  }
  async spawn(x, y, z, yaw, n = 2) { const g = this.g; this.busy = true; try { const k = await g.car('police', x, y + .05, z, yaw, { dirt: .05 }), crew = []; for (let i = 0; i < n; i++) { const p = await g.person('cop', { x, z, y }); new Cop(g, p, this, { kind: this.stars > 3 && i ? 'smg' : 'pistol' }); p.sit(k, i ? -1 : 1); crew.push(p); } const u = new Unit(this, k, crew); this.units.push(u); k.b.setLinvel({ x: k.fwd.x * 10, y: 0, z: k.fwd.z * 10 }, true); return u; } finally { this.busy = false; } }
  clear() { for (const u of this.units) { for (const p of u.crew) this.g.removePerson(p); if (u.k !== this.g.player?.inCar && !u.k.net) this.g.removeCar(u.k); } this.units.length = 0; }
  reset() { this.calm(true); this.heat = 0; this.stars = 0; this.g.hud?.stars(0); this.clear(); this.arrest = 0; }
  // ---------------------------------------------------------------- reports
  onHurt(p, dmg, kind, by) { const g = this.g; if (by !== g.player || p === g.player || p.role === 'goon' || kind === 'drown' || kind === 'fall') return; if (p.role === 'cop') this.add(.35, 2.05); else if (kind === 'car') { if (dmg > 8) this.add(.4); } else this.add(kind === 'fist' ? .12 : .45); }
  onDeath(p, kind, by) { const g = this.g; if (by !== g.player || p === g.player || p.role === 'goon') return; if (p.role === 'cop') { this.add(.7, 2.3); const c = this.units.flatMap(u => u.crew).find(q => !q.dead && !q.inCar && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 25); if (c) g.after(.6, () => this.shout(c, 'cop5')); } else { this.add(.75, 1.05); if (kind === 'car') this.radio('disp6'); } }
  onNoise(pos, R, by) { if (by === this.g.player && R > 30) this.add(.08, .5); }
  onBlast(pos, src) { if (src === this.g.player) this.add(.7, 1.05); }
  onJack(p, o, k) { if (p === this.g.player) this.add(k.name === 'police' ? 1 : .5, k.name === 'police' ? 2.05 : 0); }
  onCrash(k, o, hard) { const g = this.g; if (k.driver !== g.player || !o) return; if (o.name === 'police' && hard > 1.5) this.add(.25, 1.05); else if (o.ai && hard > 3) this.add(hard * .012); }
  onEntered(p, k) { if (p === this.g.player && p.seatS === 1 && k.unit) { const u = k.unit; k.unit = null; k.siren = false; const i = this.units.indexOf(u); if (i >= 0) { u.mode = 'foot'; u.k = k; } } }
}
