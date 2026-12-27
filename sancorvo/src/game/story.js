// The way in and the three jobs. A step's setup() builds its beginning in the dark (only when starting or restarting there); run() plays it and leaves things as the next step expects them.
import * as THREE from '../../vendor/three.js';
import { ground, warp, unwarp } from '../world/layout.js';
import { edge, lanePt, laneYaw, track, baysNear } from './roads.js';
import { Driver, seen } from './traffic.js';
import { Shooter } from './npc.js';
import { G, mask, ALL } from '../phys/phys.js';
import { boxCarry, parcelMesh } from '../char/held.js';
import { grip } from '../char/person.js';
import { crateGeo } from '../world/sets.js';
import { INK } from '../ui/map.js';
import { clamp, lerp, rnd, wrap, ease, smooth } from '../core/m.js';
import { pier, jump, blaze } from '../cine/scenes.js';
import { morning, garage, harbour, arm, flight, finale } from '../cine/scenes2.js';
import { flat, spot } from './missions.js';
const SOL = mask(ALL, G.WORLD | G.PROP | G.VEH), W = {}, Y = new THREE.Vector3(0, 1, 0), yawOf = k => Math.atan2(k.fwd.x, k.fwd.z);
/** a place in a lane: street from node (i,j) in direction d, s metres along */
const lane = (i, j, d, s, n = 0) => { const e = edge(i, j, d), [x, z] = warp(...lanePt(e, e.lanes[Math.min(n, e.lanes.length - 1)], s)); return { x, y: ground(x, z), z, ry: laneYaw(e, s) }; };
const vel = (k, v) => { k.b.setLinvel({ x: k.fwd.x * v, y: 0, z: k.fwd.z * v }, true); for (const w of k.w) w.om = v / w.r; };
const world = o => ({ x: o.x, y: ground(o.x, o.z, (o.y ?? 5) + 2), z: o.z });

