// The story between its scenes: a run is one attempt, made of steps you can restart from. Also markers, prompts, Zoe at your side, the shop and stunts.
import * as THREE from '../../vendor/three.js';
import { patch } from '../render/common.js';
import { G, mask, ALL } from '../phys/phys.js';
import { ground, warp } from '../world/layout.js';
import { seen } from './traffic.js';
import { around, Ped } from './npc.js';
import { GUNS } from './weapons.js';
import { MOOD } from '../char/anim.js';
import { INK } from '../ui/map.js';
import { clamp, lerp, damp, rnd, wrap } from '../core/m.js';
import { STORY } from './story.js';
const SOL = mask(ALL, G.WORLD | G.PROP | G.VEH), DEAD = Symbol('over'), quiet = p => { p.catch(() => { }); return p; }, W = {};
export const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** a free place to stand near p, not in a wall, a car or somebody else. a0: try this direction first */
export function beside(g, p, r = 2, a0 = 0) { for (const R of [r, r * 1.6, r * .7, r * 2.4]) for (let i = 0; i < 12; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5236, x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R, h = ground(x, z, p.y + 1), n = g.phys.near(x, h + .9, z, SOL); if (Math.abs(h - p.y) > 1.6 || h < .2 || n && (n.inside || n.d < .45) || g.phys.ray(p.x, p.y + 1, p.z, Math.sin(a), 0, Math.cos(a), R, mask(ALL, G.WORLD)) || g.people.some(o => !o.inCar && Math.hypot(o.pos.x - x, o.pos.z - z) < .8 && Math.abs(o.pos.y - h) < 1.5)) continue; return { x, y: h, z }; } return null; }
/** town coordinates to a spot on the ground */
export const spot = (u, v, y = 12) => { const [x, z] = warp(u, v); return { x, y: ground(x, z, y), z }; };

