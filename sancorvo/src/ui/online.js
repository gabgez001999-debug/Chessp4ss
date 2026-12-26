// Playing together, the part one sees: rooms with a code, who is here, names over heads, quick words and moves.
import * as THREE from '../../vendor/three.js';
import { Net, cleanName, MAX } from '../net/net.js';
import { code, tidy } from '../net/bytes.js';
import { beside } from '../game/missions.js';
import { ground } from '../world/layout.js';
import { G, mask, ALL } from '../phys/phys.js';
import { icon } from './icons.js';
import { INK } from './map.js';
import { clamp, rnd } from '../core/m.js';
/** where the game lives for everybody; the Windows program shares this address too */
export const SITE = 'https://gabgez001999-debug.github.io/Chessp4ss/sancorvo/';
const COL = ['#ffb347', '#45d0bd', '#7ab8ff', '#ff7d8a', '#c9a0ff', '#9be08f', '#ffe27a', '#ff9ad5'], WLD = mask(ALL, G.WORLD | G.VEH), v = new THREE.Vector3(), E = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s !== undefined) e.textContent = s; return e; }, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), wait = t => new Promise(f => setTimeout(f, t)), nice = c => c.length > 4 ? c.slice(0, 3) + ' ' + c.slice(3) : c;
/** words everybody hears, in the voice of the figure */
export const SAY = [['hey', 'Hey!'], ['come', 'Komm her!'], ['ride', 'Steig ein!'], ['wait', 'Warte kurz!'], ['go', 'Los, los, los!'], ['cops', 'Achtung, Polizei!'], ['thx', 'Danke dir!'], ['haha', 'Hahaha!']];
export const MOVES = [['wave', 'Winken'], ['dance', 'Tanzen'], ['shrug', 'Schulterzucken'], ['argue', 'Schimpfen'], ['talk2', 'Erzählen'], ['cower', 'Ducken']];
export class Online {
  constructor(g, app, A) {
    this.g = g; this.app = app; this.A = A; g.online = this; this.net = null; this.opt = {}; this.tag = new Map(); this.news = E('div'); this.news.id = 'news'; this.news.setAttribute('role', 'status'); this.tags = E('div'); this.tags.id = 'tags'; g.hud.el.append(this.tags, this.news); const s = this.pan = E('div'); s.id = 'say'; app.append(s); s.addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.pick(b.dataset.i); }); this.page = 0; this.lookT = 0;
  }
  /** a web address that others can open. Inside Claude there is only the code */
  get link() { return !this.net || window.claude?.use ? '' : (/^https:/.test(location.protocol) ? location.origin + location.pathname : SITE) + '?raum=' + this.net.code; }
  get me() { const S = this.A.set; if (!S.name) S.name = 'Spieler ' + (10 + rnd() * 89 | 0); return { name: S.name, ava: S.ava || { m: 'milo', c: [] } }; }
  // ---------------------------------------------------------------- in and out
  async go(c, fresh) {
    const { g, A } = this; if (this.net) return; this.why = ''; this.code = c; const net = this.net = new Net(g, this.opt), on = net.on; A.menu.show('wait'); const off = () => this.net !== net;
    on.joined = P => { this.colors(); if (net.ready) this.toast(P, 'ist dabei'); }; on.left = P => { this.colors(); if (net.ready) this.toast(P, 'ist weg'); }; on.list = on.rules = () => { this.colors(); A.menu.fresh?.('room'); }; on.old = (n, newer) => { this.why = newer ? 'Es gibt eine neuere Fassung des Spiels. Lade die Seite neu.' : `${n} hat noch eine alte Fassung und muss die Seite neu laden.`; this.say(this.why); }; on.full = () => { if (!net.ready) this.stop('Der Raum ist voll. Mehr als acht passen nicht hinein.'); }; on.emote = (P, i, p) => this.emoted(P, i, p); on.rip = (P, by, k) => this.toast(P, by === net ? 'hast du erwischt' : by ? `wurde von ${by.name} erwischt` : k === 'drown' ? 'ist ertrunken' : 'hat es erwischt'); on.other = (P, m) => g.jobs?.got(P, m);
    try { await net.start(c, this.me); } catch (e) { if (!off()) this.stop(e?.message === 'room' ? 'Hier lässt sich gerade kein gemeinsamer Raum öffnen.' : 'Die Verbindung klappt gerade nicht. Versuch es gleich noch einmal.'); return; } if (off()) return;
    for (let i = 0; i < 150 && !net.line; i++) { await wait(100); if (off()) return; } if (!net.line) { this.stop('Kein Vermittlungsserver erreichbar. Prüfe dein Internet oder ob ein Filter die Verbindung sperrt.'); return; }
    for (let i = 0; i < (fresh ? 0 : 90) && !net.players.length; i++) { await wait(100); if (off()) return; } if (!fresh && !net.players.length) this.why = 'Hier ist noch niemand. Du bist der Erste im Raum.'; await A.play('net'); if (off()) return; this.app.classList.add('net'); if (this.why) this.say(this.why); if (!this.A.set.said) { A.opt('said', 1); g.hud.tip('{say} ruft den anderen etwas zu oder macht eine Geste.', 7); }
  }
  /** back to the title, with a word about why */
  stop(why) { const n = this.net; this.net = null; n?.stop(); this.close(); this.app.classList.remove('net'); for (const t of this.tag.values()) t.el.remove(); this.tag.clear(); for (const k of [...this.g.hud.blips.keys()]) if (k[0] === 'n' && k[1] === ':') this.g.hud.blip(k, null); if (why) { this.why = why; this.A.menu.at === 'wait' ? this.A.menu.show('net') : this.say(why); } }
  /** everybody sees the same colours */
  colors() { const n = this.net; if (!n) return; const used = new Set(), L = [n, ...n.players].sort((a, b) => a.id < b.id ? -1 : 1); for (const P of L) { let i = P.h % 8; while (used.has(i)) i = (i + 1) % 8; used.add(i); P.col = COL[i]; } }
  // ---------------------------------------------------------------- short messages
  toast(P, s) { const e = E('p'), b = E('b', '', P.name); b.style.color = P.col || '#fff'; e.append(b, ' ' + s); this.put(e); }
  say(s) { this.put(E('p', '', s), 7); }
  put(e, t = 4.5) { this.news.append(e); while (this.news.children.length > 4) this.news.firstChild.remove(); this.g.audio?.play('ui', { bus: 'ui', vol: .35 }); setTimeout(() => { e.classList.add('off'); setTimeout(() => e.remove(), 400); }, t * 1000); }
  // ---------------------------------------------------------------- quick words and moves
  input(I) { if (!this.net) return; if (I.hit.say) { if (!this.open) this.show(0); else if (this.page === 0) this.show(1); else this.close(); } if (this.open) for (let i = 0; i < 8; i++) if (I.hit['w' + i]) { I.hit['w' + i] = 0; this.pick(i); return; } }
  show(page) { this.open = true; this.page = page; this.T = 9; const keys = this.g.input.mode === 'keys', L = page ? MOVES : SAY; this.pan.replaceChildren(...L.map(([, t], i) => { const b = E('button'); b.dataset.i = i; if (keys) b.append(E('kbd', '', i + 1)); b.append(t); return b; }), (() => { const b = E('button', 'more', page ? 'Worte' : 'Gesten'); b.dataset.i = 'p'; return b; })()); this.pan.classList.add('on'); }
  close() { this.open = false; this.pan.classList.remove('on'); }
  pick(i) { if (i === 'p') { this.show(this.page ? 0 : 1); return; } const q = (this.page ? MOVES : SAY)[+i]; this.close(); if (!q || !this.net || this.g.t < (this.next || 0)) return; this.next = this.g.t + .9; const id = (this.page ? 'm:' : 's:') + q[0]; this.net.emote(id); this.perform(this.net, id, this.g.player); }
  emoted(P, id, p) { if (now() - (P.emT || 0) < 600) return; P.emT = now(); this.perform(P, id, p); }
  perform(P, id, p) {
    const w = id[0] === 's' && SAY.find(q => q[0] === id.slice(2)), m = id[0] === 'm' && MOVES.find(q => q[0] === id.slice(2)); if (w) { P.word = w[1]; P.wordT = this.g.t + 3.2; if (P === this.net) this.g.hud.cap?.(P.name, w[1], 2.6); if (p && !p.dead) this.voice(p, w[0]); } if (!m || !p || p.dead || p.inCar || p.state !== 'foot') return; const c = m[0], up = c === 'wave' || c === 'shrug' || c === 'argue' || c === 'talk2'; p.held?.drop(); p.anim.play(c, { mask: up ? 'upper' : undefined, loop: !up || c === 'talk2' || c === 'argue', fade: .3, out: .35 }); p.jig = { c, t: this.g.t + (up ? 4 : c === 'cower' ? 6 : 14), up, x: p.pos.x, z: p.pos.z };
  }
  voice(p, w) { const m = p.human.model.name, A = this.g.audio, L = [`on_${w}_${m}`, `on_${w}_${p.female ? 'f' : 'm'}_${p.voice ? 'b' : 'a'}`, `on_${w}_${p.female ? 'f' : 'm'}_a`]; for (const id of L) if (A?.lines?.[id]) { A.say(id, p, { sub: 0, main: 0 }); return; } }
  // ---------------------------------------------------------------- every frame, after the camera
  update(dt) {
    const g = this.g, n = this.net, me = g.player; for (const p of g.people) { const j = p.jig; if (j && (g.t > j.t || p.state !== 'foot' || p.dead || !j.up && Math.hypot(p.pos.x - j.x, p.pos.z - j.z) > .5)) { p.anim.stop(j.c, .35); p.jig = null; } } if (this.open && (this.T -= dt) < 0) this.close(); if (!n?.ready) return;
    const cam = g.cam, W = g.cw, H = g.ch, show = !g.cine?.on && !g.phone?.cam.live; this.lookT -= dt; const test = this.lookT < 0; if (test) this.lookT = .15; const seen = new Set();
    for (const P of n.players) {
      if (!P.s || !P.in) continue; seen.add(P.id); const r = n.rep(P.id, P.n), p = r?.p; let t = this.tag.get(P.id); if (!t) { const el = E('div', 'tag'); t = { el, b: E('b'), w: E('em'), bar: E('i'), u: E('u'), pin: { pos: { x: 0, z: 0 } }, o: 0 }; t.bar.append(t.u); el.append(t.w, t.b, t.bar); this.tags.append(el); this.tag.set(P.id, t); }
      if (t.n !== P.name) t.b.textContent = t.n = P.name; if (t.c !== P.col) { t.el.style.setProperty('--c', t.c = P.col); t.bl = 0; } t.pin.pos.x = p ? (p.inCar ? p.inCar.p.x : p.pos.x) : P.s.x; t.pin.pos.z = p ? (p.inCar ? p.inCar.p.z : p.pos.z) : P.s.z; if (!t.bl) { t.bl = 1; g.hud.blip('n:' + P.id, { ref: t.pin, c: P.col, t: [...P.name][0]?.toUpperCase() || '?', edge: true }); }
      let o = 0; if (p && !p.gone && show) { const h = p.state === 'rag' ? p.bone('chest', v) : v.copy(p.head); h.y += p.state === 'rag' ? .7 : .36; if (p.inCar && !p.ent) { h.y = p.inCar.p.y + p.inCar.h.dim[1] + .25; if (p.inCar === me.inCar) h.y = -99; } const d = Math.hypot(h.x - cam.position.x, h.y - cam.position.y, h.z - cam.position.z); if (d < 95 && h.y > -50) { if (test) { const q = cam.position; t.vis = !g.phys.ray(q.x, q.y, q.z, (h.x - q.x) / d, (h.y - q.y) / d, (h.z - q.z) / d, d - .5, WLD, p.inCar?.b); } h.project(cam); if (h.z < 1 && Math.abs(h.x) < 1.05 && Math.abs(h.y) < 1.1) { o = t.vis ? clamp((95 - d) / 20) : d < 45 ? .38 : 0; if (o) { const k = clamp(1.12 - d / 130, .62, 1); t.el.style.transform = `translate(${((h.x * .5 + .5) * W).toFixed(1)}px,${((.5 - h.y * .5) * H).toFixed(1)}px) translate(-50%,-100%) scale(${k.toFixed(2)})`; } } } }
      if (Math.abs(o - t.o) > .02) t.el.style.opacity = t.o = o; const hp = Math.round(clamp(P.s.hp) * 20) * 5, w = P.wordT > g.t ? P.word : ''; if (hp !== t.hp) { t.hp = hp; t.u.style.width = hp + '%'; t.bar.classList.toggle('on', hp < 100); } if (w !== t.ws) { t.ws = w; t.w.textContent = w; t.w.classList.toggle('on', !!w); }
    }
    for (const [id, t] of this.tag) if (!seen.has(id)) { t.el.remove(); this.tag.delete(id); g.hud.blip('n:' + id, null); }
  }
  /** over to a friend: a short dark moment, then beside them */
  jump(id) { const g = this.g, P = this.net?.peers.get(id), me = g.player, C = g.control; if (!P?.s || C.lock || me.dead) return; this.A.resume(); C.lock = true; g.hud.fade(1, .3, () => { const s = P.s, c = { x: s.x, y: s.y, z: s.z }; if (me.inCar) me.leave(true); if (me.rag) me.stopRag(.01); const q = beside(g, c, 2.6, rnd() * 6) || { x: c.x + 1.5, y: ground(c.x + 1.5, c.z, c.y + 1), z: c.z }; me.state = 'foot'; me.busy = false; me.place(q.x, q.y, q.z, Math.atan2(c.x - q.x, c.z - q.z)); C.yaw = me.yaw; C.piv.copy(me.pos); C.wasCar = null; C.lock = false; g.hud.fade(0, .7); }); }
  async share() { const u = this.link, c = nice(this.net.code), text = u ? `Komm mit nach San Corvo. Raum ${c}:` : `San Corvo, Raum ${c}`; if (u && navigator.share && matchMedia('(pointer: coarse)').matches) try { await navigator.share({ title: 'San Corvo', text, url: u }); return ''; } catch (e) { if (e?.name === 'AbortError') return ''; } try { await navigator.clipboard.writeText(u || this.net.code); return u ? 'Link kopiert' : 'Code kopiert'; } catch { return u ? 'Kopieren geht hier nicht, gib den Code weiter' : 'Gib den Code einfach weiter'; } }
}
const now = () => performance.now();
// ---------------------------------------------------------------- pages of the menu
const TIME = [[-1, 'Läuft'], [7.4, 'Morgen'], [13, 'Mittag'], [18.6, 'Abend'], [23.2, 'Nacht']], RAIN = [[-1, 'Wechselt'], [0, 'Trocken'], [.85, 'Regen']], MUCH = [[0, 'Leer'], [1, 'Normal'], [1.6, 'Voll']], YES = [[1, 'An'], [0, 'Aus']];
export const ONLINE = {
  /** name, figure, make a room or join one */
  net() {
    const O = this.g.online, me = O.me; return `<h2>Online</h2><div class="scroll"><p>${O.why ? `<b class="hot">${esc(O.why)}</b>` : `Fahrt zusammen durch San Corvo, bis zu ${MAX} Leute. Einer macht einen Raum auf und gibt den Code weiter.`}</p>${this.row('Dein Name', `<input class="inp" data-n="name" maxlength="14" value="${esc(me.name)}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="Dein Name">`)}${this.row('Deine Figur', `<div class="ch"><button data-a="ava">Ändern</button></div>`)}${this.row('Code von Freunden', `<div class="cd"><input class="inp" data-n="code" maxlength="9" value="${esc(nice(O.code || ''))}" placeholder="ABC DEF" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Raumcode"><button data-a="n-join">Beitreten</button></div>`)}</div>${this.b('n-new', 'Raum aufmachen', 'main')}${this.b('back', 'Zurück', 'bk')}`;
  },
  wait() { return `<h2>Raum ${esc(nice(this.g.online.code || ''))}</h2><p class="sum dots">Verbinde</p>${this.b('n-off', 'Abbrechen', 'bk')}`; },
  room() {
    const O = this.g.online, n = O.net; if (!n) return `<h2>Online</h2>${this.b('back', 'Zurück', 'bk')}`; const L = n.lead, r = n.rules, host = n.host, k = n.link.kind, pick = (key, l, o) => this.row(l, L ? `<div class="ch" role="group" aria-label="${l}">${o.map(([x, t]) => `<button data-a="n-rule" data-k="${key}" data-o="${x}" class="${Math.abs(r[key] - x) < .01 ? 'on' : ''}">${t}</button>`).join('')}</div>` : `<span>${o.find(q => Math.abs(q[0] - r[key]) < .01)?.[1] || ''}</span>`);
    return `<h2>Raum ${esc(nice(n.code))}</h2><div class="scroll"><div class="row"><label>${O.link ? 'Freunde einladen' : 'Code für Freunde'}<small>${O.link ? 'Link öffnen und mitspielen' : 'Dieselbe Seite öffnen und den Code eingeben'}</small></label><div class="ch"><button class="on" data-a="n-share">${O.link ? 'Link teilen' : 'Code kopieren'}</button></div></div><div class="row"><label><i class="dot" style="--c:${n.col || COL[0]}"></i>${esc(n.name)}<small>Du${host === n.id ? ', Gastgeber' : ''}</small></label><div class="ch"><button data-a="ava">Figur ändern</button></div></div>${n.players.map(P => `<div class="row"><label><i class="dot" style="--c:${P.col}"></i>${esc(P.name)}<small>${[P.id === host ? 'Gastgeber' : '', !P.in ? 'kommt gerade' : now() - (P.T || 0) > 4000 ? 'kurz weg' : k === 'web' && n.link.how(P.id) !== 'direkt' ? 'über Server' : `${Math.round(n.link.rtt(P.id))} ms`].filter(Boolean).join(', ')}</small></label><div class="ch"><button data-a="n-to" data-k="${P.id}" ${P.in && P.s ? '' : 'disabled'}>Hin</button></div></div>`).join('') || `<p class="sm">Noch ist niemand sonst da.</p>`}${pick('time', 'Tageszeit', TIME)}${pick('rain', 'Wetter', RAIN)}${pick('cars', 'Verkehr', MUCH)}${pick('folk', 'Fußgänger', MUCH)}${pick('law', 'Polizei', YES)}${pick('pvp', 'Einander verletzen', YES)}${L ? '' : '<p class="sm">Diese Einstellungen ändert der Gastgeber.</p>'}</div>${this.b('back', 'Zurück', 'bk')}`;
  },
  /** an open page shows the newest state without losing its place */
  fresh(p) { if (this.at !== p) return; const s = this.pg.querySelector('.scroll'), y = s?.scrollTop, f = document.activeElement, q = f?.dataset?.a && this.pg.contains(f) ? `[data-a="${f.dataset.a}"]${f.dataset.k ? `[data-k="${f.dataset.k}"]` : ''}${f.dataset.o ? `[data-o="${f.dataset.o}"]` : ''}` : ''; this.pg.innerHTML = this[p](); const e = this.pg.querySelector('.scroll'); if (e) e.scrollTop = y; if (q) this.pg.querySelector(q)?.focus({ preventScroll: true }); },
  async netAct(a, b) {
    const O = this.g.online, S = this.A.set, f = k => this.pg.querySelector(`[data-n=${k}]`)?.value ?? ''; if (this.at === 'net') { const n = cleanName(f('name')); if (n) this.A.opt('name', n); }
    if (a === 'n-new') { this.stack.length = 0; O.go(code(6), true); } else if (a === 'n-join') { const c = tidy(f('code')); if (c.length < 4) { O.why = 'Der Code hat sechs Zeichen, zum Beispiel ABC DEF.'; O.code = c; this.fresh('net'); this.pg.querySelector('[data-n=code]')?.focus(); return; } O.why = ''; this.stack.length = 0; O.go(c); } else if (a === 'n-off') { O.stop(); O.why = ''; this.show('net'); this.stack = ['title']; }
    else if (a === 'n-share') { const s = await O.share(); if (s && b.isConnected) { b.textContent = s; setTimeout(() => this.fresh('room'), 2200); } } else if (a === 'n-to') O.jump(b.dataset.k); else if (a === 'n-rule') O.net?.rule(b.dataset.k, +b.dataset.o); void S;
  },
};
