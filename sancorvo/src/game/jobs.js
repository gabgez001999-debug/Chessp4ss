// Jobs for one player or a whole room: a race, an armoured van, a night at the harbour, a hunt for parcels.
// Whoever calls is the boss: their device moves what belongs to the job (rivals, guards, waves) and keeps the state all others see; the others tell it what they did. If the boss leaves, the next one in the list goes on.
import * as THREE from '../../vendor/three.js';
import { patch } from '../render/common.js';
import { Run, beside, flat } from './missions.js';
import { Driver } from './traffic.js';
import { Shooter } from './npc.js';
import { AU, SV, AW, SW, ground, warp, unwarp, hillRoad } from '../world/layout.js';
import { NA, NS, edge, lanePt, laneYaw, nearest, track, loops, Path } from './roads.js';
import { cover, dry, loopRoad } from './story.js';
import { icon } from '../ui/icons.js';
import { INK } from '../ui/map.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, lerp, rnd } from '../core/m.js';
const SOL = mask(ALL, G.WORLD | G.PROP | G.VEH), CALL = 14, S0 = 46, TAIL = 45, PAY = [2500, 1500, 1000], now = () => performance.now(), r2 = x => Math.round(x * 100) / 100, num = (x, lo, hi, d = 0) => typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : d, txt = (s, n = 40) => typeof s === 'string' || typeof s === 'number' ? String(s).slice(0, n) : '';
const rgb = c => parseInt(String(c).slice(1), 16) || 0xc2401a, clock = t => `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`, exact = t => `${clock(t)},${t * 10 % 10 | 0}`, up = L => L.filter(p => !p.dead && !p.gone && p.state !== 'swim').length, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), many = (n, a, b) => `${n} ${n === 1 ? a : b}`;

// ---------------------------------------------------------------- places
const HILL = hillRoad.filter((p, i) => i > 1 && i < hillRoad.length - 2 && i % 2 === 0).map(p => [p.u, p.v, 5]);
/** the line of a race: town points joined along the right side of the road. k: how far to the side */
function course(L, k = 1) {
  const P = L.flatMap(q => q === 'hill' ? HILL : [[q[0], q[1], 13]]), side = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1, near = (A, c) => A.findIndex(q => Math.abs(q - c) < 3), w = a[2] === 5 || b[2] === 5 ? 9 : (Math.abs(x) > Math.abs(y) ? SW[near(SV, a[1])] : AW[near(AU, a[0])]) || 9, o = (w > 14 ? w * .22 : w > 10 ? 1.5 : 1.1) * k; return [-y / l * o, x / l * o]; };
  return track(P.map((p, i) => { const n = i ? side(P[i - 1], p) : null, m = i < P.length - 1 ? side(p, P[i + 1]) : null; if (!n || !m) { const s = n || m; return [p[0] + s[0], p[1] + s[1], p[2]]; } const f = (n[0] * m[0] + n[1] * m[1]) / (Math.hypot(...n) * Math.hypot(...m)) < .5 ? 1 : .5; return [p[0] + (n[0] + m[0]) * f, p[1] + (n[1] + m[1]) * f, p[2]]; }), 6);
}
const RUNS = [{ n: 'Große Runde', q: [[60, 96], [410, 96], [410, -404], [-455, -404], [-455, 96], [151, 96]] }, { n: 'Altstadt', q: [[150, 96], [-125, 96], [-125, -72], [85, -72], [85, -236], [-235, -236], [-235, 8], [190, 8], [190, 96], [59, 96]] }, { n: 'Hügel', q: [[60, 96], [-235, 96], [-235, -404], 'hill', [190, -404], [190, 96], [-31, 96]] }];
/** place i of a grid whose first row stands at s0 on a line. c: shift to the right */
const grid = (L, s0, i, c = 0) => { const q = L.at(s0 - (i >> 1) * 8.6, {}), o = c + (i % 2 ? 2.1 : -2.1), x = q.x - q.dz * o, z = q.z + q.dx * o; return { x, y: ground(x, z, 200), z, ry: Math.atan2(q.dx, q.dz) }; };
/** room for a car near q: along its lane until nobody stands there */
function room(g, q) { const x0 = Math.sin(q.ry), z0 = Math.cos(q.ry); for (const d of [0, -6, 6, -12, 12, 18, -18]) { const x = q.x + x0 * d, z = q.z + z0 * d; if (!g.cars.some(k => { if (k.dead || (k.civil || k.parked) && !k.net) return false; const X = k.p.x - x, Z = k.p.z - z; return Math.abs(X * x0 + Z * z0) < 5.8 && Math.abs(X * z0 - Z * x0) < 2.6; })) return { ...q, x, z, y: ground(x, z, q.y + 3) }; } return q; }
/** a free place in a lane about d metres from c, on its way there if possible */
function street(g, c, d) {
  let best = null, bs = 1e9; const [u, v] = unwarp(c.x, c.z); for (let i = 0; i < NA; i++) for (let j = 0; j < NS; j++) { if (Math.abs(AU[i] - u) > d + 130 || Math.abs(SV[j] - v) > d + 130) continue; for (let h = 0; h < 4; h++) { const e = edge(i, j, h); if (!e) continue; for (let s = 10; s < e.L - 8; s += 14) { const [x, z] = warp(...lanePt(e, e.lanes[e.lanes.length - 1], s)), D = Math.hypot(x - c.x, z - c.z), ry = laneYaw(e, s), w = Math.abs(D - d) * (D < d ? 2 : 1) + (Math.cos(ry - Math.atan2(c.x - x, c.z - z)) < 0 ? 14 : 0); if (w >= bs) continue; if (g.cars.some(k => !k.dead && Math.hypot(k.p.x - x, k.p.z - z) < 8) || g.people.some(p => !p.inCar && Math.hypot(p.pos.x - x, p.pos.z - z) < 3.5)) continue; const y = ground(x, z, 200), q = w + (g.net?.sees(x, y, z, 30, 90) ? 25 : 0); if (q < bs) { bs = q; best = { x, y, z, ry }; } } } } return best;
}
/** the same, and if there is really none: right here */
const road = (r, c, d) => { const p = r.me.pos; return street(r.g, c, d) || { x: p.x, y: ground(p.x, p.z, p.y + 2), z: p.z, ry: r.me.yaw }; };
/** room to stand near p */
function stand(g, p) { for (let i = 0; i < 40; i++) { const a = i * 2.4, d = Math.sqrt(i) * .45, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, n = g.phys.near(x, p.y + .9, z, SOL); if ((!n || !n.inside && n.d > .42) && !g.people.some(o => o !== g.player && !o.inCar && Math.hypot(o.pos.x - x, o.pos.z - z) < .8)) return { x, y: p.y, z }; } return p; }
/** a car of one's own for the job, with us at the wheel */
async function ride(J, r, name, q0) { const { g } = r, q = room(g, q0); g.folk.clear(q.x, q.z, 4.5); const old = J.car, k = await r.spawn(name, q, q.ry, { color: rgb(J.jobs.col(J.me)), dirt: .03, clear: 7 }); if (old && !old.dead && old !== k && !old.net) { old.keep = false; old.parked = true; } k.mine = true; r.aboard(k); k.hand = 1; g.control.yaw = q.ry; return J.car = k; }
/** out of the car with a gun, and after whoever is closest */
function rise(J, r, p, kind, t, o = {}) {
  const { g } = r; r.in(t, () => { if (p.dead || p.gone) return; if (p.inCar && !p.ent && !p.leave()) p.leave(true); r.until(() => p.dead || p.gone || !p.inCar, 6).then(() => { if (p.dead || p.gone) return; if (p.inCar) p.leave(true); const T = J.jobs.near(p.pos), b = new Shooter(g, p, { kind, err: 3.5, see: 78, near: 7, far: 18, alert: true, target: T, ...o }); if (T) { b.memo.x = T.pos.x; b.memo.y = T.pos.y; b.memo.z = T.pos.z; } J.foes.push(p); }, () => { }); });
}
/** a man of Kane's, sitting in a car */
async function goon(J, r, k, s, hp = 90) { const p = await r.man('goon', { x: k.p.x, y: k.p.y + 3, z: k.p.z }, { voice: r.men.length }); p.role = 'goon'; p.hostile = true; p.max = p.hp = hp; p.sit(k, s); J.E.add(p); return p; }
/** nobody is left behind in a bad mood */
const calm = (g, p) => { if (p.dead || p.gone || p.net) return; p.weapon?.dispose(); p.weapon = null; p.role = undefined; p.hostile = false; p.keep = false; p.brain = null; if (!p.inCar) g.folk.adopt(p, 'flee'); };