// ---------------------------------------------------------------- used by several jobs
/** the car we cannot do without: it takes a beating and keeps smoking on; only the sea or a rocket ends it */
function need(r, k, text) { r.each(() => { if (r.v.free === k) return false; if (!k.wrecked && !k.dead) { k.hp = Math.max(k.hp, 220); k.boom = 0; } if (k.wrecked || k.dead || k.sub > .62 || k.fill > .6) { r.m.fail('lost', text); return false; } }); }
/** drive somewhere together; the task line says what is missing. o: text, r, car (this one only), calm (nobody on our heels), v, stop() ends it early */
async function drive(r, p, o) {
  const { g, m } = r, me = r.me; let now = null; const say = (k, s, goal) => { if (now === k) return; now = k; r.obj(s); m.goal(goal, goal === p ? { car: true, r: o.r } : goal ? { follow: goal, col: INK.amber } : {}); if (goal !== p && goal) m.goalP.r = 0; };
  await r.until(() => { if (o.stop?.()) return true; const k = me.inCar && !me.ent && me.inCar; if (!k || o.car && k !== o.car) say('car', o.car ? 'Steig wieder ein' : 'Steig in ein <b>Auto</b>', o.car || null); else if (r.zoe && r.zoe.inCar !== k) say('zoe', 'Warte auf <b>Zoe</b>', null); else if (o.calm && g.police.stars) say('law', 'Häng erst die <b>Polizei</b> ab', null); else { say('go', o.text, p); return !r.zoe?.ent && r.at(p, { car: true, r: o.r ?? 3.6, v: o.v ?? 11 }); } }); m.goal(null); r.obj('');
}
/** walk there without help from the thumbs */
async function step(r, x, z, speed = 1.5, yaw, max = 4) { const p = r.me, w = p.want; p.exact = true; await r.until(() => { const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz); if (d < .07) return true; w.yaw = d < .5 && yaw !== undefined ? yaw : null; w.x = dx / d; w.z = dz / d; w.speed = d < .5 ? Math.max(.45, d * 2.4) : speed; }, max); w.speed = 0; w.yaw = yaw ?? null; if (yaw !== undefined) await r.until(() => Math.abs(wrap(yaw - p.yaw)) < .06, .8); }
/** Kane's parcel: a thing with weight that slides about until somebody picks it up */
class Parcel {
  constructor(r) { this.r = r; this.g = r.g; this.m = parcelMesh(); this.m.matrixAutoUpdate = false; this.it = null; this.h = null; r.undo.push(() => this.gone()); }
  gone() { if (this.it) this.g.phys.drop(this.it); this.it = null; this.h?.drop(); this.h = null; this.m.removeFromParent(); }
  get p() { const e = this.m.matrixWorld.elements; return this.it?.body ? this.it.body.translation() : { x: e[12], y: e[13], z: e[14] }; }
  fall(p, ry, v, spin = 0) { const g = this.g, m = this.m, B = () => this.it.body; m.removeFromParent(); g.scene.add(m); this.it = { x: p.x, y: p.y, z: p.z, ry, s: 1, m: m.matrix, age: -1e9 }; g.phys.addProp('parcel', this.it, true, v); B().setEnabledRotations(false, true, false, true); B().setAngvel({ x: 0, y: spin, z: 0 }, true); this.r.each(() => { m.matrixWorldNeedsUpdate = true; return !!this.it; }); }
  get still() { const v = this.it?.body?.linvel(); return !v || Math.hypot(v.x, v.y, v.z) < .25; }
  get slow() { const v = this.it?.body?.linvel(); return !!v && Math.hypot(v.x, v.y, v.z) < 1.3; }
  /** walk up to its best side, into a squat, both hands on it, up out of the legs */
  async grab() {
    const r = this.r, { g, me } = r, C = g.control, t = { ...this.it.body.translation() }, o = this.it.body.rotation(), f = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w)), y0 = Math.atan2(f.x, f.z), low = t.y - .12;
    const side = i => { const yaw = wrap(y0 + i * Math.PI / 2), d = (i % 2 ? .19 : .14) + .245, x = t.x - Math.sin(yaw) * d, z = t.z - Math.cos(yaw) * d, n = g.phys.near(x, low + .9, z, SOL); return { x, z, yaw, turn: i % 2, c: flat(me.pos, { x, z }) + Math.abs(ground(x, z, low + .7) - low) * 7 + (n && (n.inside || n.d < .3) ? 50 : 0) }; }, S = [0, 1, 2, 3].map(side).sort((a, b) => a.c - b.c)[0];
    C.lock = true; C.equip('fist'); this.busy = true; const ang = (p, q) => Math.atan2(p.x - q.x, p.z - q.z);
    // round it, never through it
    for (let i = 0; i < 3; i++) { const dx = S.x - me.pos.x, dz = S.z - me.pos.z, u = clamp(((t.x - me.pos.x) * dx + (t.z - me.pos.z) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(me.pos.x + dx * u - t.x, me.pos.z + dz * u - t.z) > .36) break; const a = ang(me.pos, t), b = a + clamp(wrap(ang(S, t) - a), -1.2, 1.2); await step(r, t.x + Math.sin(b) * .78, t.z + Math.cos(b) * .78, 1.8, undefined, 1.4); }
    await step(r, S.x, S.z, 1.8, S.yaw, 2.6); g.phys.drop(this.it); this.it = null; const h = this.h = boxCarry(me, this.m, undefined, { turn: S.turn }), p0 = me.pos.clone(), deep = clamp((me.pos.y - low) * 1.6 + .16, 0, .75); h.put = { p: { x: t.x, y: low, z: t.z }, q: new THREE.Quaternion().setFromAxisAngle(Y, S.yaw), k: 1, legs: true }; h.loose = true; h.open = 1; let T = 0, up = 0; C.closeUp(me, S.yaw);
    me.act('lift', { free: true, fade: .2, out: .3, tick: (u, dt) => { T += dt; const e = Math.min(1, T / .3); me.pos.x = lerp(p0.x, S.x, e); me.pos.z = lerp(p0.z, S.z, e); me.yaw = S.yaw; me.anim.crouch = deep * smooth(.12, .60, T) * smooth(1.25, .78, T); if (T > .12) h.loose = false; h.open = 1 - smooth(.34, .62, T); h.put.k = 1 - ease(clamp((T - .74) / .62)); if (T > .60 && !up) { up = 1; g.sfx('cloth', me.pos, .5); g.sfx('fall', me.pos, .18, 1.5); } }, end: () => { me.anim.crouch = 0; h.put = null; } });
    await r.until(() => me.state !== 'act', 3); me.anim.crouch = 0; h.loose = false; h.open = 0; h.put = null; C.lock = false; this.busy = false;
  }
  /** over the tailgate and in: lift it, lean over, set it down behind the steel, bring the hands back over the edge */
  async load(k) {
    const r = this.r, { g, me } = r, C = g.control, h = this.h, at = (x, y, z) => k.toWorld(x, y, z, {}), L = k.h.dim[2] / 2, yaw = yawOf(k), zb = -L + .15 + h.sz[2] / 2 + .04, e = k.look.group; C.lock = true; this.busy = true; const a = at(0, 0, -L - .66), b = at(0, 0, -L - .30); await step(r, a.x, a.z, 1.4, yaw); C.closeUp(me, yaw, { h: 1.55, at: 1.05, dur: 2.6 }); let u = 0, v = 0; r.each(dt => { u = Math.min(1, u + dt / .45); if (this.h === h) h.off.y = .33 * ease(u) * (1 - v); return u < 1; }); await r.until(() => u >= 1, 1); await step(r, b.x, b.z, .8, yaw, 1.6);
    const q = new THREE.Quaternion().setFromAxisAngle(Y, yaw); h.put = { p: at(0, 1.26, zb), q, k: 0 }; let w = 0, dn = 0; r.each(dt => { w = Math.min(1, w + dt / .55); if (w >= .92) dn = Math.min(1, dn + dt / .32); if (this.h !== h || !h.put) return false; h.put.k = ease(w); Object.assign(h.put.p, at(0, 1.26 - .19 * ease(dn), zb)); me.anim.leanF = .42 * ease(w) + .18 * ease(dn); return true; }); await r.until(() => dn >= 1, 2);
    // it belongs to the truck from here on; the last hand's breadth it falls by itself
    const over = me.anim.hands, S = { L: over.L.pos.clone(), R: over.R.pos.clone() }, Q = { L: new THREE.Quaternion().fromArray(over.L.q), R: new THREE.Quaternion().fromArray(over.R.q) }; h.leave(g.scene); this.h = null; e.updateWorldMatrix(true, false); const M = new THREE.Matrix4().copy(e.matrixWorld).invert().multiply(this.m.matrix); this.m.removeFromParent(); this.m.matrix.copy(M); e.add(this.m); this.m.matrixWorldNeedsUpdate = true; const floor = .69; let vy = 0; r.each(dt => { vy += 9.81 * dt; const E = this.m.matrix.elements; E[13] -= vy * dt; this.m.matrixWorldNeedsUpdate = true; if (E[13] <= floor) { E[13] = floor; g.sfx('crash_s', this.p, .35, .7); g.sfx('fall', this.p, .5, .8); k.b.applyImpulse?.({ x: 0, y: -260, z: 0 }, true); return false; } });
    let T = 0, fin = false; const l = k.left, f = k.fwd, G_ = new THREE.Vector3(); r.each(dt => { T += dt; const o = smooth(0, .16, T), up = smooth(.03, .20, T), back = smooth(.12, .46, T); me.anim.leanF = .60 * (1 - smooth(.08, .60, T)); if (T >= .5) { me.anim.release('L', 8); me.anim.release('R', 8); if (T > .75) { me.anim.leanF = 0; fin = true; return false; } return true; } for (const s of 'LR') { const d = s === 'L' ? 1 : -1; G_.copy(S[s]); G_.x += l.x * d * .07 * o - f.x * .62 * back; G_.y += .24 * up - .10 * back; G_.z += l.z * d * .07 * o - f.z * .62 * back; me.anim.reach(s, G_, Q[s], { off: [0, 0, 0], pose: grip(me.human.model.def, s, 'flat'), speed: 14 }); } return true; }); await r.until(() => fin, 2);
    v = 1; C.lock = false; this.busy = false;
  }
  /** already on the bed (restarts) */
  on(k) { this.m.removeFromParent(); this.m.matrix.makeTranslation(0, .69, -k.h.dim[2] / 2 + .33); k.look.group.add(this.m); this.m.matrixWorldNeedsUpdate = true; }
}
/** one of Kane's men with a gun and a place to stand */
async function goon(r, p, o = {}) { const { g } = r, q = await r.man('goon', world(p), { yaw: o.yaw ?? 0, voice: r.men.length }); q.role = 'goon'; q.max = q.hp = o.hp ?? 85; const b = new Shooter(g, q, { kind: 'pistol', err: 4.2, see: 60, near: 8, far: 17, ...o }); b.peace = true; b.see0 = b.see; b.see = 0; return q; }
const wake = q => { const b = q.brain; if (!b || q.dead) return; b.peace = false; b.see = b.see0; };
/** men who stand in for the wall behind them must not start inside anything */
/** the nearest place around p that is dry and open */
export const dry = (g, p) => { for (let i = 0; i < 1200; i++) { const a = i * 2.4, d = .6 + Math.sqrt(i) * 1.2, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, y = ground(x, z, 6); if (y < 1.9 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(e => Math.abs(ground(x + e[0], z + e[1], 6) - y) > .2)) continue; const n = g.phys.near(x, y + .6, z, SOL); if (!n || !n.inside && n.d > .9) return { x, y: y + .05, z }; } return null; };
const free = (g, p) => { for (let i = 0; i < 30; i++) { const a = i * 2.4, d = i * .12, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, n = g.phys.near(x, p.y + .9, z, SOL); if (!n || !n.inside && n.d > .36) return { x, y: p.y, z }; } return p; };

