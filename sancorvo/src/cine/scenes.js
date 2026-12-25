// The story in pictures. Every scene stages the real people, cars and physics of the game; nothing here is a film clip.
import * as THREE from '../../vendor/three.js';
import { ground, warp } from '../world/layout.js';
import { clamp, lerp, damp, wrap, rnd, noise1, smooth, ease } from '../core/m.js';
import { HANDS, mixHand } from '../char/rig.js';
import { MOOD, gripQuat } from '../char/anim.js';
import { grip } from '../char/person.js';
import { Held, phoneMesh, phoneCall, phoneLook, bagMesh, bagCarry, boxCarry } from '../char/held.js';
import { wave } from '../render/wave.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c0 = V(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
const xyz = p => [p.x, p.y, p.z];
/** a point in a car's own frame that rides along */
export const on = (k, x, y, z) => () => k.toWorld(x, y, z, {});
/** keep a car on a line at a wanted speed, wheels doing the work */
export function rail(c, k, x0, z0, yaw, v) {
  const R = { v, on: true, k }; k.ai = { cine: 1 }; k.hand = 0; const sx = Math.cos(yaw), sz = -Math.sin(yaw); c.each((dt, s) => {
    if (!R.on || k.dead) return false; const g = c.g, h = Math.atan2(k.fwd.x, k.fwd.z), e = (k.p.x - x0) * sx + (k.p.z - z0) * sz, vv = typeof R.v === 'function' ? R.v() : R.v; k.aim = clamp(wrap(yaw - h) * 1.5 - e * .10, -.35, .35); const d = vv - k.vf; k.throttle = clamp(d * .4 + .25); k.brake = d < -3 ? clamp(-d * .15) : 0; if (k.w.filter(w => w.on).length > 2 && s > 0) { const f = clamp(d * 3, -12, 14) * k.s.m * s; k.b.applyImpulse({ x: k.fwd.x * f, y: 0, z: k.fwd.z * f }, true); }
  }); return R;
}
export function hold(k) { k.ai = null; k.aim = null; k.steer = 0; k.throttle = 0; k.brake = 0; k.hand = 1; }
/** where the warehouse goes on burning: on the floor and on the crates, never in mid-air */
export const FIRES = [[-6.4, .02, 8.4], [2.4, .02, 3.2], [-2.6, .02, -2.4], [4.6, .02, -7.2], [7.6, .02, 5.4], [-7.4, .02, 1.2]];
export const blaze = (g, H, t = 900) => { for (const p of FIRES) g.fx.burn(H.at(...p), 1.7, t, { spread: 1.5, smoke: .7 }); };
/** a clean stage: nobody drives or strolls through the picture */
export function stage(g, x, z, r = 90) { g.traffic?.clear(x, z, r); g.folk?.clear(x, z, r); }
/** fingers drumming one after another on whatever the hand rests on */
export function drum(c, p, s, rest, speed = 1) { let t = 0; const O = ['in', 'mi', 'ri', 'pi'], P = mixHand(rest, rest, 0); return c.each(dt => { t += dt * speed; const k = (t % 1.05) / .13; for (const [i, f] of O.entries()) { const j = 3 - i, u = clamp(1 - Math.abs(k - j - 1)), up = Math.sin(u * Math.PI / 2) ** 2; for (let n = 0; n < 4; n++) P[f][n] = rest[f][n]; P[f][1] = rest[f][1] - up * .42; P[f][2] = rest[f][2] - up * .10; } p.anim.pose(s, P, 1); }); }
// ------------------------------------------------------------------------------------------ 1: Pier 9, twenty past six
export const pier = {
  async run(c, M) {
    const g = c.g, me = g.player, H = g.w.city.hall, P = g.w.city.pier9, F = g.fx, L = (x, y, z) => H.at(x, y, z), W = (x, y, z) => xyz(H.at(x, y, z)); g.hour = 18.28; g.holdTime = true; g.rain = g.rainT = 0; stage(g, P.x, P.z, 260); g.w.tags.hall.visible = true; g.w.tags.burnt.visible = false; c.score('tension', { fade: 2, vol: .7 });
    const k = M.car, zoe = M.zoe; me.god = zoe.god = true; hold(k); { const s = L(5.4, 0, 24.2); k.reset(s.x, s.y + .12, s.z, H.ry); } k.lights = false; k.engOn = true; zoe.star = true; me.star = true; const z0 = L(2.0, 0, -4); zoe.place(z0.x, z0.y, z0.z, H.ry); const bag = bagCarry(zoe, 'R');
    c.grade({ bloom: 1.15, contrast: 1.06, sat: 1.05, vig: .34 }); me.face.set(MOOD.calm);
    // the sea, the town, the hall
    c.fade(0, 1.6); c.shot({ from: [P.x + 118, 1.35, P.z + 176], to: [P.x + 47, 4.2, P.z + 96], look: [P.x - 60, 13, P.z - 30], lookTo: [P.x - 8, 5, P.z + 64], fov: 46, fovTo: 38, dur: 9.6, ease: 'inout', dof: .1, drift: .25 }); await c.wait(1.4); g.hud?.cap('Pier 9', 'San Corvo, 18:17 Uhr', 4.5); await c.wait(1.1); await c.say('i01', me, { flat: 1, gap: .7 }); await c.say('i02', me, { flat: 1, gap: .4 }); await c.wait(.4);
    // waiting: fingers on the rim, eyes on the mirror
    const wh = k.h.wheel, rest = grip(me.human.model.def, 'L', 'wheel'), fing = drum(c, me, 'L', rest, 1); c.look(me, on(k, -.1, 1.25, 3)); const cab = c.lamp(on(k, wh[0] - .30, 1.20, .62), 0xffc890, 1.5, .62); c.shot({ from: on(k, wh[0] + .235, wh[1] + .185, wh[2] + .285), to: on(k, wh[0] + .20, wh[1] + .165, wh[2] + .27), look: on(k, wh[0] + .135, wh[1] + .075, wh[2] + .02), fov: 40, dur: 4.2, dof: .85, ease: 'lin', drift: .008 }); await c.wait(3.1);
    c.shot({ from: on(k, -.12, 1.10, .74), to: on(k, -.05, 1.09, .70), look: c.bone(me, 'head', 0, .05, .02), fov: 33, dur: 8, dof: .75, drift: .012 }); c.look(me, on(k, 0, 1.22, .9)); await c.wait(.7); await c.say('i03', null, { phone: 1, gap: .25 }); c.look(me, on(k, -.2, .95, .8)); await c.say('i04', me, { gap: .2 }); c.stop(fing); c.look(me, on(k, .02, 1.28, .74)); await c.say('i05', null, { phone: 1, gap: 0 });
    // it goes up
    const boom = (x, y, z, r, d = 0) => c.in(d, () => { g.explode(L(x, y, z), r); }); c.sfx('boom_far', L(0, 2, 0), .9, 1, 60); zoe.gait = 'walk_f'; zoe.exact = true; const run = c.walk(zoe, ...(p => [p.x, p.z])(L(4.0, 0, 21.0)), 5.4, { run: 1, max: 20 }); c.mood(zoe, 'scream'); c.shot({ from: W(2.5, .70, 29.5), to: W(2.7, .85, 27.6), look: W(2.1, 2.2, 9), lookTo: c.bone(zoe, 'chest', 0, .25, 0), fov: 27, fovTo: 21, dur: 5.4, dof: .3, ca: .9, shake: k => .16, ease: 'io', soft: 9 }); c.mood(me, 'shock');
    boom(-4, 1.6, -9, 6); boom(3.5, 1.4, -5, 6, .28); await c.until(() => (zoe.pos.z - H.z) * -1 > 6.5, 4); c.slow(.16); c.grade({ expo: .92 }); boom(-3, 2, 1, 8, .05); boom(2.4, 2.6, 4, 11, .75); c.in(.8, () => { g.w.tags.hall.visible = false; g.w.tags.burnt.visible = true; blaze(g, H); F.debris(L(2, 5, 13), 34, 0x4a3028, 11, .16); F.debris(L(2, 3, 14), 26, 0xb89868, 9, .12); F.sparks(L(2.2, 3, 14), { x: 0, y: 5, z: -9 }, 60, 6, .10); c.flash(.55, .5); });
    await c.wait(3.7); c.slow(.34);
    // the same blast from the driver's seat: the rear window goes
    c.shot({ from: on(k, .0, 1.17, .24), to: on(k, .02, 1.16, .10), look: on(k, -.35, 1.0, -5), fov: 38, dur: 3.4, dof: .35, ca: 1, shake: .32, ease: 'lin' }); c.look(me, () => zoe.head); c.in(.42, () => { c.slow(.10); k.breakGlass(2); for (let i = 0; i < 3; i++) F.glass(k.toWorld((i - 1) * .35, 1.2, -1.25, {}), k.dirLocal ? { x: k.fwd.x * -1.4, y: .2, z: k.fwd.z * -1.4 } : { x: 0, y: 0, z: 0 }, 22, 0xa9bcc0); k.b.applyImpulse({ x: k.fwd.x * 900, y: 1500, z: k.fwd.z * 900 }, true); g.shake(.8); }); await c.wait(2.6); c.slow(1);
    // in
    zoe.want.speed = 5.4; const seat = new Promise(f => { zoe.exact = true; zoe.goal = null; zoe.enter(k, -1, f); }); c.shot({ from: W(1.7, 1.25, 29.4), to: W(1.9, 1.15, 28.6), look: c.bone(zoe, 'chest', 0, .1, 0), fov: 42, dur: 4, dof: .3, shake: .14, soft: 7, drift: .05 }); c.look(zoe, () => k.p); const yell = c.say('i06', zoe, { gap: 0 }); await c.until(() => zoe.inCar && !zoe.ent || zoe.state === 'foot', 5); if (!zoe.inCar) { zoe.sit(k, -1); } bag.drop(); const kept = M.bag = bagMesh(); kept.position.set(-.37, k.h.seats[1][1] + .30, k.h.seats[1][2] + .16); kept.rotation.y = .2; k.look.group.add(kept); c.look(zoe, () => me.head); c.look(me, () => zoe.head);
    c.shot({ from: on(k, .02, 1.13, .80), to: on(k, .02, 1.12, .72), look: on(k, 0, 1.08, 0), fov: 55, dur: 9, dof: .25, shake: .07, drift: .01 }); await yell; await c.say('i07', me, { gap: .15 }); await c.say('i08', zoe, { gap: .15 });
    // hand, shifter, tyre
    me.freeHands = 'R'; const sh = k.h.shifter; c.each(() => { if (me.freeHands !== 'R') return false; const p = k.toWorld(sh[0], sh[1], sh[2], {}); me.anim.reach('R', a.set(p.x, p.y, p.z), gripQuat(b.copy(k.up).multiplyScalar(-1).addScaledVector(k.left, -.35).normalize(), c0.copy(k.fwd).addScaledVector(k.left, .30).normalize(), q), { off: [.004, .038, -.004], pose: grip(me.human.model.def, 'R', 'knob'), speed: 11 }); }); c.look(me, on(k, 0, 1.1, 8)); c.shot({ from: on(k, -.26, .90, .66), to: on(k, -.22, .86, .64), look: on(k, sh[0] + .02, sh[1] + .02, sh[2] - .03), fov: 34, dur: 2, dof: .8, drift: .01 }); c.mood(me, 'focus'); await c.wait(.75); c.sfx('metal', k.p, .35, 1.7); await c.wait(.25);
    c.shot({ from: on(k, 1.75, .30, -2.9), to: on(k, 1.60, .26, -3.1), look: on(k, .8, .35, -1.3), fov: 38, dur: 2.4, dof: .5, shake: .22 }); k.hand = 0; const r = rail(c, k, k.p.x, k.p.z, H.ry, 5); c.score('chase', { fade: .3, vol: .85, out: .3 }); for (let i = 0; i < 16; i++) c.in(.1 + i * .05, () => { for (const x of [-.8, .8]) F.smoke(k.toWorld(x, .12, -1.5, {}), { x: -k.fwd.x * 3 + (rnd() - .5), y: .7, z: -k.fwd.z * 3 + (rnd() - .5) }, .7, 0xd4d2ce, 1.5, .42); }); c.sfx('skid', k.p, .8); r.v = 11; await c.wait(1.0); me.freeHands = null; c.shot({ from: W(9.6, 1.0, 52), look: () => k.p, fov: 40, dur: 2.4, shake: .12, soft: 14 }); r.v = 21; await c.wait(1.5); r.on = false; M.v = k.speed;
  },
  finish(c, skipped, M) {
    const g = c.g, k = M.car, H = g.w.city.hall, me = g.player, zoe = M.zoe; g.w.tags.hall.visible = false; g.w.tags.burnt.visible = true; me.god = false; me.freeHands = null; hold(k); k.hand = 0; if (zoe.held) zoe.held.drop(); if (!zoe.inCar) zoe.sit(k, -1); if (skipped) { const s = H.at(5.4, 0, 34); k.reset(s.x, s.y + .12, s.z, H.ry); if (!k.gone[2]) k.breakGlass(2); blaze(g, H); } if (!M.bag) { M.bag = bagMesh(); M.bag.position.set(-.37, k.h.seats[1][1] + .30, k.h.seats[1][2] + .16); k.look.group.add(M.bag); } k.b.setLinvel({ x: k.fwd.x * 12, y: 0, z: k.fwd.z * 12 }, true); for (const w of k.w) w.om = 12 / w.r; k.engOn = true; g.audio?.score('chase', { fade: .3, vol: .85 });
  },
};