// ---------------------------------------------------------------- pillars of light at the roadside: here the race goes through
class Gates {
  constructor(g) { const geo = this.geo = new THREE.CylinderGeometry(.10, .17, 1, 10, 6, true).translate(0, .5, 0), P = geo.attributes.position, c = new Float32Array(P.count * 4); for (let i = 0; i < P.count; i++) { c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 1; c[i * 4 + 3] = (1 - P.getY(i)) ** 1.2 * .95; } geo.setAttribute('color', new THREE.BufferAttribute(c, 4)); const M = [[INK.amber, 1.8], [INK.amber, .7]].map(([c, k]) => patch(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, color: new THREE.Color(c).multiplyScalar(k) }), { key: 'mark' })); this.m = [0, 0, 1, 1].map(i => { const o = new THREE.Mesh(geo, M[i]); o.renderOrder = 4; o.visible = false; o.scale.set(1, i ? 4 : 6.5, 1); g.scene.add(o); return o; }); }
  set(a, b) { [a, b].forEach((q, j) => { for (const s of [0, 1]) { const o = this.m[j * 2 + s]; o.visible = !!q; if (!q) continue; const e = (s ? 1 : -1) * (q.w + .5), x = q.x - q.dz * e, z = q.z + q.dx * e; o.position.set(x, ground(x, z, 200), z); } }); }
  drop() { for (const o of this.m) o.removeFromParent(); this.geo.dispose(); }
}

// ================================================================ 1: once around, as fast as you can
/** name, paint, name on the board, pace */
const RIVAL = [['Rico', 0x8e1219, '#e2434c', 31.5], ['Dana', 0xe8e4da, '#f0ece2', 29.5], ['Falk', 0x1b2a6b, '#6a86f2', 27.5]];
const race = {
  n: 'Blitzrennen', i: 'flag', d: 'Eine Runde durch San Corvo. Der Erste kriegt am meisten.', o: RUNS.map(r => r.n), vs: true, town: { cars: .3, folk: .6, law: 0 }, song: ['chase', .7], line: 'j_race', cap: J => (RUNS[J.v] || RUNS[0]).n,
  async prep(J, r) {
    const { g } = r, R = RUNS[J.v] || RUNS[0], L = J.line = course(R.q), F = J.F = L.len - TAIL, n = Math.round((F - S0) / 190), c = J.L.length; J.cp = Array.from({ length: n }, (_, i) => { const s = S0 + (F - S0) * (i + 1) / n, q = L.at(s, {}), e = nearest(q.x, q.z), on = e && e.d < 9, [x, z] = on ? warp(...lanePt(e.e, 0, e.s)) : [q.x + q.dz * 1.1, q.z - q.dx * 1.1]; return { x, y: ground(x, z, 200), z, dx: q.dx, dz: q.dz, w: on ? e.e.H : 4.6, s }; }); J.i = 0;
    await ride(J, r, 'gt', grid(L, S0 - 7, (J.slot + J.no) % c)); if (!J.boss) return; J.ai = [];
    for (let i = 0; i < 4 - c; i++) { const q = room(g, grid(L, S0 - 7, c + i)), P = course(R.q, [1.25, .6, .95][i]), k = await r.spawn('gt', q, q.ry, { color: RIVAL[i][1], dirt: .05, clear: 7 }), p = await goon(J, r, k, 1); p.role = undefined; p.hostile = false; k.engOn = true; k.hand = 1; J.E.add(k); const D = new Driver(g, k, P, { law: 0, cruise: 24, grip: 7.6, dec: 7.5, foot: 1, pushy: true }); J.ai.push({ k, p, D, v: RIVAL[i][3], F: P.len - TAIL, t: 0, bad: 0 }); }
    r.undo.push(() => { for (const a of J.ai || []) { const { k, p } = a; if (k.dead || k.net) continue; const e = nearest(k.p.x, k.p.z, Math.atan2(k.fwd.x, k.fwd.z)); k.keep = false; if (!e || !p.inCar || p.dead) continue; k.civil = true; k.hand = 0; const D = new Driver(g, k, new Path(e.e, 0, clamp(e.s, 0, Math.max(0, e.e.L - 7)))); D.out = m => g.folk?.leaveCar(m, 'flee'); } });
  },
  play(J, r) {
    const { g, m, me } = r, { jobs, cp } = J, N = cp.length, G_ = new Gates(g); r.undo.push(() => G_.drop()); let done = false, still = 0, T = 0, last = 0; const next = () => { const q = cp[J.i]; G_.set(q, cp[J.i + 1]); if (q) m.goal(q, { car: true, r: q.w + .6, t: J.i === N - 1 ? 'Z' : undefined }); else m.goal(null); }; next(); r.obj('Durch die <b>Lichttore</b>, immer dem Radar nach'); r.in(7, () => { if (!done) r.obj(''); });
    r.each(dt => {
      const k = me.inCar, q = cp[J.i], p = k ? k.p : me.pos; if (!done && k && !me.dead && flat(p, q) < q.w + 2.6 && Math.abs(p.y - q.y) < 5) { J.i++; g.audio?.play('ui_ok', { bus: 'ui', vol: .7 }); if (J.i >= N) { done = true; jobs.mine({ i: N, p: J.line.len, f: Math.round(J.t * 10) / 10 }); const n = this.list(J).findIndex(q => q.me) + 1; g.hud.big(n === 1 ? 'ERSTER!' : `${n}. PLATZ`, INK.amber, exact(J.t), 3.2); } next(); }
      if ((T -= dt) < 0) { T = .22; if (!done) { const a = cp[J.i]; jobs.mine({ i: J.i, p: Math.round(Math.max(J.i ? cp[J.i - 1].s : 0, a.s - flat(p, a))) }); } else if (J.S.end) { const s = Math.max(0, Math.ceil(J.S.end - J.t)); if (s !== last) { last = s; r.obj(s ? `Noch <b>${s}</b> Sekunden für die anderen` : ''); } } } still = !done && J.t > 5 && !me.dead && (!k ? me.state === 'foot' : k.driver === me && (k.speed < 1.3 || k.wrecked || k.up.y < .3 || k.sub > .5)) ? still + dt : 0;
    });
    const offer = () => { r.ask('Neues Auto', () => still > 2.4).then(async () => { still = 0; const C = g.control; C.lock = true; try { await r.dark(.25); await ride(J, r, 'gt', this.back(J)); r.light(.4); offer(); } finally { if (!r.dead) C.lock = false; } }).catch(e => { if (!r.dead) console.error('job', e); }); }; offer();
  },
  list(J) { const { jobs } = J, L = J.L.map(id => { const V = J.V.get(id) || {}; return { id, n: jobs.name(id), c: jobs.col(id), p: num(V.p, 0, 1e5), f: num(V.f, 0, 1e4), me: id === J.me }; }); (Array.isArray(J.S.ai) ? J.S.ai.slice(0, 3) : []).forEach((q, i) => L.push({ n: RIVAL[i][0], c: RIVAL[i][2], p: num(q?.[0], 0, 1e5), f: num(q?.[1], 0, 1e4) })); return L.sort((a, b) => a.f && b.f ? a.f - b.f : a.f ? -1 : b.f ? 1 : b.p - a.p); },
  head(J) { const n = this.list(J).findIndex(q => q.me) + 1; return [`${n}.`, `Tor ${Math.min(J.i + 1, J.cp.length)}/${J.cp.length}`, clock(J.t)]; },
  rows(J) { const L = this.list(J), me = L.find(q => q.me); return L.map((q, i) => ({ n: `${i + 1}  ${q.n}`, c: q.c, me: q.me, v: q.f ? exact(q.f) : q.me || !me ? '' : `${q.p >= me.p ? '+' : '−'}${Math.abs(Math.round(q.p - me.p))} m` })); },
  async boss(J, r) {
    const { g } = r, A = J.ai || [], { jobs } = J; let T = 0; if (!J.ai) jobs.put({ ai: [] });
    r.each(dt => {
      let best = 0; for (const id of J.L) best = Math.max(best, num(J.V.get(id)?.p, 0, 1e5)); for (const a of A) { const { k, D } = a; if (k.dead || a.off) continue; k.hp = Math.max(k.hp, 520); if (a.t && D.path.len - D.s < 9) { a.off = 1; k.throttle = 0; k.brake = 0; k.hand = 1; k.ai = { cine: 1 }; continue; } const lead = D.s * J.F / a.F - best; D.cruise = clamp(a.v - (D.s > a.F - 420 ? 0 : lead * (lead > 0 ? .10 : .16)), 14, 41); if (D.path.len - D.s < 40) D.cruise = Math.min(D.cruise, 11); D.update(g.sdt); if (!a.t && D.s > a.F) a.t = J.t; a.bad = k.up.y < .3 || k.speed < 1 && J.t > 5 ? a.bad + dt : 0; if (a.bad > 3.5 && !g.net?.watched(k.p.x, k.p.z, 40) && flat(k.p, g.player.pos) > 40 || a.bad > 9) { a.bad = 0; const q = D.path.at(D.s + 4, {}); k.reset(q.x, ground(q.x, q.z, 200) + .25, q.z, Math.atan2(q.dx, q.dz)); } }
      if ((T -= dt) < 0) { T = .3; jobs.put({ ai: A.map(a => [Math.round(a.D.s * J.F / a.F), a.t ? Math.round(a.t * 10) / 10 : 0]) }); }
    });
    const F = () => J.L.map(id => num(J.V.get(id)?.f, 0, 1e4)).filter(Boolean); await r.until(() => F().length, 420); const first = Math.min(...F(), J.t); if (F().length < J.L.length) { jobs.put({ end: Math.round(first + 45) }); await r.until(() => F().length >= J.L.length || J.t > first + 45); } await r.wait(2.4);
    const L = this.list(J); jobs.finish({ win: 1, s: `${L[0].n} gewinnt`, p: L.map((q, i) => ({ id: q.id, n: q.n, c: q.c, v: q.f ? exact(q.f) : 'nicht im Ziel', $: q.id ? q.f ? PAY[i] ?? 500 : 250 : 0, b: q.f || undefined })) });
  },
  back(J) { const i = J.i, s = i ? J.cp[i - 1].s : S0, q = J.line.at(s, {}); return { x: q.x, y: ground(q.x, q.z, 200), z: q.z, ry: Math.atan2(q.dx, q.dz), car: 'gt' }; },
};

