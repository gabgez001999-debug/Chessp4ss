// Playing together. Everybody runs the whole town on their own device and is responsible for a part of it: their own figure, the car they drive, and the people and cars that came into being around them.
// Ten to twenty times a second each one says where these are; the others show them with real bodies (puppet.js). Single events (shots, jumps, doors, explosions) travel separately and always arrive.
import { Out, In } from './bytes.js';
import { S, ARMS, MODELS, hash, putPerson, getPerson, putCar, getCar } from './snap.js';
import { Puppet, Ghost } from './puppet.js';
import { Mesh, MAX } from './mesh.js';
import { RoomLink } from './roomlink.js';
import { TabLink } from './tablink.js';
import { Driver } from '../game/traffic.js';
import { nearest, Path } from '../game/roads.js';
import { clips } from '../char/anim.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, wrap, rnd } from '../core/m.js';
/** raise this whenever two versions could misunderstand each other */
export const PROTO = 4; export { MAX };
const now = () => performance.now(), IN = 165, OUT = 205, WLD = mask(ALL, G.WORLD), r3 = x => Math.round(x * 1000) / 1000, num = (x, lo = -2000, hi = 2000) => typeof x === 'number' && x >= lo && x <= hi ? x : NaN, vec = (a, lo, hi) => { if (!Array.isArray(a) || a.length < 3) return null; const o = { x: num(a[0], lo, hi), y: num(a[1], lo, hi), z: num(a[2], lo, hi) }; return Number.isFinite(o.x + o.y + o.z) ? o : null; }, arr = v => [r3(v.x), r3(v.y), r3(v.z)], isCar = e => !!e?.half;
/** a name somebody typed, on this device or another: short, one line, nothing invisible */
export const cleanName = s => [...String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 14).join('');
export const cleanLook = a => ({ m: MODELS.includes(a?.m) ? a.m : 'milo', c: Array.isArray(a?.c) ? a.c.slice(0, 6).map(x => Number.isInteger(x) && x >= 0 && x < 1 << 24 ? x : -1) : [] });
const ACT = ['from', 'to', 'rate', 'dur', 'move', 'fade', 'out'];
/** what the host decides for everybody */
export const RULES = { time: -1, rain: -1, cars: 1, folk: 1, law: 1, pvp: 0 };
export class Net {
  constructor(g, o = {}) {
    g.net = this; this.g = g; this.o = o; this.id = [...crypto.getRandomValues(new Uint8Array(8))].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x & 31]).join(''); this.h = hash(this.id); this.peers = new Map(); this.reps = new Map(); this.mine = new Map(); this.old = new Map(); this.was = new Map(); this.nid = 1 + rnd() * 30000 | 0; this.box = []; this.rules = { ...RULES }; this.sT = this.wT = this.skyT = this.evT = 0; this.round = 0; this.line = false; this.ready = false; this.on = {}; this.shots = new Map(); this.parts = 1; this.t0 = now(); this.fps = 60;
  }
  // ---------------------------------------------------------------- the line
  /** code: the room. me: { name, ava } */
  async start(code, me) {
    this.code = code; this.name = cleanName(me.name) || 'Spieler'; this.ava = cleanLook(me.ava); const on = { peer: (id, up) => up ? this.come(id) : this.leave(id), state: (id, k, u) => { try { this.hear(id, k, u); } catch (e) { if (!(e instanceof RangeError)) console.error('net', e); } }, event: (id, L) => { if (!Array.isArray(L)) return; for (const e of L.slice(0, 80)) try { this.got(id, e); } catch (x) { console.error('net event', e?.e, x); } }, full: () => this.on.full?.(), line: x => { this.line = x; this.on.line?.(x); } };
    const ask = () => { for (const P of this.peers.values()) if (!P.ok && !P.old && now() - P.asked > 2500) { P.asked = now(); this.hello(P.id, true); } };
    const L = this.link = this.o.link ? this.o.link(this.id, code, on) : window.claude?.use ? new RoomLink(this.id, code, on) : new Mesh(this.id, code, on, this.o.mesh); this.pump = setInterval(() => { ask(); if (!this.ready || document.hidden) this.flush(); }, 120); await L.open();
  }
  /** for tests: several tabs of one browser, with a slow and lossy line in between */
  static tab(o) { return { link: (id, code, on) => new TabLink(id, code, on, o) }; }
  /** where is somebody I could start next to? */
  async meet() { const at = () => { const P = [...this.spots()].filter(P => P.in && P.s.st !== S.dead).sort((a, b) => (a.id === this.host ? -1 : b.id === this.host ? 1 : 0))[0]; return P && { x: P.s.x, y: P.s.y, z: P.s.z }; }; for (let i = 0; i < 20; i++) { const p = at(); if (p || !this.players.some(P => P.in)) return p; await new Promise(f => setTimeout(f, 100)); } return at(); }
  /** into the shared town */
  enter() { if (this.ready) return; const g = this.g; g.systems.unshift(this); g.player.role = 'player'; this.ready = true; this.apply(); if (this.lead) this.tell({ e: 'set', r: this.rules }); this.tell({ e: 'on' }); }
  stop() { if (this.dead) return; this.dead = true; clearInterval(this.pump); const g = this.g, i = g.systems.indexOf(this); if (i >= 0) g.systems.splice(i, 1); for (const id of [...this.peers.keys()]) this.leave(id, true); for (const r of [...this.reps.values()]) r.drop(); this.link?.close(); if (g.player) g.player.role = undefined; for (const e of this.mine.values()) e.nid = 0; this.mine.clear(); if (g.net === this) g.net = null; }
  get players() { return [...this.peers.values()].filter(P => P.ok); }
  /** whoever has been here longest looks after time, weather, rules and jobs */
  get host() { let b = this.t0, h = this.id; for (const P of this.peers.values()) if (P.ok && (P.born < b - 60 || Math.abs(P.born - b) <= 60 && P.id < h)) { b = P.born; h = P.id; } return h; }
  get lead() { return this.host === this.id; }
  come(id) { if (!this.peers.has(id)) this.peers.set(id, { id, h: hash(id), name: '', ok: false, min: Infinity, lt: 0, at: now(), asked: now() }); this.hello(id); }
  hello(to, ask) { this.tell({ e: 'hi', q: ask ? 1 : 0, v: PROTO, n: this.name, a: this.ava, b: Math.round(now() - this.t0), on: this.ready ? 1 : 0, m: this.mic ? 1 : 0 }, to); if (this.lead && this.ready) this.tell({ e: 'set', r: this.rules }, to); }
  /** our microphone was switched on or off */
  mike(on) { this.mic = on; this.box.push([0, { e: 'mic', on: on ? 1 : 0 }]); this.on.list?.(); }
  /** another figure or name from now on */
  redress(me) { this.name = cleanName(me.name) || 'Spieler'; this.ava = cleanLook(me.ava); this.hello(); }
  /** somebody is gone: what they looked after goes to whoever is closest */
  leave(id, quiet) {
    const P = this.peers.get(id); if (!P) return; this.g.jobs?.gone(id); this.peers.delete(id); for (const r of [...this.reps.values()]) if (r.own === id) this.lost(r, P); if (P.ok && !quiet) this.on.left?.(P); this.on.list?.();
  }
  /** no word about this any more because its owner is away: the closest of us keeps it going until they are back */
  lost(r, P) { const e = r.p || r.k; if (this.dead || !e || r.player || r.job) { r.drop(); return; } if (this.closest(e) !== this.id) { r.stale = true; r.seen = now(); return; } this.adopt(r); e.was = P.h + ':' + r.n; this.was.set(e.was, e); }
  /** they are back and speak of something we kept for them: it is theirs again, unless we sit at its wheel by now */
  back(P, n) { const k = P.h + ':' + n, e = this.was.get(k); if (!e) return null; if ((isCar(e) ? e.dead : e.gone) || e.net || e.was !== k) { this.was.delete(k); return null; } if (isCar(e) && this.aboard(e) && this.g.player.seatS === 1) return null; this.was.delete(k); e.was = null; return this.handOver(e, P.id, n); }
  aboard(k) { return this.g.player?.inCar === k; }
  closest(e) { if (isCar(e) && this.aboard(e)) return this.id; const c = isCar(e) ? e.p : e.pos, me = this.g.player.pos; let d = Math.hypot(c.x - me.x, c.z - me.z), id = this.id; for (const P of this.spots()) { const q = Math.hypot(c.x - P.s.x, c.z - P.s.z); if (q < d) { d = q; id = P.id; } } return id; }
  // ---------------------------------------------------------------- names for things
  /** the number under which one of our own people or cars is known to the others */
  num(e) { if (e.nid && this.mine.get(e.nid) === e) return e.nid; do { this.nid = this.nid % 65000 + 1; } while (this.mine.has(this.nid)); e.nid = this.nid; this.mine.set(this.nid, e); return this.nid; }
  /** anything -> [owner, number] */
  ref(e) { if (!e || (isCar(e) ? e.dead : e.gone)) return null; if (e.net) { const P = this.peers.get(e.net.own); return P ? [P.h, e.net.n] : null; } return [this.h, this.num(e)]; }
  byRef(r) { if (!Array.isArray(r)) return null; const o = this.old.get(r[0] + ':' + r[1]); if (r[0] === this.h) return this.mine.get(r[1]) || o || null; for (const P of this.peers.values()) if (P.h === r[0]) { const q = this.reps.get(P.id + ':' + r[1]); return q?.k || q?.p || o || null; } return o || null; }
  rep(id, n) { return this.reps.get(id + ':' + n); }
  forget(r) { const k = r.own + ':' + r.n; if (this.reps.get(k) === r) this.reps.delete(k); }
  /** the old name of something that changed hands stays valid for a moment: news that are still on the way use it */
  alias(h, n, e) { const k = h + ':' + n; this.old.set(k, e); setTimeout(() => { if (this.old.get(k) === e) this.old.delete(k); }, 3000); }
  /** one of ours leaves the world */
  bye(e) { if (e.nid && this.mine.get(e.nid) === e) { this.mine.delete(e.nid); if (!e.given) this.tell({ e: 'go', n: e.nid }); e.nid = 0; } }
  // ---------------------------------------------------------------- talking
  tell(o, to = 0) { if (this.ready || o.e === 'hi') this.box.push([to, o]); }
  flush() { if (!this.box.length || !this.link) return; const by = new Map(); for (const [to, o] of this.box) { if (!by.has(to)) by.set(to, []); by.get(to).push(o); } this.box.length = 0; for (const [to, L] of by) for (let i = 0; i < L.length; i += 40) this.link.send(L.slice(i, i + 40), to || undefined); }
  head() { return new Out(1300).u32(now()); }
  /** where the others are, as far as we know */
  *spots() { for (const P of this.peers.values()) if (P.ok && P.s && now() - P.T < 6000) yield P; }
  /** is one of the others that close? */
  watched(x, z, r) { for (const P of this.spots()) if (Math.hypot(P.s.x - x, P.s.z - z) < r) return P; return null; }
  /** would one of the others notice something popping up or vanishing here? */
  sees(x, y, z, near = 50, far = 130) { for (const { s } of this.spots()) { const dx = x - s.x, dy = y - s.y - .8, dz = z - s.z, d = Math.hypot(dx, dz); if (d < near) return true; if (d > far) continue; const a = s.yaw + (s.ey ?? 0); if (Math.sin(a) * dx + Math.cos(a) * dz < d * .5) continue; if (!this.g.phys.ray(s.x, s.y + 1.8, s.z, dx / d, dy / d, dz / d, d - 2, WLD)) return true; } return false; }
  send() {
    const g = this.g, me = g.player, t = now(), room = this.link.kind === 'room', ref = e => this.ref(e); if (!me || !this.peers.size) return; const C = g.control; me.eyeYaw = wrap(C.yaw - me.yaw); me.eyePitch = C.pitch - .12;
    if (t - this.sT > (room ? 80 : 48)) { this.sT = t; const o = this.head(); putPerson(o, me, this.num(me), ref); const k = me.inCar; if (k && !k.net) putCar(o, k, this.num(k)); this.link.state(0, o.bytes); }
    if (t - this.wT < (room || this.thin ? 160 : 110)) return; this.wT = t; this.round++; const L = [], pos = [...this.spots()].map(P => P.s); if (!pos.length) return; const near = (x, z) => { let d = 1e9; for (const s of pos) d = Math.min(d, Math.hypot(s.x - x, s.z - z)); return d; };
    for (const k of g.cars) { if (k.net || k.dead || k === me.inCar) continue; const d = near(k.p.x, k.p.z); if (d > 185) continue; if (k.b.isSleeping() && !k.driver && (this.num(k) + this.round) % 6 && t - (k.saidT || 0) < 900) continue; L.push([d - (k.mine ? 60 : 0), 2, k]); } for (const p of g.people) { if (p.net || p.gone || p.local || p === me) continue; const c = p.inCar, d = near(p.pos.x, p.pos.z); if (d > (c ? 185 : 115) || c?.net?.stale) continue; L.push([d + (c ? .5 : 0) - (p.role ? 60 : 0), 1, p]); }
    L.sort((a, b) => a[0] - b[0]); let o = this.head(), part = 1; const cap = room ? 1400 : 1130, most = room ? 2 : 4; for (const [, kind, e] of L) { if (o.n + (kind === 2 ? 52 : 40) > cap) { this.link.state(part++, o.bytes.slice()); if (part > most) { o = null; break; } o = this.head(); } if (kind === 2) { putCar(o, e, this.num(e)); e.saidT = t; } else putPerson(o, e, this.num(e), ref); } if (o) { this.link.state(part, o.bytes); part++; } for (let i = part; i < this.parts; i++) this.link.state(i, this.head().bytes); this.parts = part;
  }
  // ---------------------------------------------------------------- listening
  hear(id, kind, u) {
    const P = this.peers.get(id); if (!P?.ok || this.dead) return; const i = new In(u), sent = i.u32(), t = now(), d = t - sent; P.min = d - P.min > 2500 ? d : Math.min(d, P.min + (t - (P.lt || t)) * .0004); P.lt = t; const T = t - clamp(d - P.min + this.link.rtt(id) / 2, 0, 700), me = this.g.player.pos; P.heard = t; let first = kind === 0;
    while (i.left > 3) { const k = i.u8(), s = k === 1 ? getPerson(i) : k === 2 ? getCar(i) : null; if (!s) return; if (first && k === 1) { if (T < P.T - 1) return; P.s = s; P.T = T; P.n = s.n; first = false; } if (!this.ready) continue; const key = id + ':' + s.n, dist = Math.hypot(s.x - me.x, s.z - me.z); let r = this.reps.get(key); if (r && r.kind !== k) { r.drop(); r = null; } const keep = r?.k && this.aboard(r.k); if (dist > (r ? OUT : IN) && !keep) { r?.drop(); continue; } if (r && T < r.T - 1) continue; if (!r) { r = this.orphan(P, s, k) || this.back(P, s.n) || new (k === 1 ? Puppet : Ghost)(this, id, s); this.reps.set(key, r); } r.stale = false; r.feed(s, T); if (!r.p && !r.k) r.make().catch(e => console.error('net make', e)); }
  }
  /** a thing changed hands: the body standing here already is the same one */
  orphan(P, s, kind) { for (const r of this.reps.values()) if (r.stale && r.kind === kind && (r.p || r.k) && r.s.m === s.m && Math.hypot(r.s.x - s.x, r.s.z - s.z) < 7) { this.forget(r); r.own = P.id; r.n = s.n; r.stale = false; return r; } return null; }
  /** ours from now on */
  adopt(r, quiet) {
    const g = this.g; this.forget(r); r.gone = true; if (r.k) { const k = r.k, s = r.s, D = k.driver; r.k = null; k.net = null; k.keep = false; k.aim = null; if (quiet) return; k.mine = !!s.owned || this.aboard(k); if (k.mine) { k.throttle = k.brake = 0; k.hand = k.driver ? 0 : 1; return; } if (s.civil && D && !D.net?.player && !k.wrecked) { const n = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)); if (n) { k.civil = true; const E = new Driver(g, k, new Path(n.e, 0, clamp(n.s, 0, Math.max(0, n.e.L - 7)))); E.out = m => g.folk?.leaveCar(m, 'flee'); return; } } if (k.wrecked) { k.civil = true; k.wreckT = Math.min(k.wreckT ?? k.age, k.age); } else k.parked = true; return; }
    const p = r.p; if (!p) return; r.p = null; p.net = null; delete p.hurt; p.keep = false; p.friend = p.mate = undefined; p.exact = false; p.max = 100; p.want.yaw = null; p.anim.look = null; if (p.role) { p.hostile = false; p.weapon?.dispose(); p.weapon = null; } p.role = undefined; p.civil = true; if (!quiet && !p.inCar && !p.dead) g.folk?.adopt(p, 'walk');
  }
  /** and the other way round: somebody else looks after it now */
  handOver(e, id, n) { const car = isCar(e), o = new Out(80); if (car) putCar(o, e, n); else putPerson(o, e, n, x => this.ref(x)); const i = new In(o.bytes); i.u8(); const s = car ? getCar(i) : getPerson(i), q = new (car ? Ghost : Puppet)(this, id, s); if (e.nid) { this.alias(this.h, e.nid, e); this.mine.delete(e.nid); e.nid = 0; } q.seen = now(); q.take(e); this.reps.set(id + ':' + n, q); return q; }
  /** we are about to take something away. If one of the others still has it in view it becomes theirs */
  pass(e) { const car = isCar(e), c = car ? e.p : e.pos, P = this.watched(c.x, c.z, car ? 150 : 90); if (!P || !e.nid || e.net) return false; const L = [e.nid]; e.given = true; if (car) for (const s in e.seat) { const m = e.seat[s]; if (m?.nid && !m.net) { m.given = true; L.push(m.nid); } } this.tell({ e: 'gi', L, to: P.id }); return true; }
  /** the wheel of a strange car, or the arm of a strange driver, is ours */
  claim(e) { const r = e.net; if (!r || r.player) return false; const P = this.peers.get(r.own); if (P) this.alias(P.h, r.n, e); this.adopt(r, true); e.saidT = 0; if (isCar(e)) e.mine = true; this.claims = (this.claims || []).filter(c => now() - c.t < 3000); if (P) { this.claims.push({ t: now(), h: P.h, n: r.n, e }); this.tell({ e: 'cl', r: [P.h, r.n], as: this.num(e) }); } return true; }
  // ---------------------------------------------------------------- every frame
  update(s, dt) {
    if (this.dead || !this.link) return; const g = this.g, t = now(); g.slow = 1; g.stopT = 0; this.thin = this.link.kind === 'web' && [...this.peers.keys()].some(id => this.link.how(id) !== 'direkt'); if (this.lead !== this.led) { this.led = this.lead; if (this.led) this.apply(); this.on.list?.(); }
    const gap = t - (this.uT ?? t); this.uT = t; if (gap > 700) { for (const r of this.reps.values()) r.seen += gap; for (const P of this.peers.values()) P.heard += gap; }   // it was us who slept
    const max = this.thin ? 5500 : 3500; for (const r of [...this.reps.values()]) { const old = t - (r.seen || t); if (old > max && (!r.stale || old > 7000)) { const P = this.peers.get(r.own); if (r.k && this.aboard(r.k) || P && !r.stale && t - P.heard > max - 300) this.lost(r, P || { h: hash(r.own) }); else r.drop(); continue; } if (r.p) r.update(dt); }
    if (this.led && t - this.skyT > 2500) { this.skyT = t; this.tell({ e: 'sky', t: r3(g.phys.t), ...(g.jobs?.sky ? {} : { h: r3(g.hour), r: r3(g.rainT), z: g.holdTime ? 1 : 0 }) }); } this.send(); for (const [w, L] of this.shots) if (t - L.t > 90) { this.shots.delete(w); this.tell({ e: 'sh', n: this.num(w.who), w: w.kind, L: L.p }); } if (t - this.evT > (this.link.kind === 'room' ? 90 : 45)) { this.evT = t; this.flush(); }
  }
  /** how many of theirs are around, so that two towns together are not twice as full */
  count(kind) { let n = 0; const me = this.g.player.pos; for (const r of this.reps.values()) if (r.kind === kind && !r.stale && (kind === 1 ? r.p && !r.p.role && !r.p.inCar && !r.p.dead && Math.hypot(r.s.x - me.x, r.s.z - me.z) < 90 : r.s.civil && Math.hypot(r.s.x - me.x, r.s.z - me.z) < 170)) n++; return n; }
  // ---------------------------------------------------------------- what we do, told to the others
  far(p) { return !this.ready || !this.watched(p.x, p.z, 190); }
  act(p, name, o) { if (p.net || this.far(p.pos)) return; const q = {}; for (const k of ACT) if (typeof o[k] === 'number') q[k] = r3(o[k]); if (o.path) q.path = o.path.map(([t, v]) => [r3(t), arr(v)]); if (o.hands) q.hands = [...arr(o.hands), r3(o.hands.nx), r3(o.hands.nz)]; if (o.one) q.one = 1; if (o.free) q.free = 1; this.tell({ e: 'act', n: this.num(p), a: name, o: q, y: r3(p.yaw) }); }
  leapt(p) { if (!p.net && !this.far(p.pos)) this.tell({ e: 'jp', n: this.num(p), v: arr(p.vel) }); }
  entering(p, car, s) { if (p.net) return; const c = this.ref(car); if (c) this.tell({ e: 'in', n: this.num(p), c, s }); }
  /** hand on the door: from here on the car listens to him, and so does whoever sits in his way */
  boarding(p, car, s, was) { if (p.net) return; if (p !== this.g.player) return; if (was?.net) this.claim(was); if (s === 1 && car.net && !this.mates(car)) this.claim(car); }
  mates(k) { return Object.values(k.seat).some(m => m?.mate); }
  /** the seat for one more: the wheel if it is free or in the hands of a stranger, else the place beside a friend */
  seatFor(k) { const a = k.seat[1], b = k.seat[-1]; return !a?.mate && !(a === this.g.player) ? 1 : !b?.mate ? -1 : 0; }
  leaving(p) { if (!p.net) this.tell({ e: 'ex', n: this.num(p) }); }
  onEntered(p, k) { if (p === this.g.player && p.seatS === 1 && k.net) this.claim(k); }
  shot(w, to) { if (!to || w.who.net || w.who.local || this.far(w.who.pos)) return; let L = this.shots.get(w); if (!L) { L = { t: now(), p: [] }; this.shots.set(w, L); } if (L.p.length < 12) L.p.push(arr(to)); }
  rocket(w, m, d) { if (!w.who.net && !w.who.local) this.tell({ e: 'rk', n: this.num(w.who), p: arr(m), d: arr(d) }); }
  punched(w, i) { if (!w.who.net && !w.who.local && !this.far(w.who.pos)) this.tell({ e: 'pu', n: this.num(w.who), i }); }
  reloaded(w) { if (w.who === this.g.player && !this.far(w.who.pos)) this.tell({ e: 'rl', n: this.num(w.who) }); }
  dropped(kind, p, n) { if (!this.far(p)) this.tell({ e: 'dr', k: kind, p: arr(p), c: n | 0 }); }
  shoved(p, x, z, into, by) { const t = now(); if (!by || by.net || t - (p.shT || 0) < 300) return; p.shT = t; this.tell({ e: 'sv', n: p.net.n, v: [r3(x), 0, r3(z)], i: r3(into), by: this.ref(by) }, p.net.own); }
  boom(p, R, by, car, it) { this.tell({ e: 'bo', p: arr(p), R: r3(R), by: by?.pos ? this.ref(by) : null, c: car && this.ref(car), it }); }
  dent(k, L, d, hard) { if (k.net || hard < 1.2 || this.far(k.p)) return; this.tell({ e: 'de', n: this.num(k), L: arr(L), d: arr(d), h: r3(hard) }); }
  /** our bullet or fist met one of their cars */
  carHit(k, o) { const r = k.net; if (r) this.tell({ e: 'ch', n: r.n, ...o }, r.own); }
  emote(id) { this.tell({ e: 'em', i: id }); }
  /** a photo was taken, with or without a flash */
  snapped(f) { if (!this.far(this.g.player.pos)) this.tell({ e: 'ph', f: f ? 1 : 0 }); }
  /** the lamp of a friend's telephone shines here too while ours is dark; the closest one wins */
  beam(U, night) { let b = null, d = 45; const c = this.g.cam.position; for (const r of this.reps.values()) if (r.cell && r.lk > .02) { const e = r.cell.eye.distanceTo(c); if (e < d) { d = e; b = r; } } return !!b && b.beam(U, night); }
  onDeath(p, kind, by) { if (p === this.g.player) this.tell({ e: 'rip', by: by ? this.ref(by) : null, k: kind }); }
  /** skin of a puppet was hit: show it at once, let its owner decide what it does to them */
  hurt(p, dmg, { p: at, dir, bone, force = 0, kind = 'hit', by, silent } = {}) {
    const g = this.g, r = p.net; if (!r || p.dead) return; if (dir) { const f = Math.sin(p.yaw), h = Math.cos(p.yaw), k = clamp(dmg / 14, .25, 1.6); p.flinch.v[0] += (dir.x * f + dir.z * h) * 7 * k; p.flinch.v[1] -= (dir.x * h - dir.z * f) * 7 * k; } if (['fall', 'crash', 'drown'].includes(kind) || !by || by.net) return; r.hitT = now(); r.hitK = kind; r.hitBy = by; if (kind === 'blast') return; const mate = r.player && by.player; if (mate && !this.rules.pvp && kind !== 'car') return; p.human.flush.value = Math.min(1, p.human.flush.value + dmg * .01); if (!silent && dmg > 2) g.onPain?.(p, dmg, kind); if (!mate) for (const s of g.systems) if (s !== this) s.onHurt?.(p, dmg, kind, by);
    this.tell({ e: 'hu', n: r.n, d: r3(dmg), k: kind, b: bone, f: Math.round(force), v: dir && arr(dir), p: at && arr(at), by: this.ref(by) }, r.own); if (force > 130 && dir) { p.ragdoll({ impulse: { bone: bone || 'chest', v: { x: dir.x * force, y: dir.y * force + force * .25, z: dir.z * force }, p: at } }); r.fallT = g.t + .7; }
  }
  /** its owner says it did not survive that. Was it us? */
  died(r) { const p = r.p; if (r.told || !p) return; r.told = true; if (r.hitBy === this.g.player && now() - r.hitT < 6000) { this.g.hud?.hitmark?.(true); this.g.onDeath(p, r.hitK, r.hitBy); } }
  // ---------------------------------------------------------------- what they did
  got(id, m) {
    const g = this.g, P = this.peers.get(id); if (!P || !m || typeof m !== 'object' || this.dead) return; if (m.e === 'hi') { if (m.q) this.hello(id); if (m.v !== PROTO) { if (!P.old) { P.old = true; this.on.old?.(cleanName(m.n) || 'Jemand', m.v > PROTO); } return; } const fresh = !P.ok, was = P.ava && JSON.stringify(P.ava); P.name = cleanName(m.n) || 'Spieler'; P.ava = cleanLook(m.a); P.born = now() - (num(m.b, 0, 1e9) || 0); P.ok = true; P.in = !!m.on; P.mic = !!m.m; if (fresh) this.on.joined?.(P); else if (was !== JSON.stringify(P.ava)) this.rep(id, P.n)?.drop(); this.on.list?.(); return; } if (!P.ok) return; if (m.e === 'on') { P.in = true; this.on.list?.(); return; } if (m.e === 'mic') { P.mic = !!m.on; this.on.list?.(); return; } if (m.e === 'set') { if (id === this.host) this.obey(m.r); return; } if (!this.ready) return; const r = Number.isInteger(m.n) ? this.rep(id, m.n) : null, p = r?.p, k = r?.k;
    switch (m.e) {
      case 'sky': if (id === this.host) { const h = num(m.h, 0, 24), t = num(m.t, 0, 1e7), q = num(m.r, 0, 1); const own = g.jobs?.sky; if (h >= 0 && !own && Math.abs(h - g.hour) > .02) g.hour = h; if (q >= 0 && !own) g.rainT = q; g.rainN = 1e9; if (t >= 0) { const d = t + this.link.rtt(id) / 2000 - g.phys.t; g.phys.t += Math.abs(d) > 1.5 ? d : d * .2; } if (!own && 'z' in m) g.holdTime = !!m.z; } break;
      case 'act': if (p && !p.inCar && p.state !== 'rag' && clips[m.a] && m.o) { const o = {}; for (const c of ACT) if (Number.isFinite(num(m.o[c], -20, 60))) o[c] = m.o[c]; if (m.o.path) { o.path = m.o.path.slice(0, 8).map(([t, v]) => [clamp(+t || 0), vec(v)]); if (o.path.length < 2 || o.path.some(q => !q[1] || Math.hypot(q[1].x - p.pos.x, q[1].z - p.pos.z) > 9)) break; o.path[0][1] = { x: p.pos.x, y: p.pos.y, z: p.pos.z }; } const H = m.o.hands; if (Array.isArray(H) && H.length === 5 && H.every(x => Number.isFinite(num(x)))) o.hands = { x: H[0], y: H[1], z: H[2], nx: H[3], nz: H[4] }; o.one = !!m.o.one; o.free = !!m.o.free; if (p.state === 'swim') p.solid(true); p.yaw = num(m.y, -10, 10) || 0; p.act(m.a, o); r.far = 0; } break;
      case 'jp': { const v = vec(m.v, -30, 30); if (p && v && p.state === 'foot' && !p.inCar) p.leap(Math.hypot(v.x, v.z), v); break; }
      case 'in': if (p && !p.inCar && p.state !== 'rag') { const c = this.byRef(m.c); if (c?.seat && Math.hypot(c.p.x - p.pos.x, c.p.z - p.pos.z) < 14) { if (p.state === 'act' || p.state === 'air') p.state = 'foot'; p.enter(c, [1, -1, 2, -2].includes(m.s) ? m.s : -1); r.off = 0; } } break;
      case 'ex': if (p?.inCar && !p.ent) { p.leave(); r.off = 0; } break;
      case 'sh': if (p && Array.isArray(m.L)) { const L = m.L.slice(0, 12).map(v => vec(v)).filter(Boolean); if (L.length) { r.s.arm = Math.max(0, ARMS.indexOf(m.w)); r.shoot(L); } } break;
      case 'rk': { const a = vec(m.p), d = vec(m.d, -1.1, 1.1); if (p && a && d) p.weapon?.launched?.(a, d); break; }
      case 'pu': if (p && p.state === 'foot' && !p.inCar) { r.s.arm = 0; r.arm(); p.weapon?.shownPunch?.(m.i | 0); } break;
      case 'rl': if (p?.weapon?.d.mag) p.weapon.rl = p.weapon.d.reload; break;
      case 'dr': { const a = vec(m.p); if (a && ARMS.includes(m.k) && m.k !== 'fist') g.pickups?.gun(m.k, a, clamp(m.c | 0, 1, 200)); break; }
      case 'sv': { const q = this.mine.get(m.n), v = vec(m.v, -1.1, 1.1); if (q?.pos && v && !isCar(q)) q.shove(v.x, v.z, clamp(num(m.i, 0, 20) || 0, 0, 9), this.byRef(m.by)); break; }
      case 'bo': { const a = vec(m.p); if (!a) break; g.explode(a, clamp(num(m.R, 1, 12) || 7, 1, 12), this.byRef(m.by), this.byRef(m.c), { net: true, it: Number.isInteger(m.it) ? m.it : undefined }); break; }
      case 'de': { const L = vec(m.L, -4, 4), d = vec(m.d, -1.5, 1.5), h = num(m.h, 0, 60); if (k && L && d && h && g.t - (k.dentT ?? -9) > .35) k.dented(L, d, h); break; }
      case 'em': if (typeof m.i === 'string') this.on.emote?.(P, m.i.slice(0, 16), this.rep(id, P.n)?.p); break;
      case 'ph': { const q = this.rep(id, P.n), c = q?.cell; if (!c) break; g.audio?.shutter(c.eye); if (m.f) g.fx?.flash(c.lens, 0xfff4e4, 15, .16, 24); break; }
      case 'rip': { const by = this.byRef(m.by); this.on.rip?.(P, by === g.player ? this : by?.mate ? this.peers.get(by.mate) : null, m.k); break; }
      case 'go': r?.drop(); break; case 'gi': if (Array.isArray(m.L)) for (const n of m.L.slice(0, 6)) { const q = this.rep(id, n); if (!q || q.player) continue; if (m.to === this.id && (q.p || q.k)) this.adopt(q); else { q.stale = true; q.seen = now(); } } break;
      case 'cl': this.taken(P, m); break;
      case 'ch': { const c = this.mine.get(m.n); if (!isCar(c) || c.dead) break; const d = num(m.d, 0, 400) || 0, by = this.rep(id, P.n)?.p; c.hp -= d; if (d) c.killer = by; if (Number.isInteger(m.w) && c.w[m.w]) c.w[m.w].flat = true; if (Number.isInteger(m.g) && m.g > 0 && m.g < 5) c.breakGlass(m.g); g.onCarHit?.(c, by, true); break; }
      case 'hu': this.wound(P, m); break; default: this.on.other?.(P, m);
    }
  }
  /** somebody took over a car or a person */
  taken(P, m) {
    if (!Array.isArray(m.r) || !Number.isInteger(m.as)) return; const me = this.g.player, c = this.claims?.find(c => c.h === m.r[0] && c.n === m.r[1] && now() - c.t < 3000); if (c && !(isCar(c.e) ? c.e.dead : c.e.gone) && !c.e.net) { if (this.id < P.id) return; if (this.aboard(c.e)) me.leave(true); this.handOver(c.e, P.id, m.as); return; }   // both reached for it at the same moment
    const e = this.byRef(m.r); if (!e || e === me) return; if (!e.net) { if (isCar(e) && this.aboard(e) && me.seatS === 1) return; this.handOver(e, P.id, m.as); return; } const r = e.net; if (r.player) return; this.alias(m.r[0], m.r[1], e); this.forget(r); r.own = P.id; r.n = m.as; r.T = r.seen = now(); r.stale = false; this.reps.set(P.id + ':' + m.as, r);
  }
  /** one of ours was hit on their screen */
  wound(P, m) {
    const g = this.g, p = this.mine.get(m.n); if (!p?.pos || p.dead || isCar(p)) return; const by = this.byRef(m.by), mate = p === g.player && (!by || by.net?.player), dir = vec(m.v, -1.5, 1.5) || undefined, at = vec(m.p) || undefined; let d = clamp(num(m.d, 0, 999) || 0, 0, 400); const kind = ['shot', 'fist', 'car', 'hit'].includes(m.k) ? m.k : 'hit'; if (mate && !this.rules.pvp) d = 0; if (kind === 'car') { if (g.t - (p.carT ?? -9) < 1 || p.inCar) return; p.carT = g.t; const into = clamp((clamp(+m.d || 0, 0, 999) / 2.1) ** .645 + 2, 2, 30); if (d) p.hurt(d, { kind, by, dir, silent: true }); if (dir) p.vel.set(p.vel.x + dir.x * into * .35, Math.max(p.vel.y, 0) + clamp(into * .14, .3, 3), p.vel.z + dir.z * into * .35); if (p.state !== 'rag' && !p.busy) p.ragdoll({ tone: .9 }); g.sfx('runover', p.pos, .7, 1, 7); return; }
    if (!d && mate) return; p.hurt(d, { p: at, dir, bone: typeof m.b === 'string' && p.human.model.def.idx[m.b] !== undefined ? m.b : 'chest', force: clamp(num(m.f, 0, 900) || 0, 0, 400), kind, by });
  }
  // ---------------------------------------------------------------- rules of the room
  obey(r) { if (!r || typeof r !== 'object') return; for (const k in RULES) { const v = num(r[k], -1, 24); if (Number.isFinite(v)) this.rules[k] = v; } this.apply(); }
  rule(k, v) { if (!this.lead || !(k in RULES)) return; this.rules[k] = v; this.apply(); this.tell({ e: 'set', r: this.rules }); this.skyT = 0; }
  apply() { if (!this.ready) return; const g = this.g, r = this.rules; g.traffic.k = r.cars; g.folk.k = r.folk; g.police.on = r.law > 0; if (!r.law) g.police.reset(); if (this.lead) { if (r.time >= 0) { g.hour = r.time; g.holdTime = true; } else g.holdTime = false; if (r.rain >= 0) { g.rainT = r.rain; g.rainN = 1e9; } else if (g.rainN > 1e6) { g.rainT = 0; g.rainN = 200 + rnd() * 300; } } for (const q of this.reps.values()) if (q.player && q.p) q.p.friend = !r.pvp; g.jobs?.tune(); this.on.rules?.(); }
}
