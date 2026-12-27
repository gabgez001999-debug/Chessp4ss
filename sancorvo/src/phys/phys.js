// Physics world. Everything solid lives here; nothing in the game moves without asking it.
import * as R from '../../vendor/rapier.js';
import { HIT, MORE } from '../world/hit.js';
import { clamp, hash } from '../core/m.js';
import { unwarp, place, CITY, HARB, ZONES, KN, HILL_W, nearHill } from '../world/layout.js';
export const RP = R.default ?? R;
export const G = { WORLD: 1, PROP: 2, VEH: 4, CHAR: 8, RAG: 16, DEB: 32 };
export const mask = (is, hits) => (is << 16) | hits;
export const ALL = 0xffff, DT = 1 / 60;
const V = (x = 0, y = 0, z = 0) => ({ x, y, z }), CELL = 16, key = (a, b) => (a + 500) * 2000 + b + 500;

export class Phys {
  static async create(bytes) { await RP.init(bytes); return new Phys(); }
  constructor() {
    const w = this.w = new RP.World(V(0, -9.81, 0)); w.timestep = DT; w.numSolverIterations = 6; w.integrationParameters.maxCcdSubsteps = 3; this.q = new RP.EventQueue(true); this.tags = new Map(); this.step_ = []; this.t = 0; this.onHit = null; this.onBreak = null; this.dyn = []; this.grid = new Map();
    this._r = new RP.Ray(V(), V(0, -1, 0)); this._h = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, tag: null, col: null }; this.fixed = w.createRigidBody(RP.RigidBodyDesc.fixed());
  }
  tag(col, t) { this.tags.set(col.handle, t); return col; }
  tagOf(col) { return col ? this.tags.get(col.handle) : null; }
  /** ground meshes: [{pos:Float32Array, idx:Uint32Array}] */
  /** a solid block that belongs to a scene; call the result to take it away again */
  block(x, y, z, hx, hy, hz, ry = 0, mat = 'wood') { const c = this.tag(this.w.createCollider(RP.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }).setFriction(.8).setCollisionGroups(mask(G.WORLD, ALL))), { kind: 'solid', mat }); return () => { this.tags.delete(c.handle); this.w.removeCollider(c, false); }; }
  ground(list) { for (const { pos, idx } of list) { const d = RP.ColliderDesc.trimesh(pos, idx, RP.TriMeshFlags.FIX_INTERNAL_EDGES); d.setFriction(.9).setCollisionGroups(mask(G.WORLD, ALL)); this.tag(this.w.createCollider(d), { kind: 'ground' }); } }
  solids(list) {
    for (const s of list) { if (s.deck && s.hy < .02) continue; const d = s.hull ? RP.ColliderDesc.convexHull(new Float32Array(s.hull.flat())) : s.round ? RP.ColliderDesc.cylinder(s.hy, s.hx) : RP.ColliderDesc.cuboid(s.hx, s.hy, s.hz), h = s.ry / 2, r = (s.rx || 0) / 2; d.setTranslation(s.x, s.y, s.z); d.setRotation(s.rx ? { x: Math.sin(r) * Math.cos(h), y: Math.sin(h) * Math.cos(r), z: -Math.sin(h) * Math.sin(r), w: Math.cos(h) * Math.cos(r) } : { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }); d.setFriction(s.deck || s.ramp ? .9 : .45).setRestitution(.05).setCollisionGroups(mask(G.WORLD, ALL)); s.col = this.tag(this.w.createCollider(d), { kind: 'solid', mat: s.mat, ref: s }); if (s.off) s.col.setEnabled(false); }
  }
  /** street furniture stands still until something heavy enough arrives */
  props(items) { this.items = items; for (const type in items) if (HIT[type] || items[type][0]?.solid) for (const it of items[type]) this.addProp(type, it); }
  addProp(type, it, dynamic = false, vel) {
    const H = HIT[type]; it.type = type; const s = it.s ?? 1, round = H[0] === H[2] && H[1] > H[0] * 1.2, D = () => { const d = round ? RP.ColliderDesc.cylinder(H[1] * s, H[0] * s) : RP.ColliderDesc.cuboid(H[0] * s, H[1] * s, H[2] * s); return d.setFriction(.55).setRestitution(.15); }; it.mass = H[3]; it.brk = H[4];
    if (!dynamic && it.brk > 0 || H[3] === 0) { const d = D(), h = it.ry / 2; d.setTranslation(it.x, it.y + H[1] * s, it.z).setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }).setCollisionGroups(mask(G.PROP, ALL)); it.col = this.tag(this.w.createCollider(d), { kind: 'prop', ref: it, mat: MATS[type] || 'metal' }); this.more(it); const k = key(Math.floor(it.x / CELL), Math.floor(it.z / CELL)); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(it); return it; }
    return this.loosen(it, vel);
  }
  /** the parts of a thing that reach out above its box; b: it lies about loose */
  more(it, b) {
    const M = MORE[it.type], s = it.s ?? 1, H = HIT[it.type], h = it.ry / 2, S = Math.sin(it.ry), C = Math.cos(it.ry); if (!M) return;
    it.more = M.map(m => { const d = m.cone ? RP.ColliderDesc.cone(m.cone[0] * s, m.cone[1] * s) : RP.ColliderDesc.cuboid(m.box[0] * s, m.box[1] * s, m.box[2] * s), [x, y, z] = m.at.map(q => q * s), r = m.tilt / 2; if (b) d.setTranslation(x, y - H[1] * s, z).setRotation({ x: Math.sin(r), y: 0, z: 0, w: Math.cos(r) }).setMass(.5); else d.setTranslation(it.x + x * C + z * S, it.y + y, it.z + z * C - x * S).setRotation({ x: Math.sin(r) * Math.cos(h), y: Math.sin(h) * Math.cos(r), z: -Math.sin(h) * Math.sin(r), w: Math.cos(h) * Math.cos(r) }); return this.tag(this.w.createCollider(d.setFriction(.55).setRestitution(.1).setCollisionGroups(mask(G.PROP, ALL)), b), { kind: 'prop', ref: it, mat: m.mat || MATS[it.type] || 'metal', dyn: !!b }); });
  }
  less(it) { for (const c of it.more || []) { this.tags.delete(c.handle); if (!it.body) this.w.removeCollider(c, false); } it.more = null; }
  loosen(it, vel) {
    if (it.body) return it; const H = HIT[it.type], s = it.s ?? 1; this.less(it); if (it.col) { this.tags.delete(it.col.handle); this.w.removeCollider(it.col, false); const L = this.grid.get(key(Math.floor(it.x / CELL), Math.floor(it.z / CELL))); if (L) { const i = L.indexOf(it); if (i >= 0) L.splice(i, 1); } } const h = it.ry / 2, heavy = H[1] > 1.2;
    const b = it.body = this.w.createRigidBody(RP.RigidBodyDesc.dynamic().setTranslation(it.x, it.y + H[1] * s + .01, it.z).setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }).setLinearDamping(.12).setAngularDamping(heavy ? .5 : .35).setCcdEnabled(H[1] < 1.2)); const round = H[0] === H[2] && H[1] > H[0] * 1.2, d = round ? RP.ColliderDesc.cylinder(H[1] * s, H[0] * s) : RP.ColliderDesc.cuboid(H[0] * s, H[1] * s, H[2] * s); d.setMass(H[3]).setFriction(.55).setRestitution(.18).setCollisionGroups(mask(G.PROP, ALL)).setActiveEvents(RP.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(H[3] * 60);
    it.hy = H[1] * s; it.col = this.tag(this.w.createCollider(d, b), { kind: 'prop', ref: it, mat: MATS[it.type] || 'metal', dyn: true }); this.more(it, b); if (vel) b.setLinvel(vel, true); this.dyn.push(it); return it;
  }
  drop(it) { this.less(it); if (it.body) { this.tags.delete(it.col.handle); this.w.removeRigidBody(it.body); it.body = null; it.col = null; const i = this.dyn.indexOf(it); if (i >= 0) this.dyn.splice(i, 1); } else if (it.col) { this.tags.delete(it.col.handle); this.w.removeCollider(it.col, false); it.col = null; } it.gone = true; }
  nearProps(x, z, r, f) { const a0 = Math.floor((x - r) / CELL), a1 = Math.floor((x + r) / CELL), b0 = Math.floor((z - r) / CELL), b1 = Math.floor((z + r) / CELL); for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const L = this.grid.get(key(a, b)); if (L) for (let i = L.length; i--;) f(L[i]); } }
  /** a moving mass breaks weak things before it is stopped by them */
  plough(b, half, mass, exclude) {
    const p = b.translation(), v = b.linvel(), sp = Math.hypot(v.x, v.z); if (sp < 1.2) return; const q = b.rotation(), c = 1 - 2 * (q.x * q.x + q.y * q.y), s = 2 * (q.x * q.z + q.w * q.y), l = Math.hypot(c, s) || 1, fz = c / l, fx = s / l;
    this.nearProps(p.x, p.z, half[2] + 3, it => { if (it.y > p.y + 2.5 || it.y < p.y - 3) return; const H = HIT[it.type], dx = it.x - p.x, dz = it.z - p.z, a = dx * fx + dz * fz, o = dx * fz - dz * fx, k = Math.max(H[0], H[2], exclude?.h?.dim[1] > 2.1 && H[5] || 0) * (it.s ?? 1); const pad = sp * (this.dt || DT) * 2.2 + .06; if (Math.abs(a) > half[2] + k + pad || Math.abs(o) > half[0] + k + pad * Math.abs(v.x * fz - v.z * fx) / sp + .05) return; const to = (dx * v.x + dz * v.z) / (Math.hypot(dx, dz) || 1); if (to < .5) return; if (mass * to > it.brk) { this.loosen(it); this.onBreak?.(it, to, exclude); } });
  }
  ray(x, y, z, dx, dy, dz, max, groups = mask(ALL, G.WORLD | G.PROP | G.VEH), body = null, col = null) {
    const r = this._r; r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz; const h = this.w.castRayAndGetNormal(r, max, true, undefined, groups, col || undefined, body || undefined); if (!h) return null; const o = this._h, t = h.timeOfImpact; o.t = t; o.x = x + dx * t; o.y = y + dy * t; o.z = z + dz * t; o.nx = h.normal.x; o.ny = h.normal.y; o.nz = h.normal.z; o.col = h.collider; o.tag = this.tags.get(h.collider.handle); return o;
  }
  /** swept ball, for the camera and for fists */
  ball(x, y, z, dx, dy, dz, r, groups = mask(ALL, G.WORLD | G.VEH), body = null) { const h = this.w.castShape(V(x, y, z), { x: 0, y: 0, z: 0, w: 1 }, V(dx, dy, dz), (this.balls ??= {})[r] ??= new RP.Ball(r), 0, 1, true, undefined, groups, undefined, body || undefined); return h ? { t: h.time_of_impact ?? h.toi ?? h.timeOfImpact, col: h.collider, tag: this.tags.get(h.collider.handle), n: h.normal1 || h.normal2 } : null; }
  /** a whole wheel lowered onto the world: it climbs a kerb instead of sinking into it. Result like ray(), t measured to the tread */
  wheel(H, up, left, ang, r, max, body) {
    const W = this.wheels ??= {}, S = W[r] ??= new RP.Cylinder(.085, r); const c = Math.cos(ang), s = Math.sin(ang), fx = up.y * left.z - up.z * left.y, fy = up.z * left.x - up.x * left.z, fz = up.x * left.y - up.y * left.x; const ax = left.x * c + fx * s, ay = left.y * c + fy * s, az = left.z * c + fz * s; let qx = az, qy = 0, qz = -ax, qw = 1 + ay; const l = Math.hypot(qx, qz, qw); if (l < 1e-4) return null; qx /= l; qz /= l; qw /= l;
    const h = this.w.castShape(H, { x: qx, y: qy, z: qz, w: qw }, V(-up.x, -up.y, -up.z), S, 0, max, false, undefined, mask(ALL, G.WORLD | G.PROP | G.VEH), undefined, body || undefined); if (!h) return null; const t = h.time_of_impact ?? h.timeOfImpact ?? h.toi; if (!(t > .002)) return null; const n = h.normal1, p = h.witness1, o = this._h; if (n.x * up.x + n.y * up.y + n.z * up.z < .2) return null; o.t = t + r; o.x = p.x; o.y = p.y; o.z = p.z; o.nx = n.x; o.ny = n.y; o.nz = n.z; o.col = h.collider; o.tag = this.tags.get(h.collider.handle); return o;
  }
  /** closest solid point: skin contact, foot planting */
  near(x, y, z, groups, body = null, col = null) { const h = this.w.projectPoint(V(x, y, z), true, undefined, groups, col || undefined, body || undefined); if (!h) return null; const p = h.point; return { x: p.x, y: p.y, z: p.z, inside: h.isInside, d: Math.hypot(p.x - x, p.y - y, p.z - z), col: h.collider, tag: this.tags.get(h.collider.handle) }; }
  /** depth of a point inside solid things (0 = free), with the way out; for tests and for pushing things apart */
  depth(x, y, z, groups = mask(ALL, G.WORLD | G.PROP | G.VEH), body = null, col = null, pred) { const h = this.w.projectPoint(V(x, y, z), false, undefined, groups, col || undefined, body || undefined, pred); if (!h || !h.isInside) return null; const p = h.point; return { d: Math.hypot(p.x - x, p.y - y, p.z - z), x: p.x, y: p.y, z: p.z, tag: this.tags.get(h.collider.handle) }; }
  floor(x, y, z, max = 60, body = null) { return this.ray(x, y, z, 0, -1, 0, max, mask(ALL, G.WORLD | G.PROP | G.VEH), body); }
  contact(a, b) { let P = null; this.w.contactPair(a, b, (m, flip) => { const n = m.numSolverContacts(); if (!n || P) return; let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { const p = m.solverContactPoint(i); x += p.x; y += p.y; z += p.z; } const N = m.normal(), s = flip ? -1 : 1; P = { x: x / n, y: y / n, z: z / n, nx: N.x * s, ny: N.y * s, nz: N.z * s }; }); return P; }
  /** two cars about to meet within the next steps: the solver gets to see the contact before it happens, so sheet metal meets instead of overlapping */
  foresee(dt) {
    const L = this.step_, n = L.length; let hit = false; for (let i = 0; i < n; i++) { const a = L[i]; if (!a.half || !a.b) continue; a.see = 0; }
    for (let i = 0; i < n; i++) { const a = L[i]; if (a.see === undefined) continue; for (let j = i + 1; j < n; j++) { const b = L[j]; if (b.see === undefined) continue; const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, vx = b.v.x - a.v.x, vz = b.v.z - a.v.z, sp = Math.hypot(vx, vz), T = dt * 2.5, R = a.half[2] + b.half[2] + 1 + sp * T; if (sp < 2 || dx * dx + dz * dz > R * R || Math.abs(a.p.y - b.p.y) > 2.4 || dx * vx + dz * vz > 0) continue; if (sweep(a, b, dx, dz, vx, vz, T)) { hit = true; a.see = Math.max(a.see, a.speed * dt * 1.05 + .02); b.see = Math.max(b.see, b.speed * dt * 1.05 + .02); } } }
    for (const a of L) if (a.see !== undefined && a.see !== (a.seen || 0)) { a.b.setSoftCcdPrediction(a.see); a.seen = a.see; } return hit;
  }
  add(o) { this.step_.push(o); return o; } remove(o) { const i = this.step_.indexOf(o); if (i >= 0) this.step_.splice(i, 1); }
  /** one step of any length up to 1/40 s; slow motion simply takes smaller steps */
  step(dt = DT) {
    this.dt = dt; for (const o of [...this.step_]) o.force?.(dt); const k = this.foresee(dt) ? 4 : 1, h = this.w.timestep = dt / k;   // a crash gets four small steps: cars spin fast in that moment
    for (let i = 0; i < k; i++) {
      if (i) for (const o of this.step_) if (o.see !== undefined) { const v = o.b.linvel(); o.pv = V(v.x, v.y, v.z); } this.w.step(this.q); this.t += h;
      this.q.drainContactForceEvents(e => { const a = this.w.getCollider(e.collider1()), b = this.w.getCollider(e.collider2()); if (!a || !b) return; const A = this.tags.get(a.handle), B = this.tags.get(b.handle); if (!A || !B) return; const c = this.contact(a, b); if (!c) return; const J = e.totalForceMagnitude() * h, n = { x: c.nx, y: c.ny, z: c.nz }; A.ref?.hit?.(B, J, c, n, -1, b); B.ref?.hit?.(A, J, c, n, 1, a); this.onHit?.(A, B, J, c, n); });
    }
    for (const o of [...this.step_]) o.post?.(dt);
  }
}
/** do two car outlines (seen from above) touch within time T? separating axes, moving */
function sweep(a, b, dx, dz, vx, vz, T) {
  let t0 = 0, t1 = T; for (const c of [a, b]) for (const [ax, az] of [[c.fwd.x, c.fwd.z], [c.left.x, c.left.z]]) { const r = (o) => o.half[2] * Math.abs(o.fwd.x * ax + o.fwd.z * az) + o.half[0] * Math.abs(o.left.x * ax + o.left.z * az), R = r(a) + r(b) + .03, d = dx * ax + dz * az, v = vx * ax + vz * az; if (Math.abs(v) < 1e-4) { if (Math.abs(d) > R) return false; continue; } let s = (-R - d) / v, e = (R - d) / v; if (s > e) [s, e] = [e, s]; t0 = Math.max(t0, s); t1 = Math.min(t1, e); if (t0 > t1) return false; } return true;
}
const MATS = { bench: 'wood', crate: 'wood', pallet: 'wood', lounger: 'wood', palm: 'wood', tree: 'wood', pine: 'wood', planter: 'stone', cone: 'plastic', bin: 'metal' };
/** what is underfoot: asphalt | stone | sand | grass | wood | metal */
export function surface(x, z, tag) { if (tag && tag.mat) return tag.mat; const [u, v] = unwarp(x, z), p = place(u, v); if (v < KN && (nearHill(u, v)?.d ?? 9) < HILL_W) return 'asphalt'; if (!p.out) { if (p.road) return 'asphalt'; if (v > CITY.v1) return v > CITY.v1 + 3 && v < CITY.v1 + 6.4 ? 'asphalt' : 'stone'; const i = clamp(p.i - (u < AU_(p.i) ? 1 : 0), 0, 7), j = clamp(p.j - (v > SV_(p.j) ? 1 : 0), 0, 5), z = ZONES[j]?.[i]; return z === 'villa' || z === 'park' || z === 'flat' || z === 'park2' ? 'grass' : 'stone'; } if (u > 418 && u < HARB.u1 && v > HARB.v0 - 60 && v < HARB.v1) return 'stone'; return v > 95 ? 'sand' : 'grass'; }
import { AU, SV } from '../world/layout.js'; const AU_ = i => AU[i], SV_ = i => SV[i];
export const GRIP = { asphalt: 1, stone: .95, sand: .62, grass: .68, wood: .92, metal: .8, leaf: .6 };
