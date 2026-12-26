// The dashcam: hangs behind the windscreen of a car, sees with its own lens, shakes on its own bracket, and films it all with sound.
import * as THREE from '../../vendor/three.js';
import { Pipeline } from '../render/pipeline.js';
import { U } from '../render/common.js';
import { wave } from '../render/wave.js';
import { Mount } from './mount.js';
import { Lens, cover } from './lens.js';
import { Clips, Film } from './clips.js';
import { unwarp } from '../world/layout.js';
import { clamp, damp, lerp, rnd } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), W0 = {}, TILT = -.045, FPS = 30, LONG = 180, two = n => String(n).padStart(2, '0');
/** where it is stuck: under the top edge of the windscreen, a little right of the middle, a hand behind the glass. From the real glass, so it never sits in it */
export function spot(m) {
  if (m.cam) return m.cam; const G = m.geo.glass[0], P = G.attributes.position, F = G.attributes.info, I = G.index, X = -.07, L = []; for (let i = 0; i < I.count; i += 3) { const k = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (F.getX(k[0]) === 1 || F.getW(k[0]) !== 1) continue; for (let j = 0; j < 3; j++) { const A = k[j], B = k[(j + 1) % 3], x0 = P.getX(A) - X, x1 = P.getX(B) - X; if (x0 * x1 > 0 || x0 === x1) continue; const t = x0 / (x0 - x1); L.push([lerp(P.getY(A), P.getY(B), t), lerp(P.getZ(A), P.getZ(B), t)]); } }
  L.sort((x, y) => y[0] - x[0]); const top = L[0], end = L[L.length - 1], at = d => { let i = 1; while (i < L.length - 1 && Math.hypot(L[i][0] - top[0], L[i][1] - top[1]) < d) i++; return L[i]; }, p = at(.13), u = at(.05), w = at(.24), ty = w[0] - u[0], tz = w[1] - u[1], l = Math.hypot(ty, tz) || 1; return m.cam = { x: X, y: p[0] - Math.abs(tz) / l * .055, z: p[1] - Math.abs(ty) / l * .055, top, end };
}
export class DashCam {
  constructor(g, app) {
    this.g = g; g.dash = this; this.clips = new Clips(); this.mount = new Mount(); this.lens = new Lens(g.r); this.mean = V(); this.cam = new THREE.PerspectiveCamera(80, 16 / 9, .08, 2600); this.view = false; this.film = null; this.car = null; this.acc = 0; this.t = 0; this.glitch = 0; this.wipe = 0; this.wiping = 0; this.hitT = -9; this.auto = 0; this.n = 0; this.busy = false;
    const el = this.el = document.createElement('div'); el.id = 'dash'; el.innerHTML = '<canvas width="1280" height="720"></canvas><b><i></i><span>00:00</span></b>'; el.dataset.b = 'dashv'; app.append(el); this.cv = el.firstChild; this.c = this.cv.getContext('2d', { alpha: false }); this.lab = el.querySelector('span'); this.osd = document.createElement('div'); this.osd.id = 'osd'; app.append(this.osd); this.ink = document.createElement('canvas'); this.ink.width = 1280; this.ink.height = 40; this.k = this.ink.getContext('2d'); this.end = (p, src, target, dt) => this.finish(p, src, target, dt);
  }
  get on() { return !!this.film; }
  get able() { return Film.able; }
  get eye() { return this.on && !this.main ? this.cam : null; }
  /** the picture on the screen is the picture of the dashcam: no second one needed */
  get main() { return this.view && !this.g.cine?.on && this.g.player?.inCar === this.car && this.g.cam.aspect > 1.5; }
  /** at the bracket of car k: position and direction, before the shaking */
  place(k, cam) { const s = spot(k.look.model), d = k.look.bendAt(a.set(s.x, s.y, s.z), b), o = k.toWorld(s.x + d.x, s.y + d.y, s.z + d.z, W0); cam.position.set(o.x, o.y, o.z); cam.quaternion.set(k.q.x, k.q.y, k.q.z, k.q.w).multiply(q.setFromEuler(e.set(-TILT, Math.PI, 0))); }
  aim(k, cam) { this.place(k, cam); this.mount.rows(this.lens.rows, this.mean); cam.quaternion.multiply(q.setFromEuler(e.set(this.mean.x, this.mean.y, this.mean.z))); const w = k.b.angvel(), l = k.dirLocal(w, {}); for (let i = 0; i < 13; i++) { const t = -.026 * (1 - i / 12) + .013; this.lens.rows[i].x -= l.x * t; this.lens.rows[i].y += l.y * t; this.lens.rows[i].z -= l.z * t; } }   // a turning car leans the posts over: later rows look further round
  finish(p, src, target, dt) { const u = this.lens.p.u, k = this.car, g = this.g; u.rain.value = this.g.dryCam ? 0 : this.wet; u.wipe.value = this.wipe % 1; u.wiping.value = this.wiping; u.glitch.value = this.glitch; if (k && k.crackN && this.crackV) u.crack.value.copy(this.crackV); else u.crack.value.w = 0; u.clean.value = k?.gone[1] ? 1 : 0; this.lens.draw(p, src, target, dt, g.sky.exposure * (g.expo ?? 1)); }
  // ---------------------------------------------------------------- every frame
  update(dt, s) {
    const g = this.g, me = g.player, cine = !!g.cine?.on; if (this.film) this.film.hold(cine || g.paused); if (me?.inCar && me.state === 'seat' && !cine && this.car !== me.inCar && !this.film) { this.car = me.inCar; this.mount.reset(); this.lens.fresh = true; this.crackV = null; this.glitch = 0; if (this.auto && g.playing && this.able) this.start(); } if (this.film && me?.inCar && me.state === 'seat' && me.inCar !== this.car && !cine) this.stop('neu'); const k = this.car; if (!k) return; if (k.dead || !g.cars.includes(k)) { if (this.film) this.stop('weg'); this.car = null; return; }
    if (!this.film && !this.view) return; this.mount.step(s, k, spot(k.look.model)); if (this.mount.rattle > .05) { g.audio?.rattle?.(this.mount.rattle); this.mount.rattle = 0; } this.wet = damp(this.wet ?? 0, k.sub > .5 ? 0 : g.dryRoof ? .15 : g.rain || 0, .5, dt); const wipes = (g.rain || 0) > .08 && k.engine && !k.wrecked; if (wipes || this.wiping > .01) { this.wiping = damp(this.wiping, wipes ? 1 : this.wipe % 1 < .04 ? 0 : this.wiping, wipes ? 3 : 30, dt); this.wipe += dt / lerp(1.55, .85, clamp(g.rain || 0)); if (!wipes && this.wipe % 1 < .05) this.wiping = 0; }
    if (k.crackN && !this.crackV) { const c = k.look.u.uCrack.value; for (const v of c) if (v.w > 0 && v.z > spot(k.look.model).z) { this.crackV = new THREE.Vector4(clamp(-v.x * 1.5, -.9, .9), -.35 + rnd() * .5, rnd() * 9, clamp(v.w, .5, 1.1)); break; } }
    const dead = k.wrecked || k.sub > .92; if (dead) { this.glitch = Math.min(1, this.glitch + dt * (k.wrecked ? 1.1 : .32)); if (this.glitch >= 1 && this.film) this.stop(k.wrecked ? 'kaputt' : 'nass'); } else this.glitch = Math.max(0, this.glitch - dt * 2);
    if (this.film && !cine && !g.paused) { this.t += dt; if (this.t > LONG) this.next(); else if (me && Math.hypot(me.pos.x - k.p.x, me.pos.z - k.p.z) > 90) this.stop('weit'); }
  }
  /** something hit the car: the sensor locks the film */
  hit(k, hard) { if (k !== this.car || !this.film || hard < 4.5 || this.g.t - this.hitT < 6) return; this.hitT = this.g.t; this.locked = 1; this.say('dc_hit'); this.g.hud?.tip('Aufprall erkannt. Der Clip ist gesichert.', 3.5); }
  say(id) { const A = this.g.audio; A?.beep?.(id === 'dc_on' ? [2300, 2300] : id === 'dc_off' ? [2300] : [1900, 2500, 1900]); A?.voicePack?.('phone').then(() => { if (A.lines[id]) setTimeout(() => A.say(id, null, { sub: 0, main: 0, vol: .8 }), 260); }, () => { }); }
  /** the film's own frame, drawn before the picture on the screen and hidden by it */
  shoot(dt) {
    const g = this.g, k = this.car, film = this.film; if (!film || !k || g.cine?.on || g.paused) return; this.acc += dt; if (this.acc < 1 / FPS - .004) return; const step = this.acc; this.acc = Math.min(1 / FPS, Math.max(0, this.acc - 1 / FPS)); this.due = true; if (this.main) return;   // taken from the screen afterwards
    const { r, canvas: cv } = g, w = Math.min(1280, cv.width, Math.floor(cv.height * 16 / 9)) & ~1, h = Math.round(w * 9 / 16), p = this.second(), cam = this.cam, M = r.shadowMap, au = M.autoUpdate; p.resize(w, h); this.aim(k, cam); const [tx, ty] = cover(w / h); cam.fov = Math.atan(ty) * 2 / .0174533; cam.aspect = tx / ty; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const gl = k.look.glass, gv = gl.visible, un = g.under, uv = U.uUnder.value; gl.visible = false; g.under = cam.position.y < wave(cam.position.x, cam.position.z, g.phys.t, W0).y - .02 && g.seaDepth(cam.position.x, cam.position.z) > 0; U.uUnder.value = g.under ? 1 : 0; M.autoUpdate = false; g.water.check(cam); r.setViewport(0, 0, w, h);
    p.render(step, null); r.setViewport(0, 0, cv.width, cv.height); M.autoUpdate = au; gl.visible = gv; g.under = un; U.uUnder.value = uv; this.keep(cv, 0, cv.height - h, w, h);
  }
  second() { const g = this.g; let p = this.p2; if (!p) { p = this.p2 = new Pipeline(g.r, g.scene, this.cam); p.after = g.pipe.after; p.end = this.end; Object.assign(p.fx, g.pipe.fx); } if (p.samples !== g.pipe.samples) { p.samples = g.pipe.samples; p.w = 0; } return p; }
  /** behind the loading screen: build what the first film will need */
  warm() { const g = this.g, c = this.car, k = { crackN: 0, gone: [] }; try { const p = this.second(); p.resize(192, 108); this.cam.position.copy(g.cam.position); this.cam.quaternion.copy(g.cam.quaternion); this.cam.updateMatrixWorld(); this.car = k; p.render(1 / 60, null); } catch (e) { console.warn('dashcam', e); } this.car = c; this.lens.fresh = true; }
  /** picture taken from the screen when that already is the dashcam */
  after() { if (!this.due) return; this.due = false; if (!this.main || !this.film) return; const cv = this.g.canvas, w = Math.min(cv.width, cv.height * 16 / 9), h = w * 9 / 16; this.keep(cv, (cv.width - w) / 2, (cv.height - h) / 2, w, h); }
  keep(cv, x, y, w, h) { const c = this.c, W = 1280, H = 720; c.imageSmoothingQuality = 'high'; c.drawImage(cv, x, y, w, h, 0, 0, W, H); this.stamp(); c.drawImage(this.ink, 0, H - 46); this.gforce(c, W - 58, H - 96); this.n++; }
  text() { const g = this.g, k = this.car, d = new Date(), h = g.hour, s = Math.floor(h * 3600) % 86400, [u, v] = k ? unwarp(k.p.x, k.p.z) : [0, 0]; return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}  ${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(Math.floor((g.t * 1) % 60))}  ${String(Math.round((k?.speed || 0) * 3.6)).padStart(3, ' ')} km/h  N37.${String(8120 - Math.round(v)).padStart(4, '0')} W122.${String(4310 - Math.round(u)).padStart(4, '0')}  LUCHS D7`; }
  stamp() { const t = this.text(); if (t === this.last) return; this.last = t; const c = this.k; c.clearRect(0, 0, 1280, 40); c.font = '600 25px "SF Mono",Menlo,Consolas,"DejaVu Sans Mono",monospace'; c.textBaseline = 'middle'; c.lineWidth = 5; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,.85)'; c.strokeText(t, 26, 20, 1228); c.fillStyle = '#f4f4ee'; c.fillText(t, 26, 20, 1228); }
  /** the little cross of the G-sensor */
  gforce(c, x, y) { const G = this.mount.G; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 4; for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(x, y, 26, 0, 7); c.moveTo(x - 32, y); c.lineTo(x + 32, y); c.moveTo(x, y - 32); c.lineTo(x, y + 32); c.stroke(); c.strokeStyle = 'rgba(244,244,238,.8)'; c.lineWidth = 1.5; } const l = Math.hypot(G[0], G[2]), k = Math.min(26, l * 22) / (l || 1); c.fillStyle = l > 1.4 ? '#ff4a3d' : '#ffd24a'; c.beginPath(); c.arc(x + G[0] * k, y + G[2] * k, 6, 0, 7); c.fill(); }
  // ---------------------------------------------------------------- the button
  toggle() { const g = this.g; if (this.busy) return; if (this.film) return void this.stop(); if (!g.player?.inCar) return g.hud?.tip('Die Dashcam hängt im Auto. Steig erst ein.', 4); this.start(); }
  start() {
    const g = this.g; if (this.film || !this.car && !(this.car = g.player?.inCar)) return false; if (this.car.wrecked) return false; if (!Film.able) { g.hud?.tip('Dieser Browser kann keine Videos aufnehmen. Die Dashcam-Ansicht geht trotzdem.', 6); return false; } this.mount.reset(); this.lens.fresh = true; this.acc = 1; this.t = 0; this.locked = 0; this.n = 0; this.where = g.hour; g.audio?.unlock();
    this.c.fillStyle = '#000'; this.c.fillRect(0, 0, 1280, 720); try { this.film = new Film(this.cv, g.audio?.mic?.(), { fps: FPS, rate: matchMedia('(pointer: coarse)').matches ? 4.5e6 : 8e6 }); } catch (x) { console.warn('dashcam', x); this.film = null; g.hud?.tip('Die Aufnahme lässt sich hier nicht starten.', 5); return false; } this.say('dc_on'); this.el.classList.add('on'); return true;
  }
  /** the film is long enough: the next one starts at once */
  async next() { const l = this.locked; await this.stop('voll'); if (this.car && !this.car.wrecked && this.g.player?.inCar === this.car) { this.start(); this.locked = l && 0; } }
  async stop(why = '') {
    const f = this.film; if (!f) return null; this.busy = true; const t = this.t, lock = this.locked, th = document.createElement('canvas'); th.width = 320; th.height = 180; th.getContext('2d').drawImage(this.cv, 0, 0, 320, 180); this.film = null; this.el.classList.remove('on'); if (why !== 'voll') this.say('dc_off'); let c = null; try { const blob = await f.stop(); if (blob && t > .6) c = await this.clips.add('dash', blob, { dur: t, lock, w: 1280, h: 720, thumb: th.toDataURL('image/jpeg', .72), at: this.where }); } catch (x) { console.warn('dashcam', x); } this.busy = false;
    const T = `${Math.floor(t / 60)}:${two(Math.floor(t % 60))}`; if (why !== 'voll') this.g.hud?.tip(c ? `${{ kaputt: 'Die Dashcam ist hin, der Film nicht. ', nass: 'Kamera abgesoffen. ', weit: 'Zu weit weg vom Auto. ' }[why] || ''}Aufnahme gespeichert (${T}). Du findest sie in der Pause unter Aufnahmen.` : 'Die Aufnahme ist leer geblieben.', 6); return c;
  }
  /** small print on the glass */
  hud(dt) {
    const g = this.g, live = g.playing && !g.cine?.on && !g.paused, full = this.view && live && g.player?.inCar === this.car && g.player?.state === 'seat'; this.g.hud?.app.classList.toggle('cam1', live && this.on && !full); this.el.classList.toggle('show', live && this.on && !full); this.osd.classList.toggle('on', !!full); if (this.on) { const s = Math.floor(this.t); if (s !== this.ls) { this.ls = s; this.lab.textContent = `${two(Math.floor(s / 60))}:${two(s % 60)}`; } } if (full) { const t = (this.on ? '● REC ' + this.lab.textContent + '   ' : '') + this.text(); if (t !== this.lt) { this.lt = t; this.osd.textContent = t; } }
  }
}
