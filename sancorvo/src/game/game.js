// The game: owns every system, answers what the physics reports, and runs one frame.
import * as THREE from '../../vendor/three.js';
import { World } from '../world/world.js';
import { Sky } from '../world/sky.js';
import { Pipeline } from '../render/pipeline.js';
import { FX } from '../render/fx.js';
import { Deep } from '../render/deep.js';
import { Blobs } from '../render/blobs.js';
import { U } from '../render/common.js';
import { Phys, G, mask, ALL, surface } from '../phys/phys.js';
import { loadClips } from '../char/anim.js';
import { Person } from '../char/person.js';
import { loadModel } from '../char/human.js';
import '../char/seat.js';
import '../char/ladder.js';
import { settle } from '../char/limbs.js';
import { Car } from '../veh/car.js';
import { loadCar } from '../veh/carmodel.js';
import { Audio_ } from '../audio/audio.js';
import { loadBuffer, vendor } from '../core/assets.js';
import { ground, unwarp, terrain, HARB, warp } from '../world/layout.js';
import { wave } from '../render/wave.js';
import { HIT } from '../world/hit.js';
import { Casters } from '../render/casters.js';
import { clamp, lerp, damp, rnd, noise1, smooth } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), W0 = {};
export const PRESET = { low: { dpr: 1, msaa: 0, shadow: 1024, lod: .7, traffic: 7, crowd: 7, grain: .02 }, mid: { dpr: 2, msaa: 4, shadow: 1536, lod: 1, traffic: 11, crowd: 13, grain: .03 }, high: { dpr: 2, msaa: 4, shadow: 2048, lod: 1.5, traffic: 15, crowd: 20, grain: .035 } };
export class Game {
  constructor(canvas, o = {}) {
    this.canvas = canvas; this.o = o; this.set = PRESET[o.quality] || PRESET.mid; this.quality = o.quality || 'mid'; this.t = 0; this.frame = 0; this.timeScale = 1; this.slow = 1; this.stopT = 0; this.cars = []; this.people = []; this.rockets = []; this.trauma = 0; this.kickC = V(); this.night = 0; this.rain = 0; this.rainT = 0; this.hour = 16.6; this.clock = 1 / 60; this.under = false; this.lodK = this.set.lod; this.camSpeed = 0; this.fov = 58; this.log = []; this.systems = []; this.fountains = []; this.paused = false; this.lensWet = 0; this.stats = { cash: 0 }; this.timers = [];
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.keep, stencil: false }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.setPixelRatio(1); this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0, 1, 2); this.cam = new THREE.PerspectiveCamera(58, 1, .1, 2600); this.cam.position.set(0, 10, 200);
  }
  async load() {
    const { r, scene } = this; await Promise.all(['Bungee', '"Bungee Inline"'].map(f => document.fonts?.load(`40px ${f}`, 'KANE')?.catch(() => { }))); this.sky = new Sky(r, scene, THREE.SunLight); this.sky.set(this.hour); const S = this.sky.sun.shadow; S.mapSize.set(this.set.shadow, this.set.shadow); S.camera.far = 150; S.bias = -.0004; S.normalBias = .04; U.uWaterY.value = 0;
    this.casters = new Casters(this); this.w = new World(scene); this.audio = new Audio_(this); const cars = ['sedan', 'gt', 'suv', 'van', 'piko', 'pickup', 'taxi', 'police'], folk = ['milo', 'zoe', 'kane', 'cop', 'goon', 'f1', 'f2', 'f3', 'f4', 'm1', 'm2', 'm3', 'm4'];
    const [ph] = await Promise.all([loadBuffer(vendor + 'rapier.wasm.z.json').then(x => Phys.create(x)), this.w.load(), loadClips(), this.audio.load().catch(e => console.warn('audio', e)), ...cars.map(loadCar), ...folk.map(loadModel)]); const P = this.phys = ph, C = this.w.city;
    P.ground(C.chunks.filter(x => x.kind === 'ground').map(x => ({ pos: x.k.positions(), idx: x.k.indices() }))); P.solids(C.solids); P.props(C.items); for (const x of C.chunks) x.k = null; this.water = this.w.makeWater(r, this.sky); this.props = this.w.props;
    const p = this.pipe = new Pipeline(r, scene, this.cam); p.samples = this.set.msaa && p.probe() ? this.set.msaa : 0; p.after.push(this.water); this.fx = new FX(this, this.sky); await this.fx.load(); for (const l of this.w.lamps) this.fx.lamp(...l); p.after.push(this.fx, new Deep(this)); this.blobs = new Blobs(this); p.fx.grain = this.set.grain; p.sunFlare = v => this.flare(v); this.sky.bake(true); P.onBreak = (it, to, by) => this.broke(it, to, by); P.onHit = (A, B, J, c0, n) => this.knock(A, B, J, c0, n); this.resize(); return this;
  }
  resize(w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight) { this.cw = w; this.ch = h; const d = Math.min(this.o.dpr || globalThis.devicePixelRatio || 1, this.set.dpr) * (this.pipe?.auto.scale ?? 1); const W = Math.round(w * d), H = Math.round(h * d); this.r.setSize(W, H, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.pipe?.resize(W, H); }
  preset(k) { this.quality = k; this.set = PRESET[k]; this.lodK = this.set.lod; const p = this.pipe; p.samples = this.set.msaa && p.probe() ? this.set.msaa : 0; p.w = 0; p.auto.scale = 1; const S = this.sky.sun.shadow; S.mapSize.set(this.set.shadow, this.set.shadow); S.map?.dispose(); S.map = null; this.resize(); }
  // ---------------------------------------------------------------- creating things
  async person(model, o) { const p = await Person.create(this, model, o); this.people.push(p); return p; }
  async car(name, x, y, z, ry, o) { const k = await Car.create(this, name, x, y ?? ground(x, z) + .05, z, ry, o); this.cars.push(k); return k; }
  removePerson(p) { if (p.gone) return; if (p.inCar) p.leave(true); p.weapon?.dispose?.(); p.dispose(); const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1); }
  removeCar(k) { for (const s in k.seat) { const m = k.seat[s]; if (m && m !== this.player) this.removePerson(m); } k.dispose(); const i = this.cars.indexOf(k); if (i >= 0) this.cars.splice(i, 1); this.audio?.engineOff('c' + k.id); }
  /** call f after t seconds of game time */
  after(t, f) { const o = { t: this.t + t, f }; this.timers.push(o); return o; }
  // ---------------------------------------------------------------- one frame
  update(dt) {
    dt = Math.min(dt, .05); this.rdt = dt; this.frame++; this.input?.poll(dt); if (this.paused) { this.audio?.update(dt, this.cam); return; } if (this.stopT > 0) this.stopT -= dt; this.timeScale = damp(this.timeScale, this.slow, this.slow < this.timeScale ? 14 : 5, dt); const s = dt * this.timeScale * (this.stopT > 0 ? .06 : 1); this.sdt = s; this.t += s; for (let i = this.timers.length; i--;) if (this.timers[i].t <= this.t) this.timers.splice(i, 1)[0].f();
    this.cine?.update(dt, s); this.control?.update(dt, s); for (const k of this.systems) k.update(s, dt); this.missions?.update(s, dt);
    const n = Math.max(1, Math.ceil(s / .0201)); for (let i = 0; i < n; i++) this.phys.step(s / n); this.phys.wet = this.rain;
    for (const k of [...this.cars]) k.update(s, this.cam); this.look(); { const L = [...this.people], R = L.filter(p => p.state === 'rag'); for (const p of R) p.update(s); for (const p of L) if (!R.includes(p)) p.update(s); settle(this.people); } for (let i = this.rockets.length; i--;) if (!this.rockets[i].update(s)) this.rockets.splice(i, 1); this.loose(s);
    if (this.cine?.on) this.cine.camera(dt, s); else this.control?.camera(dt, s); this.finishCamera(dt); this.weather(dt, s); this.water.update(s, this.player ? this.player.pos : this.cam.position); this.fx.update(s, this.cam); this.blobs.update(this.cam); this.w.update(s, this.cam); this.noises(dt); this.audio?.update(dt, this.cam); this.hud?.update(dt);
  }
  /** detail and visibility by distance */
  look() { const k = this.lodK, cp = this.cam.position, f = this.cam.getWorldDirection(a); for (const p of this.people) { const g = p.human.group, h = p.pos, dx = h.x - cp.x, dy = h.y + .9 - cp.y, dz = h.z - cp.z, d = Math.hypot(dx, dy, dz), back = dx * f.x + dy * f.y + dz * f.z < -2.5; p.cd = d; const zoom = 58 / this.cam.fov, e = d / zoom / k; if (p.star || this.cine?.on && p.hero) { p.lod = 0; g.visible = true; p.human.setLod(0); p.human.detail(2); continue; } if (p.human.solid) { const H = p.head, w = p.inCar ? p.inCar.fwd : p.fwd(c), face = (cp.x - H.x) * w.x + (cp.y - H.y) * w.y + (cp.z - H.z) * w.z > -.25 * d; p.human.detail(!face ? 0 : e < 5 ? 2 : e < 16 ? 1 : 0); } p.lod = p === this.player ? 0 : e < 9 ? 0 : e < 24 ? 1 : e < 50 ? 2 : 4; if (back && p !== this.player && d > 6) p.lod = Math.max(p.lod, 3); if (p.human.body) p.human.setLod(e < 9 ? 0 : e < 26 ? 1 : 2); g.visible = p.inCar && p !== this.player ? e < 42 && !back : d < 260; } }
  render(dt = this.rdt) {
    const { r, scene, cam, pipe: p, sky, water } = this, f = p.fx; scene.updateMatrixWorld(); this.under = cam.position.y < wave(cam.position.x, cam.position.z, this.phys.t, W0).y - .02 && this.seaDepth(cam.position.x, cam.position.z) > 0; U.uTime.value = this.phys.t; U.uUnder.value = this.under ? 1 : 0; if (this.under) this.wasUnder = true; else { if (this.wasUnder) { this.lensWet = 1; this.wasUnder = false; } this.lensWet = Math.max(0, this.lensWet - dt * .45); } f.exposure = sky.exposure * (this.expo ?? 1); f.under = damp(f.under, this.under ? 1 : 0, 12, dt); f.wet = this.under ? 0 : Math.max(this.lensWet * .9, this.rain * (this.dry ? 0 : .55)); f.slow = clamp((1 - this.timeScale) * 1.3) * (this.cine?.on ? .55 : 1); const pl = this.player; f.hurt = damp(f.hurt, pl && !this.cine?.on ? clamp(1 - pl.hp / (pl.max * .42)) * (.75 + .25 * Math.sin(this.t * 7)) + (this.t - (pl.lastHit ?? -9) < .25 ? .5 : 0) : 0, 8, dt);
    const beam = this.beam ?? pl?.inCar, on = beam?.lampOn; U.uBeam.value.w = damp(U.uBeam.value.w, on ? .35 + .65 * this.night : 0, 8, dt); if (beam) { const h = beam.toWorld(0, .66, beam.h.dim[2] / 2 - .1, W0); U.uBeam.value.x = h.x; U.uBeam.value.y = h.y; U.uBeam.value.z = h.z; U.uBeamD.value.set(beam.fwd.x, beam.fwd.y - .035, beam.fwd.z).normalize(); }
    water.sunPos = sky.sun.position; water.check(cam); if (this.o.keep !== 'noauto' && !this.o.keep && p.adapt(dt)) this.resize(this.cw, this.ch); p.render(dt);
  }
  finishCamera(dt) {
    const cam = this.cam, T = this.trauma; if (T > .001) { const k = T * T, t = this.t * 1 + performance.now() * .0 + this.frame * .016, n = (s, f0) => noise1(t * f0, s) * k; cam.position.x += n(1, 17) * .16; cam.position.y += n(2, 19) * .16; cam.position.z += n(3, 18) * .16; cam.rotateX(n(4, 15) * .045); cam.rotateY(n(5, 14) * .045); cam.rotateZ(n(6, 13) * .055); } this.trauma = Math.max(0, T - dt * (1.1 + T * .8)); if (Math.abs(cam.fov - this.fov) > .02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); const o = this.lastCam ??= cam.position.clone(); this.camSpeed = damp(this.camSpeed, o.distanceTo(cam.position) / Math.max(dt, .004), 6, dt); if (o.distanceTo(cam.position) > 9) this.pipe.cut(); o.copy(cam.position);
  }
  flare(v) { const S = this.sky.sun.position, cam = this.cam; a.copy(S).normalize(); b.copy(cam.position).addScaledVector(a, 100).project(cam); const front = cam.getWorldDirection(c).dot(a) > 0, vis = front && Math.abs(b.x) < 1.15 && Math.abs(b.y) < 1.15 && !this.under && this.night < .5 && this.sky.storm < .4 && !this.phys.ray(cam.position.x, cam.position.y, cam.position.z, a.x, a.y, a.z, 500, mask(ALL, G.WORLD | G.VEH)); this.fl = damp(this.fl || 0, vis ? 1 : 0, 9, this.rdt); v.set(b.x * .5 + .5, b.y * .5 + .5, this.fl * (1 - this.night), .55); }
  weather(dt, s) {
    if (!this.holdTime) this.hour = (this.hour + s * this.clock) % 24; this.rain = damp(this.rain, this.rainT, .35, dt); const k = this.sky; k.rain = this.rain; k.storm = this.rain * .92; k.flash = Math.max(0, (k.flash || 0) - dt * 5); k.set(this.hour); k.bake(); this.night = U.uNight.value; U.uRain.value = this.rain; const f = this.fx.u; f.uAmb?.value.setRGB(...k.u.sHor.value.toArray()).lerp(this.ac ??= new THREE.Color(), 0); if (f.uAmb) { const z = k.u.sZen.value, h = k.u.sHor.value; f.uAmb.value.setRGB(z.x * .5 + h.x * .5, z.y * .5 + h.y * .5, z.z * .5 + h.z * .5); }
    if (this.rainN === undefined) this.rainN = 260 + rnd() * 300; if (!this.holdTime && (this.rainN -= s) < 0) { this.rainT = this.rainT ? 0 : .5 + rnd() * .5; this.rainN = this.rainT ? 70 + rnd() * 90 : 300 + rnd() * 400; }
  }
  lightning() { this.sky.flash = 1.4; }
  /** street furniture and debris that is on the move */
  loose(dt) {
    const P = this.phys, far = this.player?.pos || this.cam.position; for (let i = P.dyn.length; i--;) { const it = P.dyn[i], B = it.body, t = B.translation(); it.age = (it.age || 0) + dt; if (t.y < 1.2 && B.isValid()) { const w = wave(t.x, t.z, P.t, W0), dep = w.y - t.y; if (dep > -.2 && this.seaDepth(t.x, t.z) > .15) { const k = clamp(dep * 2 + .4), H = HIT[it.type], fl = H[3] < 80 ? 1.9 : .6, v = B.linvel(); B.applyImpulse({ x: -v.x * H[3] * dt * 1.5, y: H[3] * (9.81 * fl * k - v.y * 3) * dt, z: -v.z * H[3] * dt * 1.5 }, true); if (!it.wet) { it.wet = 1; this.fx.splash({ x: t.x, y: w.y, z: t.z }, 2, .8); this.sfx('splash_s', t, .5); } } }
      if (B.isSleeping() && it.still) continue; it.still = B.isSleeping(); const r = B.rotation(); q.set(r.x, r.y, r.z, r.w); a.set(0, it.hy, 0).applyQuaternion(q); it.m.compose(b.set(t.x - a.x, t.y - a.y, t.z - a.z), q, one.clone().setScalar(it.s ?? 1)); it.x = t.x; it.z = t.z; this.props.dirty = true; if (it.age > 25 && Math.hypot(t.x - far.x, t.z - far.z) > 130 || t.y < -28 || P.dyn.length > 90 && i < 8) P.drop(it); }
    for (let i = this.fountains.length; i--;) { const f = this.fountains[i]; f.t -= dt; if (f.t <= 0) { this.fountains.splice(i, 1); this.audio?.hold('leak' + f.id, '', 0); continue; } const k = Math.min(1, f.t / 5); f.n = (f.n || 0) + dt * 60; while (f.n > 1) { f.n--; this.fx.jet?.(f, k); } this.audio?.hold('leak' + f.id, 'rain', .5 * k, { p: f, ref: 5, rate: 1.5 }); for (const p of this.people) if (Math.hypot(p.pos.x - f.x, p.pos.z - f.z) < 1.6 && Math.abs(p.pos.y - f.y) < 3) p.wetK = 1; }
  }
  // ---------------------------------------------------------------- the world answers
  seaDepth(x, z) { const [u, v] = unwarp(x, z); return Math.max(0, -terrain(u, v)); }
  seaDist(p) { const [u, v] = unwarp(p.x, p.z); return u < HARB.u0 - 10 ? Math.max(0, 180 - v) : Math.max(0, Math.min(HARB.v1 - v, HARB.u1 - u)); }
  sfx(name, p, vol = 1, rate = 1, ref = 5, delay = 0) { return this.audio?.play(name, { p: p && { x: p.x, y: p.y, z: p.z }, vol, rate, ref, delay }); }
  shake(k, p, radius = 30) { if (p) k *= clamp(1.2 - Math.hypot(p.x - this.cam.position.x, p.y - this.cam.position.y, p.z - this.cam.position.z) / radius); this.trauma = clamp(Math.max(this.trauma, this.trauma * .6 + k)); }
  hitStop(t) { this.stopT = Math.max(this.stopT, t); }
  onStep(p, s, sp) { if (p.cd > 16 && p !== this.player) return; const wet = p.sub > .03; const su = surface(p.pos.x, p.pos.z, p.footing && p.footing !== 'ground' && p.surf ? { mat: p.surf } : null), k = wet ? 'st_water' : 'st_' + (su === 'asphalt' ? 'stone' : su === 'leaf' ? 'grass' : su); this.sfx(k, p.pos, clamp(.14 + sp * .07) * (p === this.player ? 1 : .6), 1, 3); if (wet) this.fx.splash({ x: p.pos.x, y: Math.max(0, p.pos.y), z: p.pos.z }, .6, .35); else if (su === 'sand' && sp > 3 || su === 'grass' && sp > 5) this.fx.dust(p.pos, { x: 0, y: .5, z: 0 }, .22, su); if (this.rain > .4 && !wet && su !== 'sand') this.sfx('st_water', p.pos, .12, 1.3, 3); }
  onLand(p, sp) { this.sfx(sp > 6 ? 'fall' : 'st_stone', p.pos, clamp(sp / 9), 1, 4); if (sp > 4) this.fx.dust(p.pos, { x: 0, y: .4, z: 0 }, .4, 'stone'); if (p === this.player && sp > 5) this.shake(.18 + sp * .02); }
  onJump(p) { this.sfx('cloth', p.pos, .4); }
  onClimb(p) { this.sfx('cloth', p.pos, .5); this.sfx('swing', p.pos, .3, .8); }
  onThump(p, k, at) { this.sfx('fall', at, .35 + k * .8, 1, 5); if (k > .35 && at.y < ground(at.x, at.z) + .3) this.fx.dust(at, { x: 0, y: .5, z: 0 }, .35 + k * .3, 'stone'); }
  onPain(p, dmg, kind) { if (this.t - (p.cryT || -9) < 1.4) return; p.cryT = this.t; if (kind === 'drown') return; this.bark(p, 'hurt', 1); }
  onHurt(p, dmg, kind, by) { if (p === this.player) { this.hud?.hurt(by); if (dmg > 5) this.shake(clamp(.1 + dmg * .012, 0, .5)); } for (const s of this.systems) s.onHurt?.(p, dmg, kind, by); this.missions?.onHurt?.(p, dmg, kind, by); }
  onDeath(p, kind, by) { for (const s of this.systems) s.onDeath?.(p, kind, by); this.missions?.onDeath?.(p, kind, by); if (p === this.player) this.control?.died(kind); }
  onRunOver(p, k, into) { this.sfx('runover', p.pos, clamp(.4 + into * .05), 1, 7); this.fx.impact({ x: p.pos.x, y: p.pos.y + .8, z: p.pos.z }, { x: 0, y: 1, z: 0 }, 'flesh', p); if (k.driver === this.player) { this.shake(.25); this.hitStop(into > 9 ? .05 : 0); } const l = k.toLocal(p.pos, {}); if (into > 5) k.look.hit(a.set(clamp(l.x, -.8, .8), k.h.belt * .8, Math.sign(l.z) * k.h.dim[2] * .48), b.set(0, -.02, -Math.sign(l.z) * clamp(into * .006, 0, .12)), .5); }
  onSplash(p, v, who) { const q0 = { x: p.x, y: 0, z: p.z }; this.fx.splash(q0, clamp(v * .7, 1, 6), .6 + v * .08); this.sfx(v > 5 ? 'splash_b' : 'splash_s', q0, clamp(.4 + v * .06), 1, 6); this.water.touch(p.x, p.z, 1, -clamp(v * .05, .1, .5), .8); }
  onCarSplash(k, v) { const p = { x: k.p.x, y: 0, z: k.p.z }; if (v > 10) this.fx.plunge(p, k.v, clamp(.55 + v * .022, .6, 1.15)); else this.fx.splash(p, clamp(v * .9, 3, 12), 2.4 + v * .16); this.sfx('splash_b', p, 1, .9, 12); this.water.touch(p.x, p.z, 2.6, -clamp(v * .06, .2, .8), 1); if (k.driver === this.player) this.shake(clamp(v * .05, .2, .8)); this.lensWet = Math.max(this.lensWet, this.cam.position.distanceTo(k.p) < 14 ? 1 : 0); }
  onCrash(k, hard, o, p, d) {
    const me = k.driver === this.player && this.player, n = hard > 7 ? 'crash_b' : hard > 2.6 ? 'crash_m' : 'crash_s'; if (hard > .5) this.sfx(n, p, clamp(.25 + hard * .09), hard > 7 ? .95 : 1, 9); if (hard > 1) this.fx.sparks(p, { x: -d.x * 0 + k.v.x * .15, y: 1.6, z: k.v.z * .15 }, Math.min(26, 4 + hard * 2.4) | 0, 3); if (hard > 3) { this.fx.debris?.(p, Math.min(9, hard * .7) | 0, k.look.col[0].getHex(), 2 + hard * .3, .09); this.fx.dust(p, { x: 0, y: 1, z: 0 }, .6 + hard * .06, 'stone'); } if (me || k === this.watch) { this.shake(clamp(hard * .06, 0, .85)); if (hard > 9) { this.hitStop(.05); this.pipe.fx.ca = 1.6; } }
    const other = o.kind === 'veh' ? o.ref : null; for (const s of this.systems) s.onCrash?.(k, other, hard); this.missions?.onCrash?.(k, other, hard);
  }
  onCarHit(k, by, shot) { for (const s of this.systems) s.onCarHit?.(k, by, shot); }
  onShotHit(by, who) { }
  noise(by, p, D) { for (const s of this.systems) s.onNoise?.(p, D && D.melee ? 8 : 45, by); }
  onJack(p, o, car) { this.bark(o, 'car'); for (const s of this.systems) s.onJack?.(p, o, car); }
  onEngine(car, on) { if (on) this.sfx('ignition', car.p, .7); }
  onEntered(p, car) { for (const s of this.systems) s.onEntered?.(p, car); this.missions?.onEntered?.(p, car); if (p === this.player) this.hud?.carName(car); }
  onLeft(p, car) { for (const s of this.systems) s.onLeft?.(p, car); this.missions?.onLeft?.(p, car); }
  onEject(p, car) { this.sfx('glass', p.pos, 1); this.shake(.5); }
  /** a parked thing lost its footing */
  broke(it, to, by) { const p = { x: it.x, y: it.y + .4, z: it.z }, m = HIT[it.type][3]; this.sfx(/tree|palm|pine|crate|bench|pallet|lounger/.test(it.type) ? 'crash_m' : m > 40 ? 'metal' : 'crash_s', p, clamp(.3 + to * .03), 1, 7); this.fx.debris?.(p, 5, /tree|palm|bush/.test(it.type) ? 0x4c6a2a : 0x8a8a88, 3, .07); if (it.type === 'hydrant') this.leak(it); if (it.type === 'lamp' || it.type === 'signal' || it.type === 'globe') this.fx.sparks({ x: it.x, y: it.y + 3, z: it.z }, { x: 0, y: 1, z: 0 }, 14, 3); if (by?.driver === this.player) this.shake(clamp(m * .0016, .05, .35)); }
  leak(it) { if (it.leak) return; it.leak = true; this.fountains.push({ id: this.fountains.length + this.frame, x: it.x, y: it.y, z: it.z, t: 45 }); this.sfx('splash_b', it, .6); }
  blow(it, by) { if (it.gone) return; const p = { x: it.x, y: (it.body ? it.body.translation().y : it.y + .4), z: it.z }; this.phys.drop(it); this.props.dirty = true; this.explode(p, 5, by); }
  knock(A, B, J, p) { const d = A.dyn ? A : B.dyn ? B : null; if (!d || this.t - (d.ref.knT || -1) < .16 || J < d.ref.mass * .9) return; d.ref.knT = this.t; const k = clamp(J / (d.ref.mass * 6 + 60)); this.sfx(d.mat === 'wood' ? 'hit_stone' : d.mat === 'plastic' ? 'cloth' : d.ref.mass > 50 ? 'metal' : 'hit_metal', p, .15 + k * .5, d.ref.mass > 60 ? .7 : 1.1, 5); }
  // ---------------------------------------------------------------- violence
  explode(p, R = 7, by = null, own = null) {
    const P = this.phys, far = Math.hypot(p.x - this.cam.position.x, p.y - this.cam.position.y, p.z - this.cam.position.z), src = by?.pos ? by : by?.driver ?? null; this.fx.explosion(p, R); this.sfx('boom', p, 1.2, lerp(1.15, .85, clamp(R / 12)), 26); if (far > 60) this.sfx('boom_far', p, 1, 1, 60); this.shake(1, p, R * 9); if (far < R * 2.2) this.audio && (this.audio.deaf = clamp(1.3 - far / (R * 2.2))); const X = R * 1.35;
    for (const o of [...this.people]) { if (o.inCar || o.gone || o.god) continue; const m = o.bone('chest', a), dx = m.x - p.x, dy = m.y - p.y + .4, dz = m.z - p.z, d = Math.hypot(dx, dy, dz) || .1; if (d > X) continue; let f = 1 - d / X; if (P.ray(p.x, p.y + .3, p.z, dx / d, dy / d, dz / d, d - .3, mask(ALL, G.WORLD))) f *= .2; const dir = { x: dx / d, y: Math.max(dy / d, .25), z: dz / d }; o.hurt(f * 170, { kind: 'blast', dir, p: { x: m.x, y: m.y, z: m.z }, bone: 'chest', force: 140 + f * 420, by: src }); if (o.state !== 'rag') o.ragdoll({ impulse: { bone: 'chest', v: { x: dir.x * (120 + f * 380), y: dir.y * (120 + f * 380), z: dir.z * (120 + f * 380) }, p: m } }); }
    for (const k of this.cars) { if (k === own) continue; const dx = k.p.x - p.x, dy = k.p.y + .6 - p.y, dz = k.p.z - p.z, d = Math.hypot(dx, dy, dz) || .1; if (d > X + 1.5) continue; const f = clamp(1 - d / (X + 1.5)), J = k.s.m * (3 + 9 * f) * f; k.b.applyImpulseAtPoint({ x: dx / d * J, y: J * .75, z: dz / d * J }, { x: lerp(k.p.x, p.x, .35), y: k.p.y + .2, z: lerp(k.p.z, p.z, .35) }, true); k.hp -= f * 1150; k.killer = src; const L = k.toLocal(p, {}), dl = k.dirLocal({ x: dx / d, y: dy / d, z: dz / d }, {}); k.look.hit(a.set(clamp(L.x, -1, 1), .7, clamp(L.z, -2.2, 2.2)), b.set(dl.x, 0, dl.z).multiplyScalar(.12 + f * .3), 1.2); if (f > .3) for (const g of [1, 2, 3, 4]) if (rnd() < f) k.breakGlass(g); }
    const L = []; P.nearProps(p.x, p.z, X, it => L.push(it)); for (const it of L) { const d = Math.hypot(it.x - p.x, it.z - p.z), f = 1 - d / X; if (f > 0 && it.brk > 0 && it.brk < f * 2600 && Math.abs(it.y - p.y) < 5) { P.loosen(it); if (it.type === 'hydrant') this.leak(it); } } for (const it of [...P.dyn]) { const t = it.body.translation(), dx = t.x - p.x, dy = t.y - p.y + .5, dz = t.z - p.z, d = Math.hypot(dx, dy, dz) || .1; if (d > X) continue; const f = (1 - d / X) * Math.min(it.mass, 120) * 13; it.body.applyImpulse({ x: dx / d * f, y: Math.abs(dy / d) * f + f * .5, z: dz / d * f }, true); it.body.applyTorqueImpulse({ x: (rnd() - .5) * f * .3, y: (rnd() - .5) * f * .3, z: (rnd() - .5) * f * .3 }, true); if (it.type === 'barrel' && d < X * .6 && !it.fuse) { it.fuse = 1; this.after(.12 + rnd() * .26, () => this.blow(it, by)); } }
    const wd = this.seaDepth(p.x, p.z); if (wd > 0 && p.y < 3) { this.fx.splash({ x: p.x, y: 0, z: p.z }, 14, 4); this.water.touch(p.x, p.z, 4, -1, 1); } for (const s of this.systems) { s.onNoise?.(p, 90, src); s.onBlast?.(p, src); } this.missions?.onBlast?.(p, src);
  }
  // ---------------------------------------------------------------- voices from the street
  bark(p, kind, force) {
    if (!this.audio || p.dead && kind !== 'hurt' || this.cine?.on && !p.star || p.cd > 26) return; if (p === this.player) { if (kind === 'hurt') this.audio.say('mi_h' + (1 + (rnd() * 3 | 0)), p, { sub: 0, main: 0 }); return; } if (this.t - (this.barkT || -9) < (force ? .5 : 2.2) || p.voiceL) return; if (p.role === 'cop') { this.barkT = this.t; this.audio.say('cop' + (1 + (rnd() * 6 | 0)), p, { sub: 0, main: 0 }); return; } if (p.hero) { if (p.name === 'Zoe' && kind === 'hurt') this.audio.say('zo_h1', p, { sub: 0, main: 0 }); return; } if (p.role === 'goon') { this.barkT = this.t; this.audio.say('go_' + (1 + (rnd() * 3 | 0)), p, { sub: 0, main: 0 }); return; }
    const K = { pushed: 'push', scared: 'help', car: 'car', road: 'road', chat: 'chat', hurt: 'hurt' }[kind] || kind, L = []; for (let n = 1; n < 5; n++) for (const v of p.voice ? ['b', 'a'] : ['a', 'b']) { const id = `${K}${n}_${p.female ? 'f' : 'm'}_${v}`; if (this.audio.lines[id]) { L.push(id); break; } } if (!L.length) return; this.barkT = this.t; this.audio.say(L[rnd() * L.length | 0], p, { sub: 0, main: 0 });
  }
  /** engines, tyres, sirens, horns: loops that follow their cars */
  noises(dt) {
    const A = this.audio; if (!A?.on) return; const me = this.player?.inCar, cp = this.cam.position; const L = this.cars.filter(k => k !== me && k.engine && !k.wrecked && (k.driver || k.siren) && k.cd < 90).sort((x, y) => x.cd - y.cd); if (me && me.engine && !me.wrecked) A.engine('me', me, .62, 1); else A.engineOff('me'); const slot = this.slot ??= [null, null, null]; for (let i = 0; i < 3; i++) if (slot[i] && !L.slice(0, 3).includes(slot[i])) { A.engineOff('e' + i); slot[i] = null; } for (const k of L.slice(0, 3)) if (!slot.includes(k)) { const i = slot.indexOf(null); if (i >= 0) slot[i] = k; } slot.forEach((k, i) => { if (k) A.engine('e' + i, k, .55); });
    const s = me || this.watch; let sk = 0, gr = 0; if (s) for (const w of s.w) if (w.on) { if (w.surf === 'sand' || w.surf === 'grass') gr = Math.max(gr, clamp(s.speed / 14)); else if (w.slip > .16) sk = Math.max(sk, w.slip); } A.hold('skid', 'skid', s ? clamp(sk * .75) : 0, { p: s?.p, ref: 7, rate: s ? clamp(.8 + s.speed * .012, .8, 1.3) : 1 }); A.hold('gravel', 'gravel', gr * .55, { p: s?.p, ref: 6 }); A.hold('road', 'road', me ? clamp(me.speed / 45) * (me.on ? .5 : 0) : 0, { rate: me ? .75 + me.speed * .012 : 1 }); A.hold('scrape', 'scrape', s ? clamp(s.scrape * .9) * clamp(s.speed / 6) : 0, { p: s?.p, ref: 7 });
    let sn = 0; for (const k of [...this.cars].filter(k => k.siren && !k.wrecked).sort((x, y) => x.cd - y.cd).slice(0, 2)) A.hold('sir' + sn++, k.id % 2 ? 'siren_wail' : 'siren_yelp', .55, { p: k.p, ref: 16, roll: .9, rate: 1 + dop(k, cp) }); for (; sn < 2; sn++) A.hold('sir' + sn, '', 0); let hn = 0; for (const k of this.cars) if (k.horn > 0) { k.horn -= dt; if (hn < 2) A.hold('horn' + hn++, 'horn_' + 'abc'[k.id % 3], .7, { p: k.p, ref: 10 }); } for (; hn < 2; hn++) A.hold('horn' + hn, '', 0);
    let fire = null, fd = 40; for (const k of this.cars) if ((k.wrecked && k.age < k.wreckT + 26 || k.boom) && k.cd < fd) { fd = k.cd; fire = k; } A.hold('fire', 'fire', fire ? .8 : 0, { p: fire?.p, ref: 6 });
  }
}
const dop = (k, c0) => { const dx = c0.x - k.p.x, dz = c0.z - k.p.z, d = Math.hypot(dx, dz) || 1; return clamp((k.v.x * dx + k.v.z * dz) / d / 343, -.12, .12); };
export { surface };
