// Möwe Taxi: a real car with a real driver. It comes to the kerb, waits, drives the streets with everybody else, and costs money.
import { edge, nearest, lanePt, laneYaw, route, Path, Line, NA, NS } from '../game/roads.js';
import { seen } from '../game/traffic.js';
import { ground, warp } from '../world/layout.js';
import { spot } from '../game/missions.js';
import { clamp, rnd } from '../core/m.js';
const TOP = 14.5, flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), km = d => d > 950 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.max(10, Math.round(d / 10) * 10)} m`;
/** where people want to go */
export function places(g) {
  const L = [], M = g.missions, W = g.control?.way, Ga = g.w?.city?.garage; if (W) L.push({ n: 'Dein Ziel', x: W.x, z: W.z, c: '#d78bff' }); if (M?.goalP && !M.goalP.follow) L.push({ n: 'Zum Auftrag', x: M.goalP.x, z: M.goalP.z }); if (Ga) { const q = Ga.at(3, 0, 11); L.push({ n: 'Garage', x: q.x, z: q.z, c: 'var(--teal)' }); } const p = spot(30, 109), s = spot(38, 85.4), h = spot(405, 96), n = spot(-60, -404); L.push({ n: 'Strand', x: p.x, z: p.z, c: 'var(--blue)' }, { n: 'Pfandhaus Gierig', x: s.x, z: s.z, c: 'var(--teal)' }, { n: 'Hafen', x: h.x, z: h.z, c: 'var(--blue)' }, { n: 'Nordstadt', x: n.x, z: n.z, c: 'var(--chalk)' }); const me = g.player.pos; return L.filter((p, i) => flat(p, me) > 45 && !L.some((o, j) => j < i && flat(o, p) < 30));
}
/** the kerb next to a world point: on the side of the street where the point is */
export function kerb(x, z) { let q = nearest(x, z); if (!q) return null; if (q.off < 0) { const n = q.e.to; q = { e: edge(n[0], n[1], (q.e.d + 2) % 4), s: q.e.L - q.s, off: -q.off, d: q.d }; } const e = q.e, lane = e.lanes.length - 1, s = clamp(q.s, Math.min(9, e.L / 2), Math.max(e.L / 2, e.L - 16)), [px, pz] = warp(...lanePt(e, e.lanes[lane], s)); return { e, lane, s, d: q.d, x: px, z: pz }; }
/** which streets to take, without turning round in the road unless it ends */
export function plan(a, sa, b, sb) {
  if (a === b && sb > sa + 10) return { list: [], len: sb - sa }; const D = new Map([[a, a.L - sa]]), P = new Map(), done = new Set(); for (; ;) { let e = null, d = 1e9; for (const [k, v] of D) if (!done.has(k) && v < d) { d = v; e = k; } if (!e) return null; done.add(e); const [i, j] = e.to, N = []; for (const t of [0, 1, 3]) { const n = edge(i, j, (e.d + t) % 4); if (n) N.push([n, t ? 26 : 14]); } if (!N.length) { const n = edge(i, j, (e.d + 2) % 4); if (n) N.push([n, 30]); } for (const [n, w] of N) { if (n === b) { const list = [n]; for (let q = e; q !== a; q = P.get(q)) list.unshift(q); return { list, len: d + w + sb }; } const c = d + w + n.L; if (c < (D.get(n) ?? 1e9)) { D.set(n, c); P.set(n, e); } } }
}
export class Cab {
  constructor(ph) { this.ph = ph; this.g = ph.g; this.st = ''; this.k = null; this.to = null; }
  get busy() { return !!this.st && this.st !== 'off'; }
  get in() { return !!this.k && this.g.player?.inCar === this.k; }
  /** the nearest street, or nothing when it is too far off */
  spot() { const p = this.g.player.pos, q = kerb(p.x, p.z); return q && q.d < 48 && Math.abs(ground(q.x, q.z) - p.y) < 9 ? q : null; }
  async come(q) {
    const g = this.g, T = g.traffic; this.st = 'call'; this.at = q; let best = null; for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) for (let d = 0; d < 4; d++) { const e = edge(i, j, d); if (!e || e.L < 24) continue; for (const s of [6, e.L * .5]) { const lane = e.lanes.length - 1, [x, z] = warp(...lanePt(e, e.lanes[lane], s)), D = Math.hypot(x - q.x, z - q.z); if (D < 45 || D > 170 || flat({ x, z }, g.player.pos) < 60) continue; const r = plan(e, s, q.e, q.s); if (!r || r.len > 420 || best && r.len >= best.len) continue; if (g.cars.some(k => Math.hypot(k.p.x - x, k.p.z - z) < 11)) continue; const y = ground(x, z); if (seen(g, x, y, z)) continue; best = { e, s, lane, x, y, z, ...r }; } } if (!best) { this.st = 'late'; this.n = (this.n || 0) + 1; if (this.n > 12) { this.n = 0; this.st = ''; g.hud.tip('Das Taxi kommt nicht durch. Versuch es gleich noch mal.', 5); return; } g.after(1.5, () => { if (this.st === 'late') this.come(this.spot() || q); }); return; } this.n = 0;
    while (T.busy) await new Promise(f => setTimeout(f, 60)); const k = await T.make('taxi', best.e, best.lane, best.s, best.x, best.y, best.z, { who: 'm2', ai: { cruise: TOP } }); if (!k) { this.st = ''; return; } this.k = k; k.keep = true; k.cab = this; k.driver.voice = 1; k.driver.keep = true; k.ai.path = new Path(best.e, best.lane, best.s, best.list); k.ai.s = 0; k.ai.lost = () => this.again(); this.re = 0; this.st = 'come'; this.t = 0; g.hud.blip('cab', { ref: k, c: '#f0b414', t: 'T', edge: true }); g.hud.tip('Das Taxi kommt. Stell dich an die Straße.', 6);
  }
  /** pushed off his way: a new one, from where he is now */
  again() { const k = this.k, t = this.st === 'come' ? this.at : this.end; if (!k || !t || this.t < (this.re || 0)) return false; this.re = this.t + 1.5; const n = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)), s = clamp(n.s, 0, Math.max(0, n.e.L - 7)), r = plan(n.e, s, t.e, t.s); k.ai.path = new Path(n.e, n.e.lanes.length - 1, s, r?.list ?? null); k.ai.s = 0; return true; }
  far(p) { const q = this.route(p); return km(q ? q.len : flat(p, this.g.player.pos)); }
  cost(p) { const q = this.route(p); return Math.round((20 + (q ? q.len : flat(p, this.g.player.pos)) * .12) / 5) * 5; }
  route(p) { const k = this.k, t = kerb(p.x, p.z); if (!k || !t) return null; const n = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)); const r = plan(n.e, n.s, t.e, t.s); return r && { ...r, from: n, end: t }; }
  /** he has told the driver where to go */
  ride(p) { const g = this.g, k = this.k, r = this.route(p); if (!r || !this.in) return; this.price = this.cost(p); if (g.stats.cash < this.price) { g.hud.tip('Dafür reicht dein Geld nicht.', 3); return; } this.to = p; this.end = r.end; const lane = Math.min(r.from.e.lanes.length - 1, Math.abs(r.from.off - r.from.e.lanes[0]) < 1.6 ? 0 : 1); k.ai.path = new Path(r.from.e, lane, r.from.s, r.list); k.ai.s = 0; k.ai.halt = 0; k.ai.law = 1; this.st = 'ride'; this.t = this.re = 0; this.talked = false; g.audio.say(k.driver && this.wet ? 'pd_4' : 'pd_2', k.driver, { main: 0 }); this.ph.ui.draw('cab'); if (!g.control.way) g.hud.way({ x: r.end.x, z: r.end.z }, '#f0b414'); }
  left() { const k = this.k, e = this.end; if (!k || !e) return ''; const r = plan(...this.here(), e.e, e.s); return km(r ? r.len : flat(k.p, e)); }
  here() { const k = this.k, n = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)); return [n.e, n.s]; }
  /** straight there, in the dark */
  skip() { const g = this.g, k = this.k, e = this.end; if (this.st !== 'ride' || !e || this.fading) return; this.fading = true; g.hud.fade(1, .45, () => { this.fading = false; if (this.k !== k || !this.in) { g.hud.fade(0, .4); return; } const s = Math.max(1, e.s - 6), [x, z] = warp(...lanePt(e.e, e.e.lanes[e.lane], s)), y = laneYaw(e.e, s); g.traffic.clear(x, z, 9); k.reset(x, ground(x, z) + .08, z, y); k.b.setLinvel({ x: 0, y: 0, z: 0 }, true); k.b.setAngvel({ x: 0, y: 0, z: 0 }, true); k.ai.path = new Path(e.e, e.lane, s, []); k.ai.s = 0; g.hour = (g.hour + .15) % 24; g.control.wasCar = null; g.control.off = 0; g.pipe.cut(); g.hud.fade(0, .7); }); }
  /** let me out here */
  halt() { if (this.st !== 'ride' || !this.in) return; const k = this.k, q = kerb(k.p.x + k.fwd.x * 14, k.p.z + k.fwd.z * 14); this.stopNow = true; this.end = q || this.end; }
  free() { const g = this.g, k = this.k; g.hud.blip('cab', null); if (!g.control.way && this.end) g.hud.way(g.missions?.goalP || null); this.st = ''; this.to = null; this.end = null; this.k = null; this.stopNow = false; if (!k || k.dead) return; k.cab = null; k.keep = false; if (k.ai) { k.ai.lost = null; const n = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)); k.ai.path = new Path(n.e, n.e.lanes.length - 1, clamp(n.s, 0, Math.max(0, n.e.L - 7))); k.ai.s = 0; k.ai.halt = 0; k.ai.cruise = 11; } }
  // ---------------------------------------------------------------- every frame
  update(dt) {
    const g = this.g, k = this.k, me = g.player; if (!k || !this.busy) return; this.t += dt; if (k.dead || k.wrecked || !k.driver || k.driver.dead || k.sub > .6) { this.free(); return; } const A = k.ai; if (!A) return; const stop = (x, z) => { const dx = x - k.p.x, dz = z - k.p.z, al = dx * k.fwd.x + dz * k.fwd.z, D = Math.hypot(dx, dz); A.cruise = D < 46 ? Math.min(TOP, Math.sqrt(2 * 2.1 * Math.max(0, al - .6))) : TOP; return D < 9 && al < 1.3 && k.speed < 1.2 || D < 6 && k.speed < .4; };
    if (this.st === 'come') { if (stop(this.at.x, this.at.z)) { this.st = 'wait'; this.t = 0; k.horn = .22; g.hud.tip('Dein Taxi ist da. {enter} Einsteigen', 6); } else if (this.t > 95) { g.hud.tip('Das Taxi steckt fest. Ruf noch mal an.', 4); this.free(); } }
    else if (this.st === 'wait') { A.halt = .5; if (this.in && me.state === 'seat' && !me.ent) { this.st = 'ask'; this.t = 0; this.wet = me.wetK > .35; g.hud.blip('cab', null); g.audio.say(this.wet ? 'pd_4' : 'pd_1', k.driver, { main: 0 }); g.after(.35, () => { if (this.in && this.st === 'ask') this.ph.open('cab'); }); } else if (this.t > 75 && !me.going) { g.hud.tip('Dem Taxi wurde es zu lang.', 4); this.free(); } }
    else if (this.st === 'ask') { A.halt = .5; if (!this.in) this.free(); else if (!this.ph.on && this.t > 1.2 && (this.rem = (this.rem ?? 0) - dt) < 0) { this.rem = 9; g.hud.tip('{phone} Ziel wählen. {enter} Aussteigen', 6); } }
    else if (this.st === 'ride') { if (!this.in) { A.panic = 0; k.horn = 1; this.free(); return; } if (this.t > 14 && !this.talked) { this.talked = true; g.audio.say('pd_5', k.driver, { main: 0 }); } if (stop(this.end.x, this.end.z) || this.stopNow && k.speed < 1 && this.t > 2) { this.st = 'pay'; this.t = 0; g.hud.cash(-this.price, 'Taxi'); g.audio.say('pd_3', k.driver, { main: 0 }); if (this.ph.on) this.ph.close(); g.save?.(); } }
    else if (this.st === 'pay') { A.halt = .5; if (this.in) { if (this.t > 1.5 && me.state === 'seat' && !me.ent) me.leave(); } else if (me.state === 'foot' && this.t > 3) this.free(); }
  }
}
