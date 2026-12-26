// Waffen Walter at work: the door that slides open by itself, the guns on his board, the man behind the counter, and what he sells.
import * as THREE from '../../vendor/three.js';
import { gunGeometry, gunMat, GUNS } from './weapons.js';
import { Shooter } from './npc.js';
import { patch } from '../render/common.js';
import { G, mask, ALL, RP } from '../phys/phys.js';
import { LEAF, DESK, RACK, CLERK, GUEST, DT, W } from '../world/armory.js';
import { clamp, damp, lerp, rnd, wrap, ease, smooth } from '../core/m.js';
import { GUN } from '../ui/hud.js';
import { icon } from '../ui/icons.js';
/** kind, price, rounds that come with it, price of the same again, the most you can carry, what there is to say about it */
export const GOODS = [
  ['pistol', 400, 60, 60, 600, 'Klein, leicht, immer dabei.'], ['revolver', 900, 36, 90, 240, 'Sechs Schuss, und jeder meint es ernst.'], ['smg', 1200, 120, 140, 960, 'Viel Blei in wenig Zeit.'], ['shotgun', 2500, 24, 110, 160, 'Für alles, was zu nah kommt.'],
  ['rifle', 4200, 120, 240, 900, 'Dauerfeuer, auch auf Entfernung.'], ['sniper', 6500, 20, 260, 100, 'Scharfschützengewehr mit Zielfernrohr. Trifft bis ans andere Ende der Promenade.'], ['rocket', 8000, 4, 900, 20, 'Bitte nicht im Laden ausprobieren.']];
