// Getting in, sitting, steering, getting out. Hands go to real places: handle, door card, rim, shifter. The way through the door is planned in board.js.
import * as THREE from '../../vendor/three.js';
import { Person, grip, RIM } from './person.js';
import { fleshOf } from './flesh.js';
import { clips, gripQuat } from './anim.js';
import { Ride, Slide } from './board.js';
import { Jack } from './jack.js';
import { clamp, lerp, damp, wrap } from '../core/m.js';
import { ground } from '../world/layout.js';
import { MAX, WIDE, STAND } from '../veh/door.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), e = V(), q = new THREE.Quaternion(), q1 = new THREE.Quaternion(), T = new Float32Array(4);
const P = Person.prototype, LOW = { gt: 1.38, sedan: .55, police: .55, taxi: .55, piko: .5 };
/** s: 1 = driver, -1 = front passenger, 2 / -2 = back row */
P.seatAt = function (car, s) { const h = car.h, r = Math.abs(s) > 1 && h.seats[1] ? h.seats[1] : h.seats[0]; return [r[0] * Math.sign(s), r[1], r[2] + clamp((.94 - this.human.model.def.hipH) * 1.1, 0, .08) + clamp((1.0 - this.human.model.def.hipH) * .6, -.04, 0)]; };
/** how far the lowest point of a shoe is below the ankle when the toes are tipped up by t: thin soles and thick ones both stand on the floor */
const drop = (P, t) => { const D = P.human.model.def, M = D.drop ??= {}, k = Math.round(t * 100); if (M[k] === undefined) { const F = fleshOf(P.human.model), c = D.p('footL'), co = Math.cos(t), si = Math.sin(t); let m = 9; for (const i of F.by.footL.V) m = Math.min(m, (F.p[i * 3 + 1] - c.y) * co - (F.p[i * 3 + 2] - c.z) * si); M[k] = -m; } return M[k]; };
/** where a shoe rests while sitting: ankle in car space and the tilt of the sole. Wheel arches push the outer foot towards the middle */
P.shoeAt = function (car, seat, s) { const h = car.h, D = this.human.model.def, st = this.seatAt(car, seat), drv = seat === 1, k = s === 'L' ? 1 : -1, right = s === 'R', fb = D.p('footL').y, toe = D.toe ??= D.tail[D.idx.toeL * 3 + 2] - D.p('footL').z, z = Math.abs(seat) > 1 ? st[2] + .42 : h.wheel[2] + (drv ? .32 : .28) - Math.max(0, toe - .175), lim = h.dim[0] / 4 - .035 - fb * .32; let x = st[0] + (drv ? (right ? -.115 : .13) : k * .12); if (z + toe + .02 > h.axle[0] - h.r - .06) x = clamp(x, -lim, lim); const t = right && drv ? -.62 : -.42; return [x, st[1] - (h.hp ?? .20) - .115 + Math.max(fb * 1.17 + (right && drv ? .015 : 0), drop(this, t) + .014), z, t]; };
/** lower half of the rim in car space: what thighs must not touch */
P.rimAt = car => car.h.rimP ??= Array.from({ length: 9 }, (_, i) => { const g = 1.9 + i * .31, h = car.h, R = h.swr, y = Math.cos(g) * R; return [h.wheel[0] + Math.sin(g) * R, h.wheel[1] + y * Math.cos(h.tilt), h.wheel[2] + y * Math.sin(h.tilt)]; });
/** how deep is the rim in this leg? points in model space */
P.rimIn = function (s, L) { const rig = this.human.rig, F = fleshOf(this.human.model), A = F.by['thigh' + s], B = F.by['calf' + s]; let m = -9; for (const v of L) m = Math.max(m, F.at(rig, A, v[0], v[1], v[2], null), F.at(rig, B, v[0], v[1], v[2], null)); return m + .017; };
/** how far a body leans back in this car */
P.recline = function (car) { const low = LOW[car.h.name] ?? 0; return { f: car.h.name === 'gt' ? -.37 + clamp((.94 - this.human.model.def.hipH) * 2.2, 0, .16) : -.33 - low * .04, s: low * .46 }; };
P.sit = function (car, s = 1) { this.inCar = car; this.seatS = s; car.seat[s] = this; if (s === 1) { car.driver = this; car.engine = car.engine || car.hp > 0 && car.fill < .3; } this.state = 'seat'; this.solid(false); this.ent = null; this.anim.acts.length = 0; this.anim.noLoco = true; this.anim.air = true; this.anim.legYaw = this.anim.crouch = 0; this.vel.set(0, 0, 0); this.weapon?.hide?.(true); this.setPost(); this.put = true; return this; };
P.setPost = function () { this.anim.post = dt => this.ent ? this.ent.pose(dt) : this.legs(dt); };
// ---- getting in
/** walk to the door and do the whole thing by hand. The own door first; if that one is blocked, the other one, and slide across */
P.enter = function (car, s, done) {
  if (this.state !== 'foot' || car.wrecked) return false; const seat = car.cab ? -1 : s ?? (this.player ? 1 : car.side(this.pos)); let door = Math.sign(seat), lim = car.access(door, this); if (!lim) { lim = !car.seat[-seat] && !car.seat[seat] ? car.access(-door, this) : 0; door = -door; } if (!lim) { if (this.player) this.g.hud?.tip?.('Hier ist kein Platz zum Einsteigen.', 2.5); return false; }
  this.busy = true; this.going = { car, door, lim, s: seat, t: 0, done, ph: 0 }; this.state = 'enter'; this.g.net?.entering(this, car, seat); return true;
};
P.cancelEnter = function () { if (this.state === 'enter' && this.going?.ph === 0) { this.state = 'foot'; this.busy = false; this.going = null; return true; } return false; };
const base = P.update; P.update = function (dt) { if (this.going && this.state !== 'enter') { if (this.state === 'foot') this.state = 'enter'; else if (this.state !== 'air') { this.going = null; this.busy = false; } } if (this.state === 'enter') this.entering(dt); base.call(this, dt); };   // knocked over or in the water on the way: forget about the car
const walk0 = P.walk; P.walk = function (dt) { if (this.state === 'enter') { this.state = 'foot'; walk0.call(this, dt); if (this.state === 'foot') this.state = 'enter'; } else walk0.call(this, dt); };
P.entering = function (dt) {
  const g = this.going, car = g?.car, w = this.want, stop = () => { this.state = 'foot'; this.busy = false; this.going = null; w.x = w.z = w.speed = 0; w.yaw = null; }; if (!car || car.dead || car.wrecked) { stop(); return; } g.t += dt;
  const h = car.h, D = car.standPoint(g.door, a), face = wrap(Math.atan2(car.fwd.x, car.fwd.z) + g.door * STAND[2]), dx = D.x - this.pos.x, dz = D.z - this.pos.z, L = Math.hypot(dx, dz), l = car.toLocal(this.pos, {}), hx = h.dim[0] / 2, hz = h.dim[2] / 2, i = g.door > 0 ? 1 : 2, an = car.doors[i] * MAX; let wx = dx, wz = dz;
  if (Math.sign(l.x) !== g.door && L > 1) { const zz = (l.z > 0 ? 1 : -1) * (hz + .6), p = car.toWorld(Math.abs(l.z) > hz + .3 ? g.door * (hx + .7) : l.x, 0, zz, {}); wx = p.x - this.pos.x; wz = p.z - this.pos.z; }   // round the car
  else if (an > .3 && l.z > h.doorZ[0] - .05 && Math.abs(l.x) > hx * .8) { const r = h.hinge[i][2] - h.doorZ[0] + .45, p = car.toWorld(g.door * (hx + Math.sin(an) * r), 0, Math.min(h.hinge[i][2] - Math.cos(an) * r, h.doorZ[0] - .1), {}); if (l.z > h.doorZ[0] + .1 && Math.abs(l.x) > hx + .3) { wx = p.x - this.pos.x; wz = p.z - this.pos.z; } }   // round the open leaf
  w.x = wx; w.z = wz; w.speed = clamp(L * 4.4, 1.5, 4.8); w.yaw = L < .9 ? face : null;
  if (L < .16 || L < .34 && Math.hypot(this.vel.x, this.vel.z) < 1.2 || g.t > 4.5 && L < 1.1 && Math.abs(l.x) > hx) { w.x = w.z = w.speed = 0; w.yaw = null; this.board(); } else if (g.t > 9 || car.speed > 9) stop();
};
/** from here on every hand and foot has its place */
P.board = function () {
  const g = this.going, car = g.car; this.going = null; const seat = Math.sign(g.s) === g.door ? g.s : -g.s, was = car.seat[seat]; const rate = this.hurry ?? (this.player ? 1.12 : 1); this.anim.freeze(.24);
  this.sit(car, seat); if (seat === 1) car.driver = null; this.g.net?.boarding(this, car, g.s, was && was !== this ? was : null); this.busy = true; const at = car.doors[g.door > 0 ? 1 : 2] * MAX > .8 ? .30 : 0; this.put = false; this.ent = new Ride(this, car, seat, g.door, { lim: g.lim, rate, at }); if (at) this.ent.holds = this.ent.holds.filter(h => h.k === 'bar'); if (was && was !== this) this.ent.J = new Jack(this.ent, was); this.ent.done = g.done; this.ent.to = g.s;
};
/** in the seat: slide across if it is the wrong one, else take over */
P.arrive = function (E) { const car = this.inCar; if (E.to !== undefined && E.to !== this.seatS) { this.slide(E.to, () => this.arrive({ done: E.done })); return; } this.ent = null; this.busy = false; if (this.seatS === 1) { car.driver = this; if (!car.engOn && car.hp > 0) { car.engOn = true; this.g.onEngine?.(car, true); } } E.done?.(); this.g.onEntered?.(this, car); };
P.slide = function (to, then) { const car = this.inCar; this.busy = true; this.ent = new Slide(this, car, this.seatS, to); this.ent.then = then; delete car.seat[this.seatS]; car.seat[to] = this; if (car.driver === this) car.driver = null; };
// ---- sitting
P.seated = function (dt) {
  const E = this.ent; if (E) { const fin = E.step(dt); if (E.outside !== undefined) this.solid(E.outside); if (E.outside && this.state === 'seat') this.cars(dt); if (this.state !== 'seat' || this.ent !== E) return; if (fin) { if (E.then) { this.seatS = E.to; this.ent = null; E.then(); } else if (E.out) this.stand(E); else this.arrive(E); } if (this.ent || this.state !== 'seat') return; }
  const car = this.inCar, g = this.human.group, an = this.anim, st = this.seatAt(car, this.seatS), B = an.base, R = this.recline(car); clips.sit.sample(this.t % clips.sit.dur, B); const k = an.k; const gp = car.look.group; e.set(st[0], st[1], st[2]).applyQuaternion(gp.quaternion).add(gp.position); g.quaternion.copy(gp.quaternion); an.slouch = damp(an.slouch || 0, R.s, 9, dt); const rot = this.seatS === 1 ? -car.wheelRot : 0; an.wring = damp(an.wring || 0, rot * .30, 14, dt); an.leanF = damp(an.leanF, R.f + clamp(car.loadF ?? 0, -.1, .1) + Math.abs(rot) * (car.h.name === 'gt' ? .22 : .10), 8, dt); an.lean = damp(an.lean, clamp((car.latG ?? 0) * .10, -.16, .16), 6, dt); a.set(B.r[0] * k, B.r[1] * k, B.r[2] * k).applyQuaternion(g.quaternion); g.position.copy(e).sub(a);
  this.rest('L', dt); this.rest('R', dt); if (this.put) { this.put = false; for (const s of 'LR') { const h = this.anim.hands[s]; if (h.tw === 1) { h.w = 1; h.gl = 0; } } } // put there in one go: the hands are where they belong at once
  this.pos.set(e.x, e.y - .3, e.z); this.yaw = Math.atan2(car.fwd.x, car.fwd.z); this.vel.set(car.v.x, car.v.y, car.v.z); this.body.setTranslation({ x: e.x, y: e.y + .3, z: e.z }, true); this.sub = car.sub > .8 ? 1 : 0; if (car.sub > .9 && car.fill > .55) { this.breath -= dt / 38; this.under = true; if (this.breath < 0) this.hurt(9 * dt, { kind: 'drown', silent: true }); } else this.under = false; if (this.thrown) { this.thrown = false; this.ejectFront(); }
};
/** where a hand lives while sitting: on the rim, or on the own thigh */
P.rest = function (s) { if (this.freeHands?.includes(s)) return; if (this.seatS === 1) this.rim(s); else this.lap(s); };
/** the rim turns with the hands and they re-grip when it gets too far */
P.rim = function (s, at = .97) {
  const car = this.inCar, def = this.human.model.def, st = car.look.steer, R = car.h.swr, rot = -car.wheelRot, ca = Math.cos(RIM.al), sa = Math.sin(RIM.al), ct = Math.cos(RIM.tilt), si = Math.sin(RIM.tilt); st.updateWorldMatrix(true, false); st.getWorldQuaternion(q1);
  const k = s === 'L' ? 1 : -1, g = k * at + rot, sx = Math.sin(g), cy = Math.cos(g); a.set(sx * R, cy * R, 0); st.localToWorld(a); b.set(-sx * sa, -cy * sa, ca).applyQuaternion(q1); c.set(sx * ca * ct - k * cy * si, cy * ca * ct + k * sx * si, sa * ct).applyQuaternion(q1); this.anim.reach(s, a, gripQuat(b, c, q), { off: [0, RIM.y, RIM.z], pose: grip(def, s, 'wheel'), speed: 14, key: 'rim', arc: this.ent ? .11 : 0 }); this.anim.hands[s].soft = false;
};
P.wheelHands = function (dt) { this.rest('L', dt); this.rest('R', dt); };
/** a hand at rest on the own thigh, on its real surface */
P.lap = function (s, at = .60, bend = null, lat = .12) {
  const rig = this.human.rig, F = fleshOf(this.human.model), W = rig.wp, i = rig.i('thigh' + s) * 3, j = rig.i('calf' + s) * 3, g = this.human.group, k = s === 'L' ? 1 : -1; a.set(W[j] - W[i], W[j + 1] - W[i + 1], W[j + 2] - W[i + 2]); const L = a.length(); a.divideScalar(L); b.set(k * lat, 1, .25).addScaledVector(a, -(b.x * a.x + b.y * a.y + b.z * a.z)).normalize(); c.set(W[i], W[i + 1], W[i + 2]).addScaledVector(a, L * at); d.copy(c).addScaledVector(b, .16); const T = F.by['thigh' + s], D = F.at(rig, T, d.x, d.y, d.z, null), r = D < -1 ? .085 : D + .16, E = F.at(rig, T, d.x - a.x * .095, d.y - a.y * .095, d.z - a.z * .095, null), up = D < -1 || E < -1 ? 0 : clamp((E - D) / .095, 0, .7); /* cloth that rises towards the hip lifts the wrist */ c.addScaledVector(b, r); if (up) { d.copy(a); a.addScaledVector(b, -up).normalize(); b.addScaledVector(d, up).normalize(); } c.applyQuaternion(g.quaternion).add(g.position); a.addScaledVector(d.set(-k, 0, 0), .16).normalize().applyQuaternion(g.quaternion); b.negate().applyQuaternion(g.quaternion);
  this.anim.reach(s, c, gripQuat(b, a, q), { off: [0, 0, -.02], pose: grip(this.human.model.def, s, 'thigh'), speed: bend ? 11 : 7, key: 'lap', arc: .06, bend }); this.anim.hands[s].soft = false;
};
P.legs = function (dt) {
  const car = this.inCar; if (!car) return; const rig = this.human.rig, st = this.seatAt(car, this.seatS), drv = this.seatS === 1, R = rig.root; this.ft ??= [0, 0]; this.ft[0] = damp(this.ft[0], drv ? car.throttle : 0, 12, dt); this.ft[1] = damp(this.ft[1], drv ? car.brake : 0, 12, dt); const br = this.ft[1] > this.ft[0];
  const rim = drv && !(this.lod > 1) ? this.rimAt(car).map(v => [R[0] + v[0] - st[0], R[1] + v[1] - st[1], R[2] + v[2] - st[2]]) : null, K = this.kn ??= { L: 0, R: 0 };
  for (const s of 'LR') {
    const k = s === 'L' ? 1 : -1, right = s === 'R', F = this.shoeAt(car, this.seatS, s), press = right && drv ? (br ? this.ft[1] : this.ft[0]) : 0, tx = R[0] + F[0] - st[0] + (right && drv && br ? .095 : 0), ty = R[1] + F[1] - st[1], tz = R[2] + F[2] - st[2] + press * .03, th = rig.i('thigh' + s), ca = rig.i('calf' + s), ft = rig.i('foot' + s); if (rim) K[s] = Math.max(0, K[s] - dt * .05); else K[s] = 0;
    for (let n = 0; n < 6; n++) { rig.ik(th, ca, ft, tx, ty, tz, 1, tx + k * (.10 + 1.2 * Math.tan(K[s])), ty + 1.2, tz - .1); const d = rim ? this.rimIn(s, rim) : 0; if (d < .001 || K[s] > .75) break; K[s] = Math.min(.8, K[s] + Math.max(.02, d * 2.4)); }   // thighs give way to the wheel
    const an = F[3] + press * .22; T[0] = Math.sin(an / 2); T[1] = 0; T[2] = 0; T[3] = Math.cos(an / 2); rig.setWorld(ft, T);
  }
};
// ---- getting out
/** everything a car did to the body is undone */
P.unseat = function () { this.ent?.J?.drop(); const car = this.inCar, s = this.seatS, an = this.anim; if (car) { if (car.seat[s] === this) delete car.seat[s]; if (car.driver === this) { car.driver = null; car.throttle = 0; car.brake = 0; car.steer = 0; car.hand = 1; } } this.inCar = null; an.post = null; an.noLoco = false; an.air = false; an.lean = an.leanF = an.slouch = an.wring = 0; this.ent = null; this.busy = false; this.going = null; this.weapon?.hide?.(false); this.hg = null; an.release('L'); an.release('R'); this.under = false; };
/** force: out of the seat this instant (explosions, cuts between scenes) */
P.leave = function (force) {
  const car = this.inCar; if (!car) return false; const s = this.seatS, E = this.ent; let door = Math.sign(s);
  if (force) { const half = E?.outside, h = E?.hips, p = half ? { x: h.x, y: h.y - 1, z: h.z } : car.doorPoint(door, {}); this.unseat(); this.state = 'foot'; this.pos.set(p.x, Math.max(p.y, ground(p.x, p.z, p.y + 1)), p.z); this.vel.set(car.v.x, car.v.y, car.v.z); this.human.group.rotation.set(0, this.yaw, 0); this.solid(true); return true; } if (E) return false;
  const wet = car.sub > .35, fast = car.speed > 6; if (car.up.y < .4 || wet) { if (wet) { this.unseat(); const w = car.toWorld(door * (car.h.dim[0] / 2 + .5), car.h.dim[1] + .1, 0, {}); this.place(w.x, w.y, w.z, this.yaw); this.state = 'swim'; this.dive = 1; this.wantUp = .8; this.solid(false); this.anim.play('dive', { loop: true, fade: .3 }); car.open = true; return true; } this.leave(true); this.vel.set(car.v.x + car.left.x * door * 2, .8, car.v.z + car.left.z * door * 2); car.doorT[door > 0 ? 1 : 2] = .8; return true; }
  let lim = car.access(door, this); if (!lim) { const n = car.seat[-s] ? 0 : car.access(-door, this); if (n && !fast) { this.slide(-s, () => { this.ent = null; this.leave(); }); return true; } if (this.player) this.g.hud?.tip?.('Hier ist kein Platz zum Aussteigen.', 2.5); return false; }
  car.throttle = 0; car.brake = 0; this.busy = true; if (this.seatS === 1 && fast) car.driver = null; this.ent = new Ride(this, car, s, door, { out: true, lim, rate: fast ? 2.1 : this.hurry ?? (this.player ? 1.12 : 1), dive: fast }); this.g.onLeaving?.(this, car); this.g.net?.leaving(this); return true;
};
/** both shoes on the ground: the body belongs to the street again */
P.stand = function (E) {
  const car = this.inCar, g = this.human.group, an = this.anim, y = this.yaw, B = an.base.r, h = E.hips.clone(); const fr = an.freeze(.28); this.unseat(); this.state = 'foot'; this.yaw = y; a.set(B[0] * an.k, 0, B[2] * an.k).applyAxisAngle(b.set(0, 1, 0), y); this.pos.set(h.x - a.x, 0, h.z - a.z); this.pos.y = ground(this.pos.x, this.pos.z, h.y + .2); const f = this.phys.floor(this.pos.x, h.y, this.pos.z, 1.6, car.b); if (f && f.y > this.pos.y) this.pos.y = f.y; this.vel.set(0, 0, 0); this.solid(true); this.body.setTranslation({ x: this.pos.x, y: this.pos.y + .86, z: this.pos.z }, true); this.grounded = true; g.rotation.set(0, y, 0); if (car.doors[E.i] && car.look.hasPart(E.i)) car.doorT[E.i] = E.keep ? car.doors[E.i] : 0; this.g.onLeft?.(this, car);
};
/** out while it still rolls: the body gets the speed of the car and has to deal with it */
P.bail = function (E) { const car = this.inCar, k = E.k, v = { x: car.v.x, z: car.v.z }; this.leave(true); this.vel.set(v.x + car.left.x * k * 2.2, .8, v.z + car.left.z * k * 2.2); if (car.look.hasPart(E.i)) { car.doorT[E.i] = Math.min(car.doors[E.i], .8); car.loose = (car.loose || 0) | 1 << E.i; } this.ragdoll({ tone: 1 }); };
P.ejectFront = function () { const car = this.inCar, v = { x: car.pv?.x ?? car.v.x, y: 0, z: car.pv?.z ?? car.v.z }, p = car.toWorld(this.seatAt(car, this.seatS)[0], car.h.dim[1] * .85, car.h.axle[0] + .6, {}); car.breakGlass(1); this.leave(true); this.place(p.x, p.y, p.z, this.yaw); this.vel.set(v.x * .8, 3.5, v.z * .8); this.ragdoll({ tone: .9 }); this.g.onEject?.(this, car); };