// ---------------------------------------------------------------- one attempt
export class Run {
  constructor(m, name) { this.m = m; this.g = m.g; this.M = m.M; this.name = name; this.dead = false; this.t = 0; this.w = []; this.fs = new Set(); this.undo = []; this.cars = []; this.men = []; this.asks = []; this.v = {}; }
  get me() { return this.g.player; }
  get zoe() { return this.M.zoe; }
  get car() { return this.M.car; }
  step(dt) { this.t += dt; for (let i = this.w.length; i--;) { const w = this.w[i]; if (!w || this.dead) continue; const r = w.f ? w.f() : w.end <= this.t; if (r || w.end <= this.t) { this.w.splice(i, 1); w.ok(r); } } for (const f of [...this.fs]) if (!this.dead && f(dt) === false) this.fs.delete(f); }
  chk() { if (this.dead) throw DEAD; }
  until(f, max = 1e9) { return quiet(new Promise((ok, no) => { if (this.dead) return no(DEAD); this.w.push({ f, end: this.t + max, ok, no }); })); }
  wait(t) { return this.until(null, t); }
  each(f) { this.fs.add(f); return f; }
  in(t, f) { this.wait(t).then(f, () => { }); }
  /** stop everything at once, leave the world as it is */
  halt() { if (this.dead) return; this.dead = true; for (const w of this.w.splice(0)) w.no(DEAD); this.fs.clear(); this.asks.length = 0; const m = this.m; m.goal(null); m.arrow(null); this.g.hud.bar(''); this.g.hud.obj(''); }
  /** and now everything it brought along goes away */
  clean(all) { this.halt(); for (const f of this.undo.splice(0).reverse()) f(); const g = this.g; for (const p of this.men.splice(0)) if (!p.gone) { if (all) g.removePerson(p); else { p.keep = false; p.civil = true; p.hostile = false; } } for (const k of this.cars.splice(0)) if (!k.dead) { if (all && k !== g.player?.inCar) g.removeCar(k); else { k.keep = false; if (!k.driver) k.parked = true; } } }
  // ------------------------------------------------ words
  async say(id, who, o = {}) { this.chk(); const A = this.g.audio, l = A.lines[id]; if (!l) { console.warn('no line', id); return; } if (who?.gone || who?.dead) return; A.say(id, who, o)?.catch?.(() => { }); if (who?.hero && MOOD[l.m]) { who.face.set(MOOD[l.m]); this.in(l.d + 1, () => who.face.set({})); } await this.wait(l.d + (o.gap ?? .3)); }
  /** [id, who, opts] or a pause in seconds, one after another; never waits for anybody */
  talk(...L) { return quiet((async () => { const was = this.tk; let done; this.tk = new Promise(f => done = f); try { await was; for (const q of L) { if (typeof q === 'number') await this.wait(q); else await this.say(...q); } } finally { done(); } })()); }
  obj(s) { this.chk(); this.g.hud.obj(s); if (s) this.g.audio?.play('ui', { bus: 'ui', vol: .5 }); }
  tip(s, t) { this.g.hud.tip(s, t); }
  // ------------------------------------------------ places
  /** am I there? o: r, car (must sit in one), foot, v (not faster than) */
  at(p, o = {}) { const me = this.me, k = me.inCar; if (o.car && (!k || me.ent || o.car !== true && k !== o.car) || o.foot && k || me.dead) return false; const q = k ? k.p : me.pos; return flat(q, p) < (o.r ?? (k ? 4.2 : 1.7)) && Math.abs(q.y - p.y) < 4 && (!k || k.speed < (o.v ?? 12)); }
  /** light it up, lead the way, wait until he is there */
  async go(p, o = {}) { this.chk(); this.m.goal(p, o); await this.until(() => this.at(p, o) && (!o.zoe || this.zoe.inCar === this.me.inCar && !this.zoe.ent)); this.m.goal(null); }
  /** offer something at the enter button; resolves when he takes it. test() says when it is on offer */
  ask(label, test) { return quiet(new Promise((ok, no) => { if (this.dead) return no(DEAD); const a = { label, test, ok: () => { const i = this.asks.indexOf(a); if (i >= 0) this.asks.splice(i, 1); ok(true); } }; this.asks.push(a); this.w.push({ f: () => false, end: 1e9, ok, no }); })); }
  // ------------------------------------------------ things
  async spawn(name, p, ry, o = {}) { const g = this.g; g.traffic.clear(p.x, p.z, o.clear ?? 9); const k = await g.car(name, p.x, p.y + .06, p.z, ry, { dirt: .1, ...o }); if (this.dead) { g.removeCar(k); throw DEAD; } k.keep = true; this.cars.push(k); return k; }
  async man(model, p, o = {}) { const g = this.g, q = await g.person(model, { x: p.x, y: p.y, z: p.z, ...o }); if (this.dead) { g.removePerson(q); throw DEAD; } this.men.push(q); return q; }
  /** town settings for the length of the run */
  town(o) { const g = this.g, T = g.traffic, F = g.folk, P = g.police, was = [T.k, F.k, P.max, P.on, g.holdTime, g.rainT, P.mild]; if (!this.townSet) { this.townSet = true; this.undo.push(() => { [T.k, F.k, P.max, P.on, g.holdTime, g.rainT, P.mild] = was; }); } if (o.cars !== undefined) T.k = o.cars; if (o.folk !== undefined) F.k = o.folk; if (o.mild !== undefined) P.mild = o.mild; if (o.law !== undefined) { P.on = o.law > 0; P.max = o.law || 5; } if (o.hour !== undefined) { g.hour = o.hour; g.holdTime = true; } if (o.rain !== undefined) { g.rainT = o.rain; if (o.now) g.rain = o.rain; } }
  /** both in their seats */
  aboard(k) { const { me, zoe } = this; for (const [p, s] of [[me, 1], [zoe, -1]]) { if (!p) continue; p.held?.drop(); if (p.inCar && (p.inCar !== k || p.seatS !== s)) p.leave(true); if (p.state === 'rag') p.stopRag(.01); if (!p.inCar) { p.state = 'foot'; p.busy = false; p.going = null; p.sit(k, s); } if (p.ent) { p.ent = null; p.busy = false; } if (s === 1) k.driver = p; } for (let i = 1; i < 5; i++) k.doorT[i] = 0; k.engOn = k.engine = true; k.hand = 0; this.g.control.wasCar = null; }
  /** one of the scenes. cut: straight from the game; stay: remain in the dark afterwards */
  async scene(sc, o = {}) {
    this.chk(); const m = this.m, g = this.g, fx = g.pipe.fx, H = g.hud; m.goal(null); m.arrow(null); H.bar(''); H.obj(''); H.tip(''); if (!o.cut) { await this.dark(o.t ?? .45); if (o.soft) H.fade(0, .5); else { fx.fade = 1; H.fade(0, .001); } o.pre?.(); } g.slow = 1; const P = g.police, on = P.on; P.calm(true); P.on = false; for (const p of [this.me, this.zoe]) if (p?.state === 'rag') { p.stopRag(.01); p.state = 'foot'; } this.me.held?.drop(); g.control.steer = 0; await g.cine.play(sc, this.M); if (o.stay) H.fade(1, .001); for (const p of [this.me, this.zoe]) if (p) p.star = false; P.on = on; this.me.god = false; if (this.zoe) this.zoe.god = true; this.chk();
  }
  dark(t = .5) { return new Promise(f => this.g.hud.fade(1, t, f)).then(() => this.chk()); }
  light(t = .8) { this.g.hud.fade(0, t); }
  fail(why) { this.m.fail('lost', why); throw DEAD; }
}