// ================================================================ the way in
const intro = {
  voice: 'intro', done: m => { m.g.stats.m = Math.max(1, m.g.stats.m); m.g.save?.(); return m.start('m1'); }, steps: [
    { dark: true,
      async setup(r) { const { g, M } = r, H = g.w.city.hall; r.town({ cars: .5, folk: .8, law: 0, hour: 18.28, rain: 0, now: 1 }); M.bag = null; M.car = await r.spawn('sedan', world(H.at(5.4, 0, 24.2)), H.ry, { color: 0xb23a1c, dirt: .05, clear: 60 }); g.audio.voicePack('m1'); },
      async run(r) { await r.scene(pier, { t: .01 }); } },
    { async setup(r) { const { g, M } = r, H = g.w.city.hall; r.town({ cars: .5, folk: .8, law: 0, hour: 18.3, rain: 0, now: 1 }); g.w.burn(true); blaze(g, H); M.car = await r.spawn('sedan', world(H.at(5.4, 0, 34)), H.ry, { color: 0xb23a1c, dirt: .05 }); r.aboard(M.car); vel(M.car, 9); g.audio.score('chase', { fade: .3, vol: .85 }); },
      async run(r) {
        const { g, me, zoe, car: k, m } = r, P = g.w.city.pierAt, trail = []; g.beam = null; g.holdTime = true; r.stayIn = 'Jetzt nicht aussteigen!'; need(r, k, 'Der Wagen ist hin'); r.each(() => { const l = trail[trail.length - 1]; if (!l || flat(l, k.p) > 5) { trail.push({ x: k.p.x, y: k.p.y, z: k.p.z, ry: yawOf(k) }); if (trail.length > 40) trail.shift(); } if (g.police.stars) g.police.lost = Math.min(g.police.lost, 1); });
        r.obj('Flieh zum <b>Strandpier</b>'); m.goal(world({ x: P.x, z: P.z + 3 }), { car: true, r: 6.5 }); r.tip('{gas} Gas, {brake} Bremse, {hand} Handbremse für enge Kurven', 9);
        r.talk(1.3, ['i09', zoe], ['i10', me, { gap: .6 }], ['i11', zoe]); (async () => { await r.wait(1.6); await r.until(() => trail.length > 9 && trail.some(q => flat(q, k.p) > 36), 14); r.town({ law: 2, mild: true }); g.police.next = g.t + 5; g.police.set(2); let n = 0; for (let i = trail.length; i-- && n < 2;) { const q = trail[i], d = flat(q, k.p); if (d < 36 + n * 11 || seen(g, q.x, q.y, q.z)) continue; n++; const u = await g.police.spawn(q.x, ground(q.x, q.z, q.y + 1), q.z, q.ry); if (r.dead) return; vel(u.k, 16); } })().catch(() => { });
        r.until(() => k.p.z > 108 && Math.abs(k.p.x - P.x) < 60).then(() => { r.obj('Vollgas, den <b>Pier</b> runter!'); m.goal(world({ x: P.x - 1, y: P.y, z: P.z + 66 }), { car: true, r: 7 }); r.talk(['i12', zoe]); }, () => { }); await r.until(() => k.p.z > P.z + 34 && Math.abs(k.p.x - P.x) < P.w / 2 && k.p.y > P.y - 1.2 && k.v.z > 2 || k.p.z > P.z + 90 && Math.abs(k.p.x - P.x) < P.w / 2); r.stayIn = null; r.v.free = k; await r.scene(jump, { cut: true, stay: true }); r.M.car = null;
      } },
  ],
};

