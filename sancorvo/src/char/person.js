// A person in the world: walks, climbs, swims, sits in cars, falls over, gets up, and has skin that gives way.
import * as THREE from '../../vendor/three.js';
import { Human, loadModel } from './human.js';
import { Animator, Face, MOOD, clips, Pose, gripQuat } from './anim.js';
import { HANDS, SHAPES, solveGrip, solveThumb, mixHand } from './rig.js';
import { Ragdoll } from '../phys/ragdoll.js';
import { RP, G, mask, ALL, surface } from '../phys/phys.js';
import { ground } from '../world/layout.js';
import { wave, sea } from '../render/wave.js';
import { clamp, lerp, damp, wrap, smooth, ease, rnd, qRot } from '../core/m.js';

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), e = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), T = new Float32Array(4), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), SOLID = mask(ALL, G.WORLD | G.PROP | G.VEH), R = .26, H = .60, MID = R + H;
let ctrl = null, ids = 1;
// what hands close around, in the grip frame (see rig.js): x = to the thumb, y = out of the palm, z = to the finger tips
const GRIP_ = SHAPES.box(.056, .0145, .0245, -.010, .0275, -.0166, .006, .165), FRAME = SHAPES.union(GRIP_, SHAPES.box(.022, .0135, .055, .032, .0275, .006, .003), SHAPES.box(.022, .013, .09, .072, .0275, .042, .003));
const HOLD = { wheel: SHAPES.bar(.0155, .012, -.006, .28), bar: SHAPES.bar(.011, .010, -.008, .25), pistol: GRIP_, phone: SHAPES.box(.074, .0045, .036, .01, .027, .002, .003, -.55), fore: SHAPES.box(.11, .020, .019, 0, .031, .004, .008), tube: SHAPES.bar(.016, .012, -.005, .2) };
const grips = new Map(), grip = (def, s, k) => {
  const key = (def.uid ??= ids++) + s + k; let g = grips.get(key); if (g) return g; g = solveGrip(def, s, HOLD[k] || HOLD.tube);
  if (k === 'pistol') { g.in = solveGrip(def, s, SHAPES.box(.014, .0045, .004, .032, .0275, .0365, .002), { start: { ...HANDS.open, in: [0, .02, .30, .20] }, max: [.10, 1.35, .75], only: ['in'] }).in; g.th = solveThumb(def, s, FRAME, [.030, .0515, -.006]); } grips.set(key, g); return g;
};
export { grip };