// ---------------------------------------------------------------- somebody who sticks with you
export class Buddy {
  constructor(g, p) { this.g = g; this.p = p; p.brain = this; p.keep = p.friend = p.god = true; p.civil = false; this.t = 0; this.off = false; this.hide = null; this.out = 0; this.far = 0; this.T = 0; }
  update(dt) {
    const { g, p } = this, me = g.player, w = p.want; if (this.off || g.cine?.on || p.dead || p.gone || !me || me.dead) return; this.t += dt; if (p.state === 'rag' || p.state === 'act' || p.ent) return; if (g.control.shot) { w.speed = 0; return; }
    const car = me.inCar || (me.state === 'enter' ? me.going?.car : null), mine = p.inCar; if (mine) { if (mine !== car) { if ((this.out += dt) > .3 && mine.speed < 4) { p.leave(); this.out = 0; } } else this.out = 0; return; }
    if (p.state === 'enter') { const k = p.going?.car; if (k && (k !== car || k.speed > 3) || p.going?.door === 1) p.cancelEnter(); return; }
    if (this.hide) { const S = this.hide, d = flat(S, p.pos); p.exact = true; if (d > .5) { if (this.low) { p.anim.stop('cower', .25); this.low = false; } const a = around(p, Math.atan2(S.x - p.pos.x, S.z - p.pos.z), 1.2); w.x = Math.sin(a); w.z = Math.cos(a); w.speed = d > 3 ? 5.4 : 2; w.yaw = null; } else { w.speed = 0; w.yaw = S.yaw ?? null; if (!this.low) { this.low = true; p.anim.play('cower', { loop: true, fade: .3, out: .3 }); } } return; } if (this.low) { p.anim.stop('cower', .3); this.low = false; }
    const goal = car && !car.wrecked ? car.p : me.pos, d = flat(goal, p.pos); this.far = d > 42 ? this.far + dt : 0;
    if (car && !car.wrecked) {
      const o = car.seat[-1]; if (o && o !== p) { if (!o.dead && o.ai !== 0 && !o.ent) { o.hurry = 1.5; if (!o.leave()) o.leave(true); const f = () => { if (o.dead || o.gone) return; if (o.inCar) { g.after(.2, f); return; } g.folk?.adopt(o, 'flee', me); }; g.after(.2, f); } return; } if (car.half && d < car.half[2] + 3.2 && car.speed < 1.4 && p.state === 'foot' && g.t > this.T) { this.T = g.t + .8; const ok = p.enter(car, -1); if (!ok || p.going.door === 1) { p.cancelEnter(); this.stuck = (this.stuck || 0) + 1; if (this.stuck === 3) g.hud?.tip('Fahr ein Stück vor, Zoe kommt nicht an die Tür.', 4); } if (p.state === 'enter') { this.stuck = 0; return; } }
      if (this.far > 1.5 && !seen(g, p.pos.x, p.pos.y, p.pos.z) || this.far > 9) { if (p.state === 'foot' || p.state === 'swim') { p.state = 'foot'; p.sit(car, -1); this.far = 0; } return; }
    } else if (this.far > 1 && !seen(g, p.pos.x, p.pos.y, p.pos.z) || this.far > 14) { const q = this.behind(6); if (q) { p.place(q.x, q.y, q.z, me.yaw); this.far = 0; } }
    const Y = g.control.yaw, s = Math.sin(Y), c = Math.cos(Y), tx = car ? goal.x : me.pos.x + c * 1.35 - s * .1, tz = car ? goal.z : me.pos.z - s * 1.35 - c * .1, D = Math.hypot(tx - p.pos.x, tz - p.pos.z), q0 = g.cam.position, u = clamp(((p.pos.x - q0.x) * (me.pos.x - q0.x) + (p.pos.z - q0.z) * (me.pos.z - q0.z)) / Math.max((me.pos.x - q0.x) ** 2 + (me.pos.z - q0.z) ** 2, .01), 0, 1), inWay = !car && u < .97 && Math.hypot(q0.x + (me.pos.x - q0.x) * u - p.pos.x, q0.z + (me.pos.z - q0.z) * u - p.pos.z) < .62, run = D > (this.go ? .5 : inWay ? .5 : 2.1); this.go = run; p.exact = p.cd < 30; p.anim.look = !car && d < 7 ? me.head : null; if (!run) { w.speed = 0; const y = Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z); w.yaw = Math.abs(wrap(y - p.yaw)) > 1.1 ? y : null; return; } const a = around(p, Math.atan2(tx - p.pos.x, tz - p.pos.z), 1.3), ms = Math.hypot(me.vel.x, me.vel.z); w.x = Math.sin(a); w.z = Math.cos(a); w.yaw = null; w.speed = D > 9 ? 5.8 : D > 4 ? Math.max(3.3, ms + .8) : Math.max(1.5, ms);
  }
  /** a free spot behind the camera */
  behind(r) { const { g } = this, me = g.player, y = g.control.yaw; for (let i = 0; i < 10; i++) { const a = y + Math.PI + (i % 2 ? 1 : -1) * i * .22, x = me.pos.x + Math.sin(a) * r, z = me.pos.z + Math.cos(a) * r, h = ground(x, z, me.pos.y + 1), n = g.phys.near(x, h + .9, z, SOL); if (Math.abs(h - me.pos.y) > 1.2 || h < .2 || n && (n.inside || n.d < .4) || g.phys.ray(me.pos.x, me.pos.y + 1, me.pos.z, Math.sin(a), 0, Math.cos(a), r, SOL, me.inCar?.b, me.col)) continue; return { x, y: h, z }; } return null; }
}

