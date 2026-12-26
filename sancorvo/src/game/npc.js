// People on foot: strollers, gawkers, hotheads, and everyone who carries a gun.
import { loopsNear } from './roads.js';
import { Weapon, GUNS } from './weapons.js';
import { seen, FOLK } from './traffic.js';
import { phoneCall } from '../char/held.js';
import { signal } from '../world/props.js';
import { ground, warp, AU, SV, AW, SW } from '../world/layout.js';
import { HIT } from '../world/hit.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, lerp, damp, rnd, wrap } from '../core/m.js';
const A = {}, B = {}, SOL = mask(ALL, G.WORLD | G.PROP | G.VEH), W_ = [.45, .9, 1.5, 2.2];
/** bend a wish direction (angle) around walls, cars and posts */
export function around(p, a, L = 1.4) {
  const g = p.g; if (g.t < (p.wayT || 0)) return a + (p.way || 0); p.wayT = g.t + .1 + rnd() * .05; const y = p.pos.y + .8, free = k => !g.phys.ray(p.pos.x, y, p.pos.z, Math.sin(k), 0, Math.cos(k), L, SOL, null, p.col); if (free(a)) return a + (p.way = 0); const s = p.waySide ||= rnd() < .5 ? 1 : -1; for (const w of W_) for (const k of [s, -s]) if (free(a + w * k)) { p.waySide = k; p.wayT = g.t + .3; return a + (p.way = w * k); } p.waySide = -s; return a + (p.way = Math.PI);
}
const go = (p, a, sp) => { p.want.x = Math.sin(a); p.want.z = Math.cos(a); p.want.speed = sp; }, halt = p => { p.want.speed = 0; p.want.x = p.want.z = 0; };
export class Ped {
  constructor(g, p, loop, s = 0, o = {}) { Object.assign(this, { g, p, loop, s, dir: rnd() < .5 ? 1 : -1, o: rnd() * 1.1 - .3, pace: (p.female ? 1.18 : 1.32) + rnd() * .25, mode: 'walk', t: 0, T: 6 + rnd() * 25 }, o); p.brain = this; p.gait = p.female ? 'walk_f' : 'walk'; if (loop && rnd() < .08) { this.pace = 3.1; } }
  set(mode, T = 8, o) { const p = this.p; if (this.mode === mode && mode !== 'flee') return; if (this.mode === 'chat' || this.mode === 'cower') { p.anim.stop(this.clip, .3); p.anim.look = null; } if (this.mode === 'fight' && p.weapon) p.weapon.want = false; p.want.yaw = null; if (mode !== 'walk') p.held?.drop(); this.mode = mode; this.T = T; this.t = 0; Object.assign(this, o); }
  update(dt) {
    const { p, g } = this, w = p.want; if (p.dead || p.state === 'rag' || p.state === 'act' || p.state === 'enter' || p.inCar) return; this.t += dt; p.exact = p.cd < 26 && this.mode !== 'chat'; if (p.state === 'swim') { const a = Math.atan2(-p.pos.x * .001, -1); go(p, a, 3); return; }
    if (this.mode === 'walk') {
      const L = this.loop; if (!L) { const q = loopsNear(p.pos.x, p.pos.z, 60)[0]; if (q) { this.loop = q; this.s = q.near(p.pos.x, p.pos.z); } else { halt(p); return; } return; } const q = L.at(this.s, this.o, A); let dx = q.x - p.pos.x, dz = q.z - p.pos.z; const d = Math.hypot(dx, dz) || .01; if (d < 2.4) this.s += this.dir * this.pace * dt * 1.7; else if (d > 13) this.s = L.near(p.pos.x, p.pos.z) + this.dir * 2; let a = Math.atan2(dx, dz), sp = this.pace; if (p.cd < 45) { a = this.dodge(a); a = around(p, a, 1.0); } if (d < .5) sp *= .5; go(p, a, sp); if (this.t > this.T) { const r = rnd(); this.t = 0; this.T = 15 + rnd() * 30; if (r < .25) this.set('look', 3 + rnd() * 6, { at: null }); else if (r < .35) { this.dir *= -1; } }
      if (this.g.frame % 20 === (p.id || 0) % 20 && p.cd < 30) this.watch(); return;
    }
    if (this.mode === 'look') { halt(p); const T = this.at; if (T) { p.anim.look = T; w.yaw = Math.atan2(T.x - p.pos.x, T.z - p.pos.z); } if (this.t > this.T) { p.anim.look = null; this.set('walk', 20); } return; }
    if (this.mode === 'chat') { halt(p); const o = this.with; if (!o || o.gone || o.dead || o.state === 'rag' || o.brain?.mode !== 'chat') { this.set(o && !o.gone && (o.dead || o.state === 'rag') ? 'flee' : 'walk', 8, { from: o?.pos }); return; } const h = o.head; p.anim.look = h; w.yaw = Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z); const turn = Math.floor(g.t / 7 + this.pid) % 2 === this.role; if (turn !== this.turn) { this.turn = turn; if (this.clip) p.anim.stop(this.clip, .5); if (turn) { this.clip = ['talk', 'talk2', 'argue'][rnd() * 3 | 0]; p.anim.play(this.clip, { loop: true, mask: 'upper', fade: .5, out: .5 }); if (p.cd < 9 && rnd() < .7) g.bark?.(p, 'chat'); } else this.clip = null; } return; }
    if (this.mode === 'flee') { const F = this.from || g.player.pos; if (this.t > (this.jt || 0)) { this.jt = this.t + .8 + rnd(); this.j = (rnd() - .5) * 1.1; } const a = around(p, Math.atan2(p.pos.x - F.x, p.pos.z - F.z) + this.j, 1.7); go(p, a, (p.female ? 4.9 : 5.4) * (this.v ??= .92 + rnd() * .16)); if (this.t > this.T) { this.loop = null; this.set('walk', 30); } return; }
    if (this.mode === 'cower') { halt(p); if (!this.clip || !p.anim.playing('cower')) { this.clip = 'cower'; p.anim.play('cower', { loop: true, fade: .25, out: .4 }); } if (this.t > this.T) this.set('flee', 9); return; }
    if (this.mode === 'fight') { const o = this.foe; if (!o || o.dead || o.inCar || o.gone || this.t > this.T || p.hp < p.max * .3) { p.weapon?.dispose(); this.set(p.hp < p.max * .3 ? 'flee' : 'walk', 9, { from: o?.pos }); this.loop = null; return; } p.weapon ??= new Weapon(g, p, 'fist', 0); const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz), h = p.weapon; h.want = d < 3; h.at.copy(o.head); p.anim.look = o.head; w.yaw = d < 3 ? a : null; if (d > 1.0) go(p, around(p, a, Math.min(1.4, d - .5)), d > 3 ? 4.4 : 1.8); else { halt(p); if ((this.pt = (this.pt || 0) - dt) < 0 && o.state !== 'rag') { this.pt = .75 + rnd() * 1.1; h.punch(); } } }
  }
  /** make room for people coming the other way */
  dodge(a) { const p = this.p, fx = Math.sin(a), fz = Math.cos(a); for (const o of this.g.people) { if (o === p || o.inCar || o.gone) continue; const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, f = dx * fx + dz * fz; if (f < .1 || f > 2.4) continue; const s = dx * fz - dz * fx; if (Math.abs(s) < .8) { const k = (.8 - Math.abs(s)) * (1.2 - f * .35); a += (s > 0 || Math.abs(s) < .08 ? -1 : 1) * Math.max(0, k) * -1 * -1; } } return a; }
  /** something interesting lying about? */
  watch() { const { p, g } = this; for (const o of g.people) if (o !== p && (o.dead || o.state === 'rag') && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 11 && !this.sawn?.has(o)) { (this.sawn ??= new Set()).add(o); if (o.dead && rnd() < .55) { this.set('flee', 7 + rnd() * 6, { from: { x: o.pos.x, z: o.pos.z } }); g.bark?.(p, 'scared'); } else this.set('look', 3 + rnd() * 3, { at: o.pos }); return; } }
}
export class Folk {
  constructor(g) { this.g = g; this.T = 0; this.busy = false; this.on = true; this.k = 1; g.folk = this; }
  adopt(p, mode, foe) { const b = p.brain instanceof Ped ? p.brain : new Ped(this.g, p, null, 0); p.civil = true; b.set(mode, mode === 'fight' ? 14 : 10 + rnd() * 6, { foe, from: foe?.pos ? { x: foe.pos.x, z: foe.pos.z } : undefined }); return b; }
  /** out of the car and off (or at someone) */
  leaveCar(p, mode, foe) { const k = p.inCar; if (!k) return; p.leave(); if (k.ai?.civil !== false) { k.ai = null; k.civil = false; k.parked = true; } const f = () => { if (p.dead || p.gone) return; if (p.inCar) { this.g.after(.3, f); return; } this.adopt(p, mode, foe); if (mode === 'fight') this.g.bark?.(p, 'pushed', 1); }; this.g.after(.5, f); }
  clear(x, z, r) { for (const p of [...this.g.people]) if (p.civil && Math.hypot(p.pos.x - x, p.pos.z - z) < r) this.g.removePerson(p); }
  update(dt) {
    const g = this.g; for (const p of [...g.people]) if (p.brain && !p.gone) { p.brain.update(dt); } if ((this.T -= dt) > 0) return; this.T = .25; const c = g.player ? g.player.pos : g.cam.position; let n = 0, dead = 0;
    for (const p of [...g.people]) { if (p === g.player || p.inCar || p.keep) continue; const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z); if (p.dead) { p.deadT = (p.deadT || 0) + .25; dead++; if (p.deadT > 25 && (d > 60 || !seen(g, p.pos.x, p.pos.y - .8, p.pos.z)) && !g.net?.sees(p.pos.x, p.pos.y, p.pos.z, 25, 60) || d > 110 || dead > 7 && p.deadT > 8) { g.removePerson(p); continue; } } if (!p.civil) continue; if (d > 92 && (g.net?.pass(p), true) || d > 38 && p.brain?.mode === 'walk' && !seen(g, p.pos.x, p.pos.y, p.pos.z) && rnd() < .05 && !g.net?.sees(p.pos.x, p.pos.y, p.pos.z, 45, 85)) { g.removePerson(p); continue; } if (!p.dead) n++; }
    n += g.net?.count(1) || 0; const want = Math.round(g.set.crowd * this.k * (g.night > .6 ? .55 : 1) * (g.rain > .4 ? .6 : 1)); if (this.on && !this.busy && n < want) for (let q = 0; q < 4; q++) if (this.spawn(c, n < want * .4)) break;
  }
  spawn(c, hurry) { const g = this.g, L = loopsNear(c.x, c.z, 75); if (!L.length) return true; const l = L[rnd() * L.length | 0], s = rnd() * l.L, o = rnd() * 1.1 - .3, q = l.at(s, o, B), d = Math.hypot(q.x - c.x, q.z - c.z), x = q.x, z = q.z; if (d > 80 || d < (hurry ? 14 : 26)) return false; const y = ground(x, z, 12); if (y < .3 || d < 60 && seen(g, x, y, z) || g.net?.sees(x, y, z, 24, 60)) return false; const n = g.phys.near(x, y + .9, z, SOL); if (n && (n.inside || n.d < .4)) return false; for (const p of g.people) if (Math.hypot(p.pos.x - x, p.pos.z - z) < 1.6) return false; this.make(l, s, o, x, y, z); return true; }
  async make(l, s, o, x, y, z) {
    const g = this.g; this.busy = true; try {
      const mk = async (x, z, yaw) => { const m = FOLK[rnd() * 8 | 0], p = await g.person(m, { x, y, z, yaw, voice: rnd() * 2 | 0, style: m[0] === 'f' ? 'walk_f' : 'walk' }); p.civil = true; p.anim.idle = ['idle', 'idle2', 'idle3'][rnd() * 3 | 0]; return p; }; const r = rnd(), p = await mk(x, z, rnd() * 6.28);
      if (r < .16) { const a = rnd() * 6.28, x2 = x + Math.sin(a) * 1.02, z2 = z + Math.cos(a) * 1.02, n = g.phys.near(x2, y + .9, z2, SOL); if (!(n && (n.inside || n.d < .35))) { const o2 = await mk(x2, z2, a + Math.PI), id = rnd() * 2 | 0; p.anim.idle = o2.anim.idle = 'idle'; new Ped(g, p, l, s, { mode: 'chat', with: o2, role: true, pid: id }); new Ped(g, o2, l, s, { mode: 'chat', with: p, role: false, pid: id }); return; } }
      new Ped(g, p, l, s, { o }); if (r > .86) phoneCall(p);
    } finally { this.busy = false; }
  }
  // ---------------------------------------------------------------- what they think of it
  scare(pos, R, by) { for (const p of this.g.people) { const b = p.brain; if (!(b instanceof Ped) || p.dead || !p.civil) continue; const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z); if (d > R) continue; if (b.mode === 'fight' && d > 4) continue; if (d < 7 && rnd() < .28 && b.mode !== 'flee') b.set('cower', 4 + rnd() * 5, { from: { x: pos.x, z: pos.z } }); else if (b.mode !== 'cower') b.set('flee', 9 + rnd() * 8, { from: { x: pos.x, z: pos.z } }); if (rnd() < .4) this.g.after(rnd() * 1.2, () => this.g.bark?.(p, 'scared')); } }
  onNoise(pos, R, by) { this.scare(pos, R * .75, by); }
  onBlast(pos) { this.scare(pos, 60); }
  onHurt(p, dmg, kind, by) { const b = p.brain; if (!(b instanceof Ped) || !by || p.dead || !p.civil) return; if (kind === 'fist' && !p.female && p.hp > p.max * .5 && (b.mode === 'fight' || rnd() < .45)) b.set('fight', 14, { foe: by }); else b.set('flee', 12, { from: { x: by.pos.x, z: by.pos.z } }); if (kind === 'fist' || kind === 'shot') this.scare(p.pos, 12); }
  onShove(by, p, into) { const b = p.brain; if (!(b instanceof Ped) || !p.civil || b.mode === 'flee') return; if (into > 3 && !p.female && rnd() < .2) b.set('fight', 9, { foe: by }); else if (b.mode === 'walk') b.set('look', 1.6, { at: by.pos }); }
}
/** somebody with a gun and a reason */
export class Shooter {
  constructor(g, p, o = {}) { Object.assign(this, { g, p, kind: 'pistol', near: 7, far: 16, err: 2.6, see: 55, alert: false, duck: 0, spot: null, T: 0, burst: 0, rest: .6 + rnd(), side: rnd() < .5 ? 1 : -1, sight: false, lostT: 0, memo: { x: p.pos.x, y: p.pos.y, z: p.pos.z } }, o); p.brain = this; p.hostile = true; p.aimErr = this.err; if (p.weapon?.kind !== this.kind) { p.weapon?.dispose(); new Weapon(g, p, this.kind, 400); p.weapon.mag = p.weapon.d.mag || 0; } }
  look(T) { const { g, p } = this, h = p.head, c = T.inCar ? T.inCar.p : T.bone('chest', B.v ??= T.pos.clone()), y = c.y + (T.inCar ? .9 : .1), dx = c.x - h.x, dy = y - h.y, dz = c.z - h.z, d = Math.hypot(dx, dy, dz); if (d > this.see * 1.6) return false; const r = g.phys.ray(h.x, h.y, h.z, dx / d, dy / d, dz / d, d - .4, SOL, T.inCar?.b || p.inCar?.b, p.col); return !r || r.tag?.ref === T.inCar && T.inCar; }
  update(dt) {
    const { g, p } = this, T = this.target || g.player, w = p.want, h = p.weapon; if (p.dead || p.state === 'rag' || p.state === 'act' || p.inCar || p.state === 'enter' || p.state === 'swim' || !T) { if (h) h.want = false; return; } p.exact = p.cd < 45; const dx = T.pos.x - p.pos.x, dz = T.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if ((this.eye = (this.eye || 0) - dt) < 0) { this.eye = .18 + rnd() * .1; this.sight = !T.dead && d < this.see && this.look(T); if (this.sight) { this.lostT = 0; const m = this.memo; m.x = T.pos.x; m.y = T.pos.y; m.z = T.pos.z; if (!this.alert) { this.alert = true; g.bark?.(p, 'alert'); this.onAlert?.(); } } } this.lostT += dt; if (!this.alert) { halt(p); w.yaw = this.yaw ?? null; if (h) h.want = false; return; }
    const M = this.memo, mx = M.x - p.pos.x, mz = M.z - p.pos.z, md = Math.hypot(mx, mz), a = Math.atan2(mx, mz), fire = this.sight || this.lostT < 1.2; h.want = fire && !T.dead && !this.ducking; const c = T.inCar ? T.inCar.p : T.bone('chest', this.c ??= T.pos.clone()); if (this.sight) h.at.set(c.x, c.y + (T.inCar ? .85 : 0), c.z); w.yaw = fire ? a : null;
    if ((this.T -= dt) < 0) { this.T = 1.6 + rnd() * 2.4; if (this.spot) { this.ducking = !this.ducking && rnd() < .7; this.T = this.ducking ? 1 + rnd() * 1.6 : 1.8 + rnd() * 2; } else { this.side = rnd() < .5 ? 1 : -1; this.plan = !this.sight ? 'in' : md > this.far ? 'in' : md < this.near ? 'out' : rnd() < .35 ? 'hold' : 'side'; } }
    let sp = 0, dir = a; if (this.spot) { const S = this.spot, x = S.x - p.pos.x, z = S.z - p.pos.z, q = Math.hypot(x, z); if (q > .35) { sp = q > 2 ? 4.6 : 1.5; dir = Math.atan2(x, z); } if (this.ducking && q < 1) p.landK = .92; } else { const k = this.plan; if (k === 'in' && md > (this.sight ? this.near + 1 : 1.5)) sp = md > this.far + 6 || !this.sight ? 4.6 : 2.2; else if (k === 'out') { dir = a + Math.PI; sp = 2; } else if (k === 'side') { dir = a + this.side * 1.45; sp = 1.8; } } if (sp > .1) go(p, around(p, dir, 1.3), h.want ? Math.min(sp, 2.6) : sp); else halt(p);
    if (h.want && this.sight && !g.cine?.on && !this.peace) { const D = GUNS[this.kind]; this.rest -= dt; if (this.rest < 0) { if (h.mag <= 0) { h.reload(); this.rest = D.reload + .3; } else if (D.auto ? this.burst > 0 : true) { if (this.clear(T)) h.fire(h.at); if (D.auto) { this.burst -= dt; if (this.burst <= 0) this.rest = .7 + rnd() * 1.2; } else this.rest = D.rate + (d < 9 ? .28 : .45) + rnd() * .75; } else this.burst = .25 + rnd() * .35; } }
  }
  /** no friends in the line of fire */
  clear(T) { const { g, p } = this, h = p.head, w = p.weapon.at, dx = w.x - h.x, dy = w.y - h.y, dz = w.z - h.z, d = Math.hypot(dx, dy, dz) || 1, r = g.phys.ray(h.x, h.y - .1, h.z, dx / d, dy / d, dz / d, d, mask(ALL, G.CHAR | G.VEH), p.inCar?.b, p.col); return !r || r.tag?.ref === T || r.tag?.ref === T.inCar || !(r.tag?.kind === 'char' && !r.tag.ref.civil); }
}