export const CARE = [['vest', 'Schutzweste', 500, 'Fängt den größten Teil der Treffer ab, bis sie durch ist.'], ['med', 'Verband', 60, 'Macht dich wieder ganz gesund.']];
/** height of the hand and what hangs in that row; the starred one is the piece you get to see up close */
const ROWS = [[2.60, 'rifle sniper* rocket* sniper'], [2.21, 'shotgun rifle* shotgun* rifle smg'], [1.84, 'smg shotgun smg* rifle shotgun'], [1.47, 'pistol revolver* pistol* revolver pistol smg revolver pistol revolver']], PEG = { pistol: [.035, .10], revolver: [.035, .13], smg: [-.15, .15], shotgun: [-.20, .30], rifle: [-.13, .25], sniper: [-.20, .30], rocket: [-.30, .30] };
/** where a chosen gun turns in the light, well clear of the board, the counter and Walter */
const SHOW = { x: 1.05, y: 1.66, z: -7.24 }, FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)), Q0 = new THREE.Quaternion().setFromRotationMatrix(FACE), Y = new THREE.Vector3(0, 1, 0), DYN = mask(ALL, G.PROP | G.VEH | G.CHAR | G.RAG | G.DEB), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), L = {}, money = n => '$' + n.toLocaleString('de-DE');
/** a coat of paint for plain shapes that hang between the guns */
const tint = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, A = new Float32Array(n * 3); for (let i = 0; i < n; i++) A.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(A, 3)); g.deleteAttribute('uv'); return g; };
/** the underside of a gun at one place along its barrel (its x points down) */
function under(geo, z, r) { const P = geo.attributes.position, z0 = z - r, z1 = z + r; let m = -9; for (let i = 0; i < P.count; i += 3) for (let e = 0; e < 3; e++) { const p = i + e, s = i + (e + 1) % 3, za = P.getZ(p), zb = P.getZ(s), xa = P.getX(p), xb = P.getX(s); if (Math.max(za, zb) < z0 || Math.min(za, zb) > z1) continue; const at = v => Math.abs(zb - za) < 1e-7 ? Math.max(xa, xb) : lerp(xa, xb, clamp((v - za) / (zb - za))); m = Math.max(m, at(z0), at(z1)); if (za >= z0 && za <= z1) m = Math.max(m, xa); if (zb >= z0 && zb <= z1) m = Math.max(m, xb); } return m; }
/** without the side nobody will ever see */
function strip(geo) { const N = geo.attributes.normal, K = []; for (let i = 0; i < N.count; i += 3) if (N.getY(i) > -.7 || N.getY(i + 1) > -.7 || N.getY(i + 2) > -.7) K.push(i, i + 1, i + 2); const o = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'color']) { const A = geo.attributes[n].array, B = new Float32Array(K.length * 3); K.forEach((v, i) => { B[i * 3] = A[v * 3]; B[i * 3 + 1] = A[v * 3 + 1]; B[i * 3 + 2] = A[v * 3 + 2]; }); o.setAttribute(n, new THREE.BufferAttribute(B, 3)); } return o; }
export class Shop {
  constructor(g, app, A) {
    this.g = g; this.app = app; this.A = A; g.shop = this; this.o = g.w.city.armory; this.k = 0; this.hold = 0; this.on = false; this.tab = 'guns'; this.sel = 'pistol'; this.show = {}; this.w = null; this.mad = 0; this.gunT = 0; this.warn = 0; this.turn = 0; this.stock();
    const o = this.o, h = DT / 2, r = { x: 0, y: Math.sin(o.ry / 2), z: 0, w: Math.cos(o.ry / 2) }; this.rot = r; this.pane = o.leaf.map(() => g.phys.tag(g.phys.w.createCollider(RP.ColliderDesc.cuboid(LEAF.w / 2, h, LEAF.t / 2).setRotation(r).setFriction(.4).setCollisionGroups(mask(G.WORLD, ALL))), { kind: 'solid', mat: 'glass' })); this.test = new RP.Cuboid(LEAF.w / 2, h - .1, .06); this.slide(); g.systems.push(this);
    let d = null; const xy = e => app.rot ? e.clientY : e.clientX; app.addEventListener('pointerdown', e => { if (this.on && !e.target.closest('.scroll,button')) d = { id: e.pointerId, x: xy(e) }; }); addEventListener('pointermove', e => { if (d && e.pointerId === d.id) { this.turn += (xy(e) - d.x) * .011; d.x = xy(e); this.idle = 2.5; } }); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { d = null; });
  }
  /** world -> shop: x along the front, z towards the street */
  loc(x, z, o = L) { const c = Math.cos(this.o.ry), s = Math.sin(this.o.ry), dx = x - this.o.x, dz = z - this.o.z; o.x = dx * c - dz * s; o.z = dx * s + dz * c; return o; }
  // ---------------------------------------------------------------- the goods
  /** hang everything up: one piece of each kind on its own, the rest in one go, pegs under all of them, more in the glass case */
  stock() {
    const all = [], S = this.stuff = new THREE.Group(), R = RACK, n = 7, cv = document.createElement('canvas'); this.o.group.add(S); cv.width = 1024; cv.height = 64; const c = cv.getContext('2d'), tags = []; c.textAlign = 'center'; c.textBaseline = 'middle';
    const peg = (x, y) => { all.push(tint(new THREE.CylinderGeometry(.005, .005, .075, 8).rotateX(Math.PI / 2).translate(x, y - .0055, R.z + .0375), [.55, .36, .11]), tint(new THREE.CylinderGeometry(.005, .005, .02, 8).translate(x, y + .0045, R.z + .0755), [.55, .36, .11])); };
    for (const [y, row] of ROWS) {
      const K = row.split(' ').map(k => ({ k: k.replace('*', ''), main: k.endsWith('*') })), len = K.map(({ k }) => { const B = gunGeometry(k).boundingBox || (gunGeometry(k).computeBoundingBox(), gunGeometry(k).boundingBox); return B; }), gap = (R.x1 - R.x0 - len.reduce((s, B) => s + B.max.z - B.min.z, 0)) / (K.length + 1); let x = R.x0 + gap;
      K.forEach(({ k, main }, i) => {
        const B = len[i], p = new THREE.Vector3(x + B.max.z, y, R.z + .009 - B.min.y), geo = gunGeometry(k); x += B.max.z - B.min.z + gap; for (const z of PEG[k]) peg(p.x - z, y - under(geo, z, .006));
        if (main) { const m = new THREE.Mesh(geo, gunMat()), mid = B.getCenter(new THREE.Vector3()).applyQuaternion(Q0); m.position.copy(p); m.quaternion.copy(Q0); m.receiveShadow = true; S.add(m); this.show[k] = { m, p, mid, t: 0, a: 0 }; const j = GOODS.findIndex(q => q[0] === k), u = j * 146; c.fillStyle = '#f3ecd8'; c.fillRect(u, 0, 140, 64); c.fillStyle = '#b8241c'; c.fillRect(u, 0, 140, 8); c.fillStyle = '#23180f'; c.font = '700 44px "Barlow Condensed",sans-serif'; c.fillText(money(GOODS[j][1]), u + 70, 38); const w = .15, g1 = new THREE.PlaneGeometry(w, w * 64 / 140), U = g1.attributes.uv; for (let e = 0; e < 4; e++) U.setXY(e, (u + U.getX(e) * 140) / 1024, U.getY(e)); tags.push(g1.translate(p.x - (B.min.z + B.max.z) / 2, y - .155 - (k === 'rifle' ? .02 : 0), R.z + .004)); }
        else all.push(strip(geo).applyMatrix4(new THREE.Matrix4().compose(p, Q0, new THREE.Vector3(1, 1, 1))));
      });
    }
    const zc = (DESK.z0 + DESK.z1) / 2; ['pistol', 'revolver', 'pistol', 'revolver', 'pistol', 'revolver'].forEach((k, i) => { const geo = gunGeometry(k), B = geo.boundingBox, X = [-.22, .38, .98, 1.86, 2.46, 3.06][i], th = Math.sin(i * 2.7) * .14, M = new THREE.Matrix4().makeBasis(new THREE.Vector3(Math.sin(th), 0, Math.cos(th)), Y, new THREE.Vector3(-Math.cos(th), 0, Math.sin(th))).setPosition(X + .08, .4155 - B.min.y, zc + .03); all.push(strip(geo).applyMatrix4(M)); all.push(tint(new THREE.BoxGeometry(.085, .045, .06).translate(X - .22, .4385, zc - .10), i % 2 ? [.30, .05, .03] : [.05, .13, .07])); });
    const m = new THREE.Mesh(THREE.mergeGeometries(all), gunMat()); m.receiveShadow = true; S.add(m); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; const t = new THREE.Mesh(THREE.mergeGeometries(tags), patch(new THREE.MeshStandardMaterial({ map: tex, roughness: .8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .25 }), { key: 'board' })); S.add(t);
  }
  /** one gun leaves its pegs and turns in front of the board; it first comes straight out, then moves over, and goes back the same way */
  board(dt) {
    const k0 = this.on && this.tab === 'guns' ? this.sel : null; let busy = false; for (const k in this.show) if (k !== k0 && this.show[k].t > .5) busy = true;
    for (const k in this.show) {
      const s = this.show[k], on = k === k0; if (!on && !s.t) continue; s.t = clamp(s.t + (on ? busy && s.t < .3 ? 0 : dt / .75 : -dt / .45)); const out = ease(clamp(s.t / .5)), over = ease(clamp((s.t - .25) / .75)), w = smooth(.5, 1, s.t); if (on) { this.idle = Math.max(0, (this.idle || 0) - dt); s.a += (this.idle ? 0 : dt * .55 * w) + this.turn; this.turn = 0; if (s.t < .5) s.a = 0; } else s.a = wrap(s.a) * Math.min(1, w * 1.1);
      a.set(lerp(s.p.x + s.mid.x, SHOW.x, over), lerp(s.p.y + s.mid.y, SHOW.y + Math.sin(this.g.t * 1.3) * .008 * w, over), lerp(s.p.z + s.mid.z, SHOW.z, out)); q.setFromAxisAngle(Y, s.a * (on ? 1 : w)); s.m.quaternion.copy(q).multiply(Q0); s.m.position.copy(a).sub(b.copy(s.mid).applyQuaternion(q)); if (!s.t) { s.m.position.copy(s.p); s.m.quaternion.copy(Q0); s.a = 0; }
    }
  }
  // ---------------------------------------------------------------- the door
  slide() { const o = this.o, x = LEAF.w / 2 + this.k * LEAF.run; o.leaf.forEach((l, i) => { l.m.position.x = l.s * x; this.pane[i].setTranslation(o.at(l.s * x, DT / 2, LEAF.z)); }); }
  door(dt, far) {
    if (far > 90 && !this.k) return; const g = this.g, c = Math.cos(this.o.ry), s = Math.sin(this.o.ry); let on = this.hold > 0, mine = false; this.hold = Math.max(0, this.hold - dt);
    for (const p of g.people) { if (p.inCar || p.gone) continue; const rag = p.state === 'rag', P = rag ? p.bone('hips', a) : p.pos, l = this.loc(P.x, P.z); if (Math.abs(l.x) > 1.9 || l.z < -5 || l.z > 5 || Math.abs(P.y - this.o.y) > 2) continue; const vz = rag ? 0 : p.vel.x * s + p.vel.z * c, vx = rag ? 0 : p.vel.x * c - p.vel.z * s, d = l.z - LEAF.z, to = d > 0 ? -vz : vz; if (Math.abs(d) < (p === g.player || p.net ? 1.2 : .8) + Math.max(0, to) * .55 && Math.abs(l.x) < 1.35 + clamp(-vx * l.x * .3, 0, .5)) { on = true; if (p === g.player) mine = true; } }
    if (!on && !this.k) { this.was = false; return; } if (on && !this.was && this.k < .5) { const p = this.o.at(0, 2.3, LEAF.z); g.sfx('slide', p, .5, 1, 4); if (mine) this.ring = g.t; } if (!on && this.was && this.k > .5) g.sfx('slide', this.o.at(0, 2.3, LEAF.z), .4, .9, 4); this.was = on;
    let k = clamp(this.k + (on ? Math.min(2.7, (1 - this.k) * 10 + .12) : -Math.min(1.2, this.k * 7 + .1)) * dt); if (k < this.k) for (const l of this.o.leaf) if (g.phys.w.intersectionWithShape(this.o.at(l.s * (LEAF.w / 2 + k * LEAF.run - .03), DT / 2 + .06, LEAF.z), this.rot, this.test, undefined, DYN)) { this.hold = .8; k = this.k; break; } if (k !== this.k) { this.k = k; this.slide(); }
  }
  // ---------------------------------------------------------------- Walter
  say(id, prio = 0) { const p = this.w, A = this.g.audio; if (!p || p.gone || p.dead || !A) return; const n = Array.isArray(id) ? id[(this.sayI = (this.sayI ?? rnd() * 9 | 0) + 1) % id.length] : id; if (!A.lines[n]) { A.voicePack('shop').then(() => { if (this.w === p && !p.dead) this.say(n, prio); }, () => { }); return; } p.anim.stop('talk', .3); A.say(n, p, { main: 0, prio, ref: 5 }); if (!this.mad) p.anim.play(n === 'wa_poor' ? 'shrug' : 'talk', { mask: 'upper', fade: .35, out: .5, to: Math.min(4, A.lines[n].d + .5) }); }
  staff(dt, me) {
    const g = this.g, C = this.o.at(CLERK.x, .02, CLERK.z), d = Math.hypot(me.x - C.x, me.z - C.z), p = this.w; if (p?.gone) { this.w = null; return; }
    if (!p) { this.mad = 0; if (d < 45 && !this.busy && g.t > (this.back || 0)) { this.busy = true; g.audio?.voicePack('shop').catch(() => { }); g.person('m4', { x: C.x, y: C.y, z: C.z, yaw: this.o.ry, voice: 1, name: 'Walter' }).then(n => { this.busy = false; if (this.w) { g.removePerson(n); return; } this.w = n; n.keep = n.local = n.firm = true; n.max = n.hp = 160; n.brain = { update: s => this.mind(s, n) }; this.gunT = this.warn = 0; }, () => { this.busy = false; }); } return; }
    if (d > 70 || (p.dead || this.mad) && d > 48) { if (p.dead || this.mad) this.back = g.t + 40; g.removePerson(p); this.w = null; }
  }
  /** what he does while nobody shoots at him */
  mind(dt, p) {
    const g = this.g, me = g.player; if (p.dead || p.state !== 'foot') return; const w = p.want, l = this.loc(me.pos.x, me.pos.z), near = Math.abs(me.pos.y - this.o.y) < 2 && !me.inCar && !me.dead, inside = near && Math.abs(l.x) < W && l.z < -.3 && l.z > -8.2; w.speed = 0; w.x = w.z = 0; const see = inside || near && Math.abs(l.x) < 3 && l.z < 3, h = Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z); w.yaw = this.o.ry + (see ? clamp(wrap(h - this.o.ry), -.75, .75) : 0); p.anim.look = see ? me.head : null; p.exact = see;
    if (inside && !this.in) { this.in = true; this.sold = 0; if (g.t - (this.hiT ?? -99) > 40 && !g.cine?.on) { g.audio?.play('chime', { p: this.o.at(0, 2.4, -.5), vol: .5, ref: 6 }); g.after(.9, () => { if (this.w === p && !this.mad && !this.on) this.say(this.met ? ['wa_hi3', 'wa_hi4', 'wa_hi1'] : ['wa_hi2', 'wa_hi1']); this.met = true; }); } this.hiT = g.t; } else if (this.in && !inside && (l.z > .4 || !near)) { this.in = false; if (this.sold && !me.dead) this.say(['wa_bye1', 'wa_bye2']); this.sold = 0; }
    // a barrel in his face
    const G1 = me.weapon, up = inside && !this.on && G1 && !G1.d.melee && G1.want && G1.aim > .6 && Math.abs(wrap(h + Math.PI - me.yaw)) < .6; if (up) { this.gunT += dt; if (this.gunT > .7 && !this.warn) { this.warn = 1; this.say('wa_gun1', 1); } else if (this.gunT > 5 && this.warn === 1) { this.warn = 2; this.say('wa_gun2', 1); } else if (this.gunT > 8.5) this.rage(me); } else if (this.gunT) { this.gunT = Math.max(0, this.gunT - dt * .4); if (!this.gunT) this.warn = 0; }
  }
  /** enough: he has a shotgun under the counter and knows how to use it */
  rage(by) { const p = this.w, g = this.g; if (this.mad || !p || p.dead || p.gone) return; this.say(['wa_mad1', 'wa_mad2'], 2); this.mad = 1; p.anim.stop('talk', .15); p.anim.stop('shrug', .15); const C = this.o.at(CLERK.x, 0, CLERK.z); new Shooter(g, p, { kind: 'shotgun', near: 2, far: 9, err: 2.2, see: 24, alert: true, rest: 1.1, spot: { x: C.x, z: C.z }, target: by?.net ? by : null }); if (by === g.player) { g.police?.add(.6, 1.05); if (this.on) this.A.resume(); } }
  onHurt(p, d, kind, by) { if (p === this.w && by && !p.dead) { if (!this.mad && by === this.g.player) this.say('wa_h1', 2); this.rage(by); } }
  onNoise(p, R, by) { if (!this.w || this.mad || R < 30 || !by) return; const l = this.loc(p.x, p.z); if (Math.abs(l.x) < W + .3 && l.z < .2 && l.z > -8.3 && Math.abs(p.y - this.o.y - 1.5) < 2.5) this.rage(by); else if (Math.hypot(l.x, l.z) < 30) this.w.landK = .9; }
  reset() { const p = this.w; if (p && (p.dead || this.mad)) { this.g.removePerson(p); this.w = null; } this.back = 0; this.walk = null; }
  // ---------------------------------------------------------------- buying
  /** open for business? */
  get ready() { return !!this.w && !this.w.dead && !this.mad && this.w.state === 'foot'; }
  /** anywhere along the counter */
  here(me) { if (!this.ready || me.inCar || Math.abs(me.pos.y - this.o.y) > 1) return false; const l = this.loc(me.pos.x, me.pos.z); return Math.abs(l.x) < W - .2 && l.z > DESK.z1 && l.z < DESK.z1 + 1.6; }
  /** the last step to the counter, then the goods */
  visit() { const g = this.g; if (this.walk || this.on) return; g.control.lock = true; g.control.near = null; const l = this.loc(g.player.pos.x, g.player.pos.z), n = Math.hypot(l.x - GUEST.x, l.z - GUEST.z) < 1.9; this.walk = { t: 0, ...this.o.at(n ? GUEST.x : clamp(l.x, .3 - W, W - .8), 0, n ? GUEST.z : Math.max(l.z, DESK.z1 + .45)) }; g.phone?.close?.(); }
  step1(dt) { const g = this.g, p = g.player, w = p.want, S = this.walk; if (p.dead || p.state !== 'foot' || !this.ready) { this.walk = null; g.control.lock = false; w.speed = 0; w.yaw = null; return; } S.t += dt; const dx = S.x - p.pos.x, dz = S.z - p.pos.z, d = Math.hypot(dx, dz), y = Math.atan2(this.w.pos.x - p.pos.x, this.w.pos.z - p.pos.z); if (p.weapon) p.weapon.want = !1; if (d > .09 && S.t < 1.6) { w.x = dx / d; w.z = dz / d; w.speed = Math.min(1.5, d * 3 + .3); w.yaw = d < .5 ? y : null; return; } w.speed = 0; w.yaw = y; if (Math.abs(wrap(y - p.yaw)) > .25 && S.t < 2.4) return; this.walk = null; this.A.pause('shop'); }
  open() {
    if (this.on) return; const g = this.g, C = g.control, p = g.player, I = g.input, n = GOODS.find(k => !(k[0] in C.guns)); this.on = true; this.was = { paused: g.paused, god: p.god, mute: I.mute }; g.paused = false; I.mute = true; C.lock = true; p.god = true; this.tab = 'guns'; this.sel = (n || GOODS[0])[0]; this.box = this.c = null; this.turn = this.idle = 0; g.pipe.cut?.(); this.say(['wa_ask1', 'wa_ask2']);
  }
  shut() { if (!this.on) return; this.on = false; const g = this.g, C = g.control, p = g.player, o = this.was; p.god = o.god; g.paused = o.paused; g.input.mute = o.mute; C.lock = false; p.want.yaw = null; p.anim.look = null; C.yaw = p.yaw; C.pitch = .12; C.piv.copy(p.pos).y += 1.5; g.pipe.fx.dofAmt = 0; g.pipe.cut?.(); g.cam.clearViewOffset(); this.box = null; if (this.lamp) { this.lamp.t = 0; this.lamp = null; } }
  /** what the big button would do now */
  item() {
    const g = this.g, C = g.control, cash = g.stats.cash, p = g.player; if (this.tab === 'guns') { const [k, price, n, more, max, t] = GOODS.find(q => q[0] === this.sel), own = k in C.guns, full = own && C.count(k) >= max, cost = own ? more : price; return { k, n: GUN[k], t, own, cost, full, rounds: n, ok: !full && cash >= cost, label: full ? 'Mehr passt nicht in die Taschen' : own ? `${n} Schuss für ${money(cost)}` : `Kaufen für ${money(cost)}` }; }
    const [k, n, cost, t] = CARE.find(q => q[0] === this.care) || CARE[0], full = k === 'vest' ? (p.armor || 0) > 99 : p.hp >= p.max; return { k, n, t, cost, full, ok: !full && cash >= cost, label: full ? k === 'vest' ? 'Deine Weste ist noch heil' : 'Du bist kerngesund' : `Kaufen für ${money(cost)}` };
  }
  buy() {
    const g = this.g, C = g.control, p = g.player, it = this.item(); if (!it.ok) { if (!it.full) this.say('wa_poor', 1); return false; } g.hud.cash(-it.cost); this.sold = 1; if (it.k === 'vest') { p.armor = 100; this.say('wa_vest', 1); g.sfx('cloth', p.pos, .9); } else if (it.k === 'med') { p.hp = p.max; this.say('wa_med', 1); g.sfx('cloth', p.pos, .6); } else { C.give(it.k, it.rounds); g.sfx('pickup', p.pos, .6); if (!it.own) { C.equip(it.k); this.say(it.k === 'rocket' ? 'wa_big' : it.k === 'sniper' ? 'wa_long' : ['wa_buy1', 'wa_buy2', 'wa_buy3'], 1); } else this.say(['wa_ammo1', 'wa_ammo2'], 1); } g.save?.(); return true;
  }
  /** the camera while the page is open; runs after the game has drawn up its own */
  step(dt) {
    const g = this.g, cam = g.cam, fx = g.pipe.fx, tall = cam.aspect < 1, guns = this.tab === 'guns', o = this.o, p = g.player, pg = this.A.menu.pg; if (!(this.n = ((this.n || 0) + 1) % 12) || !this.box) { const s = pg.querySelector('.scroll'), h = pg.querySelector(tall ? 'h2' : '.info'); if (s && h) this.box = [tall ? 0 : clamp((s.offsetLeft + s.offsetWidth) / pg.offsetWidth, .2, .8), clamp(h.offsetTop / pg.offsetHeight, .2, 1)]; else this.box ??= [0, 1]; }
    // the gun in the air, or the vests along the right wall
    const T = guns ? [SHOW.x, SHOW.y, SHOW.z] : [3.7, 1.66, -4.05], N = guns ? [0, .05, 1] : [-1, .05, .10], hi = guns ? .74 : 1.0, wd = guns ? 1.22 : 1.25, max = guns ? 4.6 : 4.4, t0 = Math.tan((tall ? 40 : 30) * Math.PI / 360), fh = this.box[1] * .9, fw = (1 - this.box[0]) * .94, D0 = Math.max(hi / (2 * t0 * fh), wd / (2 * t0 * fw * cam.aspect)), D = Math.min(D0, max), t = t0 * D0 / D, s = this.c ??= { v: [...T], n: [...N], D, t }; for (let i = 0; i < 3; i++) { s.v[i] = damp(s.v[i], T[i], 5, dt); s.n[i] = damp(s.n[i], N[i], 5, dt); } s.D = damp(s.D, D, 5, dt); s.t = damp(s.t, t, 5, dt);
    const P = o.at(...s.v), E = o.at(s.v[0] + s.n[0] * s.D, s.v[1] + s.n[1] * s.D, s.v[2] + s.n[2] * s.D); cam.position.set(E.x, E.y, E.z); cam.up.set(0, 1, 0); cam.lookAt(P.x, P.y, P.z); g.fov = Math.atan(s.t) * 360 / Math.PI; cam.setViewOffset(g.cw, g.ch, -this.box[0] * g.cw / 2, (1 - this.box[1]) * g.ch / 2, g.cw, g.ch);
    fx.focus = s.D; fx.dofAmt = guns ? .9 : .2; fx.aperture = 1; fx.bars = damp(fx.bars, 0, 9, dt); fx.radial = 0; fx.blur = .2; fx.ca = damp(fx.ca, .2, 4, dt); p.human.group.visible = true; p.want.speed = 0; if (this.w) { p.want.yaw = Math.atan2(this.w.pos.x - p.pos.x, this.w.pos.z - p.pos.z); p.anim.look = this.w.head; }
    for (const q of g.people) { const ux = q.pos.x - P.x, uz = q.pos.z - P.z, dx = E.x - P.x, dz = E.z - P.z, n = clamp((ux * dx + uz * dz) / (dx * dx + dz * dz)), r = .45 + n * .35; if (Math.hypot(ux - dx * n, uz - dz * n) < r && q !== this.w) q.human.group.visible = false; }   // nobody stands in the picture
    const Z = this.lamp ??= g.fx.lights[2]; if (Z) { const l = guns ? o.at(SHOW.x + .9, 2.35, SHOW.z + 1.5) : o.at(1.9, 2.4, -3.2); Z.max = 1; Z.t = 1 + dt; Z.k = 2.6; Z.r = 7; Z.c.setRGB(1, .93, .84); Z.p.set(l.x, l.y - .4, l.z); }
  }
  update(s, dt) { const g = this.g, me = g.player; if (!me) return; const c = g.cam.position, far = Math.hypot(c.x - this.o.x, c.z - this.o.z); this.stuff.visible = far < 32; this.door(s, Math.min(far, Math.hypot(me.pos.x - this.o.x, me.pos.z - this.o.z))); if (this.stuff.visible) this.board(dt ?? s); this.staff(s, me.pos); if (this.walk) this.step1(s); }
}
// ---------------------------------------------------------------- the page
const BARS = [['Schaden', D => D === GUNS.rocket ? 1 : Math.sqrt((D.dmg * (D.pellets || 1)) / 185)], ['Tempo', D => Math.sqrt(1 / D.rate / 14.5)], ['Reichweite', D => Math.sqrt(D.range / 460)], ['Präzision', D => 1 - Math.sqrt(D.spread / .07)]];
export const SHOPPAGE = {
  shop() {
    const S = this.g.shop, C = this.g.control, p = this.g.player, it = S.item(), guns = S.tab === 'guns', on = v => v ? ' on' : '', D = GUNS[it.k], card = (k, n, s, sel, own) => `<button data-a="s-pick" data-k="${k}" class="${sel ? 'on' : ''}" aria-pressed="${sel}">${icon(k)}<b>${n.replace(/^(Raketen|Schrot|Sturm|Schutz)(?=\w)/, '$1&shy;')}</b><small class="${own ? 'own' : ''}">${s}</small></button>`;
    const list = guns ? GOODS.map(([k, price]) => { const own = k in C.guns; return card(k, k === 'sniper' ? 'Sniper' : GUN[k], own ? `${C.count(k)} Schuss` : money(price), k === S.sel, own); }) : CARE.map(([k, n, price]) => card(k, n, k === 'vest' && p.armor > 0 ? `${Math.round(p.armor)} %` : money(price), k === it.k, k === 'vest' && p.armor > 0));
    return `<h2>Waffen Walter</h2><div class="scroll"><div class="ch tabs" role="group" aria-label="Was suchst du"><button data-a="s-tab" data-k="guns" class="${on(guns)}">Waffen</button><button data-a="s-tab" data-k="care" class="${on(!guns)}">Schutz</button><span class="purse">${money(this.g.stats.cash)}</span></div><div class="arms">${list.join('')}</div></div><div class="info"><p class="say">${it.t}</p>${guns ? `<div class="bars">${BARS.map(([n, f]) => `<label>${n}<i><u style="width:${Math.round(clamp(f(D), .06) * 100)}%"></u></i></label>`).join('')}</div>` : ''}</div><div class="two">${this.b('s-buy', it.label, 'main' + (it.ok ? '' : ' no'))}${this.b('res', 'Fertig')}</div>`;
  },
  shopAct(a, b) { const S = this.g.shop, k = b.dataset.k; if (a === 's-tab') S.tab = k; else if (a === 's-pick') { if (S.tab === 'guns') S.sel = k; else S.care = k; } else if (a === 's-buy') S.buy(); this.fresh('shop'); },
};