// ---------------------------------------------------------------- light on the ground
class Mark {
  constructor(g) {
    this.g = g; const wall = new THREE.CylinderGeometry(1, 1, 1, 56, 5, true).translate(0, .5, 0), P = wall.attributes.position, c = new Float32Array(P.count * 4); for (let i = 0; i < P.count; i++) { const y = P.getY(i); c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 1; c[i * 4 + 3] = (1 - y) ** 1.7 * .62; } wall.setAttribute('color', new THREE.BufferAttribute(c, 4)); const mk = (o, k) => patch(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o }), { key: k }), col = new THREE.Color(INK.amber).multiplyScalar(1.5), hot = new THREE.Color(INK.coral).multiplyScalar(1.6);
    this.wall = new THREE.Mesh(wall, mk({ color: col, vertexColors: true }, 'mark')); this.ring = new THREE.Mesh(new THREE.RingGeometry(.955, 1, 64).rotateX(-Math.PI / 2), mk({ color: col, opacity: .9 }, 'ring')); this.tip = new THREE.Mesh(new THREE.ConeGeometry(.26, .42, 4).rotateX(Math.PI), mk({ color: hot, opacity: .95 }, 'ring')); for (const m of [this.wall, this.ring, this.tip]) { m.renderOrder = 4; m.visible = false; m.frustumCulled = false; g.scene.add(m); } this.k = 0;
  }
  update(dt) {
    const g = this.g, m = g.missions, p = m.goalP, on = p && !p.follow && !g.cine?.on; this.k = damp(this.k, on ? 1 : 0, on ? 5 : 14, dt); const v = this.k > .02; this.wall.visible = this.ring.visible = v; if (p && !p.follow) { this.x = p.x; this.y = p.y; this.z = p.z; this.r = p.r; } if (v) { const q = 1 + .03 * Math.sin(g.t * 2.6), h = (1.1 + .25 * Math.sin(g.t * 1.9)) * this.k * (this.r > 2.5 ? 1.5 : 1); this.wall.position.set(this.x, this.y + .03, this.z); this.wall.scale.set(this.r * q, h, this.r * q); this.ring.position.set(this.x, this.y + .045, this.z); this.ring.scale.set(this.r * q, 1, this.r * q); }
    const a = m.arrowOn, t = this.tip; t.visible = !!a && !g.cine?.on && !a.dead && !a.gone; if (t.visible) { const q = a.p || a.pos, h = a.h ? a.h.dim[1] + .9 : 2.35; t.position.set(q.x, q.y + h + .12 * Math.sin(g.t * 5), q.z); t.rotation.y = g.t * 1.6; }
  }
}