// ================================================================ 1: dry shoes
const bay = (g, u, v) => { const p = spot(u, v); let b = null, bd = 150; baysNear(p.x, p.z, 150, q => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } }); return b; };
async function ride(r) { const { g } = r, b = bay(g, 50, 110), k = await r.spawn('piko', { x: b.x, y: ground(b.x, b.z), z: b.z }, b.yaw, { color: 0x2f7f7a, clear: 7 }); k.hand = 1; return k; }
const m1 = {
  voice: 'm1', done: m => m.won('Trockene Schuhe', 500, 2), steps: [
    { dark: true,
      async setup(r) { const { g, M } = r, p = spot(50, 121.6); M.car = null; g.w.burn(true); r.town({ cars: .8, folk: 1, law: 5, hour: 7.62, rain: 0, now: 1 }); g.player.place(p.x, p.y, p.z, 0); g.control.piv.copy(g.player.pos); r.v.k = await ride(r); },
      async run(r) {
        const { g, me, zoe, m } = r; await r.scene(morning, { t: .01 }); g.holdTime = false; const k = r.v.k, a = Math.atan2(k.p.x - me.pos.x, k.p.z - me.pos.z); g.control.yaw = a; r.obj('Besorg dir ein <b>Auto</b>'); m.goal(k.p, { follow: k, col: INK.amber }); m.arrow(k); r.tip('{move} laufen, {look} umsehen, {sprint} rennen', 8); r.until(() => g.control.near, 90).then(() => r.tip('{enter} einsteigen. Es darf auch jemand drinsitzen.', 6), () => { });
        await r.until(() => me.inCar && !me.ent && me.inCar.driver === me); m.arrow(null); m.goal(null);
      } },
    { async setup(r) { r.town({ cars: .8, folk: 1, law: 5, hour: 7.8, rain: 0, now: 1 }); const k = await ride(r); r.aboard(k); },
      async run(r) {
        const { g, me, zoe, M } = r, q = g.w.city.garage.at(-3.7, 0, 9.6), p = world(q); let hit = 0; g.holdTime = false; r.onCrash = (k, o, h) => { if (h > 2 && (k === me.inCar || o === me.inCar) && !hit && r.t > 9 && zoe.inCar) { hit = 1; r.talk(.4, ['a07', zoe], ['a08', me]); } };
        r.until(() => zoe.inCar === me.inCar && me.inCar && !zoe.ent, 60).then(() => r.talk(.5, ['a03', zoe], 6, ['a04', zoe], ['a05', me], ['a06', zoe]), () => { }); r.tip('{radio} Radio, {map} Karte', 7); await drive(r, p, { text: 'Fahr zu <b>Zoes Garage</b>', calm: true, v: 12 }); M.car = me.inCar; M.car.keep = true; r.v.free = M.car; await r.scene(garage, { stay: true }); M.car.keep = false; M.car.parked = true;
      } },
  ],
};