// ================================================================ 2: the van with the money
const EAST = u => { const [x, z] = warp(u, 102.1), [x1, z1] = warp(u + 1, 102.1); return { x, y: ground(x, z, 9), z, ry: Math.atan2(x1 - x, z1 - z) }; };
/** round and round the coast road */
const lap = D => { if (D.path.len - D.s > 34) return; const [u] = unwarp(D.k.p.x, D.k.p.z), west = D.k.fwd.x < 0; D.path = loopRoad(clamp(u, -440, 398), west); D.s = 0; };
const truck = {
  n: 'Geldtransporter', i: 'sack', d: 'Rammt ihn, bis er steht. Dann das Geld in Zoes Garage.', town: { cars: .5, folk: .7, law: 0 }, arms: { pistol: 72, smg: 180 }, vest: 60, hand: 'smg', song: ['chase', .7], line: 'j_truck', cap: () => 'Küstenstraße, Richtung Hafen',
  async prep(J, r) { await ride(J, r, 'suv', grid(loopRoad(-330, false), 40, J.slot, -1.2)); if (J.boss) await this.van(J, r, -228); },
  /** two men with the money, and a car full of friends behind them when there are several of us */
  async van(J, r, u) {
    const { g } = r, n = J.L.length, opt = { law: 0, cruise: 12, grip: 4.4, dec: 5, foot: .85, pushy: true }, go = (k, u) => new Driver(g, k, loopRoad(u, false), { ...opt }); let q = EAST(u), k = J.van = await r.spawn('van', q, q.ry, { color: 0x2b4034, dirt: .06, clear: 14 }); J.E.add(k); k.engOn = true; k.hand = 1; J.crew = [await goon(J, r, k, 1), await goon(J, r, k, -1)]; J.drv = go(k, u);
    if (n > 1) { q = EAST(u - 16); const e = J.esc = await r.spawn('suv', q, q.ry, { color: 0x14161a, dirt: .05 }); J.E.add(e); e.engOn = true; e.hand = 1; const L = [1, -1, 2, -2].slice(0, n > 3 ? 4 : n); for (const s of L) J.crew.push(await goon(J, r, e, s)); J.drv2 = go(e, u - 16); }
  },
  play(J, r) {
    const { g, m, me } = r, { jobs } = J, pin = { p: { x: 0, y: 0, z: 0 } }, Ga = g.w.city.garage, q0 = Ga.at(1.6, 0, 9.6), home = { x: q0.x, y: ground(q0.x, q0.z), z: q0.z }; let key = '', cool = 0, rub = 0, cops = false; const aim = (k, f) => { if (key !== k) { key = k; f(); } }, L = this.lying = new Map();
    r.undo.push(() => { for (const it of L.values()) g.pickups.L.includes(it) && g.pickups.drop(it); L.clear(); });
    const van = () => { const v = J.van && !J.van.dead ? J.van : g.net?.byRef(J.S.v); return v?.half ? v : null; }, mine = (a, b) => { const v = van(), k = me.inCar; return v && k && (a === v && b === k || b === v && a === k); };
    r.onCrash = (a, b, h) => { if (J.S.ph === 0 && h >= 1.5 && r.t > cool && mine(a, b)) { cool = r.t + .8; rub = 0; jobs.act('ram', { h: r2(h) }); } };
    r.each(dt => {
      const S = J.S, v = van(); if (S.ph === undefined) return; if (v) { v.locked = S.ph === 0; pin.p.x = v.p.x; pin.p.y = v.p.y; pin.p.z = v.p.z; } else if (Array.isArray(S.p)) { pin.p.x = num(S.p[0], -2e3, 2e3); pin.p.z = num(S.p[1], -2e3, 2e3); }
      if (S.ph === 0) {
        aim('van', () => { m.goal(pin.p, { follow: pin }); r.obj('Rammt den <b>Geldtransporter</b>'); }); m.arrow(v); g.hud.bar('Transporter', 1 - num(S.h, 0, 99) / num(S.N, 1, 99, 4)); const k = me.inCar, q = k && v && v.toLocal(k.toWorld(0, .5, k.h.dim[2] / 2, {}), {}), on = q && Math.abs(q.x) < v.h.dim[0] / 2 + .35 && Math.abs(q.z) < v.h.dim[2] / 2 + .35 && v.speed > 3; rub = on ? rub + dt : Math.max(0, rub - dt); if (rub > 2.4) { rub = 0; cool = r.t + .8; jobs.act('ram', { h: 2 }); } return;
      }
      g.hud.bar(''); if (S.ph === 1) { m.arrow(null); aim('g' + S.left, () => { if (!m.goalP) m.goal(pin.p, { follow: pin }); r.obj(`Schaltet die <b>Wachen</b> aus${S.left ? ` (${S.left | 0})` : ''}`); }); if (!J.told) { J.told = 1; jobs.voice('j_stop'); } return; }
      const K = Array.isArray(S.sk) ? S.sk : [], free = K.map((q, i) => [q, i]).filter(([q]) => q[3] === 0), have = K.filter(q => q[3] === J.me).length; if (!J.told2) { J.told2 = 1; g.audio?.score('tension', { fade: 1.5, vol: .7 }); jobs.voice('j_sack'); }
      for (const [i, it] of L) if (!K[i] || K[i][3] !== 0 || K[i][4] !== it.v) { if (it.fly === undefined && g.pickups.L.includes(it)) g.pickups.drop(it); L.delete(i); } for (const [q, i] of free) if (!L.has(i)) { const it = g.pickups.add('sack', { x: num(q[0], -2e3, 2e3), y: num(q[1], -50, 200), z: num(q[2], -2e3, 2e3) }, { ry: i * 2.1, on: () => jobs.act('tk', { i }) }); if (it) { it.v = q[4]; L.set(i, it); } }
      if (have && !cops) { cops = true; const P = g.police; P.on = true; P.max = 3; P.set(2); jobs.voice('j_cops', 2.5); }
      if (have && (!free.length || flat(me.pos, pin.p) > 60)) { if (g.police.stars) aim('law', () => { m.goal(null); m.arrow(null); r.obj('Häng erst die <b>Polizei</b> ab'); }); else { aim('home' + have, () => { m.goal(home, { r: 5 }); m.arrow(null); r.obj(`Bring ${have > 1 ? `die <b>${have} Säcke</b>` : 'den <b>Sack</b>'} zu Zoes Garage`); }); if (r.at(home, { r: me.inCar ? 7 : 5, v: 7 })) { key = ''; m.goal(null); g.audio?.play('cash', { bus: 'ui', vol: .7 }); jobs.act('dl'); } } }
      else if (free.length) { let b = null, bd = 1e9; for (const [q] of free) { const d = Math.hypot(q[0] - me.pos.x, q[2] - me.pos.z); if (d < bd) { bd = d; b = q; } } aim('sk' + free.length + b[0], () => { const p = { x: b[0], y: b[1], z: b[2] }; m.goal(p, { r: .9 }); m.arrow({ pos: { x: p.x, y: p.y - 1.4, z: p.z } }); r.obj(`Nehmt die <b>Geldsäcke</b> (${free.length} ${free.length === 1 ? 'liegt' : 'liegen'} noch da)`); }); }
      else { const id = K.map(q => q[3]).find(x => typeof x === 'string'), c = id && jobs.at(id); if (c) { J.pin2 ??= { p: { x: 0, y: 0, z: 0 } }; J.pin2.p.x = c.x; J.pin2.p.y = c.y; J.pin2.p.z = c.z; } aim('esc' + id, () => { m.arrow(null); if (c) m.goal(J.pin2.p, { follow: J.pin2, col: INK.teal }); r.obj('Beschützt die <b>Träger</b>'); }); }
    });
  },
  async boss(J, r, again) {
    const { g } = r, { jobs } = J, n = J.L.length, put = o => jobs.put(o); if (!again) put({ ph: 0, N: Math.min(4 + 2 * (n - 1), 12), h: 0, lv: 2 + n, sk: [], dl: 0 }); const S = J.S;
    if (!S.ph) {
      if (!J.van) await this.van(J, r, S.p ? clamp(unwarp(num(S.p[0], -2e3, 2e3), num(S.p[1], -2e3, 2e3))[0] + 60, -400, 330) : -228); const { van, drv: D, esc, drv2: E } = J, top = 19 + Math.min(n - 1, 3) * 1.4; let far = 0, slow = 0, T = 0, end = false; van.hand = 0; if (esc) esc.hand = 0; put({ v: g.net?.ref(van) || 0 });
      r.each(dt => {
        if (end) return false; let d = 1e9; for (const id of J.L) { const p = jobs.at(id); if (p) d = Math.min(d, flat(p, van.p)); } if (!van.wrecked) { van.hp = Math.max(van.hp, 520); van.boom = 0; } const hit = S.h > 0; D.cruise = hit ? clamp(lerp(top, 9, (d - 20) / 70), 9, top) : clamp(lerp(14, 8, (d - 40) / 90), 8, 14); lap(D); D.update(g.sdt);
        if (esc && !esc.wrecked && !esc.dead) { const gap = flat(esc.p, van.p); E.cruise = clamp(van.speed + (gap - 13) * .5, 3, 27); lap(E); E.update(g.sdt); } far = d > 320 ? far + dt : 0; if (far > 14) { end = true; jobs.finish({ win: 0, t: 'ENTKOMMEN', s: 'Der Transporter war schneller', p: this.pay(J, 150) }); return false; } slow = van.speed < 1.2 || van.up.y < .4 ? slow + dt : 0; if ((T -= dt) < 0) { T = .4; put({ p: [r2(van.p.x), r2(van.p.z)], v: g.net?.ref(van) || 0 }); }
      });
      await r.until(() => S.h >= S.N || van.wrecked || van.sub > .5 || S.h > 0 && slow > 5 || van.up.y < .3 && slow > 2); end = true; van.ai = { cine: 1 }; van.steer = 0; van.aim = null; van.throttle = 0; van.brake = .7; g.sfx('metal', van.p, 1); g.fx.sparks(van.toWorld(0, 1, -2.7, {}), { x: 0, y: 2, z: 0 }, 22, 4); const men = J.crew.filter(p => !p.dead && !p.gone); put({ ph: 1, left: up(men) });
      if (esc && !esc.dead) r.each(() => { if (esc.dead) return false; esc.throttle = 0; esc.aim = null; esc.steer = 0; esc.brake = esc.speed > .8 ? .8 : 0; if (esc.speed < .8) { esc.hand = 1; esc.ai = { cine: 1 }; return false; } }); await r.until(() => van.speed < .8 || van.dead, 6); van.brake = 0; van.hand = 1; van.hazard = true; van.engine = false; men.forEach((p, i) => rise(J, r, p, i % 3 === 1 ? 'smg' : i % 3 === 2 ? 'shotgun' : 'pistol', .2 + i * .35)); const t0 = r.t;
      await r.until(() => { const a = up(men); if (a !== S.left) put({ left: a }); return !a || r.t - t0 > 150; }); J.foes.length = 0; for (const p of men) calm(g, p);
    }
    if (S.ph < 2) {
      const v = J.van && !J.van.dead ? J.van : null, c = v ? v.p : { x: num(S.p?.[0], -2e3, 2e3), z: num(S.p?.[1], -2e3, 2e3) }, y = ground(c.x, c.z, (c.y ?? 6) + 2), P = { x: c.x, y, z: c.z }, base = y < .4 || v?.sub > .3 ? dry(g, P) || P : P, K = [], N = Math.min(n + 2, 8); if (v && !v.wrecked && v.sub < .3) { v.doorT[3] = v.doorT[4] = 1.3; g.sfx('door_o', v.p, .9); g.fx.debris?.(v.toWorld(0, .8, -v.h.dim[2] / 2 - .3, {}), 8, 0xcabf9a, 3, .05); }
      for (let i = 0; K.length < N && i < 60; i++) { const q = beside(g, base, 2 + (i % 6) * .55, i * 1.05) || dry(g, { x: base.x + rnd() * 6 - 3, z: base.z + rnd() * 6 - 3 }); if (q && !K.some(k => Math.hypot(k[0] - q.x, k[2] - q.z) < 1.1)) K.push([r2(q.x), r2(q.y), r2(q.z), 0, 0]); } if (!K.length) K.push([r2(base.x), r2(base.y), r2(base.z), 0, 0]); put({ ph: 2, sk: K });
    }
    await r.until(() => S.sk.every(q => q[3] === 1), 600); const got = S.sk.filter(q => q[3] === 1).length; jobs.finish({ win: got ? 1 : 0, t: got ? 'GESCHAFFT!' : 'ZU LANGSAM', s: `${many(got, 'Geldsack', 'Geldsäcke')} in Sicherheit`, p: this.pay(J, got * 1200 + (got === S.sk.length ? 600 : 0)) });
  },
  pay(J, c) { const S = J.S; return J.L.map(id => ({ id, n: J.jobs.name(id), c: J.jobs.col(id), v: many(num(S.by?.[id], 0, 99), 'Sack', 'Säcke'), $: c, b: num(S.by?.[id], 0, 99) })); },
  did(J, r, id, m) {
    const S = J.S, put = o => J.jobs.put(o); if (m.w === 'ram' && S.ph === 0 && r.t > (J.cool || 0)) { J.cool = r.t + .3; J.drv.panic = 0; put({ h: Math.min(S.N, S.h + (num(m.h, 0, 60) > 6.5 ? 2 : 1)) }); } else if (m.w === 'tk') { const q = S.sk?.[m.i]; if (S.ph === 2 && q && q[3] === 0) { q[3] = id; put({}); } } else if (m.w === 'dl') { let n = 0; for (const q of S.sk || []) if (q[3] === id) { q[3] = 1; n++; } if (n) put({ dl: (S.dl || 0) + n, by: { ...S.by, [id]: (S.by?.[id] || 0) + n } }); }
    else if (m.w === 'rip') { this.lost(J, r, id, m.p); put({ lv: S.lv - 1 }); if (S.lv <= 0) J.jobs.finish({ win: 0, t: 'GESCHEITERT', s: 'Keine Leben mehr', p: this.pay(J, S.dl ? S.dl * 600 : 150) }); }
  },
  /** somebody fell or left: what they carried lies there now */
  lost(J, r, id, p) { const { g } = r, S = J.S; if (!S.sk?.some(q => q[3] === id)) return; const c = Array.isArray(p) ? { x: num(p[0], -2e3, 2e3), y: num(p[1], -50, 200), z: num(p[2], -2e3, 2e3) } : J.jobs.at(id) || J.van?.p; if (!c) return; const w = ground(c.x, c.z, (c.y ?? 6) + 1.5), q0 = w < .4 ? dry(g, c) || c : { x: c.x, y: w, z: c.z }; let a = 0; for (const q of S.sk) if (q[3] === id) { const b = beside(g, q0, 1.1 + a * .25, a * 1.7) || q0; a++; q[0] = r2(b.x); q[1] = r2(b.y); q[2] = r2(b.z); q[3] = 0; q[4] = (q[4] || 0) + 1; } J.jobs.put({}); },
  head(J) { const S = J.S, K = S.sk || []; return S.ph === 2 ? [`${K.filter(q => q[3] === 1).length}/${K.length}`, 'Säcke', `Leben ${num(S.lv, 0, 99)}`] : [S.ph ? 'Wachen' : 'Rammen', S.ph ? `${num(S.left, 0, 99)}` : `${num(S.h, 0, 99)}/${num(S.N, 0, 99)}`, `Leben ${num(S.lv, 0, 99)}`]; },
  rows(J) { const K = J.S.sk || []; return J.L.map(id => { const n = K.filter(q => q[3] === id).length; return { n: J.jobs.name(id), c: J.jobs.col(id), me: id === J.me, v: n ? '$'.repeat(Math.min(n, 5)) : '' }; }); },
  back(J, r) { const c = J.S.ph === 2 ? r.me.pos : J.van && !J.van.dead ? J.van.p : { x: num(J.S.p?.[0], -2e3, 2e3), z: num(J.S.p?.[1], -2e3, 2e3) }; return { ...road(r, c, J.S.ph === 0 ? 85 : 60), car: 'suv' }; },
};