export class Person {
  static async create(game, model, o) { return new Person(game, new Human(await loadModel(model)), o); }
  constructor(game, human, { x = 0, y, z = 0, yaw = 0, hp = 100, style = 'walk', hero = human.model.hero, voice = 0, name = '' } = {}) {
    this.g = game; this.phys = game.phys; this.human = human; this.anim = new Animator(human, { style }); this.face = new Face(human); this.hero = hero; this.name = name; this.voice = voice; this.female = /^f|zoe/.test(human.model.name || '');
    this.pos = new THREE.Vector3(x, y ?? ground(x, z), z); this.vel = V(); this.yaw = yaw; this.hp = this.max = hp; this.state = 'foot'; this.want = { x: 0, z: 0, speed: 0, yaw: null }; this.grounded = true; this.airT = 0; this.fallV = 0; this.dead = false; this.t = 0; this.breath = 1; this.flinch = this.anim.flinch = { x: [0, 0, 0], v: [0, 0, 0] }; this.dents = Array.from({ length: 6 }, () => ({ d: 0, v: 0, t: 0, live: 0 })); this.weapon = null; this.lod = 0; this.turn = 0; this.under = false; this.stamina = 1; this.cool = 0; this.combo = 0; this.mood = MOOD.calm; this.wetK = 0; this.carry = V();
    human.group.position.copy(this.pos); human.group.rotation.y = yaw; game.scene?.add(human.group); this.anim.ground = (gx, gz) => this.stand && this.stand !== 'ground' ? this.pos.y : ground(gx, gz, this.pos.y + .55); this.anim.onStep = (s, sp) => game.onStep?.(this, s, sp);
    const B = this.body = this.phys.w.createRigidBody(RP.RigidBodyDesc.kinematicPositionBased().setTranslation(x, this.pos.y + MID, z)); B.userData = this; this.col = this.phys.tag(this.phys.w.createCollider(RP.ColliderDesc.capsule(H, R).setCollisionGroups(mask(G.CHAR, G.PROP | G.DEB)), B), { kind: 'char', ref: this, mat: 'flesh' });
    if (!ctrl) { ctrl = this.phys.w.createCharacterController(.015); ctrl.setMaxSlopeClimbAngle(.9); ctrl.setMinSlopeSlideAngle(1.0); ctrl.enableAutostep(.40, .12, true); ctrl.enableSnapToGround(.28); ctrl.setApplyImpulsesToDynamicBodies(true); ctrl.setCharacterMass(80); ctrl.setSlideEnabled(true); }
  }
  bone(n, out) { const i = this.human.rig.i(n) * 3, w = this.human.rig.wp; return out.set(w[i], w[i + 1], w[i + 2]).applyQuaternion(this.human.group.quaternion).add(this.human.group.position); }
  get head() { return this.bone('head', this._hd ??= V()); }
  fwd(o = V()) { return o.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  place(x, y, z, yaw = this.yaw) { this.pos.set(x, y ?? ground(x, z), z); this.vel.set(0, 0, 0); this.yaw = yaw; this.human.group.position.copy(this.pos); this.human.group.rotation.set(0, yaw, 0); this.body.setTranslation({ x, y: this.pos.y + MID, z }, true); this.grounded = true; this.fallV = 0; }
  solid(on) { this.col.setEnabled(on); }
  // ------------------------------------------------------------------ per frame
  update(dt) {
    this.t += dt; this.cool = Math.max(0, this.cool - dt); const s = this.state; const g = this.human.group;
    if (s === 'rag') this.ragged(dt); else if (s === 'seat') this.seated(dt); else if (s === 'act') this.acting(dt); else if (s === 'swim') this.swim(dt); else if (s !== 'cine') this.walk(dt);
    if (this.state !== 'rag') { if (this.state !== 'swim' && this.state !== 'seat' && s !== 'cine') { g.position.copy(this.pos); g.rotation.set(0, this.yaw, 0); } const n = this.lod; this.acc = (this.acc || 0) + dt; if (n < 2 || (this.g.frame + (this.id ??= ids++)) % n === 0) { this.weapon?.pose?.(this.acc); this.anim.update(this.acc); if (this.state === 'swim') this.floatPose(); this.weapon?.attach?.(); this.acc = 0; } }
    if (this.hero || this.lod === 0) { this.face.update(dt); if (this.hero) this.human.updateFace(); } this.skin(dt);
    const w = this.human.wet; w.value = this.wetK = Math.max(this.sub > .3 ? 1 : 0, this.wetK - dt * .012, this.g.rain ? Math.min(1, this.g.rain * .9) : 0);
  }
  walk(dt) {
    const w = this.want, v = this.vel, L = Math.hypot(w.x, w.z), sp = L > .01 ? w.speed * Math.min(1, L) : 0, tx = L > .01 ? w.x / L * sp : 0, tz = L > .01 ? w.z / L * sp : 0; const acc = this.grounded ? (sp > .1 ? 13 : 17) : 2.2, dx = tx - v.x, dz = tz - v.z, D = Math.hypot(dx, dz), k = D > 1e-4 ? Math.min(1, acc * dt / D) : 0; v.x += dx * k; v.z += dz * k;
    const py = w.yaw ?? (sp > .15 ? Math.atan2(tx, tz) : null), oy = this.yaw; if (py !== null) this.yaw = wrap(this.yaw + clamp(wrap(py - this.yaw) * (1 - Math.exp(-(w.yaw !== null ? 18 : 9.5) * dt)), -9 * dt, 9 * dt)); this.turn = damp(this.turn, wrap(this.yaw - oy) / Math.max(dt, .004), 9, dt);
    if (this.grounded && v.y < 0) v.y = -1; v.y -= 9.81 * 1.35 * dt; if (this.player || this.exact) this.controller(dt); else this.cheap(dt); this.cars(dt); if (this.state !== 'foot' && this.state !== 'air') return;
    // water decides whether legs still help
    const wv = wave(this.pos.x, this.pos.z, this.phys.t, this._w ??= {}), dep = wv.y - this.pos.y; this.sub = clamp(dep / 1.7); if (dep > .15 && this.grounded) { const sl = clamp(1 - dep * .55, .3, 1); v.x *= lerp(1, sl, dt * 6); v.z *= lerp(1, sl, dt * 6); } if (dep > 1.32 && this.pos.y < 1) { this.state = 'swim'; this.surf = 0; this.dive = 0; this.g.onSplash?.(this.pos, Math.abs(this.fallV) * .5 + 1, this); this.anim.play('swim', { fade: .35, loop: true, key: 'swim' }); this.solid(false); return; }
    // posture
    const f = Math.sin(this.yaw), h = Math.cos(this.yaw), fv = v.x * f + v.z * h, sv = v.x * h - v.z * f, S = Math.hypot(v.x, v.z), an = this.anim; if (w.yaw !== null && S > .2) { an.legYaw = damp(an.legYaw, clamp(Math.atan2(fv < -.1 ? -sv : sv, Math.abs(fv) + .001), -1.2, 1.2) * smooth(.2, 1, S), 10, dt); an.style = fv < -.25 ? 'walk_b' : this.gait || 'walk'; an.speed = fv < -.25 ? Math.min(S, 1.9) : S; } else { an.legYaw = damp(an.legYaw, 0, 10, dt); an.style = this.gait || 'walk'; an.speed = damp(an.speed, S, 14, dt); }
    an.lean = damp(an.lean, clamp(-this.turn * S * .012, -.22, .22), 7, dt); an.leanF = damp(an.leanF, clamp((dx * f + dz * h) * .025, -.12, .16), 8, dt); an.crouch = damp(an.crouch, this.landK ?? 0, 16, dt); this.landK = Math.max(0, (this.landK ?? 0) - dt * 2.6);
  }
  controller(dt) {
    const v = this.vel, p = this.pos; this.carry.set(0, 0, 0); if (this.grounded && this.floorBody) { const B = this.floorBody; if (B.isValid?.() !== false) { const lv = B.linvel(), av = B.angvel(), C = B.translation(), rx = p.x - C.x, rz = p.z - C.z; this.carry.set(lv.x + av.y * rz, 0, lv.z - av.y * rx); this.yaw += av.y * dt; } }
    ctrl.computeColliderMovement(this.col, { x: (v.x + this.carry.x) * dt, y: v.y * dt, z: (v.z + this.carry.z) * dt }, undefined, mask(ALL, G.WORLD | G.PROP | G.VEH), c2 => c2.handle !== this.col.handle); const m = ctrl.computedMovement(), was = this.grounded; const g = ctrl.computedGrounded(); p.x += m.x; p.y += m.y; p.z += m.z; this.body.setNextKinematicTranslation({ x: p.x, y: p.y + MID, z: p.z }); this.body.setTranslation({ x: p.x, y: p.y + MID, z: p.z }, true);
    const ax = m.x / dt - this.carry.x, az = m.z / dt - this.carry.z; if (Math.hypot(ax, az) < Math.hypot(v.x, v.z) * .92) { v.x = lerp(v.x, ax, .5); v.z = lerp(v.z, az, .5); this.block = Math.min(1, (this.block || 0) + dt * 4); } else this.block = 0; if (v.y > 0 && m.y < v.y * dt * .4) v.y = 0; const lost = ground(p.x, p.z, p.y + 1.2); if (p.y < lost - .45 && p.y > -30) { p.y = lost; v.y = 0; }
    this.after(g, was, dt);
  }
  cheap(dt) {
    const v = this.vel, p = this.pos, was = this.grounded; p.x += v.x * dt; p.z += v.z * dt; p.y += v.y * dt; const h = ground(p.x, p.z, p.y + .6); let g = false; if (p.y <= h + (was ? .22 : .02)) { p.y = was ? damp(p.y, h, 24, dt) : h; g = true; }
    if (this.lod < 2) { const n = this.phys.near(p.x, p.y + .9, p.z, mask(ALL, G.WORLD | G.PROP | G.VEH)); if (n && (n.inside || n.d < R) && n.tag?.kind !== 'ground') { let dx = p.x - n.x, dz = p.z - n.z; const l = Math.hypot(dx, dz) || 1; const s = n.inside ? -(l + R) : R - l; if (Math.abs(s) < 1.2) { p.x += dx / l * s; p.z += dz / l * s; } this.block = 1; } else this.block = 0; }
    this.body.setTranslation({ x: p.x, y: p.y + MID, z: p.z }, true); this.after(g, was, dt);
  }
  after(g, was, dt) {
    const v = this.vel; if (!g) { this.airT += dt; this.fallV = v.y; if (this.airT > .12) { this.anim.air = true; this.state = 'air'; if (this.airT > .30 && !this.anim.playing('jump') && this.player) { this.anim.play('jump', { from: .30, to: .52, rate: .25, hold: true, fade: .2, root: true, flat: true }); } } if (this.fallV < -11 && this.player && this.airT > .9) this.ragdoll({ tone: 1 }); }
    else { if (!was || this.state === 'air') this.land(-this.fallV); this.airT = 0; this.fallV = 0; this.anim.air = false; this.state = 'foot'; const f = this.player ? this.phys.floor(this.pos.x, this.pos.y + .4, this.pos.z, .8) : null; if (f) { this.stand = f.tag?.kind; this.floorBody = f.tag?.kind === 'veh' || f.tag?.dyn ? f.col.parent() : null; this.surf = surface(this.pos.x, this.pos.z, f.tag?.kind === 'ground' ? null : f.tag); } }
    this.grounded = g;
  }
  land(sp) { this.anim.stop('jump', .12); this.anim.stop('jump_up', .18); if (sp < 2) return; this.landK = clamp(sp / 12, .1, .95); this.g.onLand?.(this, sp); if (sp > 9.5) { this.hurt((sp - 9) * 9, { kind: 'fall' }); if (!this.dead) this.ragdoll({ tone: 1 }); } else if (sp > 6.2 && Math.hypot(this.vel.x, this.vel.z) > 2.5) this.act('roll', { from: .15, to: 1.25, rate: 1.25, move: 4.2 }); }
  /** cars are heavy; feet are not */
  cars(dt) {
    for (const k of this.g.cars || []) {
      if (k === this.inCar || k.dead) continue; const dx = this.pos.x - k.p.x, dz = this.pos.z - k.p.z; if (dx * dx + dz * dz > 14 || Math.abs(this.pos.y - k.p.y) > 1.7) continue; const l = k.toLocal({ x: this.pos.x, y: this.pos.y + .5, z: this.pos.z }, this._l ??= {}), hx = k.half[0] + R * .9, hz = k.half[2] + R * .9; const pv = k.velAt(this.pos.x, this.pos.y + .5, this.pos.z, this._pv ??= {}), rx = pv.x - this.vel.x, rz = pv.z - this.vel.z, rel = Math.hypot(rx, rz), look = clamp(rel * dt * 1.5, 0, .7);
      if (Math.abs(l.x) > hx + look || Math.abs(l.z) > hz + look || l.y > k.h.dim[1] + .3) continue; const n = Math.hypot(dx, dz) || 1, into = (rx * dx + rz * dz) / n;
      if (into > 2.4 && Math.hypot(pv.x, pv.z) > 2.2) { this.hurt(clamp((into - 2) ** 1.55 * 2.1, 3, 400), { kind: 'car', by: k.driver, dir: { x: rx / rel, y: .2, z: rz / rel }, silent: true }); this.vel.set(lerp(this.vel.x, pv.x, .35), Math.max(this.vel.y, 0) + clamp(into * .14, .3, 3), lerp(this.vel.z, pv.z, .35)); this.ragdoll({ tone: .9 }); this.rag.hitBy = k; this.g.onRunOver?.(this, k, into); return; }
      if (Math.abs(l.x) > hx || Math.abs(l.z) > hz || this.player && rel < .3) continue; const ox = hx - Math.abs(l.x), oz = hz - Math.abs(l.z), w = ox < oz ? { x: Math.sign(l.x) * ox, z: 0 } : { x: 0, z: Math.sign(l.z) * oz }; this.pos.x += k.left.x * w.x + k.fwd.x * w.z; this.pos.z += k.left.z * w.x + k.fwd.z * w.z; if (this.cool <= 0 && !this.player) { this.cool = 3; this.g.bark?.(this, 'pushed'); }
    }
  }
  jump() {
    if (this.state === 'swim') { this.wantUp = .4; return; } if (this.state !== 'foot' || !this.grounded || this.busy) return; if (this.climb()) return; const S = Math.hypot(this.vel.x, this.vel.z); this.vel.y = S > 2.5 ? 5.2 : 5.0; this.grounded = false; this.airT = .13; this.anim.air = true; this.state = 'air'; if (S > 2) this.anim.play('jump', { from: .18, to: .62, rate: .78, hold: true, fade: .08, root: true, flat: true }); else this.anim.play('jump_up', { from: .38, to: .85, rate: .85, hold: true, fade: .08, root: true, flat: true }); this.g.onJump?.(this);
  }
  /** look for something to get over: low = vault, chest high = climb, both hands on the edge */
  climb() {
    const f = this.fwd(a), P = this.phys, p = this.pos; let hit = null; for (const h of [.45, .95, 1.5, 1.95, 2.4]) { const r = P.ray(p.x, p.y + h, p.z, f.x, 0, f.z, .95 + Math.hypot(this.vel.x, this.vel.z) * .10, SOLID); if (r && (!hit || r.t < hit.t)) hit = { t: r.t, nx: r.nx, nz: r.nz, x: r.x, z: r.z, body: r.tag?.kind === 'veh' ? r.tag.ref : null }; } if (!hit || Math.abs(hit.nx * f.x + hit.nz * f.z) < .55) return false; const l = Math.hypot(hit.nx, hit.nz), nx = hit.nx / l, nz = hit.nz / l, ix = hit.x - nx * .16, iz = hit.z - nz * .16, top = P.ray(ix, p.y + 2.95, iz, 0, -1, 0, 2.7, SOLID); if (!top || top.t < .02 || top.ny < .7) return false; const h = top.y - p.y, ty = top.y; if (h < .42 || h > 2.75) return false; if (P.ray(ix, ty + .1, iz, 0, 1, 0, 1.5, SOLID)) return false;
    const yaw = Math.atan2(-nx, -nz), far = P.ray(hit.x - nx * 1.15, ty + .5, hit.z - nz * 1.15, 0, -1, 0, 3.4, SOLID), over = h < 1.25 && (!far || far.y < ty - .35); this.yaw = yaw; const S = { x: p.x, y: p.y, z: p.z }, edge = { x: hit.x, y: ty, z: hit.z, nx, nz };
    if (over && !hit.body) { const E = { x: hit.x - nx * 1.25, z: hit.z - nz * 1.25 }; E.y = far ? far.y : ground(E.x, E.z, p.y); this.act('vault', { from: .25, to: 1.15, rate: 1.35, path: [[0, S], [.38, { x: hit.x + nx * .05, y: Math.max(ty - .62, S.y), z: hit.z + nz * .05 }], [.62, { x: hit.x - nx * .45, y: ty - .30, z: hit.z - nz * .45 }], [1, E]], hands: edge, one: true, end: () => { this.vel.set(-nx * 3, 0, -nz * 3); } }); }
    else { const back = .30, dur = h < 1.3 ? .75 : 1.25; this.act(h < 1.3 ? 'vault' : 'ledge', { from: h < 1.3 ? .2 : .35, to: h < 1.3 ? .85 : 2.35, dur, path: [[0, S], [.20, { x: hit.x + nx * .34, y: Math.max(S.y, ty - 1.95), z: hit.z + nz * .34 }], [.58, { x: hit.x + nx * .24, y: Math.max(S.y, ty - .92), z: hit.z + nz * .24 }], [.84, { x: hit.x - nx * .08, y: ty - .30, z: hit.z - nz * .08 }], [1, { x: hit.x - nx * back, y: ty, z: hit.z - nz * back }]], hands: edge }); }
    this.g.onClimb?.(this); return true;
  }
  /** scripted full-body move along a path, still in the world */
  act(name, o) { const k = clips[name]; if (!k) return; const dur = o.dur || ((o.to ?? k.dur) - (o.from || 0)) / (o.rate || 1); this.state = 'act'; this.actD = { name, t: 0, dur, o, v0: this.vel.clone() }; this.anim.air = !!o.path; this.anim.play(name, { from: o.from, to: o.to, rate: ((o.to ?? k.dur) - (o.from || 0)) / dur, fade: .1, out: .22, root: true, flat: !!o.path }); }
  acting(dt) {
    const A = this.actD, o = A.o, u = clamp((A.t += dt) / A.dur); this.anim.speed = 0; if (o.path) { let i = 0; while (i < o.path.length - 2 && u > o.path[i + 1][0]) i++; const [t0, p0] = o.path[i], [t1, p1] = o.path[i + 1], k = ease(clamp((u - t0) / (t1 - t0))); this.pos.set(lerp(p0.x, p1.x, k), lerp(p0.y, p1.y, k), lerp(p0.z, p1.z, k)); this.body.setTranslation({ x: this.pos.x, y: this.pos.y + MID, z: this.pos.z }, true); } else if (o.move) { const f = this.fwd(a), s = o.move * (1 - u * .4); this.vel.set(f.x * s, this.vel.y - 9.81 * dt, f.z * s); const was = this.state; if (this.player) this.controller(dt); else this.cheap(dt); if (this.state !== 'rag') this.state = was; }
    if (o.hands) { const E = o.hands, w = u < (o.one ? .62 : .80) ? 1 : 0, tx = -E.nz, tz = E.nx; for (const s of o.one ? ['L'] : ['L', 'R']) { const k = (s === 'L' ? 1 : -1) * .21, fx = -E.nx, fz = -E.nz; const lx = Math.cos(Math.atan2(fx, fz)), lz = -Math.sin(Math.atan2(fx, fz)); if (w) this.anim.reach(s, b.set(E.x + lx * k - E.nx * .055, E.y + .004, E.z + lz * k - E.nz * .055), gripQuat(c.set(0, -1, 0), d.set(fx, 0, fz), q), { off: [0, .010, .01], pose: HANDS.flat, speed: 22 }); else this.anim.release(s, 12); } } o.tick?.(u, dt);
    if (u >= 1) { this.anim.release('L'); this.anim.release('R'); this.state = 'foot'; this.grounded = true; this.airT = 0; this.vel.y = 0; this.anim.air = false; this.actD = null; o.end?.(); }
  }
  // ------------------------------------------------------------------ water
  swim(dt) {
    const w = this.want, v = this.vel, L = Math.hypot(w.x, w.z), W = wave(this.pos.x, this.pos.z, this.phys.t, this._w), sp = L > .01 ? Math.min(1, L) * (w.speed > 4 ? 2.7 : 1.7) : 0; this.sub = 1; const dp = this.wantDown ? 1 : this.wantUp > 0 ? -1 : 0; this.wantUp = Math.max(0, (this.wantUp || 0) - dt); if (dp > 0) this.dive = 1; const eye = this.pos.y + 1.55; this.under = eye < W.y - .12;
    v.x = damp(v.x, L > .01 ? w.x / L * sp : 0, 2.4, dt); v.z = damp(v.z, L > .01 ? w.z / L * sp : 0, 2.4, dt); let vy; if (this.dive) { vy = dp > 0 ? -1.7 : dp < 0 ? 1.9 : (w.pitch || 0) * sp + .12; v.y = damp(v.y, vy, 2.5, dt); if (!this.under && dp <= 0) this.dive = 0; } else { const tgt = W.y - 1.46; v.y = damp(v.y, clamp((tgt - this.pos.y) * 3.2, -3, 3) + W.vy, 5, dt); }
    const bed = ground(this.pos.x, this.pos.z, this.pos.y + .5); this.solid(true); ctrl.computeColliderMovement(this.col, { x: v.x * dt, y: v.y * dt, z: v.z * dt }, undefined, SOLID, k => k.handle !== this.col.handle); this.solid(false); const m = ctrl.computedMovement(); this.pos.x += m.x; this.pos.y = Math.max(bed + .1, this.pos.y + m.y); this.pos.z += m.z; this.body.setTranslation({ x: this.pos.x, y: this.pos.y + MID, z: this.pos.z }, true);
    if (sp > .1) this.yaw = wrap(this.yaw + wrap(Math.atan2(w.x, w.z) - this.yaw) * (1 - Math.exp(-3.5 * dt))); if (this.under) { this.breath -= dt / 38; if (this.breath < 0) { this.breath = 0; this.hurt(9 * dt, { kind: 'drown', silent: true }); } } else this.breath = Math.min(1, this.breath + dt * .5);
    this.tilt = damp(this.tilt ?? 1.1, this.dive ? clamp(v.y * .55, -.9, .9) : lerp(1.12, .12, smooth(.2, 1.4, Math.hypot(v.x, v.z))), 3, dt); const cl = this.dive ? 'dive' : 'swim'; if (!this.anim.playing(cl)) this.anim.play(cl, { fade: .4, loop: true }); for (const k of this.anim.acts) if (k.name === cl) k.rate = lerp(.65, sp > 2 ? 1.7 : 1.25, clamp(Math.hypot(v.x, v.z) / 1.6)); this.anim.speed = 0; this.anim.air = true; this.wake = (this.wake || 0) + dt; if (this.wake > .09 && !this.under) { this.wake = 0; this.g.water?.touch(this.pos.x + (rnd() - .5) * .5, this.pos.z + (rnd() - .5) * .5, .42, -.05 - sp * .035, sp > 1 ? .55 : .12); }
    const feet = ground(this.pos.x, this.pos.z, this.pos.y + .5); if (W.y - feet < 1.18 && !this.dive) { this.state = 'foot'; this.solid(true); this.pos.y = Math.max(feet, this.pos.y); this.anim.stop('swim', .3); this.anim.stop('dive', .3); this.anim.air = false; this.under = false; this.g.onStep?.(this, 'L', 1); }
  }
  /** hang the body in the water by its chest */
  floatPose() { const g = this.human.group, r = this.human.rig, i = r.i('chest') * 3; g.quaternion.setFromAxisAngle(Y, this.yaw).multiply(q.setFromAxisAngle(X, -(this.tilt ?? 0))); a.set(r.wp[i], r.wp[i + 1], r.wp[i + 2]).applyQuaternion(g.quaternion); g.position.set(this.pos.x - a.x, this.pos.y + (this.dive ? 1.2 : lerp(1.30, 1.18, this.tilt ?? 0)) - a.y, this.pos.z - a.z); }
  // ------------------------------------------------------------------ falling over
  ragdoll(o = {}) {
    if (this.state === 'rag') { if (o.impulse) this.rag.push(o.impulse.bone || 'chest', o.impulse.v, o.impulse.p); return this.rag; } if (this.inCar) this.leave?.(true); this.weapon?.drop?.(o); this.state = 'rag'; this.solid(false); this.anim.release('L', 99); this.anim.release('R', 99); this.rag = new Ragdoll(this, { ...o, dead: this.dead }); this.anim.acts.length = 0; this.anim.air = false; this.actD = null; this.face.set(this.dead ? MOOD.calm : MOOD.pain || MOOD.fear); return this.rag;
  }
  ragged(dt) {
    const r = this.rag; r.apply(dt); r.center(a); this.pos.set(a.x, a.y - .3, a.z); this.sub = r.sub; const l = r.b[0].linvel(); this.vel.set(l.x, l.y, l.z); this.body.setTranslation({ x: a.x, y: a.y, z: a.z }, true); if (this.dead) { r.dead = true; if (this.face) this.face.shut = damp(this.face.shut, .75, 2, dt); if (r.still > 2.5 && !r.sleepy) { r.sleepy = true; } return; }
    if (r.sub > .5 && r.t > .8) { this.state = 'swim'; this.dive = 0; const p = this.pos; p.y = a.y - 1.2; this.stopRag(.6); this.anim.play('swim', { fade: .5, loop: true }); return; } if (r.still > .55 && r.t > 1.1 || r.t > 7 && r.speed < 1.2) this.getUp();
  }
  stopRag(blend) { const g = this.human.group, gp = g.position.clone(), rig = this.human.rig, gy = this.rag.gy; this.rag.apply(0); this.rag.dispose(); this.rag = null; this.face.set(this.mood); const s = this.anim.freeze(blend); this.yaw = gy; return { s, gp: g.position.clone() }; }
  getUp() {
    const r = this.rag, z = c.set(0, 0, 1).applyQuaternion(q.copy(r.b[1].rotation())), back = z.y > 0, cl = back ? 'getup_b' : 'getup_f', hp = r.b[0].translation(), hd = r.b[2].translation(), dir = Math.atan2(hd.x - hp.x, hd.z - hp.z); const h0 = headYaw(this, cl), yaw = wrap(dir - h0), old = r.gy; const gp = this.stopRag(.45), g = this.human.group; const fy = ground(hp.x, hp.z, hp.y + .4), fl = this.phys.floor(hp.x, hp.y + .2, hp.z, 2.2), y = fl ? Math.max(fl.y, fl.tag?.kind === 'ground' ? fy : fl.y) : fy;
    // turn the frozen pose into the new frame so that the blend starts exactly where the body lies
    const s = gp.s, def = this.human.model.def; q.setFromAxisAngle(Y, wrap(old - yaw)); q2.set(s.q[0], s.q[1], s.q[2], s.q[3]).premultiply(q); s.q[0] = q2.x; s.q[1] = q2.y; s.q[2] = q2.z; s.q[3] = q2.w; const root = rootAt(this, cl, back ? .5 : .1); this.yaw = yaw; a.set(root[0], 0, root[2]).applyAxisAngle(Y, yaw); this.pos.set(hp.x - a.x, y, hp.z - a.z); s.r[0] = root[0]; s.r[1] = hp.y - y; s.r[2] = root[2]; this.vel.set(0, 0, 0); this.solid(true); this.state = 'act'; const from = back ? .5 : .1, dur = (clips[cl].dur - from) / (back ? 1.9 : 1.5); this.actD = { name: cl, t: 0, dur, o: { end: () => { const rt = rootAt(this, cl, clips[cl].dur); a.set(rt[0], 0, rt[2]).applyAxisAngle(Y, this.yaw); this.pos.x += a.x; this.pos.z += a.z; this.pos.y = ground(this.pos.x, this.pos.z, this.pos.y + .6); this.anim.acts.forEach(k => { k.root = true; }); this.onUp?.(); } } }; this.anim.play(cl, { from, rate: back ? 1.9 : 1.5, fade: .001, out: .3 }); g.position.copy(this.pos); g.rotation.set(0, yaw, 0);
  }
  /** something hit the lying or flying body */
  thump(o, J, p, n, sign) { const f = J; if (f < 120) return; if (this.g.t - (this.thT || 0) > .12) { this.thT = this.g.t; this.g.onThump?.(this, clamp(f / 900), p, o); } if (o.kind !== 'rag' && f > 420) this.hurt((f - 420) * .022, { kind: 'fall', silent: f < 900 }); this.poke(p, { x: n.x * sign, y: n.y * sign, z: n.z * sign }, clamp(f / 9000, .006, .03), .10); }
  hurt(dmg, { p, dir, bone, force = 0, kind = 'hit', by, silent } = {}) {
    if (this.dead || this.god) return; this.hp -= dmg * (this.player ? .55 : 1); this.lastHit = this.g.t; if (by) this.foe = by; if (dir) { const f = Math.sin(this.yaw), h = Math.cos(this.yaw), fw = dir.x * f + dir.z * h, sd = dir.x * h - dir.z * f, k = clamp(dmg / 14, .25, 1.6); this.flinch.v[0] += fw * 7 * k; this.flinch.v[1] += -sd * 7 * k; this.flinch.v[2] += (rnd() - .5) * 5 * k; } if (!silent && dmg > 2) this.g.onPain?.(this, dmg, kind); this.human.flush.value = Math.min(1, this.human.flush.value + dmg * .01); this.painT = .7; this.onHurt?.(dmg, kind, by); this.g.onHurt?.(this, dmg, kind, by);
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.g.onDeath?.(this, kind, by); if (this.state !== 'rag') this.ragdoll({ tone: .25, impulse: dir && { bone: bone || 'chest', v: { x: dir.x * force, y: dir.y * force + force * .1, z: dir.z * force }, p } }); else this.rag.dead = true; } else if (force > 130) this.ragdoll({ impulse: { bone: bone || 'chest', v: { x: dir.x * force, y: dir.y * force + force * .25, z: dir.z * force }, p } });
  }
  // ------------------------------------------------------------------ skin
  /** press a dent into skin or cloth at a world point; springs back and wobbles */
  poke(p, dir, depth, radius = .06, hold = 0) { let s = 0; for (let i = 1; i < 6; i++) if (this.dents[i].live < this.dents[s].live) s = i; const D = this.dents[s], u = this.human.dent.uDent.value[s], w = this.human.dent.uDentD.value[s]; D.live = 1; D.d = hold ? depth : depth * .35; D.v = depth * 32; D.p = { x: p.x, y: p.y, z: p.z }; D.dir = dir; D.r = radius; D.k = depth; u.set(p.x, p.y, p.z, radius); w.set(dir.x, dir.y, dir.z, D.d); return D; }
  skin(dt) {
    const U = this.human.dent.uDent.value, W = this.human.dent.uDentD.value; const free = []; this.dents.forEach((D, i) => { if (D.live > 0 && D.k) { D.live -= dt * 2.4; D.v += (-D.d * 900 - D.v * 16) * dt; D.d += D.v * dt; if (D.live <= 0) { D.k = 0; W[i].w = 0; } else W[i].w = clamp(D.d, -.02, .05); } else free.push(i); }); if (this.lod > 0 || !this.hero && this.state !== 'rag') return;
    // steady contact with walls, cars and floor: find where the body touches and let it give
    const P = this.phys, pts = this.state === 'rag' ? PROBE_RAG : this.state === 'seat' ? PROBE_SEAT : PROBE; for (const [bn, r, off] of pts) { if (!free.length) break; this.bone(bn, a); if (off) { const g = this.human.rig.wq, i = this.human.rig.i(bn) * 4; b.set(off[0], off[1], off[2]).applyQuaternion(q.set(g[i], g[i + 1], g[i + 2], g[i + 3])).applyQuaternion(this.human.group.quaternion); a.add(b); } const n = P.near(a.x, a.y, a.z, SOLID); if (!n || n.tag?.ref === this.inCar && this.inCar) continue; if (n.d > r || n.d < 1e-4) continue; const s = n.inside ? -1 : 1, i = free.pop(), dx = (a.x - n.x) / n.d * s, dy = (a.y - n.y) / n.d * s, dz = (a.z - n.z) / n.d * s, dep = n.inside ? r + n.d : r - n.d; U[i].set(n.x, n.y, n.z, r * 1.7 + .02); W[i].set(dx, dy, dz, clamp(dep, 0, .035)); }
    for (const i of free) if (!this.dents[i].k) W[i].w = 0;
  }
  dispose() { this.rag?.dispose(); this.phys.tags.delete(this.col.handle); this.phys.w.removeRigidBody(this.body); this.human.dispose(); this.gone = true; }
}
const PROBE = [['handL', .045, [0, -.03, .03]], ['handR', .045, [0, -.03, .03]], ['armL', .075], ['armR', .075], ['foreL', .055], ['foreR', .055], ['chest', .15, [0, .12, .03]], ['hips', .17]], PROBE_SEAT = [['handL', .04], ['handR', .04]], PROBE_RAG = [['head', .11, [0, .06, .05]], ['handL', .045], ['handR', .045], ['foreL', .05], ['foreR', .05], ['chest', .16, [0, .15, .02]], ['hips', .18], ['calfL', .08], ['calfR', .08]];
const tmp = { pose: null }, rootAt = (p, cl, t) => { tmp.pose ??= new Pose(); clips[cl].sample(t, tmp.pose); const k = p.anim.k; return [tmp.pose.r[0] * k, tmp.pose.r[1] * k, tmp.pose.r[2] * k]; }, hy = new Map();
/** which way the head points in the first frame of a get-up clip */
function headYaw(p, cl) { if (hy.has(cl)) return hy.get(cl); const r = p.human.rig, keep = r.lq.slice(), rt = r.root.slice(); rootAt(p, cl, cl === 'getup_b' ? .5 : .1); const m = p.anim.map, B = tmp.pose.q; for (let i = 0; i < m.length; i++) for (let j = 0; j < 4; j++) r.lq[m[i] * 4 + j] = B[i * 4 + j]; r.fk(); const h = r.i('head') * 3, o = Math.atan2(r.wp[h] - r.wp[0], r.wp[h + 2] - r.wp[2]); r.lq.set(keep); r.root.set(rt); r.fk(); hy.set(cl, o); return o; }