// ================================================================ 2: Kane's courier
const COAST = 96, LW = COAST - 6.1, LE = COAST + 6.1; export const loopRoad = (u, west) => track(west ? [[u, LW], [-446, LW, 6], [-446, LE, 6], [404, LE, 6], [404, LW, 6], [-446, LW, 6], [-446, LE, 6], [404, LE]] : [[u, LE], [404, LE, 6], [404, LW, 6], [-446, LW, 6], [-446, LE, 6], [404, LE, 6], [404, LW, 6], [-446, LW]]);
async function truckHere(r, p) { const k = await r.spawn('pickup', p, p.ry, { color: 0x3d6b8c, dirt: .3 }); r.v.truck = r.M.car = k; r.aboard(k); return k; }
const LOST = 'Der Pickup ist hin';
const m2 = {
  voice: 'm2', done: m => m.won('Kanes Kurier', 3000, 3), steps: [
    { async setup(r) { r.town({ cars: .75, folk: .9, law: 0, hour: 8.9, rain: 0, now: 1 }); await truckHere(r, lane(8, 2, 2, 74)); r.g.control.yaw = yawOf(r.v.truck); },
      async run(r) {
        const { g, me, zoe, m, v } = r, k = v.truck; g.holdTime = false; g.hud.cap('Kanes Kurier', 'Silberner Transporter, Küstenstraße', 5); need(r, k, LOST); r.talk(1.2, ['b00', zoe]); const uv = o => unwarp(o.x, o.z); await drive(r, spot(190, COAST), { text: 'Fahr zur <b>Küstenstraße</b>', car: k, r: 9, v: 60, stop: () => uv(k.p)[1] > 62 });
        // there he is
        const u0 = uv(k.p)[0], west = u0 > -140, us = clamp(u0 + (west ? -118 : 118), -400, 390), [sx, sz] = warp(us, west ? LW : LE), van = v.van = await r.spawn('van', { x: sx, y: ground(sx, sz), z: sz }, (west ? -1 : 1) * Math.PI / 2, { color: 0xc6ccd1, dirt: .1, clear: 16 }), dr = await r.man('goon', { x: sx, y: 3, z: sz }); dr.role = 'goon'; dr.sit(van, 1); van.engOn = true; vel(van, 10); const D = new Driver(g, van, loopRoad(us, west), { law: 0, cruise: 12, grip: 4.2, dec: 5, foot: .8, pushy: true }); van.lights = false;
        const N = 4; let hits = 0, cool = 0, far = 0, slowT = 0, first = false, rub = 0, wet = false; m.goal(van.p, { follow: van }); m.arrow(van); r.obj('Ramm den <b>Transporter</b>'); g.audio.score('chase', { fade: 1, vol: .7 }); r.talk(.2, ['b01', zoe]); const near = r.until(() => flat(k.p, van.p) < 48).then(() => r.talk(['b02', me], ['b03', zoe]), () => { });
        const bump = n => { cool = r.t + .8; rub = 0; hits += n; first = true; g.hud.bar('Transporter', 1 - hits / N); D.panic = 0; if (hits <= 2) r.talk(.3, ['b04', dr]); else if (hits < N) r.talk(.2, ['b05', zoe]); }, ours = (a, b) => a === van && b === me.inCar || b === van && a === me.inCar; r.onCrash = (a, b, h) => { if (ours(a, b) && h >= 1.5 && r.t >= cool && hits < N) bump(h > 6.5 ? 2 : 1); }; g.hud.bar('Transporter', 1);
        // nose against his doors: pushing counts too
        const shove = dt => { const q = me.inCar === k && van.toLocal(k.toWorld(0, .5, k.h.dim[2] / 2, {}), {}), on = q && Math.abs(q.x) < van.h.dim[0] / 2 + .35 && Math.abs(q.z) < van.h.dim[2] / 2 + .35 && van.speed > 3; rub = on ? rub + dt : Math.max(0, rub - dt); if (rub > 2.4 && hits < N) { bump(1); g.sfx('scrape', van.p, .8); g.fx.sparks(k.toWorld(0, .5, k.h.dim[2] / 2, {}), { x: 0, y: 1.5, z: 0 }, 10, 3); } };
        r.each(dt => { if (v.stopped) return false; D.update(g.sdt); const d = flat(k.p, van.p); van.hp = Math.max(van.hp, 520); D.cruise = first ? clamp(lerp(19, 9, (d - 20) / 70), 9, 19) : clamp(lerp(14, 8, (d - 40) / 90), 8, 14); far = d > 300 ? far + dt : 0; if (far > .1 && far < .15) r.tip('Du verlierst ihn!', 3); if (far > 10) { m.fail('lost', 'Der Kurier ist entkommen'); return false; } if (van.sub > .5) wet = true; shove(dt); slowT = van.speed < 1.2 || van.up.y < .4 ? slowT + dt : 0; });
        await r.until(() => hits >= N || wet || first && slowT > 5 || van.up.y < .3 && slowT > 2); v.stopped = true; g.hud.bar(''); m.arrow(null); m.goal(null); r.onCrash = null; van.ai = { cine: 1 }; van.steer = 0; van.aim = null; van.throttle = 0; van.brake = .5; van.hp = Math.min(van.hp, 300); g.sfx('metal', van.p, 1); g.fx.sparks(van.toWorld(0, 1, -2.7, {}), { x: 0, y: 2, z: 0 }, 22, 4);
        // the back door gives way and out it comes
        const box = v.box = new Parcel(r), L = van.h.dim[2] / 2, c = [[0, .7, -L - .5], [1.55, .7, -1.9], [-1.55, .7, -1.9], [1.55, .7, .6], [-1.55, .7, .6], [0, .7, L + .6]].map(q => van.toWorld(...q, {})).find(q => { const n = g.phys.near(q.x, q.y, q.z, SOL); return !n || !n.inside && n.d > .3; }) || van.toWorld(0, van.h.dim[1] + .4, 0, {}); box.fall(c, yawOf(van), { x: van.v.x * .6, y: 2.2, z: van.v.z * .6 }, 3); g.fx.debris(c, 8, 0xb98d5a, 3, .06); r.talk(.5, ['b06', zoe]); g.audio.score('tension', { fade: 1, vol: .6 });
        await r.until(() => van.speed < .8, 7); van.brake = 0; van.hand = 1; van.hazard = true; van.engine = false; if (!dr.dead && dr.inCar) { dr.leave(); r.in(1.1, () => { if (!dr.dead && !dr.gone) { dr.civil = true; g.folk.adopt(dr, 'flee', me); } }); }
      } },
    { async setup(r) { const { g, v } = r; r.town({ cars: .6, folk: .8, law: 0, hour: 9.1, rain: 0, now: 1 }); const a = lane(4, 0, 0, 34, 1), b = lane(4, 0, 0, 52, 1); await truckHere(r, a); need(r, v.truck, LOST); v.van = await r.spawn('van', b, b.ry, { color: 0xc6ccd1 }); v.van.hp = 280; v.van.hazard = true; v.van.engine = false; v.van.hand = 1; v.box = new Parcel(r); const q = v.van.toWorld(-2.0, .3, -3.4, {}); v.box.fall({ x: q.x, y: ground(q.x, q.z) + .02, z: q.z }, b.ry, undefined); g.audio.score('tension', { fade: 1, vol: .6 }); },
      async run(r) {
        const { g, me, zoe, m, v } = r, { box, truck: k } = v; await r.until(() => box.still, 5); let wait = false; const lost = () => box.p.y < .9 || flat(box.p, k.p) > 220, save = () => { if (!box.it || !box.still && box.p.y > -1.5 || !lost()) return; const q = flat(v.van.p, k.p) < 160 && dry(g, v.van.p) || dry(g, k.p); if (!q) return; box.gone(); box.fall(q, yawOf(k), undefined); r.tip('Das Paket ist an Land gespült worden.', 5); }; r.each(() => { if (wait) save(); return !v.up; }); save();
        for (; ;) {
          wait = true;
          r.obj('Hol das <b>Paket</b>'); m.goal(box.p, { follow: box, col: INK.amber }); m.arrow({ get p() { return { x: box.p.x, y: box.p.y - 1.5, z: box.p.z }; } , h: null, get pos() { const q = box.p; return { x: q.x, y: q.y - 1.7, z: q.z }; } }); await r.ask('Paket aufheben', () => !me.inCar && box.it && box.slow && flat(me.pos, box.p) < 1.5 && Math.abs(me.pos.y - box.p.y) < 1.2); m.arrow(null); wait = false; await box.grab();
          r.obj('Leg es auf die <b>Ladefläche</b>'); let done = false; const back = () => k.toWorld(0, 0, -k.h.dim[2] / 2 - .75, {}); m.goal(k.p, { follow: k, col: INK.amber }); m.arrow(k); r.ask('Paket aufladen', () => !me.inCar && flat(me.pos, back()) < 1.25 && k.speed < .4 && k.up.y > .8 && !box.busy).then(() => done = true, () => { }); await r.until(() => done || me.state === 'rag' || me.state === 'swim' || me.held !== box.h); m.arrow(null); if (done) { v.up = 1; await box.load(k); break; }
          // dropped it
          r.asks.length = 0; const q = me.bone('chest', new THREE.Vector3()); box.h?.drop(true); box.h = null; box.fall({ x: q.x, y: q.y + .1, z: q.z }, me.yaw, { x: me.vel.x * .5, y: 1, z: me.vel.z * .5 }, 2); await r.until(() => box.still && me.state === 'foot', 8);
        }
        m.goal(null); g.stats.box = 1; r.talk(.1, ['b07', me], ['b08', zoe]);
      } },
    { async setup(r) { const { v } = r; r.town({ cars: .6, folk: .8, law: 0, hour: 9.1, rain: 0, now: 1 }); await truckHere(r, lane(4, 0, 0, 34, 1)); need(r, v.truck, LOST); v.box = new Parcel(r); v.box.on(v.truck); },
      async run(r) {
        const { g, me, zoe, m, v } = r, k = v.truck; r.town({ law: 2 }); g.police.set(2); g.audio.score('chase', { fade: .6, vol: .85 }); let b = 0; r.tip('Raus aus ihrer Sicht, dann geben sie auf.', 7); r.wait(9).then(() => { if (g.police.stars) r.talk(['b09', zoe]); }, () => { }); let now = 0; await r.until(() => { const s = me.inCar === k ? 1 : 2; if (s !== now) { now = s; r.obj(s === 1 ? 'Häng die <b>Polizei</b> ab' : 'Zurück in den <b>Pickup</b>'); m.goal(s === 1 ? null : k.p, { follow: k, col: INK.amber }); } return !g.police.stars && me.inCar === k && zoe.inCar === k; }); m.goal(null); r.town({ law: 0 }); g.audio.score('sneak', { fade: 2, vol: .45 }); await r.talk(.6, ['b10', zoe], ['b11', zoe]);
      } },
    { async setup(r) { const { v } = r; r.town({ cars: .7, folk: .9, law: 0, hour: 9.4, rain: 0, now: 1 }); await truckHere(r, lane(7, 0, 0, 30, 1)); need(r, v.truck, LOST); v.box = new Parcel(r); v.box.on(v.truck); r.talk(1, ['b11', r.zoe]); },
      async run(r) { const { g, v, M } = r, H = g.w.city.hall; await drive(r, world(H.at(2.4, 0, 46)), { text: 'Bring das Paket zum <b>Pier 9</b>', car: v.truck, r: 4.5 }); v.free = v.truck; M.car = v.truck; await r.scene(harbour, { stay: true, pre: () => v.box.gone() }); } },
  ],
};