// ================================================================ 3: nobody gets past the crates
const PARK = [[[3, 47]], [[-8, 49]], [[9, 57], [-3, 58]], [[4, 67], [-11, 66]]], GUNS = [['pistol'], ['pistol', 'smg'], ['smg', 'shotgun', 'pistol', 'smg'], ['rifle', 'smg', 'shotgun', 'rifle']];
const guard = {
  n: 'Hafenwache', i: 'rifle', d: 'Vier Wellen von Kanes Leuten. Haltet Pier 9.', town: { cars: .3, folk: .3, law: 0, hour: 17.7 }, arms: { pistol: 72, shotgun: 32, rifle: 180 }, vest: 100, hand: 'rifle', song: ['tension', .85], line: 'j_guard', cap: () => 'Pier 9, kurz vor Sonnenuntergang',
  async prep(J, r) { const { g, me } = r, H = g.w.city.hall; cover(r); g.traffic.clear(H.at(0, 0, 45).x, H.at(0, 0, 45).z, 48); g.folk.clear(H.at(0, 0, 45).x, H.at(0, 0, 45).z, 48); const a = H.at(-4.6 + (J.slot % 4) * 3.1, 0, 19.4 + (J.slot >> 2) * 1.6), p = stand(g, { x: a.x, y: ground(a.x, a.z, H.y + 2), z: a.z }); me.place(p.x, p.y, p.z, H.ry); g.control.yaw = H.ry; J.home = p; },
  play(J, r) {
    const { g, m, me } = r, { jobs } = J, H = g.w.city.hall, mid = H.at(-2, 0, 38); let key = '', away = 0; this.out = 0; const aim = (k, f) => { if (key !== k) { key = k; f(); } }, box = (kind, x, z, o) => { const p = H.at(x, 0, z), q = stand(g, { x: p.x, y: H.y, z: p.z }), it = g.pickups.add(kind, q, o); if (it) r.undo.push(() => g.pickups.L.includes(it) && g.pickups.drop(it)); };
    r.each(dt => {
      const S = J.S; if (S.w === undefined) return; const w = S.w | 0; g.hour = Math.min(18.45, g.hour + dt * (17.7 + w * .25 > g.hour ? .02 : 0)); if (S.ph === 1) aim(`w${w}n${S.left}`, () => { r.obj(`Welle <b>${w + 1}</b> von 4: noch ${S.left | 0}`); }); else aim('p' + w, () => { r.obj(w < 3 ? 'Kurz Luft holen und <b>nachladen</b>' : ''); });
      if (J.wv !== w) { J.wv = w; g.hud.big(w < 3 ? `WELLE ${w + 1}` : 'LETZTE WELLE', INK.coral, '', 2.2); if (w) { box('med', -5.2, 21.5); box('rifle', 6.8, 20.4, { n: 90 }); if (w > 1) box('shotgun', -1.2, 22.6, { n: 16 }); jobs.voice(w === 3 ? 'j_last' : 'j_wave', 1.2); } }
      const d = flat(me.inCar ? me.inCar.p : me.pos, mid); away = d > 75 && !me.dead ? away + dt : 0; if (away > .1 && !this.out) { this.out = 1; m.goal({ x: mid.x, y: H.y, z: mid.z }, { r: 8 }); r.tip('Zurück zum Pier 9!', 4); } else if (this.out && d < 50) { this.out = 0; m.goal(null); }
    });
  },
  async boss(J, r, again) {
    const { g } = r, { jobs } = J, put = o => jobs.put(o); if (!again) put({ w: 0, ph: 1, left: 0, lv: 2 + J.L.length }); const S = J.S; let rest = again && S.ph === 1 ? S.left : 0;
    for (let w = S.w; w < 4; w++) { const n = J.L.length, N = rest || clamp([2, 3, 4, 5][w] + Math.round((n - 1) * [1, 1.3, 1.6, 1.8][w]), 1, PARK[w].length * 4); rest = 0; put({ w, ph: 1, left: N }); const men = await this.land(J, r, w, N), t0 = r.t; await r.until(() => { const a = up(men); if (a !== S.left) put({ left: a }); return !a || r.t - t0 > 180; }); for (const p of men) calm(g, p); J.foes.length = 0; put({ ph: 2, left: 0 }); await r.wait(w < 3 ? 8 : 1.4); }
    jobs.finish({ win: 1, t: 'GEHALTEN!', s: 'Pier 9 gehört uns', p: this.pay(J, 4500) });
  },
  /** they come over the land bridge, stop in front of the crates and jump out */
  async land(J, r, w, N) {
    const { g } = r, H = g.w.city.hall, P = PARK[w], c = Math.min(P.length, Math.ceil(N / 4)), men = []; let left = N;
    for (let i = 0; i < c; i++) {
      const [x, z] = P[i], n = Math.min(4, Math.ceil(left / (c - i))); left -= n; const uv = (a, b) => { const q = H.at(a, 0, b); return unwarp(q.x, q.z); }, line = track([[462 - i * 17, 93.5], [500, 93, 22], [560, 120, 24], [...uv(clamp(x, -9, 6), 84), 14], [...uv(x, 74), 5], uv(x, z)], 5), a = line.at(0, {}), k = await r.spawn(i % 2 ? 'sedan' : 'suv', { x: a.x, y: ground(a.x, a.z, 9), z: a.z }, Math.atan2(a.dx, a.dz), { color: [0x14161a, 0x2a1a1c, 0x1c2430][(w + i) % 3], dirt: .2 }); J.E.add(k); k.engOn = true; k.lights = true; const L = []; for (const s of [1, -1, 2, -2].slice(0, n)) L.push(await goon(J, r, k, s, w === 3 && !i && s === 1 ? 260 : 80 + w * 8)); men.push(...L);
      const D = new Driver(g, k, line, { law: 0, cruise: 16, grip: 5.5, dec: 5, foot: .9 }), v = 12; k.b.setLinvel({ x: k.fwd.x * v, y: 0, z: k.fwd.z * v }, true); for (const q of k.w) q.om = v / q.r; let slow = 0, off = false;
      r.each(dt => { if (off || k.dead) return false; const e = line.len - D.s; D.cruise = clamp(Math.sqrt(2 * 3.4 * Math.max(0, e - 1.5)), 1.5, 17); slow = k.speed < .7 ? slow + dt : 0; const M = k.driver, dead = !M || M.dead; if (e < 2.4 || slow > 2.5 || dead || k.wrecked) { k.throttle = 0; k.aim = null; k.steer = 0; k.ai = { cine: 1 }; if (k.speed > 1.2 && !k.wrecked) { k.brake = 1; return; } k.brake = 0; k.hand = 1; off = true; const A = GUNS[w]; L.forEach((p, j) => { const big = w === 3 && !i && !j, kind = big ? 'rifle' : A[(j + i) % A.length]; rise(J, r, p, kind, .1 + j * .28, { err: big ? 2.6 : 3.8 - w * .3, ...(kind === 'shotgun' ? { near: 4, far: 10 } : {}) }); }); return false; } D.update(g.sdt); });
    } return men;
  },
  pay(J, c) { return J.L.map(id => { const k = num(J.V.get(id)?.k, 0, 999); return { id, n: J.jobs.name(id), c: J.jobs.col(id), v: many(k, 'Treffer', 'Treffer'), $: c + k * 40, b: k }; }).sort((a, b) => b.b - a.b); },
  did(J, r, id, m) { const S = J.S; if (m.w !== 'rip') return; J.jobs.put({ lv: S.lv - 1 }); if (S.lv <= 0) J.jobs.finish({ win: 0, t: 'ÜBERRANNT', s: `Welle ${S.w + 1} von 4`, p: this.pay(J, 150 + S.w * 500) }); },
  head(J) { const S = J.S; return [`${(S.w | 0) + 1}/4`, S.ph === 1 ? `noch ${num(S.left, 0, 99)}` : 'Pause', `Leben ${num(S.lv, 0, 99)}`]; },
  rows(J) { return J.L.map(id => ({ n: J.jobs.name(id), c: J.jobs.col(id), me: id === J.me, v: `${num(J.V.get(id)?.k, 0, 999)}` })); },
  back(J, r) { const H = r.g.w.city.hall, a = H.at(.4 + (J.slot % 3) * 1.7, 0, 12.4), p = stand(r.g, { x: a.x, y: H.y, z: a.z }); return { ...p, ry: H.ry }; },
};

