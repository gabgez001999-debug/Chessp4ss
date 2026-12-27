// The wardrobe: who you are in the open town and online. Pick a figure, colours, glasses and a name, seen at once on the real person.
import * as THREE from '../../vendor/three.js';
import { Human } from '../char/human.js';
import { cleanLook, cleanName } from '../net/net.js';
import { G, mask, ALL } from '../phys/phys.js';
import { ground } from '../world/layout.js';
import { spot } from '../game/missions.js';
import { U } from '../render/common.js';
import { base } from '../core/assets.js';
import { clamp, damp, lerp, wrap, rnd } from '../core/m.js';
/** order of the faces in assets/ui/faces.webp */
export const FIGURES = [['milo', 'Milo'], ['zoe', 'Zoe'], ['m1', 'Malik'], ['f1', 'Lena'], ['m3', 'Jun'], ['f2', 'Amara'], ['m2', 'Toni'], ['f4', 'Mika'], ['m4', 'Walter'], ['f3', 'Carla'], ['goon', 'Bruno'], ['cop', 'Reyes'], ['kane', 'Kane']];
const PART = { milo: ['Jacke', 'Hose'], zoe: ['Shirt', 'Hose'], kane: ['Sakko', 'Hose'], cop: ['Hemd', 'Hose'], goon: ['Anzug'], f1: ['Shirt', 'Shorts'], f2: ['Top', 'Leggings'], f3: ['', 'Rock'], f4: ['Shirt', 'Hose'], m1: ['Shirt', 'Hose'], m2: ['Shirt', 'Hose'], m3: ['', 'Hose'], m4: ['Latzhose', 'Shirt'] };
const CLOTH = [[0x15171b, 'Schwarz'], [0x5a5f66, 'Grau'], [0xf2efe8, 'Weiß'], [0xcbb892, 'Sand'], [0x6b4426, 'Braun'], [0x7a1f2b, 'Weinrot'], [0xc92a2a, 'Rot'], [0xe8731c, 'Orange'], [0xf2c230, 'Gelb'], [0x5d7a2c, 'Oliv'], [0x2f8f4e, 'Grün'], [0x1f9f96, 'Türkis'], [0x4aa3df, 'Hellblau'], [0x24406e, 'Dunkelblau'], [0x6a3fb0, 'Lila'], [0xe0559a, 'Pink']];
const HAIR = [[0x120e0c, 'Schwarz'], [0x3a2416, 'Dunkelbraun'], [0x6b4226, 'Braun'], [0xa5532a, 'Kupfer'], [0xd9b56a, 'Blond'], [0xece2c8, 'Platin'], [0x8d9096, 'Grau'], [0xc0392b, 'Rot'], [0xe0559a, 'Pink'], [0x7b4bb3, 'Lila'], [0x2f6fc4, 'Blau'], [0x1f9f96, 'Türkis'], [0x58b84c, 'Grün']];
const GLASS = [[0, 'Keine'], [1, 'Schwarz'], [2, 'Gold'], [3, 'Eis'], [4, 'Rosé']], WALL = mask(ALL, G.WORLD | G.PROP | G.VEH), hex = c => '#' + c.toString(16).padStart(6, '0'), DEEP = { m2: 1, m4: 1, cop: 1, goon: 1, f3: 1 }, a = new THREE.Vector3(), PLAIN = { m: 'milo', c: [] };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export class Wardrobe {
  constructor(g, app, A) {
    this.g = g; this.app = app; this.A = A; g.ward = this; this.on = false; this.tab = 'who'; this.tok = 0; let d = null; const xy = e => app.rot ? e.clientY : e.clientX;
    app.addEventListener('pointerdown', e => { if (this.on && !e.target.closest('.scroll,button,input')) { d = { id: e.pointerId, x: xy(e) }; } }); addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; const x = xy(e); this.turn = (this.turn || 0) - (x - d.x) * .011; d.x = x; }); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { d = null; });
  }
  get look() { return cleanLook(this.A.set.ava || PLAIN); }
  /** not in the middle of something else */
  why() { const g = this.g, p = g.player; if (!g.playing) return ''; if (g.missions?.cur) return 'Im Auftrag bleibst du Milo'; if (g.jobs?.cur) return 'Erst den Auftrag beenden'; if (p.inCar || p.state === 'enter') return 'Steig erst aus'; if (g.police?.stars) return 'Erst die Polizei abhängen'; if (p.held?.s === 'B') return 'Leg erst das Paket ab'; return p.state !== 'foot' || p.busy || p.dead ? 'Das geht gerade nicht' : ''; }
  /** in the story he is Milo, whatever he wears; everywhere else he is who he likes */
  story() { const L = this.look; return this.wear(L.m === 'milo' ? L : PLAIN); }
  mine() { return this.wear(this.look); }
  /** the player gets into other clothes or becomes somebody else, right where he stands or sits */
  async wear(L) {
    const g = this.g, me = g.player, tok = ++this.tok; if (me.human.model.name === L.m) { me.human.dress(L.c); return me; } const p = await g.person(L.m, { hero: true, x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, voice: DEEP[L.m] || 0, name: FIGURES.find(f => f[0] === L.m)?.[1] || '' }); if (tok !== this.tok || g.player !== me) { g.removePerson(p); return g.player; }
    p.human.dress(L.c); for (const k of ['friend', 'god', 'hp', 'max', 'armor', 'role', 'wetK', 'keep', 'breath', 'stamina', 'dead', 'mate']) if (me[k] !== undefined) p[k] = me[k]; if (!p.human.model.hero && p.female) p.anim.style = p.gait = 'walk_f'; g.phone?.close?.(true); me.held?.drop(); const k = me.inCar, s = me.seatS; if (k) me.leave(true); if (me.rag) me.stopRag(.01); if (g.missions) g.missions.M.me = p; g.control.take(p); g.removePerson(me); if (k) p.sit(k, s); g.control.near = null; return p;
  }
  // ---------------------------------------------------------------- in front of the mirror
  open() {
    if (this.on) return; const g = this.g, C = g.control, p = g.player, I = g.input; this.on = true; this.was = { paused: g.paused, lock: C.lock, god: p.god, mute: I.mute }; if (g.playing) { g.paused = false; I.mute = true; } C.lock = true; this.tab = 'who'; this.turn = 0; this.k = null; this.sent = JSON.stringify([this.A.set.name, this.A.set.ava]); if (!g.playing) { const q = spot(30, 109); p.place(q.x, q.y, q.z, 0); this.was.hour = g.hour; g.hour = 15.6; } this.mine().then(q => { q.god = true; });
    // the side with room for the camera and, if there is a choice, with the sun in the face
    const s = U.uSunDir.value, sun = Math.atan2(s.x, s.z), H = p.pos.y + 1.1; let best = -9; for (let i = 0; i < 16; i++) { const y = i / 16 * Math.PI * 2, h = g.phys.ball(p.pos.x, H, p.pos.z, Math.sin(y) * 4.4, .35, Math.cos(y) * 4.4, .3, WALL, p.body), f = (h ? Math.min(1, h.t) : 1) * 3 + Math.cos(wrap(y - sun - .5)) * (g.night > .6 ? 0 : 1) + Math.cos(wrap(y - p.yaw)) * .4 - (g.seaDepth(p.pos.x + Math.sin(y) * 4, p.pos.z + Math.cos(y) * 4) > 0 ? .3 : 0); if (f > best) { best = f; this.a = y; } } this.face = wrap(this.a - .32); g.pipe.cut?.(); this.faces();
  }
  shut() {
    if (!this.on) return; this.on = false; const g = this.g, C = g.control, W = this.was, p = g.player; p.god = W.god; if (W.hour) g.hour = W.hour; C.lock = W.lock; g.input.mute = W.mute; g.paused = W.paused; p.want.yaw = null; p.anim.look = null; C.yaw = p.yaw; C.pitch = .12; C.piv.copy(p.pos).y += 1.5; g.pipe.fx.dofAmt = 0; g.pipe.cut?.(); g.cam.clearViewOffset(); this.box = null; if (this.lamp) { this.lamp.t = 0; this.lamp = null; } this.tell(true);
  }
  /** the others see it too, once the clicking has calmed down */
  tell(now) { clearTimeout(this.tm); const n = this.g.net, f = () => { const s = JSON.stringify([this.A.set.name, this.A.set.ava]); if (s === this.sent || !this.g.net?.ready) return; this.sent = s; this.g.net.redress(this.g.online.me); }; if (!n?.ready) return; if (now) f(); else this.tm = setTimeout(f, 700); }
  async faces() { if (this.pics || this.pics === '') { this.app.style.setProperty('--faces', this.pics); return; } this.pics = ''; try { const b = await (await fetch(base + 'ui/faces.webp')).blob(); this.pics = `url(${URL.createObjectURL(b)})`; this.app.style.setProperty('--faces', this.pics); } catch { } }
  /** the camera while the page is open; runs after the game has drawn up its own */
  step(dt) {
    const g = this.g, p = g.player, cam = g.cam, fx = g.pipe.fx, tall = cam.aspect < 1, w = p.want, head = p.human.model.def.p('head').y, top = head + .17, hipY = p.human.model.def.hipH; if (p.state === 'foot') { w.speed = 0; w.yaw = this.face; }
    const [lo, hi, wd] = this.tab === 'hair' ? [head - .10, top + .06, .5] : this.tab === 'specs' ? [head - .07, top + .02, .42] : this.tab === '0' ? [hipY - .22, top + .06, .8] : this.tab === '1' ? [-.06, hipY + .32, .8] : [-.10, top + .08, .85];
    // the free part of the picture: above the page when held upright, right of it otherwise
    if (!(this.n = ((this.n || 0) + 1) % 12) || !this.box) { const pg = this.A.menu.pg, s = pg.querySelector('.scroll'), h = pg.querySelector('h2'); this.box = [tall ? 0 : clamp((s.offsetLeft + s.offsetWidth) / pg.offsetWidth, .2, .8), tall ? clamp(h.offsetTop / pg.offsetHeight, .2, .8) : 1]; }
    const t = Math.tan((tall ? 42 : 30) * Math.PI / 360), fh = tall ? this.box[1] * .92 : .90, fw = (1 - this.box[0]) * .92, D0 = Math.max((hi - lo) / (2 * t * fh), wd / (2 * t * fw * cam.aspect), .85), k = this.k ??= { y: (lo + hi) / 2, d: D0 }; k.y = damp(k.y, (lo + hi) / 2, 6, dt); k.d = damp(k.d, D0, 6, dt); const q = this.turn * (1 - Math.exp(-14 * dt)); this.turn -= q; this.a = wrap(this.a + q);
    const sa = Math.sin(this.a), ca = Math.cos(this.a), P = p.human.group.position, D = k.d, Y = P.y + k.y, dx = sa * D, dy = Y - P.y - 1.1, dz = ca * D, h = g.phys.ball(P.x, P.y + 1.1, P.z, dx, dy, dz, .16, WALL, p.body), f = h ? Math.max(.3, h.t - .03) : 1; cam.position.set(P.x + sa * D * f, Y, P.z + ca * D * f); cam.position.y = Math.max(Y, ground(cam.position.x, cam.position.z, Y + .6) + .2); cam.up.set(0, 1, 0); cam.lookAt(P.x, Y, P.z); g.fov = Math.atan(t / f) * 360 / Math.PI;   // a wall behind the camera: closer, but with a wider lens
    cam.setViewOffset(g.cw, g.ch, -this.box[0] * g.cw / 2, tall ? (1 - this.box[1]) * g.ch / 2 : 0, g.cw, g.ch);   // the figure stands beside the page, not behind it
    fx.focus = D * f; fx.dofAmt = D < 2 ? .55 : .4; fx.aperture = 1; fx.bars = damp(fx.bars, 0, 9, dt); fx.radial = 0; fx.blur = .2; fx.ca = damp(fx.ca, .2, 4, dt); p.human.group.visible = true; p.anim.look = a.copy(cam.position).clone();
    // nobody walks through the picture
    for (const o of g.people) { if (o === p) continue; const ux = o.pos.x - P.x, uz = o.pos.z - P.z, n = clamp((ux * dx + uz * dz) / (dx * dx + dz * dz), 0, 1); if (Math.hypot(ux - dx * n, uz - dz * n) < .55 && Math.abs(o.pos.y - P.y) < 2) o.human.group.visible = false; }
    // a soft light from beside the camera
    const L = this.lamp ??= g.fx.lights[2]; if (L) { L.max = 1; L.t = 1 + dt; L.k = lerp(.55, 1.5, clamp(g.night)); L.r = 9; L.c.setRGB(1, .93, .84); L.p.set(P.x + (dx * f) * .75 + ca * .9, P.y + 1.75, P.z + (dz * f) * .75 - sa * .9); }
  }
}
// ---------------------------------------------------------------- the page
export const WARDROBE = {
  ava() {
    const W = this.g.ward, L = W.look, name = this.g.online.me.name, B = Human.parts(L.m), P = PART[L.m] || [], tabs = [['who', 'Figur'], ...[0, 1].filter(i => B[i] && P[i]).map(i => [String(i), P[i]]), ['hair', 'Haare'], ...(L.m === 'goon' ? [] : [['specs', 'Brille']])]; if (!tabs.some(t => t[0] === W.tab)) W.tab = 'who'; const t = W.tab, z = t === 'hair' ? 2 : +t, pal = (list, now) => `<button class="as${now < 0 ? ' on' : ''}" data-a="a-col" data-k="${z}" data-o="-1">Original</button>${list.map(([c, n]) => `<button data-a="a-col" data-k="${z}" data-o="${c}" class="sw${now === c ? ' on' : ''}" style="--c:${hex(c)}" aria-label="${n}" aria-pressed="${now === c}"></button>`).join('')}`;
    const body = t === 'who' ? `<div class="who">${FIGURES.map(([m, n], i) => `<button data-a="a-who" data-k="${m}" class="${m === L.m ? 'on' : ''}" aria-pressed="${m === L.m}"><i style="--i:${i}"></i>${n}</button>`).join('')}</div>` : t === 'specs' ? `<div class="ch gl">${GLASS.map(([v, n]) => `<button data-a="a-col" data-k="3" data-o="${v}" class="${Math.max(0, L.c[3] ?? 0) === v ? 'on' : ''}">${n}</button>`).join('')}</div>` : `<div class="pal">${pal(t === 'hair' ? HAIR : CLOTH, L.c[z] ?? -1)}</div>`;
    return `<h2>Deine Figur</h2><div class="scroll">${this.row('Dein Name', `<input class="inp" data-n="name" maxlength="14" value="${esc(name)}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="Dein Name">`)}<div class="ch tabs" role="group" aria-label="Was willst du ändern">${tabs.map(([k, n]) => `<button data-a="a-tab" data-k="${k}" class="${k === t ? 'on' : ''}">${n}</button>`).join('')}</div>${body}</div><div class="two">${this.b('back', 'Fertig', 'main')}${this.b('a-rnd', 'Zufall')}</div>`;
  },
  wardAct(a, b) {
    const W = this.g.ward, L = W.look, c = [0, 1, 2, 3].map(i => L.c[i] ?? -1), n = cleanName(this.pg.querySelector('[data-n=name]')?.value ?? ''), pick = l => rnd() < .2 ? -1 : l[rnd() * l.length | 0][0]; if (n) this.A.opt('name', n);
    if (a === 'a-tab') W.tab = b.dataset.k; else if (a === 'a-who') L.m = b.dataset.k; else if (a === 'a-col') c[+b.dataset.k] = +b.dataset.o; else if (a === 'a-rnd') { L.m = FIGURES[rnd() * FIGURES.length | 0][0]; c[0] = pick(CLOTH); c[1] = pick(CLOTH); c[2] = pick(HAIR); c[3] = rnd() < .5 ? 0 : 1 + rnd() * 4 | 0; }
    if (a !== 'a-tab') { const was = this.g.player.human.model.name; this.A.opt('ava', { m: L.m, c }); W.wear(W.look).then(p => { p.god = true; if (p.human.model.name !== was) { p.anim.play('wave', { mask: 'upper', fade: .3, out: .35 }); this.g.sfx?.('cloth', p.pos, .5); } }); W.tell(); } this.fresh('ava');
  },
};