// ================================================================ 3: Pier 9, the second
const ARMS = r => { const C = r.g.control; if (!('pistol' in C.guns) || C.guns.pistol < 40) C.give('pistol', 60); };
/** big crates to hide behind, only for this night */
export function cover(r) { const { g } = r, H = g.w.city.hall; for (const [x, z, a, s, h] of [[-1.6, 27.5, .2, 1.25, 1.15], [-.2, 27.9, -.1, 1.05, 1.05], [6.4, 30.5, .1, 1.25, 1.2], [-5.2, 33.6, .5, 1.2, 1.1], [1.6, 37.2, -.25, 1.25, 1.1], [-3.4, 41.5, .15, 1.1, 1.05], [7.2, 39.6, -.3, 1.2, 1.15], [2.2, 21.6, .3, 1.2, 1.1]]) { const p = H.at(x, 0, z), m = new THREE.Mesh(crateGeo(s, h), g.w.mats.kit); m.position.set(p.x, p.y, p.z); m.rotation.y = a; m.castShadow = m.receiveShadow = true; g.scene.add(m); const b = g.phys.block(p.x, p.y + h / 2, p.z, s / 2 + .012, h / 2, s / 2 + .012, a); r.v.cover = r.v.cover || []; r.v.cover.push(() => { m.removeFromParent(); m.geometry.dispose(); b(); }); } r.undo.push(() => uncover(r)); }
const uncover = r => { for (const f of r.v.cover?.splice(0) || []) f(); };
async function guards(r) { const { g, v } = r, H = g.w.city.hall, at = (x, z) => free(g, world(H.at(x, 0, z))); v.one = []; for (const [x, z, k] of [[-2.75, 15.95], [6.75, 15.75], [-6.7, 16.1], [2.6, 20.1, 'smg']]) { const p = at(x, z); v.one.push(await goon(r, p, { kind: k || 'pistol', spot: { x: p.x, z: p.z }, yaw: H.ry })); } v.two = []; for (const [x, z, k] of [[1.2, 9.5], [3.4, 8.6, 'smg'], [2.2, 6.6], [-1.8, 7.4, 'shotgun']]) v.two.push(await goon(r, at(x, z), { kind: k || 'pistol', yaw: H.ry, hp: 95 })); }
const NIGHT = { cars: .4, folk: .3, law: 0, hour: 22.3, rain: 1, now: 1 };
const m3 = {
  voice: 'm3', async done(m) { const { g } = m, z = m.M.zoe; await m.won('Pier 9, die Zweite', 25000, 4, { stay: true, t: 1.6 }); g.after(3.4, () => { if (m.M.zoe === z) g.audio.say('c19', z)?.catch?.(() => { }); }); g.after(14, () => { if (m.M.zoe === z && !m.cur) m.bye(); }); }, steps: [
    { async setup(r) { r.town(NIGHT); const p = lane(7, 2, 0, 20), k = await r.spawn('sedan', p, p.ry, { color: 0x20303f, dirt: .1 }); k.lights = true; r.M.car = k; r.aboard(k); r.g.control.yaw = p.ry; r.g.w.burn(true); r.g.audio.score('sneak', { fade: 1.5, vol: .5 }); },
      async run(r) { const { g, M, me, zoe } = r, k = M.car, H = g.w.city.hall; need(r, k, 'Der Wagen ist hin'); g.hud.cap('Pier 9, die Zweite', 'Ein Jahr Regen in einer Nacht', 5); r.talk(3, ['c01', zoe], ['c02', me]); await drive(r, world(H.at(2.4, 0, 52)), { text: 'Fahr zum <b>Pier 9</b>', car: k, r: 5 }); await r.dark(.45); const s = H.at(2.4, 0, 50); k.reset(s.x, s.y + .1, s.z, H.ry + Math.PI); k.throttle = 0; k.hand = 1; cover(r); await guards(r); await r.scene(arm, { soft: true }); } },
    { async setup(r) { const { g, M } = r, H = g.w.city.hall, s = H.at(2.4, 0, 50); r.town(NIGHT); g.w.burn(true); M.car = await r.spawn('sedan', world(s), H.ry + Math.PI, { color: 0x20303f }); M.car.lights = true; r.aboard(M.car); M.car.hand = 1; cover(r); await guards(r); ARMS(r); },
      async run(r) {
        const { g, me, zoe, M, m, v } = r, k = M.car, H = g.w.city.hall, C = g.control, alive = L => L.filter(p => !p.dead && !p.gone).length; if (!('pistol' in C.guns) || r.v.given !== 1) { r.v.given = 1; C.give('pistol', 60); } C.equip('pistol'); g.audio.score('tension', { fade: .8, vol: .8 }); r.each(() => { if (!k.dead) k.hp = Math.max(k.hp, 430); }); const hide = k.toWorld(2.0, 0, -1.7, {}); zoe.brain.hide = { x: hide.x, z: hide.z, yaw: H.ry + Math.PI };
        for (const [x, z] of [[-5.4, 35.2], [2.0, 38.6]]) { const p = H.at(x, 0, z); const it = g.pickups.add('med', { x: p.x, y: p.y, z: p.z }); if (it) r.undo.push(() => g.pickups.L.includes(it) && g.pickups.drop(it)); } let inC = null; r.each(() => { const c = !!me.inCar; if (c !== inC && alive([...v.one, ...v.two])) { inC = c; r.obj(c ? 'Steig aus und schalte <b>Kanes Leute</b> aus' : 'Schalte <b>Kanes Leute</b> aus'); } }); r.tip('{aim} zielen, {fire} schießen, {reload} nachladen. Hinter Kisten bist du sicher.', 9); for (const q of v.one) wake(q); r.talk(.6, ['c05', v.one[0]]);
        await r.until(() => alive(v.one) <= 1, 240); for (const q of v.two) { wake(q); q.brain.alert = true; q.brain.memo = { x: me.pos.x, y: me.pos.y, z: me.pos.z }; } r.talk(['c06', zoe, { flat: 1 }], 2.2, ['c07', v.two.find(q => !q.dead)], 4, ['c08', null, { flat: 1 }]); await r.until(() => alive(v.one) + alive(v.two) === 0, 400); r.obj(''); await r.wait(1.3);
      } },
    { async setup(r) { const { g } = r; r.town(NIGHT); g.w.burn(true); g.stats.flight = 1; const H = g.w.city.hall, s = world(H.at(1, 0, 34)); g.player.place(s.x, s.y, s.z, H.ry + Math.PI); ARMS(r); },
      async run(r) {
        const { g, me, zoe, M, m } = r, P = g.w.city.pierAt, H = g.w.city.hall; zoe.brain.hide = null; await r.scene(flight, { pre: () => { uncover(r); for (const q of r.men.splice(0)) g.removePerson(q); } }); const { gt, kane, mine: k } = M; M.car = k; for (const o of [gt, k]) { o.keep = true; r.cars.push(o); } r.men.push(kane); kane.god = true; kane.friend = true; r.stayIn = 'Kane haut ab, bleib dran!'; need(r, k, 'Der Wagen ist hin'); g.audio.score('chase', { fade: .3, vol: .95 });
        const at = (x, z) => unwarp(x, z), pierLine = []; for (let z = P.z + 4; z < P.z + 200; z += 14) pierLine.push(at(P.x, z)); const [u0, v0] = at(gt.p.x, gt.p.z), line = track([[u0, v0], [566, 172, 10], [560, 120, 26], [500, 93, 22], [413.4, 93, 13], [413.4, -156.5, 13], [-23.6, -156.5, 13], [-23.6, 60, 20], [-20.1, 108, 10], ...pierLine], 6), D = new Driver(g, gt, line, { law: 0, cruise: 26, grip: 7.5, dec: 7, foot: 1, pushy: true }); let far = 0, end = false; g.traffic.k = .35;
        r.obj('Bleib an <b>Kane</b> dran'); m.goal(gt.p, { follow: gt }); m.arrow(gt); r.wait(9).then(() => r.talk(['c12', zoe]), () => { }); r.each(dt => { if (end) return false; gt.hp = Math.max(gt.hp, 520); const d = flat(k.p, gt.p); D.cruise = d < 28 ? 34 : d < 70 ? lerp(34, 24, (d - 28) / 42) : d < 150 ? lerp(24, 11, (d - 70) / 80) : lerp(11, 4.5, clamp((d - 150) / 80)); if (D.path.len - D.s < 40) D.cruise = Math.min(D.cruise, 12); if (D.path.len - D.s < 7) { gt.throttle = 0; gt.hand = 1; gt.ai = { cine: 1 }; } else D.update(g.sdt); if (gt.up.y < .3 && gt.speed < 1.5) { const q = line.at(D.s, {}); gt.reset(q.x, ground(q.x, q.z, 9) + .3, q.z, Math.atan2(q.dx, q.dz)); } far = d > 250 ? far + dt : 0; if (far > .1 && far < .14) r.tip('Er hängt dich ab!', 3); if (far > 10) { m.fail('lost', 'Kane ist entkommen'); return false; } });
        await r.until(() => k.p.z > P.z + 40 && Math.abs(k.p.x - P.x) < P.w / 2 && k.p.y > P.y - 1.2 && gt.p.z > P.z + 60); end = true; r.stayIn = null; r.v.free = k; M.car = k; await r.scene(finale, { stay: true, pre: () => { if (!kane.gone) g.removePerson(kane); if (!gt.dead) g.removeCar(gt); } });
      } },
  ],
};
export const STORY = { intro, m1, m2, m3 };