// ================================================================ 4: first come, first served
const LIMIT = 330;
const hunt = {
  n: 'Paketjagd', i: 'box', d: 'Ein Paket nach dem anderen. Wer zuerst dort ist, kriegt es.', vs: true, town: { cars: .5, folk: .8, law: 0 }, song: ['chase', .55], line: 'j_hunt', cap: J => J.L.length > 1 ? 'Wer zuerst fünf hat, gewinnt' : `Acht Pakete in ${clock(LIMIT)}`,
  need: J => J.S.n || (J.L.length > 1 ? 5 : 8),
  async prep(J, r) { await ride(J, r, 'piko', grid(course([[60, 96], [410, 96]]), S0, (J.slot + J.no) % J.L.length)); },
  play(J, r) {
    const { g, m } = r, { jobs } = J; let it = null, i = -1, warn = 0; r.undo.push(() => it && g.pickups.L.includes(it) && g.pickups.drop(it));
    r.each(() => { const S = J.S; if (S.i === undefined || !Array.isArray(S.q)) return; if (S.i !== i) { i = S.i; if (it && it.fly === undefined && g.pickups.L.includes(it)) g.pickups.drop(it); const p = { x: num(S.q[0], -2e3, 2e3), y: num(S.q[1], -50, 200), z: num(S.q[2], -2e3, 2e3) }, n = i; it = g.pickups.add('pack', p, { on: () => jobs.act('tk', { i: n }) }); m.goal(p, { r: 1.3 }); m.arrow({ pos: { x: p.x, y: p.y - 1.5, z: p.z } }); r.obj(i ? 'Weiter zum nächsten <b>Paket</b>' : 'Hol das <b>Paket</b>'); if (i && S.by) { const me = S.by === J.me; g.hud.big(me ? 'DEINS!' : 'WEG!', me ? INK.amber : INK.coral, me ? '' : `${txt(jobs.name(S.by), 14)} war schneller`, 1.8); } } const left = LIMIT - J.t; if (left < 30 && !warn) { warn = 1; r.tip('Noch 30 Sekunden!', 4); } });
  },
  async boss(J, r, again) {
    const { g } = r, { jobs } = J; if (!again || J.S.i === undefined) jobs.put({ i: 0, sc: {}, n: this.need(J), q: this.next(g, jobs.at(J.me)) }); const S = J.S, top = () => Math.max(0, ...J.L.map(id => num(S.sc?.[id], 0, 99))); await r.until(() => top() >= S.n || J.t > LIMIT); await r.wait(1);
    const solo = J.L.length < 2, L = J.L.map(id => ({ id, n: jobs.name(id), c: jobs.col(id), k: num(S.sc?.[id], 0, 99) })).sort((a, b) => b.k - a.k); jobs.finish({ win: solo ? L[0].k >= S.n ? 1 : 0 : 1, t: solo ? L[0].k >= S.n ? 'ALLE ACHT!' : 'ZEIT IST UM' : '', s: solo ? many(L[0].k, 'Paket', 'Pakete') + ` in ${clock(Math.min(J.t, LIMIT))}` : `${L[0].n} gewinnt`, p: L.map((q, i) => ({ id: q.id, n: q.n, c: q.c, v: many(q.k, 'Paket', 'Pakete'), $: q.k * 250 + (solo ? q.k >= S.n ? 1000 : 0 : i ? 0 : 1250), b: q.k })) });
  },
  /** on some pavement, not too near and not too far from here */
  next(g, c) { for (let n = 0; n < 400; n++) { const l = loops[rnd() * loops.length | 0], q = l.at(rnd() * l.L, 0, {}), d = Math.hypot(q.x - c.x, q.z - c.z), lo = 170 - n * .3; if (d < lo || d > 300 + n * .5) continue; const y = ground(q.x, q.z, 200), o = g.phys.near(q.x, y + 1.1, q.z, SOL); if (o && (o.inside || o.d < .9)) continue; return [r2(q.x), r2(y), r2(q.z)]; } return [r2(c.x + 4), r2(ground(c.x + 4, c.z, 200)), r2(c.z)]; },
  did(J, r, id, m) { const S = J.S; if (m.w === 'tk' && m.i === S.i) J.jobs.put({ i: S.i + 1, by: id, sc: { ...S.sc, [id]: num(S.sc?.[id], 0, 99) + 1 }, q: this.next(r.g, { x: S.q[0], z: S.q[2] }) }); },
  head(J) { return [`${num(J.S.sc?.[J.me], 0, 99)}/${num(this.need(J), 1, 99)}`, 'Pakete', clock(Math.max(0, LIMIT - J.t))]; },
  rows(J) { return J.L.map(id => ({ n: J.jobs.name(id), c: J.jobs.col(id), me: id === J.me, k: num(J.S.sc?.[id], 0, 99) })).sort((a, b) => b.k - a.k).map(q => ({ ...q, v: String(q.k) })); },
  back(J, r) { return { ...road(r, r.me.pos, 45), car: 'piko' }; },
};
export const JOBS = { race, truck, guard, hunt };