// ---------------------------------------------------------------- the whole story
const SHOP = [['pistol', 'Pistole', 400, 60, 60], ['smg', 'MPi', 1200, 120, 140], ['shotgun', 'Schrotflinte', 2500, 24, 110], ['rocket', 'Raketenwerfer', 8000, 4, 900], ['med', 'Verband', 60]];
export class Missions {
  constructor(g) { this.g = g; g.missions = this; this.M = { me: null, zoe: null, car: null, bag: null }; this.goalP = null; this.prompt = null; this.cur = null; this.r = null; this.again = null; this.arrowOn = null; this.mark = new Mark(g); this.busy = 0; this.air = 0; this.roam = false; this.offers = []; }
  // ------------------------------------------------ called by the menu
  async begin(a) { this.stop(true); const S = this.g.stats; this.g.player.friend = true; this.M.me = this.g.player; if (a === 'new' || a === 'cont' && !S.m) { this.start('intro'); return; } if (a === 'cont' && S.m === 1) { this.start('m1'); return; } await this.free(a === 'free' ? 'beach' : a === 'net' ? 'net' : 'garage'); this.g.hud.fade(0, .9); }
  stop(all) { const g = this.g; this.no = (this.no || 0) + 1; this.again = null; if (this.r) { this.r.clean(true); this.r = null; } this.cur = null; this.roam = false; this.offers.length = 0; this.goal(null); this.arrow(null); this.prompt = null; g.slow = 1; const z = this.M.zoe; if (z) { g.removePerson(z); this.M.zoe = null; } this.M.car = null; this.M.bag = null; g.hud.blip('story', null); g.hud.blip('shop', null); g.hud.blip('repair', null); if (all) this.g.police.reset(); }
  /** back to the last step, from the pause menu */
  redo() { const c = this.cur; if (!c) return; this.r?.halt(); this.g.control.lock = true; this.g.hud.fade(1, .5, () => { this.heal(); this.start(c.name, c.i); }); }
  /** give it up for now */
  abort() { if (!this.cur) return; const { g } = this; this.r?.halt(); this.g.control.lock = true; g.hud.fade(1, .5, async () => { this.heal(); this.r?.clean(true); this.r = null; this.cur = null; await this.free(g.stats.m > 1 ? 'garage' : 'here'); g.hud.fade(0, .8); }); }
  heal() { const p = this.g.player; this.g.police.reset(); p.hp = p.max; p.breath = 1; p.dead = false; this.g.slow = 1; this.g.timeScale = 1; }
  // ------------------------------------------------ running it
  async start(name, from = 0) {
    const g = this.g, no = this.no = (this.no || 0) + 1, D = STORY[name], C = g.control; this.r?.clean(true); this.roam = false; this.offers.length = 0; for (const b of ['story', 'shop', 'repair']) g.hud.blip(b, null); this.again = null; const r = this.r = new Run(this, name), cur = this.cur = { name, i: from }; C.lock = true; if (g.ward) { await g.ward.story(); if (no !== this.no) return; } let fresh = true; if (!this.M.zoe || this.M.zoe.gone) this.M.zoe = await this.mate(); if (no !== this.no) return; if (D.voice) await g.audio.voicePack(D.voice); if (no !== this.no) return; g.audio.score(null, { fade: .4 });
    try { for (let i = from; i < D.steps.length; i++) { cur.i = i; const s = D.steps[i]; if (fresh) { if (this.M.zoe.brain) { this.M.zoe.brain.hide = null; this.M.zoe.brain.off = false; } if (s.setup) await s.setup(r); r.chk(); C.lock = false; C.piv.copy(g.player.pos); C.wasCar = null; if (!s.dark) g.hud.fade(0, .9); } fresh = false; await s.run(r); r.chk(); } } catch (e) { if (e !== DEAD) { console.error('mission', name, e); if (this.r === r) this.fail('lost', 'Etwas ist schiefgegangen'); } return; }
    if (no !== this.no) return; r.clean(); this.r = null; this.cur = null; await D.done?.(this);
  }
  async mate() { const g = this.g, me = g.player, z = await g.person('zoe', { hero: true, x: me.pos.x + 1.2, y: me.pos.y, z: me.pos.z, name: 'Zoe' }); new Buddy(g, z); return z; }
  /** she has her own things to do */
  bye() { const z = this.M.zoe, g = this.g; if (!z) return; this.M.zoe = null; const go = () => { if (z.gone) return; if (z.inCar) { z.leave(); g.after(1.2, go); return; } if (z.state !== 'foot') { g.after(1, go); return; } z.brain = null; z.keep = false; z.civil = true; const b = new Ped(g, z, null, 0); b.set('walk', 99); b.pace = 1.4; }; go(); }
  /** won: back into the open town, money, fanfare, save */
  async won(title, cash, m, o = {}) { const g = this.g, S = g.stats; S.m = Math.max(S.m, m); await this.free('here'); if (!o.stay) this.bye(); g.hud.fade(0, o.t ?? .9); g.hud.big('ERLEDIGT!', INK.amber, title, 4.4); g.audio.sting('win'); g.after(1.2, () => g.hud.cash(cash)); g.save?.(); }
  /** lost, for whatever reason; the police and the hospital have their own way of telling you */
  fail(kind, why = '') {
    const g = this.g, c = this.cur; if (!c || this.again || !this.r || g.cine?.on) return; this.r.halt(); this.again = c; if (kind === 'dead' || kind === 'busted') return; const no = this.no; g.hud.big('GESCHEITERT', INK.coral, why, 3.4); g.audio.sting('fail'); g.audio.score(null); g.slow = .45; g.control.lock = true; const k = g.player.inCar; if (k) { k.throttle = 0; k.brake = .3; } g.after(1.4, () => { if (no !== this.no) return; g.hud.fade(1, .8, () => { if (no !== this.no || this.again !== c) return; this.heal(); this.start(c.name, c.i); }); });
  }
  /** called in the dark, after hospital or police station */
  async respawned() { const c = this.again; if (!c) { if (this.roam) this.offers.length && this.show(); return; } this.again = null; const g = this.g; g.player.hp = g.player.max; const n = this.no; this.start(c.name, c.i); await new Promise(f => { const T = performance.now(), q = () => this.no > n + 1 || !this.g.control.lock || performance.now() - T > 9000 ? f() : setTimeout(q, 30); q(); }); }
  // ------------------------------------------------ where to
  goal(p, o = {}) { const H = this.g.hud; if (!H) return; if (!p) { this.goalP = null; H.blip('goal', null); if (!this.g.control?.way) H.way(null); return; } const f = o.follow; this.goalP = { x: p.x, y: p.y, z: p.z, r: o.r ?? (o.car ? 3.6 : 1.2), follow: f }; H.blip('goal', f ? { ref: f, c: o.col ?? INK.coral, r: 6, edge: true } : { x: p.x, z: p.z, c: INK.amber, t: o.t, r: 6.5, edge: true }); if (this.g.control) this.g.control.way = null; if (o.way !== 0) H.way(this.goalP, o.col); }
  arrow(o) { this.arrowOn = o; }
  // ------------------------------------------------ the enter button
  use() { const a = this.act; if (a) { a.ok(); this.act = null; this.prompt = null; return true; } if (this.g.player.held?.s === 'B') { this.g.hud.tip('Erst das Paket ablegen.', 3); return true; } return false; }
  /** he wants out: anything better to offer, or not allowed? */
  holdCar(k) { if (this.act) return this.use(); if (this.r?.stayIn) { this.g.hud.tip(this.r.stayIn, 3); return true; } return false; }
  // ------------------------------------------------ every frame
  update(s, dt) {
    const g = this.g, me = g.player; if (!me) return; if (this.r && !this.r.dead) this.r.step(dt); if (this.goalP?.follow) { const q = this.goalP.follow.p || this.goalP.follow.pos; if (q && (this.wayT = (this.wayT || 0) - dt) < 0) { this.wayT = 1; this.goalP.x = q.x; this.goalP.z = q.z; g.hud.way(this.goalP, INK.coral); } } this.mark.update(dt);
    let a = null; if (!g.cine?.on && !me.dead && (me.state === 'foot' && !me.busy || me.state === 'seat' && !me.ent)) for (const q of [...this.r?.asks || [], ...this.offers]) if (q.test()) { a = q; break; } this.act = a; this.prompt = a ? typeof a.label === 'function' ? a.label() : a.label : null; const k = me.inCar; if (k && k.driver === me && !g.cine?.on) { if (k.air > .05 && k.speed > 9) { this.air = Math.max(this.air, k.air); this.airH = Math.max(this.airH || 0, k.p.y - ground(k.p.x, k.p.z, k.p.y)); } else if (!k.air) { if (this.air > 1.05 && k.up.y > .55 && k.sub < .1 && !this.r) g.hud.cash(Math.round(this.air * 12) * 10, `Sprung, ${this.air.toFixed(1).replace('.', ',')} s`); this.air = 0; this.airH = 0; } } else this.air = 0;
  }
  // ------------------------------------------------ between missions
  async free(where) {
    const g = this.g, C = g.control, S = g.stats, Ga = g.w.city.garage; this.roam = true; C.lock = true; const no = this.no, me = g.ward ? await g.ward.mine() : g.player; if (no !== this.no) return; if (where !== 'here') { if (me.inCar) me.leave(true); const mate = where === 'net' && await g.net?.meet(); let p; if (mate) { p = beside(g, mate, 2.4, rnd() * 6) || mate; me.place(p.x, p.y, p.z, Math.atan2(mate.x - p.x, mate.z - p.z)); } else if (where === 'beach' || where === 'net') { where = 'beach'; p = spot(30, 109); me.place(p.x, p.y, p.z, Math.PI * .75); } else { const q = Ga.at(3.4, 0, 9.4); me.place(q.x, ground(q.x, q.z), q.z, Ga.ry); } const c = where === 'beach' ? spot(36, 103.9) : Ga.at(8.5, 0, 11.6); if (!mate) g.traffic.clear(c.x, c.z, 7); if (where === 'beach') { const k = await g.car('gt', c.x, c.y + .06, c.z, Math.atan2(spot(37, 104).x - c.x, spot(37, 104).z - c.z), { color: 0xc2401a, dirt: .05 }); k.hand = 1; k.parked = true; } } if (no !== this.no) return;
    for (const k of ['m1', 'm2', 'm3'].slice(Math.max(0, S.m - 1), S.m)) g.audio.voicePack(k); C.yaw = me.yaw; C.pitch = .12; C.piv.copy(me.pos); C.wasCar = null; C.lock = false; g.police.on = true; g.police.max = 5; g.holdTime = false; g.traffic.k = g.folk.k = 1; g.net?.enter(); this.show(); g.hud.obj(''); if (S.m < 4 && S.m > 1 && !g.net) g.hud.tip('Zoe wartet in der Garage. Sie steht auf dem Radar.', 8);
  }
  /** what the town has to offer */
  show() {
    const g = this.g, H = g.hud, S = g.stats, Ga = g.w.city.garage, me = g.player; this.offers.length = 0; const near = (p, r) => { const k = me.inCar; return flat(k ? k.p : me.pos, p) < r + (k ? 2.4 : 0) && (!k || k.speed < 3) && !g.police.stars; };
    const next = { 1: ['m1', 'Trockene Schuhe'], 2: ['m2', 'Kanes Kurier'], 3: ['m3', 'Pier 9, die Zweite'] }[S.m]; if (next && !g.net) { const q = Ga.at(1.6, 0, 8.6), p = { x: q.x, y: ground(q.x, q.z), z: q.z }; H.blip('story', { x: p.x, z: p.z, c: INK.amber, t: 'Z', edge: true }); this.goalP = { ...p, r: 1.2 }; this.offers.push({ label: `Auftrag: ${next[1]}`, test: () => near(p, 2.0), ok: () => { this.offers.length = 0; g.control.lock = true; H.fade(1, .6, () => this.start(next[0])); } }); }
    { const q = Ga.at(-3.7, 0, 9.4), p = { x: q.x, z: q.z }; H.blip('repair', { x: p.x, z: p.z, c: INK.teal, t: 'G' }); this.offers.push({ label: 'Reparieren für $200', test: () => me.inCar && near(p, 3) && (me.inCar.hp < 960 || me.inCar.gone?.some?.(x => x)), ok: () => { if (S.cash < 200) { H.tip('Dafür reicht dein Geld nicht.', 3); return; } const k = me.inCar; g.control.lock = true; H.fade(1, .25, () => { k.repair(); H.cash(-200); g.sfx('metal', k.p, .7); g.after(.3, () => { H.fade(0, .5); g.control.lock = false; }); }); } }); }
    { const p = spot(38, 85.4); H.blip('shop', { x: p.x, z: p.z, c: INK.teal, t: 'W' }); this.offers.push({ label: 'Pfandhaus', test: () => !me.inCar && near(p, 2.4), ok: () => { g.input.unlock(); g.app?.pause('shop'); } }); }
  }
  // ------------------------------------------------ the pawn shop
  get goods() { const C = this.g.control, S = this.g.stats; return SHOP.map(([k, n, price, ammo, ap]) => { if (k === 'med') return { k, n, t: 'Macht wieder heil', price, ok: S.cash >= price && this.g.player.hp < this.g.player.max }; const own = k in C.guns; return { k, n: own ? `${n}, Munition` : n, t: own ? `${ammo} Schuss` : `mit ${ammo} Schuss`, price: own ? ap : price, ok: S.cash >= (own ? ap : price) }; }); }
  buy(k) { const g = this.g, q = this.goods.find(o => o.k === k), D = SHOP.find(o => o[0] === k); if (!q?.ok) return false; g.hud.cash(-q.price); if (k === 'med') { g.player.hp = g.player.max; } else { const own = k in g.control.guns; g.control.give(k, D[3]); if (!own) g.control.equip(k); } g.save?.(); return true; }
  // ------------------------------------------------ the world tells
  onHurt(p, d, kind, by) { this.r?.onHurt?.(p, d, kind, by); }
  onDeath(p, kind, by) { this.r?.onDeath?.(p, kind, by); }
  onCrash(k, o, hard) { this.r?.onCrash?.(k, o, hard); }
  onEntered(p, k) { this.r?.onEntered?.(p, k); }
  onLeft(p, k) { this.r?.onLeft?.(p, k); }
}
export { GUNS };
