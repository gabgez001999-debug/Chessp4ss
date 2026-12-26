// The camera of the telephone. The picture comes from where the lens really is in his hand; a photo is drawn again, larger and sharper than the screen.
import * as THREE from '../../vendor/three.js';
import { U } from '../render/common.js';
import { Film } from '../cam/clips.js';
import { icon } from '../ui/icons.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, damp, rnd, noise1 } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), HIT = mask(ALL, G.WORLD | G.PROP | G.VEH | G.CHAR | G.RAG), STEPS = [.5, 1, 2, 5], LONG = 120, two = n => String(n).padStart(2, '0'), coarse = () => matchMedia('(pointer: coarse)').matches;
const T1 = .662, T2 = .81;   // half the long side of the picture, seen from one metre: main lens and front lens
export class PhoneCam {
  constructor(ph) {
    this.ph = ph; this.g = ph.g; this.on = this.live = this.front = this.video = false; this.z = this.zt = 1; this.sign = 0; this.fl = 0; this.t = 0; this.pos = V(); this.dir = V(); this.aimP = V(); this.film = null; this.box = { x: 0, y: 0, w: 1, h: 1, W: 1, H: 1 }; this.focus = 5; this.said = 0;
    const el = this.el = document.createElement('div'); el.id = 'lens'; el.innerHTML = `<i class="mt"></i><i class="mt"></i><div class="vf"><i class="fc"></i></div><p class="tm"><i></i><span>00:00</span></p><div class="c1"><button data-c="close" aria-label="Kamera schließen">${icon('left')}</button><button data-c="bulb" aria-label="Blitz">${icon('flash')}</button><button class="th" data-c="last" aria-label="Letztes Bild"><img alt="" hidden></button></div><div class="c2"><button data-c="flip" aria-label="Kamera drehen">${icon('flip')}</button><button data-c="pose" aria-label="Geste">${icon('peace')}</button><button class="sh" data-c="fire" aria-label="Auslösen"><i></i></button><div class="md"><button data-c="photo" class="on">Foto</button><button data-c="video">Video</button></div></div><div class="zm">${STEPS.map(z => `<button data-z="${z}">${String(z).replace('0.5', ',5')}</button>`).join('')}</div><p class="ht"></p>`; ph.app.append(el);
    const q = s => el.querySelector(s); this.q = { mt: [...el.querySelectorAll('.mt')], vf: q('.vf'), tm: q('.tm'), ts: q('.tm span'), th: q('.th img'), ht: q('.ht'), zm: [...el.querySelectorAll('.zm button')], bulb: q('[data-c=bulb]') };
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.z) { this.zt = +b.dataset.z; ph.click(1.2); return; } const c = b.dataset.c; if (c === 'fire') this.fire(); else if (c === 'flip') this.flip(); else if (c === 'pose') this.pose(); else if (c === 'bulb') this.bulb(); else if (c === 'close') ph.back(); else if (c === 'photo' || c === 'video') { if ((c === 'video') !== this.video) this.mode(); } else if (c === 'last') { const l = this.g.dash.clips.list[0]; if (l && !this.film) this.g.app.film(l.id); } });
  }
  /** '' or why it stays shut */
  open() { const ph = this.ph; if (ph.car) return 'Im Auto filmt die Dashcam. {rec} nimmt auf.'; if (!ph.cell) return 'Gerade nicht.'; if (this.on) return ''; this.g.hud?.tip(''); this.on = true; this.live = false; this.t = 0; this.front = false; this.z = this.zt = 1; this.sign = 0; this.el.classList.add('on'); this.marks(); return ''; }
  close() { if (!this.on) return; if (this.film) this.cut(); this.on = this.live = false; this.el.classList.remove('on', 'live', 'rec', 'bl'); const g = this.g, C = g.control, p = this.ph.p; if (C && p) { C.piv.copy(p.pos).y += 1.5; C.dist = 2.2; } g.pipe?.cut?.(); if (g.pipe) g.pipe.fx.dofAmt = 0; }
  // ---------------------------------------------------------------- buttons
  marks() { const e = this.el.classList, v = this.video; e.toggle('fr', this.front); e.toggle('vid', v); for (const b of this.el.querySelectorAll('.md button')) b.classList.toggle('on', (b.dataset.c === 'video') === v); this.q.bulb.className = ['', 'lit', 'no'][this.fl]; const m = this.g.input?.mode; this.q.ht.innerHTML = m === 'touch' ? '' : this.g.hud.fmt(m === 'pad' ? '<kbd>A</kbd> auslösen <kbd>X</kbd> drehen <kbd>Y</kbd> Foto/Video <kbd>↑</kbd> Zoom <kbd>B</kbd> zurück' : `<kbd>Maus links</kbd> auslösen <kbd>R</kbd> drehen <kbd>V</kbd> Foto/Video <kbd>Mausrad</kbd> Zoom ${this.front ? '<kbd>F</kbd> Geste ' : '<kbd>L</kbd> Blitz '}<kbd>Maus rechts</kbd> zurück`); this.bw = 0; }
  flip() { const c = this.ph.cell; if (!c || this.film && !this.live) return; if (!this.front && !c.reachSelf()) { this.g.hud.tip('Zu eng für ein Selfie.', 2.5); return; } this.ph.click(1.1); this.front = !this.front; this.z = this.zt = 1; this.sign = 0; this.t = .10; this.live = false; this.el.classList.remove('live'); this.marks(); if (this.front) this.ph.mood('smile', 3); }
  mode() { if (this.film) return this.cut(); this.video = !this.video; this.ph.click(1.1); this.marks(); }
  bulb() { if (this.front) return; this.fl = (this.fl + 1) % 3; this.ph.click(1.2); this.marks(); if (this.fl && this.video) this.ph.light = this.fl === 1; }
  pose() { if (!this.front) return this.flip(); this.sign = (this.sign + 1) % 4; this.ph.mood(['smile', 'smirk', 'smile', 'smile'][this.sign], 5); }
  zoomBy(d) { if (this.front) return; const i = STEPS.reduce((n, z, i) => Math.abs(z - this.zt) < Math.abs(STEPS[n] - this.zt) ? i : n, 0); this.zt = STEPS[clamp(i + d, 0, STEPS.length - 1)]; }
  fire() { if (!this.live) return; if (this.video) { if (this.film) this.cut(); else this.roll(); } else if (!this.snap && !this.wait) { this.snap = true; this.el.classList.add('bl'); this.shutter(); } }
  // ---------------------------------------------------------------- every frame
  update(dt) {
    if (!this.on) return; const c = this.ph.cell, C = this.g.control; if (!c) return; this.t += dt; this.z = damp(this.z, this.zt, 11, dt); if (this.zs !== this.zt) { this.zs = this.zt; this.q.zm.forEach(b => b.classList.toggle('on', +b.dataset.z === this.zt)); } c.pitch = C.pitch; c.wide = this.wide; c.sign = this.front ? this.sign : 0; if (this.front && this.live && !c.reachSelf()) { if ((this.jam = (this.jam || 0) + dt) > .25) { this.jam = 0; this.flip(); this.g.hud.tip('Zu eng für ein Selfie.', 2.5); return; } } else this.jam = 0;
    if (!this.live && this.t > .46) { this.live = true; this.pos.copy(c.lens); this.aimP.copy(this.head()); this.el.classList.add('live'); this.g.pipe.cut(); } if (this.film) { this.film.hold(false); this.ft += dt; const s = Math.floor(this.ft); if (s !== this.fs) { this.fs = s; this.q.ts.textContent = `${two(s / 60 | 0)}:${two(s % 60)}`; } if (this.ft > LONG) this.cut(); } this.frame();
  }
  head() { const h = this.ph.p.bone('head', b); h.y += .055; return h; }
  get wide() { return this.g.cw >= this.g.ch; }
  /** which part of the screen is the picture */
  frame() {
    const W = this.g.cw, H = this.g.ch, B = this.box, v = this.video; if (B.W === W && B.H === H && this.bw === (v ? 2 : 1)) return; this.bw = v ? 2 : 1; B.W = W; B.H = H; const wide = W >= H, R = wide ? v ? 16 / 9 : 4 / 3 : v ? 9 / 16 : 3 / 4; let w = W, h = W / R; if (h > H) { h = H; w = H * R; } const x = (W - w) / 2, y = wide ? (H - h) / 2 : (H - h) * (v ? .3 : .36); Object.assign(B, { x: x / W, y: y / H, w: w / W, h: h / H }); const s = (e, o) => { for (const k in o) e.style[k] = o[k] + 'px'; }; s(this.q.vf, { left: x, top: y, width: w, height: h }); const [m, n] = this.q.mt; if (wide) { s(m, { left: 0, top: 0, width: x, height: H }); s(n, { left: x + w, top: 0, width: W - x - w, height: H }); } else { s(m, { left: 0, top: 0, width: W, height: y }); s(n, { left: 0, top: y + h, width: W, height: H - y - h }); }
  }
  /** half height of the picture one metre away */
  get tan() { const T = this.front ? T2 : T1, r = this.wide ? this.video ? 9 / 16 : .75 : 1; return T * r / this.z; }
  camera(dt) {
    { const T = this.tan, h = this.ph.cell.half; h[1] = T; h[0] = T * (this.wide ? this.video ? 16 / 9 : 4 / 3 : this.video ? 9 / 16 : 3 / 4); }
    const g = this.g, C = g.control, cam = g.cam, c = this.ph.cell, fx = g.pipe.fx, k = 1 - Math.exp(-dt * 26); if (this.pos.distanceToSquared(c.lens) > .5) this.pos.copy(c.lens); this.pos.lerp(c.lens, k); cam.up.set(0, 1, 0); cam.position.copy(this.pos); const t = g.t, s = 1 / Math.sqrt(this.z), n = (i, f) => noise1(t * f + i * 7.3, i), wy = (n(3, .31) * .0065 + n(5, 2.3) * .0016) * s, wp = (n(4, .27) * .0055 + n(6, 2.6) * .0016) * s;
    if (this.front) { this.aimP.lerp(this.head(), 1 - Math.exp(-dt * 9)); a.copy(this.aimP).sub(this.pos).normalize(); a.y += wp; } else { const y = C.yaw + wy, p = C.pitch - wp, cp = Math.cos(p); a.set(Math.sin(y) * cp, -Math.sin(p), Math.cos(y) * cp); } this.dir.copy(a); cam.lookAt(b.copy(this.pos).add(a)); cam.rotateZ(n(8, .22) * .008); g.fov = Math.atan(this.tan / this.box.h) * 2 / .0174533; this.ph.p.human.group.visible = true;
    if ((this.ft0 = (this.ft0 || 0) - dt) < 0) { this.ft0 = .16; if (this.front) this.fw = this.pos.distanceTo(this.aimP); else { const h = g.phys.ray(this.pos.x, this.pos.y, this.pos.z, a.x, a.y, a.z, 60, HIT, null, this.ph.p.col); this.fw = h ? Math.max(.25, h.t) : 60; } } this.focus = damp(this.focus, this.fw || 5, 7, dt); fx.focus = this.focus; fx.aperture = 1; fx.dofAmt = this.front ? .34 : this.z > 1.6 ? .36 : this.focus < 2.5 ? .24 : 0; fx.bars = fx.radial = 0; fx.blur = this.film ? .3 : 0; fx.ca = .1; C.piv.copy(this.ph.p.pos).y += 1.5;
  }
  /** straight after the picture has been drawn: canvases can be read now */
  after(dt) {
    if (!this.live) { this.snap = false; return; } if (this.snap) { this.snap = false; this.take(); return; } const f = this.film; if (!f) return; this.acc += dt; if (this.acc < 1 / 30 - .004) return; this.acc = Math.min(1 / 30, this.acc - 1 / 30); const cv = this.g.canvas, B = this.box, c = this.fc; c.imageSmoothingQuality = 'high'; c.drawImage(cv, B.x * cv.width, B.y * cv.height, B.w * cv.width, B.h * cv.height, 0, 0, c.canvas.width, c.canvas.height);
  }
  // ---------------------------------------------------------------- photo
  take() {
    const g = this.g, { r, canvas: cv, cam, pipe: p } = g, L = coarse() ? 1440 : 1920, W = this.wide ? L : L * .75, H = this.wide ? L * .75 : L, asp = cam.aspect, fov = cam.fov, c = document.createElement('canvas'), B = U.uBeam.value, D = U.uBeamD.value, b0 = B.clone(), d0 = D.clone(), flash = !this.front && (this.fl === 1 || this.fl === 0 && g.night > .55 && this.focus < 14); c.width = W; c.height = H; if (flash) { B.set(this.pos.x, this.pos.y, this.pos.z, 1.5); D.set(this.dir.x, this.dir.y + .04, this.dir.z).normalize(); }
    g.net?.snapped(flash); this.wait = true; try { r.setSize(W, H, false); p.resize(W, H); cam.aspect = W / H; cam.fov = Math.atan(this.tan) * 2 / .0174533; cam.updateProjectionMatrix(); p.end = null; p.cut(); p.render(1 / 60); c.getContext('2d').drawImage(cv, 0, 0); } catch (e) { console.warn('photo', e); } B.copy(b0); D.copy(d0); cam.fov = fov; g.resize(g.cw, g.ch); cam.aspect = asp; cam.updateProjectionMatrix(); p.cut();
    const th = document.createElement('canvas'); th.width = 320; th.height = 180; const k = Math.max(320 / W, 180 / H); th.getContext('2d').drawImage(c, (320 - W * k) / 2, (180 - H * k) * .4, W * k, H * k); const T = th.toDataURL('image/jpeg', .74); setTimeout(() => this.el.classList.remove('bl'), 90); this.show(T); c.toBlob(async blob => { if (blob) try { await g.dash.clips.add('photo', blob, { w: W, h: H, thumb: T, at: g.hour }); } catch (e) { console.warn('photo', e); } this.wait = false; }, 'image/jpeg', .92); this.people();
  }
  show(T) { const i = this.q.th; i.src = T; i.hidden = false; i.parentNode.classList.remove('pop'); void i.offsetWidth; i.parentNode.classList.add('pop'); }
  /** whoever is in the picture may have an opinion */
  people() {
    const g = this.g, me = this.ph.p, B = this.box; if (this.front) { if (this.said < 2 && rnd() < .5 || !this.said) { this.said++; const id = (g.police?.stars ? 'ps_1' : 'ps_2') + (me.female ? '_f' : ''); if (g.audio?.lines[id] && !me.voiceL) g.after(.7, () => { if (this.on) g.audio.say(id, me, { main: 0 }); }); } return; }
    let best = null, bd = 9; for (const o of g.people) { if (o === me || o.dead || o.inCar || o.gone || o.state !== 'foot') continue; const d = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z); if (d > bd) continue; o.bone('head', a).project(g.cam); const x = (a.x + 1) / 2, y = (1 - a.y) / 2; if (a.z > 1 || x < B.x || x > B.x + B.w || y < B.y || y > B.y + B.h) continue; bd = d; best = o; } if (best && rnd() < .7) g.after(.45, () => { if (!best.dead && !best.gone) g.bark(best, 'foto'); });
  }
  // ---------------------------------------------------------------- video
  roll() {
    const g = this.g; if (!Film.able) { g.hud.tip('Dieser Browser kann keine Videos aufnehmen. Fotos gehen.', 5); return; } if (g.dash?.on) g.dash.stop(); g.audio?.unlock(); const c = document.createElement('canvas'); [c.width, c.height] = this.wide ? [1280, 720] : [720, 1280]; this.fc = c.getContext('2d', { alpha: false }); this.fc.fillRect(0, 0, c.width, c.height); try { this.film = new Film(c, g.audio?.mic?.(), { fps: 30, rate: coarse() ? 5e6 : 9e6 }); } catch (e) { console.warn('video', e); g.hud.tip('Die Aufnahme lässt sich hier nicht starten.', 5); return; } this.ft = 0; this.fs = -1; this.acc = 1; if (this.fl === 1 && !this.front) this.ph.light = true; this.ph.tone(880, .09, .12, 'sine', 0); this.ph.tone(1175, .12, .12, 'sine', .1); this.el.classList.add('rec');
  }
  async cut() {
    const f = this.film; if (!f) return; this.film = null; this.el.classList.remove('rec'); this.ph.tone(1175, .09, .12, 'sine', 0); this.ph.tone(880, .12, .12, 'sine', .1); const t = this.ft, c = this.fc.canvas, th = document.createElement('canvas'); th.width = 320; th.height = 180; const k = Math.max(320 / c.width, 180 / c.height); th.getContext('2d').drawImage(c, (320 - c.width * k) / 2, (180 - c.height * k) * .4, c.width * k, c.height * k); const T = th.toDataURL('image/jpeg', .74); this.show(T); try { const b = await f.stop(); if (b && t > .5) { await this.g.dash.clips.add('video', b, { dur: t, w: c.width, h: c.height, thumb: T, at: this.g.hour }); if (!this.on) this.g.hud.tip('Video gespeichert. Es liegt bei den Fotos im Handy.', 4); } } catch (e) { console.warn('video', e); }
  }
  /** a small leaf shutter: open, close */
  shutter() { this.g.audio?.shutter(); }
}