// ---------------------------------------------------------------- calling, joining, keeping everybody in step
export class Jobs {
  constructor(g, app, A) {
    this.g = g; this.A = A; this.app = app; g.jobs = this; g.systems.push(this); this.call = this.cur = null; this.nr = 0; const el = this.el = document.createElement('div'); el.id = 'job'; el.innerHTML = '<div class="hd"><b></b><span></span><em></em></div><ol></ol>'; g.hud.el.append(el); this.hd = [...el.firstChild.children]; this.ol = el.lastChild; const c = this.card = document.createElement('div'); c.id = 'call'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Auftrag'); app.append(c); c.addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.answer(+b.dataset.y); });
  }
  // ------------------------------------------------ who
  get id() { return this.g.net?.id || 'me'; }
  get lead() { return !!this.cur && this.cur.L[0] === this.id; }
  get others() { const n = this.g.net; return n?.ready ? n.players.filter(P => P.in) : []; }
  who(id) { const n = this.g.net; return !n || id === n.id ? n || null : n.peers.get(id) || null; }
  name(id) { return this.who(id)?.name || (id === this.id ? this.A.set.name || 'Du' : 'Jemand'); }
  col(id) { return this.who(id)?.col || '#ff8a1f'; }
  /** somebody of the crew as they stand here, or at least where they are */
  body(id) { if (id === this.id) return this.g.player; const P = this.who(id); return P ? this.g.net.rep(P.id, P.n)?.p || null : null; }
  at(id) { const b = this.body(id); if (b) return b.inCar ? b.inCar.p : b.pos; return this.who(id)?.s || null; }
  near(p) { let b = null, bd = 1e9; for (const id of this.cur?.L || []) { const q = this.body(id); if (!q || q.dead || q.gone) continue; const d = flat(q.pos, p); if (d < bd) { bd = d; b = q; } } return b; }
  /** why it cannot start now */
  why() { const g = this.g, C = g.control; return this.cur ? 'Du bist schon in einem Auftrag' : this.call ? 'Es läuft schon eine Einladung' : !g.missions.roam || g.missions.cur ? 'Erst die Mission beenden' : C.lock || g.cine?.on || g.player.dead || g.shop?.walk ? 'Das geht gerade nicht' : ''; }
  say(o, to) { this.g.net?.tell({ e: 'j', ...o }, to); }
  /** Walter on the radio: one of the lines id_1, id_2 ... */
  voice(id, t = 0) { const { g } = this, J = this.cur, f = () => { const L = Object.keys(g.audio?.lines || {}).filter(k => k.startsWith(id + '_')); if (this.cur === J && L.length) g.audio.say(L[rnd() * L.length | 0], null, { phone: 1, flat: 1 })?.catch?.(() => { }); }; t ? J ? J.r.in(t, f) : g.after(t, f) : f(); }
  // ------------------------------------------------ the invitation
  start(j, v = 0) { if (!JOBS[j] || this.why()) return false; const no = 1 + (rnd() * 1e9 | 0), c = { no, j, v, by: this.id, T: CALL, yes: [this.id], ans: new Set() }; if (!this.others.length) { this.enter({ no, j, v, L: [this.id] }); return true; } this.call = c; this.say({ k: 'call', no, j, v }); this.show(); return true; }
  begin() { const c = this.call, L = [this.id, ...c.yes.filter(id => id !== this.id && this.others.some(P => P.id === id))]; this.say({ k: 'go', no: c.no, j: c.j, v: c.v, L }); this.enter({ no: c.no, j: c.j, v: c.v, L }); }
  answer(y) { const c = this.call; if (!c) return; if (c.by === this.id) { if (y) this.begin(); else { this.say({ k: 'off', no: c.no }); this.call = null; this.show(); } return; } if (c.said) return; c.said = y; this.say({ k: 'in', no: c.no, y }); if (y) c.yes.push(this.id); else this.call = null; this.show(); }
  /** the card with the invitation */
  show() {
    const c = this.call, e = this.card; this.A.menu.fresh?.('pause'); this.A.menu.fresh?.('jobs'); e.classList.toggle('on', !!c); if (!c) return; const D = JOBS[c.j], mine = c.by === this.id, touch = this.g.input.mode === 'touch', key = this.g.input.mode === 'pad' ? 'LB' : 'Enter', dot = id => `<i style="--c:${esc(this.col(id))}">${esc(this.name(id))}</i>`;
    e.innerHTML = `<div class="tp">${icon(D.i)}<p><b>${D.n}</b>${D.o ? ` ${D.o[c.v] || ''}` : ''}<small>${mine ? 'Wer kommt mit?' : `${esc(this.name(c.by))} fragt, wer mitkommt`}</small></p></div><div class="wh">${c.yes.map(dot).join('')}</div><div class="bt">${mine ? `<button class="on" data-y="1">Jetzt los${touch ? '' : ` <kbd>${key}</kbd>`}</button><button data-y="0">Absagen</button>` : c.said ? '<span>Du bist dabei. Gleich geht es los.</span>' : `<button class="on" data-y="1">Mitmachen${touch ? '' : ` <kbd>${key}</kbd>`}</button><button data-y="0">Nein</button>`}</div><u></u>`;
  }
  // ------------------------------------------------ news from the others
  got(P, m) {
    if (m.e !== 'j' || typeof m.k !== 'string') return; const { g } = this, c = this.call, J = this.cur, O = g.online;
    if (m.k === 'call') {
      if (!JOBS[m.j] || !Number.isInteger(m.no)) return; const no = () => this.say({ k: 'in', no: m.no, y: 0 }, P.id); if (J || !g.missions.roam) { no(); O?.toast(P, `ruft zu „${JOBS[m.j].n}“`); return; } if (c) { if (c.by !== this.id || c.no < m.no) { no(); return; } this.say({ k: 'off', no: c.no }); }
      this.call = { no: m.no, j: m.j, v: num(m.v, 0, 9) | 0, by: P.id, T: CALL, yes: [P.id], ans: new Set() }; this.show(); g.audio?.play('ui_ok', { bus: 'ui', vol: .8 }); if (g.input.mode === 'keys') O?.toast(P, `ruft zu „${JOBS[m.j].n}“`); return;
    }
    if (m.k === 'in') { if (!c || m.no !== c.no) return; c.ans.add(P.id); if (m.y && !c.yes.includes(P.id)) c.yes.push(P.id); this.show(); if (c.by === this.id && this.others.every(q => c.ans.has(q.id))) c.T = Math.min(c.T, 1.4); return; }
    if (m.k === 'off') { if (c && c.no === m.no && c.by === P.id) { this.call = null; this.show(); O?.toast(P, 'hat abgesagt'); } return; }
    if (m.k === 'go') { const L = Array.isArray(m.L) ? m.L.filter(x => typeof x === 'string').slice(0, 8) : [], mine = c && c.no === m.no && c.by === P.id; if (mine && c.said && L.includes(this.id) && L[0] === P.id) { this.enter({ no: m.no, j: c.j, v: c.v, L }); return; } if (mine) { this.call = null; this.show(); } if (JOBS[m.j]) O?.toast(P, `startet „${JOBS[m.j].n}“`); return; }
    if (!J || m.no !== J.no || !J.L.includes(P.id)) return; const boss = P.id === J.L[0];
    switch (m.k) {
      case 'rdy': J.rdy.add(P.id); break; case 'run': if (boss) J.run = true; break; case 'st': if (boss && m.S && typeof m.S === 'object') { J.S = m.S; if (Array.isArray(m.L) && !m.L.includes(this.id)) this.late(); } break; case 'me': { const V = J.V.get(P.id); if (V && m.v && typeof m.v === 'object') for (const k of ['i', 'p', 'f', 'k']) if (k in m.v) V[k] = num(m.v[k], 0, 1e5); break; }
      case 'do': if (this.lead && J.on) J.D.did?.(J, J.r, P.id, m); break; case 'end': if (boss) this.over(m.R); break; case 'out': O?.toast(P, 'ist raus'); this.gone(P.id);
    }
  }
  /** somebody left the job or the room. Their work goes on elsewhere */
  gone(id) {
    const c = this.call, J = this.cur; if (c) { if (c.by === id) { this.call = null; this.show(); } else if (c.yes.includes(id)) { c.yes = c.yes.filter(x => x !== id); this.show(); } } if (!J || id === this.id || !J.L.includes(id)) return; const boss = J.L[0] === id; if (boss) { J.L.shift(); if (this.lead && J.on) { this.g.online?.say('Du führst den Auftrag jetzt.'); this.run(J, true); } } else J.L = J.L.filter(x => x !== id); if (this.lead && J.on) J.D.lost?.(J, J.r, id); J.V.delete(id);
  }
  // ------------------------------------------------ in, through and out
  async enter(c) {
    const { g, A } = this, C = g.control, m = g.missions, me = g.player, D = JOBS[c.j], no = ++this.nr; this.call = null; this.show(); const J = this.cur = { ...c, D, jobs: this, me: this.id, S: {}, V: new Map(c.L.map(id => [id, {}])), rdy: new Set([this.id]), E: new Set(), foes: [], t: 0, on: false, run: false, boss: c.L[0] === this.id, slot: c.L.indexOf(this.id) }, off = () => this.cur !== J || no !== this.nr, wait = async (f, s) => { const t = now(); while (!off() && !f() && now() - t < s * 1000) await new Promise(q => setTimeout(q, 50)); };
    if (A.menu.open) A.resume(); g.phone?.close(true); C.lock = true; g.audio?.voicePack('jobs').catch(() => { }); g.hud.tip(''); await new Promise(f => g.hud.fade(1, .45, f)); if (off()) return;
    J.was = { guns: { ...C.pockets() }, cur: C.cur, armor: me.armor || 0, hour: g.hour }; C.fresh(); C.lock = true; g.police.reset(); m.offers.length = 0; for (const b of ['story', 'shop', 'repair']) g.hud.blip(b, null); m.goal(null); m.arrow(null); this.el.classList.remove('end'); const r = J.r = m.r = new Run(m, 'job'); r.town(D.town); this.arm();
    try {
      await D.prep(J, r); if (off()) return; C.piv.copy(me.pos); C.pitch = .12; C.wasCar = null; this.say({ k: 'rdy', no: c.no }); if (this.lead) { await wait(() => J.L.every(id => J.rdy.has(id)), 10); if (off()) return; this.say({ k: 'run', no: c.no }); } else await wait(() => J.run || this.lead, 14); if (off()) return;
      g.hud.fade(0, .7); g.hud.cap(D.n, D.cap(J), 4.5); this.song(); this.voice(D.line, .5); await r.wait(1.3); for (const n of [3, 2, 1]) { g.hud.big(n, INK.amber, '', .8); g.audio?.play('ui', { bus: 'ui', vol: .9, rate: .8 }); await r.wait(.85); } if (off()) return; g.hud.big('LOS!', INK.teal, '', .9); g.audio?.play('ui_ok', { bus: 'ui', vol: 1 }); C.lock = false; J.on = true; J.t = 0; D.play(J, r); if (this.lead) this.run(J);
    } catch (e) { if (r.dead) return; console.error('job', c.j, e); if (!off()) { g.hud.tip('Der Auftrag ließ sich nicht starten.', 5); this.leave(); } }
  }
  song() { const s = this.cur?.D.song; if (s) this.g.audio?.score(s[0], { fade: 1, vol: s[1] }); }
  /** the boss's part */
  run(J, again) { J.boss = true; if (again) this.g.net && (J.sT = 0); J.D.boss(J, J.r, again).catch(e => { if (J.r.dead) return; console.error('job', J.j, e); if (this.cur === J) this.finish({ win: 0, t: 'ABGEBROCHEN', s: 'Da ging etwas schief', p: [] }); }); }
  /** what one needs for it; the own things wait until it is over */
  arm() { const C = this.g.control, me = this.g.player, D = this.cur.D; for (const k in D.arms || {}) if (C.count(k) < D.arms[k]) C.give(k, D.arms[k] - C.count(k)); me.armor = Math.max(me.armor || 0, D.vest || 0); C.equip(D.hand || (C.cur in C.guns ? C.cur : 'fist')); }
  /** the shared state (only the boss writes), and what I say about myself */
  put(o) { const J = this.cur; if (!J) return; Object.assign(J.S, o); J.sd = 1; }
  mine(o) { const J = this.cur, V = J?.V.get(J.me); if (!V) return; for (const k in o) if (V[k] !== o[k]) { V[k] = o[k]; J.vd = 1; } }
  act(w, o = {}) { const J = this.cur; if (!J?.on) return; if (this.lead) J.D.did?.(J, J.r, J.me, { w, ...o }); else this.say({ k: 'do', no: J.no, w, ...o }, J.L[0]); }
  finish(R) { const J = this.cur; if (!J || !this.lead) return; this.say({ k: 'end', no: J.no, R }); this.over(R); }
  /** out before it is over */
  leave() { const J = this.cur; if (!J) return; this.say({ k: 'out', no: J.no }); const L = J.L.length; this.over(null); this.g.hud.obj(''); if (L > 1) this.g.hud.tip('Du bist raus. Die anderen machen weiter.', 4); }
  /** the telephone was in the pocket for too long: somebody else leads by now, or they count without me */
  late() { this.leave(); this.g.hud.tip('Du warst zu lange weg. Die anderen machen ohne dich weiter.', 6); }
  over(R) {
    const { g } = this, J = this.cur; if (!J) return; const lead = this.lead; this.cur = null; this.nr++; this.board(null); const C = g.control, m = g.missions, me = g.player, r = J.r; if (r) { r.clean(); if (m.r === r) m.r = null; } for (const e of J.E) { if (e.net) { e.net.job = false; continue; } if (e.half) { if (!R && lead && J.L.length > 1 && e !== me.inCar && !e.dead) g.removeCar(e); } else if (!e.gone) { if (!R && lead && J.L.length > 1) g.removePerson(e); else calm(g, e); } }
    if (J.was) { C.wp?.dispose(); C.wp = null; C.guns = { ...J.was.guns }; C.cur = J.was.cur in C.guns ? J.was.cur : 'fist'; if (!me.dead) C.equip(C.cur); me.armor = J.was.armor; if (J.D.town.hour !== undefined) { g.hour = (J.was.hour + J.t * g.clock) % 24; if (g.net) g.net.skyT = 0; } } g.hud.bar(''); g.hud.obj(''); m.goal(null); m.arrow(null); g.police.reset(); g.audio?.score(null, { fade: 1.6 }); if (m.roam) m.show(); g.net?.apply(); if (me.dead) { const c = me.pos, y = ground(c.x, c.z, c.y + 2); C.spare = y < .4 ? dry(g, c) : { x: c.x, y, z: c.z }; } else C.lock = false; if (!J.on) g.hud.fade(0, .6); if (!R || !J.on) return;
    const p = (Array.isArray(R.p) ? R.p : []).slice(0, 12), i = p.findIndex(q => q?.id === J.me), my = p[i], first = J.D.vs && J.L.length + (J.S.ai?.length || 0) > 1, win = first ? i === 0 : !!R.win, cash = num(my?.$, 0, 20000) | 0; this.endT = g.t; g.hud.big(first ? i === 0 ? 'ERSTER!' : i > 0 ? `${i + 1}. PLATZ` : 'VORBEI' : txt(R.t), win || first && i > 0 && i < 3 ? INK.amber : INK.coral, txt(R.s, 60), 6); g.audio?.sting(win || first && i === 1 ? 'win' : 'fail'); if (cash) g.after(1.4, () => g.hud.cash(cash)); this.voice(win || first && i === 1 ? 'j_win' : 'j_fail', 2.6);
    const B = g.stats.jobs ??= {}, k = J.j + (J.D.o ? J.v : ''), b = B[k] ??= { n: 0 }, v = num(my?.b, 0, 1e4); if (win) b.n++; if (v) b.b = b.b === undefined ? v : J.j === 'race' ? Math.min(b.b, v) : Math.max(b.b, v); this.el.classList.add('end'); this.board(['', '', ''], p.map((q, i) => ({ n: `${first ? i + 1 + '  ' : ''}${txt(q?.n, 14)}`, c: /^#[0-9a-f]{6}$/i.test(q?.c) ? q.c : '#fff', me: q?.id === J.me, v: txt(q?.v, 24), $: num(q?.$, 0, 20000) | 0 }))); const nr = this.nr; g.after(7, () => { if (nr === this.nr) this.board(null); }); g.after(2, () => g.save?.());
  }
  /** the police has him: that costs a life too */
  caught() { const p = this.g.player.pos; this.act('rip', { p: [r2(p.x), r2(p.y), r2(p.z)] }); }
  /** back to the title */
  quit() { if (this.call) { if (this.call.by === this.id) this.say({ k: 'off', no: this.call.no }); this.call = null; this.show(); } this.leave(); }
  /** what is his and waits for the end of the job; this is what gets saved */
  get own() { const w = this.cur?.was; return w ? { guns: w.guns, cur: w.cur, armor: Math.round(w.armor) } : null; }
  /** how many sacks somebody carries */
  bags(id) { const J = this.cur, K = J?.on && J.S.sk; return Array.isArray(K) ? K.filter(q => q?.[3] === id).length : 0; }
  /** one of the men we are after */
  foe(p) { const J = this.cur; return !!J?.on && (J.E.has(p) || !!p.net?.job); }
  /** this job has a time of day of its own */
  get sky() { return this.cur?.r && this.cur.D.town.hour !== undefined; }
  /** the room got new rules in the middle of it */
  tune() { const J = this.cur; if (J?.r && !J.r.dead) J.r.town(J.D.town); }
  /** up again, not far from where it happened. No hospital, no bill */
  where() { const C = this.g.control, s = C.spare; C.spare = null; if (s) return { ...s, ry: this.g.player.yaw }; const J = this.cur; return J?.on ? J.D.back(J, J.r) : null; }
  async again(q) { const J = this.cur; if (!J) return; this.arm(); this.song(); if (q.car) try { await ride(J, J.r, q.car, q); } catch (e) { if (!J.r.dead) console.error('job', e); } }
  // ------------------------------------------------ on the glass
  /** what counts, and who has how much of it */
  board(h, rows) {
    const k = h ? JSON.stringify([h, rows]) : ''; if (k === this.bk) return; this.bk = k; this.el.classList.toggle('on', !!h); const a = this.app.classList; a.toggle('job', !!h); a.toggle('jobend', !!h && this.el.classList.contains('end')); if (!h) return; this.hd.forEach((e, i) => { e.textContent = h[i] ?? ''; }); this.ol.replaceChildren(...rows.slice(0, 8).map(q => { const e = document.createElement('li'), n = document.createElement('span'), v = document.createElement('i'); e.style.setProperty('--c', q.c); e.classList.toggle('me', !!q.me); n.textContent = q.n; v.textContent = q.v; e.append(n, v); if (q.$) { const c = document.createElement('b'); c.textContent = '$' + q.$.toLocaleString('de-DE'); e.append(c); } return e; }));
  }
  update(s, dt) {
    const { g } = this, c = this.call, I = g.input; if (c) { c.T -= dt; if (!c.said && !this.A.menu.open && (I.hit.ok && !g.phone?.on || I.mode === 'pad' && I.hit.next)) { I.hit.ok = I.hit.next = 0; this.answer(1); } const b = this.card.lastElementChild; if (b) b.style.transform = `scaleX(${clamp(c.T / CALL)})`; if (c.by === this.id) { if (c.T <= 0) this.begin(); } else if (c.T < (c.said ? -25 : -4)) { this.call = null; this.show(); } }
    const J = this.cur; if (!J?.r) return; if (J.on) { J.t += dt; if ((J.uT = (J.uT || 0) - dt) < 0) { J.uT = .15; this.board(J.D.head(J), J.D.rows(J)); } if (J.foes.length && (J.nT = (J.nT || 0) - dt) < 0) { J.nT = .7; for (const p of J.foes) if (p.brain && !p.dead) { const T = this.near(p.pos); if (T && p.brain.target !== T) p.brain.target = T; } } }
    const n = g.net; if (!n) return; const T = now(), gap = T - (J.nw ?? T); J.nw = T; if (J.L.length > 1) { if (gap > (this.lead ? 9000 : 30000)) { this.late(); return; } if (J.on) for (const id of [...J.L]) { const P = id !== J.me && n.peers.get(id); if (P && T - (P.heard || T) > (id === J.L[0] ? 11000 : 34000)) this.gone(id); } } if (this.lead) { if ((J.eT = (J.eT || 0) - dt) < 0) { J.eT = .5; const E = [...J.E].filter(e => !(e.half ? e.dead : e.gone) && !e.net).map(e => n.num(e)); if (E.join() !== (J.S.E || []).join()) this.put({ E }); } if ((J.sT = (J.sT || 0) - dt) < 0 && (J.sd || J.sT < -1.6)) { J.sT = .12; J.sd = 0; this.say({ k: 'st', no: J.no, S: J.S, L: J.L }); } } else if (Array.isArray(J.S.E) && (J.eT = (J.eT || 0) - dt) < 0) { J.eT = .4; for (const x of J.S.E) { const q = n.rep(J.L[0], x); if (q) q.job = true; } }
    if ((J.vT = (J.vT || 0) - dt) < 0 && (J.vd || J.vT < -2.5)) { J.vT = .2; J.vd = 0; this.say({ k: 'me', no: J.no, v: J.V.get(J.me) }); }
  }
  onDeath(p, kind, by) { const J = this.cur, me = this.g.player; if (!J?.on) return; if (p === me) this.act('rip', { p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)] }); else if (by === me && p.role === 'goon') this.mine({ k: (J.V.get(J.me)?.k || 0) + 1 }); }
}
// ---------------------------------------------------------------- pages of the menu
export const JOBPAGE = {
  jobs() {
    const O = this.g.jobs, S = this.g.stats.jobs || {}, n = O.others.length, best = (k, D, v) => { const b = S[k + (D.o ? v : '')]?.b; return b ? `<small>${k === 'race' ? exact(b) : k === 'guard' ? many(b, 'Treffer', 'Treffer') : k === 'truck' ? many(b, 'Sack', 'Säcke') : many(b, 'Paket', 'Pakete')}</small>` : ''; };
    return `<h2>Aufträge</h2><div class="scroll"><p>${n ? `${n === 1 ? 'Dein Mitspieler bekommt' : `Deine ${n} Mitspieler bekommen`} eine Einladung und ${n === 1 ? 'kann' : 'können'} mitmachen.` : this.g.net ? 'Noch bist du allein im Raum. Du kannst trotzdem loslegen.' : 'Allein oder online mit Freunden. Auto und Waffen gibt es dazu.'}</p>${Object.entries(JOBS).map(([k, D]) => `<div class="row jb${D.o ? ' opt' : ''}">${icon(D.i)}<label>${D.n}<small>${D.d}</small></label><div class="ch">${(D.o || ['Starten']).map((t, v) => `<button data-a="j-go" data-k="${k}" data-o="${v}">${t}${best(k, D, v)}</button>`).join('')}</div></div>`).join('')}</div>${this.b('back', 'Zurück', 'bk')}`;
  },
  jobBtn() { const O = this.g.jobs, c = O.call; return O.cur ? this.b('j-out', 'Auftrag verlassen') : c && !c.said && c.by !== O.id ? this.b('j-yes', `Mitmachen: ${JOBS[c.j].n}`) : this.b('jobs', 'Aufträge'); },
  jobAct(a, b) { const O = this.g.jobs; if (a === 'j-go') { const w = O.why(); if (w) { const h = b.innerHTML; b.textContent = w; setTimeout(() => { if (b.isConnected) b.innerHTML = h; }, 1900); return; } this.A.resume(); O.start(b.dataset.k, +b.dataset.o); } else if (a === 'j-yes') { this.A.resume(); O.answer(1); } else if (a === 'j-out') { this.A.resume(); O.leave(); } },
};
