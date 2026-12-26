// How a person and a car look on the wire. Every record stands alone: whoever gets it can build the thing from nothing.
import { clamp } from '../core/m.js';
export const MODELS = ['milo', 'zoe', 'kane', 'cop', 'goon', 'f1', 'f2', 'f3', 'f4', 'm1', 'm2', 'm3', 'm4'], CARS = ['sedan', 'gt', 'suv', 'van', 'piko', 'pickup', 'taxi', 'police'], ARMS = ['fist', 'pistol', 'smg', 'shotgun', 'rocket', 'revolver', 'rifle', 'sniper'], ROLES = ['', 'cop', 'goon', 'player', 'cast'];
/** ways to hold a telephone */
export const TEL = ['', 'look', 'cam', 'self', 'call'];
export const S = { foot: 0, air: 1, act: 2, swim: 3, seat: 4, enter: 5, rag: 6, dead: 7 }, NAMES = Object.keys(S);
/** a peer's name as four bytes */
export const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const Q = 40, BIG = 780;
/** people: 24 bytes, a few more with a car, a gun up or somebody at the controls (eyes, telephone, whether they are talking) */
export function putPerson(o, p, n, ref) {
  const st = p.dead ? S.dead : S[p.state] ?? 0, w = p.weapon, aim = !!(w && w.want && !w.d.melee && st < 2), me = p.role === 'player', k = st === S.seat ? p.inCar : st === S.enter ? p.going?.car : null, r = k && ref(k), v = p.vel;
  o.u8(1).u16(n).u8(MODELS.indexOf(p.human.model.name)).u8(Math.max(0, ROLES.indexOf(p.role || '')) | (p.voice ? 8 : 0) | (aim ? 16 : 0) | ((p.landK || 0) > .5 ? 32 : 0) | (p.dive ? 64 : 0) | (r ? 128 : 0)).u8(r || st < 4 || st > 5 ? st : 0).i16(p.pos.x * Q).i16(p.pos.y * 100).i16(p.pos.z * Q).i8(v.x * 10).i8(v.y * 5).i8(v.z * 10).ang(p.yaw).u8(clamp(p.hp / (p.max || 100)) * 255).u8(Math.max(0, ARMS.indexOf(w?.kind)));
  if (r) o.u32(r[0]).u16(r[1]).i8(st === S.seat ? p.seatS : p.going.s); if (aim) o.i16(clamp(w.at.x, -BIG, BIG) * Q).i16(clamp(w.at.y, -300, 300) * 100).i16(clamp(w.at.z, -BIG, BIG) * Q); if (!me) return; o.i8(clamp(p.eyeYaw ?? 0, -3.1, 3.1) * 40).i8(clamp(p.eyePitch ?? 0, -1.5, 1.5) * 80); const c = p.held?.tel ? p.held : null, m = c && !c.back ? Math.max(0, TEL.indexOf(c.mode)) : 0; o.u8(m | (c?.wide ? 8 : 0) | (c?.sign & 3) << 4 | (c?.lamp ? 64 : 0) | (p.mouth > .14 ? 128 : 0)); if (m) o.i8(clamp(c.pitch, -1.5, 1.5) * 80);
}
export function getPerson(i) {
  const s = { kind: 1, n: i.u16(), m: i.u8() }, f = i.u8(); s.role = ROLES[f & 7] || ''; s.voice = f >> 3 & 1; s.low = f >> 5 & 1; s.dive = f >> 6 & 1; s.st = i.u8(); s.x = i.i16() / Q; s.y = i.i16() / 100; s.z = i.i16() / Q; s.vx = i.i8() / 10; s.vy = i.i8() / 5; s.vz = i.i8() / 10; s.yaw = i.ang(); s.hp = i.u8() / 255; s.arm = i.u8();
  if (f & 128) { s.car = [i.u32(), i.u16()]; s.seat = i.i8(); } if (f & 16) s.at = { x: i.i16() / Q, y: i.i16() / 100, z: i.i16() / Q }; if (s.role === 'player') { s.ey = i.i8() / 40; s.ep = i.i8() / 80; const t = i.u8(); s.tel = t & 7; s.wide = !!(t & 8); s.sign = t >> 4 & 3; s.lamp = t >> 6 & 1; s.talk = t >> 7; s.tp = s.tel ? i.i8() / 80 : 0; if (s.tel >= TEL.length) throw new RangeError('tel'); } if (s.st > 7 || s.m >= MODELS.length || s.arm >= ARMS.length || (s.st === 4 || s.st === 5) && !s.car) throw new RangeError('person'); return s;
}
const PARTS = [1, 2, 3, 4, 5, 6];
/** cars: 51 bytes */
export function putCar(o, k, n) {
  const b = k.b, p = b.translation(), q = b.rotation(), v = b.linvel(), w = b.angvel(), c = k.look; let flat = 0, gone = 0, torn = 0; for (let i = 0; i < 4; i++) { if (k.w[i].flat) flat |= 1 << i; if (k.gone[i + 1]) gone |= 1 << i; } for (const i of PARTS) if (k.h.hinge[i] && !c.hasPart(i)) torn |= 1 << i;
  o.u8(2).u16(n).u8(CARS.indexOf(k.name)).u32(k.paint >>> 0 & 0xffffff | Math.round(clamp(k.dirt ?? 0) * 15) << 24 | (k.cab ? 1 << 28 : 0) | (k.wrecked ? 1 << 29 : 0) | (k.open ? 1 << 30 : 0)).u16((k.engine ? 1 : 0) | (k.lights ? 2 : 0) | (k.siren ? 4 : 0) | (k.horn > 0 ? 8 : 0) | (k.hand ? 16 : 0) | (k.hazard ? 32 : 0) | (k.turnSig > 0 ? 64 : k.turnSig < 0 ? 128 : 0) | (k.civil ? 256 : 0) | (k.parked ? 512 : 0) | (k.locked ? 1024 : 0) | (k.engOn ? 2048 : 0) | (k.boom > 0 ? 4096 : 0) | (k.mine ? 8192 : 0) | (k.gear < 0 ? 16384 : 0));
  o.f32(p.x).f32(p.y).f32(p.z).i16(q.x * 32767).i16(q.y * 32767).i16(q.z * 32767).i16(q.w * 32767).i16(v.x * 100).i16(v.y * 100).i16(v.z * 100).i8(w.x * 20).i8(w.y * 20).i8(w.z * 20).i8(k.steerA * 150).u8(Math.round(clamp(k.throttle) * 15) | Math.round(clamp(k.brake) * 15) << 4).u8(clamp(k.hp / 1000) * 250).u8(flat | gone << 4).u8(torn).u8(clamp(k.fill) * 255);
}
export function getCar(i) {
  const s = { kind: 2, n: i.u16(), m: i.u8() }, c = i.u32(), f = i.u16(); s.color = c & 0xffffff; s.dirt = (c >>> 24 & 15) / 15; s.cab = c >>> 28 & 1; s.wrecked = c >>> 29 & 1; s.open = c >>> 30 & 1; s.engine = f & 1; s.lights = !!(f & 2); s.siren = !!(f & 4); s.horn = f >> 3 & 1; s.hand = f >> 4 & 1; s.hazard = f >> 5 & 1; s.sig = f & 64 ? 1 : f & 128 ? -1 : 0; s.civil = f >> 8 & 1; s.parked = f >> 9 & 1; s.locked = f >> 10 & 1; s.engOn = !!(f & 2048); s.boom = f >> 12 & 1; s.owned = f >> 13 & 1; s.rev = f >> 14 & 1;
  s.x = i.f32(); s.y = i.f32(); s.z = i.f32(); const q = [i.i16(), i.i16(), i.i16(), i.i16()], l = Math.hypot(...q); if (!(l > 1e4) || s.m >= CARS.length || Math.abs(s.x) > 2e3 || Math.abs(s.y) > 500 || Math.abs(s.z) > 2e3) throw new RangeError('car'); s.q = { x: q[0] / l, y: q[1] / l, z: q[2] / l, w: q[3] / l }; s.vx = i.i16() / 100; s.vy = i.i16() / 100; s.vz = i.i16() / 100; s.wx = i.i8() / 20; s.wy = i.i8() / 20; s.wz = i.i8() / 20; s.steer = i.i8() / 150; const t = i.u8(); s.thr = (t & 15) / 15; s.brk = (t >> 4) / 15; s.hp = i.u8() * 4; const g = i.u8(); s.flat = g & 15; s.gone = g >> 4; s.torn = i.u8(); s.fill = i.u8() / 255; return s;
}
