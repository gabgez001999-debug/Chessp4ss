// Somebody already sits in the seat he wants. The thief pushes the door wide, steps up to the opening, takes the driver's near upper arm
// with both hands and hauls him onto the street. His own ride holds its clock meanwhile; the driver leaves by the same path as everybody, only faster.
import * as THREE from '../../vendor/three.js';
import { Ride, curve, HOLE, halt } from './board.js';
import { grip } from './person.js';
import { gripQuat, MOOD } from './anim.js';
import { fleshOf } from './flesh.js';
import { G, mask, ALL } from '../phys/phys.js';
import { MAX } from '../veh/door.js';
import { smooth, lerp, clamp } from '../core/m.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), u = V(), f = V(), n = V(), w = V(), q = new THREE.Quaternion(), iq = new THREE.Quaternion(), WALL = mask(ALL, G.WORLD | G.PROP | G.VEH);
const UP = (t, o) => { o[0] = -.03; o[1] = .10; o[2] = .27; return o; };   // the driver's own hands: up in front of him
export class Jack {
  constructor(R, vic) {
    this.R = R; this.v = vic; this.at = .62; this.t = 0; this.on = this.over = this.gone = false; this.T = 2.20; this.fx = [0, 0, 0, 0]; const { W, hs, z0, S, N, fb, car } = R; car.ai = null; car.civil = false; car.throttle = 0;
    const P0 = [...R.pel(this.at, [0, 0, 0, 0, 0])], A = { [S]: [...R.feet[S](this.at, [0, 0, 0, 0, 0, 0])], [N]: [...R.feet[N](this.at, [0, 0, 0, 0, 0, 0])] };
    // up to the opening, and back with the weight of the driver: only as far as there is room behind him
    let bx = W + .72, bz = z0 - .38; { const o = R.world(P0[0], 1, P0[2], a), w = R.world(bx, 1, bz, b); c.copy(w).sub(o); const L = c.length(), h = car.phys.ray(o.x, o.y, o.z, c.x / L, c.y / L, c.z / L, L + .34, WALL, car.b, R.p.col); if (h) { const k = Math.max(0, h.t - .34) / L; bx = P0[0] + (bx - P0[0]) * k; bz = P0[2] + (bz - P0[2]) * k; } }
    const sh = R.side(vic.bone('arm' + S, a), c), low = Math.max(-.12, 1.0 - sh.y), cz = this.corner(), zg = Math.min(cz - .33, Math.max(sh.z - .17, z0 + .11)), lean = .34 + low * .9, sink = .94 - Math.max(0, low) * .25;   // where his shoulder is decides where the thief stands and how far he bends
    this.zg = zg; const D1 = R.stance(W + .36, zg - .02, -1.20), D2 = R.stance(bx + .03, bz - .10, -.92), g1 = D1[S][1] - fb, g2 = D2[S][1] - fb, st = (p, y) => [...p, y, 0, 0], mid = (p, s, y) => [(p[0] + s[0]) / 2, Math.max(p[1], s[1]) + .08, (p[2] + s[2]) / 2, y, .22, 0];
    const F1 = { [S]: st(D1[S], -1.05), [N]: st(D1[N], -1.20) }, F2 = { [S]: st(D2[S], -.85), [N]: st(D2[N], -1.0) }, path = (s, t) => curve([[0, ...A[s]], [t[0], ...A[s]], [t[0] + .11, ...mid(A[s], F1[s], -1)], [t[0] + .22, ...F1[s]], [t[1], ...F1[s]], [t[1] + .11, ...mid(F1[s], F2[s], -1)], [t[1] + .22, ...F2[s]], [t[2], ...F2[s]], [t[2] + .11, ...mid(F2[s], A[s], -.9)], [t[2] + .22, ...A[s]], [this.T + .1, ...A[s]]]);
    this.feet = { [S]: path(S, [.26, .84, 1.88]), [N]: path(N, [.38, 1.00, 1.70]) };
    this.p = curve([[0, ...P0], [.22, ...P0], [.48, W + .36, hs * (sink + .03) + g1, zg - .04, -1.10, lean * .5], [.64, W + .31, hs * sink + g1, zg, -1.22, lean + .02], [.80, W + .32, hs * sink + g1, zg, -1.12, lean - .02], [.96, W + .40, hs * .95 + g1, zg - .06, -.98, lean * .55], [1.08, W + .54, hs * .955 + g1, lerp(zg, bz, .55), -.94, .04], [1.20, bx - .03, hs * .96 + g2, bz + .03, -.92, -.04], [1.42, bx + .05, hs * .98 + g2, bz - .20, -.95, .02], [1.62, bx + .05, hs * .985 + g2, bz - .20, -.95, .02], [2.10, ...P0], [this.T + .1, ...P0]]);
    this.tau = curve([[.52, 0], [.82, .24], [1.20, 1.0], [1.34, 1.1]]);   // the clock of the driver's own way out
  }
  step(dt) {
    const { R, v } = this, car = R.car, t = this.t += dt; this.on = true; halt(car); if (car.look.hasPart(R.i)) car.turnDoor(R.i, Math.max(car.doors[R.i] * MAX, R.lim * smooth(0, .30, t)), R.p); const here = v.inCar === car && v.state === 'seat' && !v.gone;
    if (here && !this.gone) { v.anim.look = R.p.head; if (t < .1 && !v.dead) v.face?.set(MOOD.fear); if (t > .52 && !v.ent) { const E = v.ent = new Ride(v, car, v.seatS, R.k, { out: true, lim: R.lim }); E.has = false; E.keep = true; E.rate = 0; E.flail = UP; v.busy = true; car.driver = null; } if (v.ent) v.ent.want = this.tau(Math.max(t, .52), this._t ??= [0])[0]; if (t > 1.21) this.toss(); } else if (!this.gone && t < 1.21) this.gone = true;
    // thrown means thrown: his whole weight keeps going until he is clear of the door
    if (this.gone && v.rag && t < 1.80 && R.side(v.bone('hips', a), c).x < R.W + 1.25) { const L = car.left, k = R.k; for (const B of v.rag.b) { const l = B.linvel(), m = (2.7 - (l.x * L.x + l.z * L.z) * k) * Math.min(1, dt * 10); if (m > 0) B.setLinvel({ x: l.x + L.x * k * m, y: l.y, z: l.z + L.z * k * m }, true); } }
    if (t >= this.T) { this.over = true; this.on = false; R.holds = R.holds.filter(h => h.k === 'bar'); }
  }
  /** out he goes */
  toss() { const { R, v } = this, car = R.car, k = R.k; if (this.gone) return; this.gone = true; v.freeHands = null; v.anim.look = null; v.leave(true); v.vel.set(car.v.x + car.left.x * k * 3.1 + car.fwd.x * .35, .9, car.v.z + car.left.z * k * 3.1 + car.fwd.z * .35); v.ragdoll({ tone: 1, impulse: { bone: 'chest', v: { x: car.left.x * k * 40 + car.fwd.x * 16, y: 6, z: car.left.z * k * 40 + car.fwd.z * 16 } } }).stay = 3.1; this.shield(true); R.p.g.onJack?.(R.p, v, car); }
  /** until he sits, the flying man bounces off him instead of going through him */
  shield(on) { const p = this.R.p; if (this.sh === on) return; this.sh = on; p.col.setCollisionGroups(on ? mask(G.CHAR | G.RAG, G.PROP | G.DEB | G.RAG) : mask(G.CHAR, G.PROP | G.DEB)); p.col.setRadius(on ? .34 : .26); p.solid(on); }
  /** how far forward there is room beside the open door: the rear upper corner of its frame */
  corner() { const { R } = this, H = R.car.h, h = H.hinge[R.i], e = HOLE[H.name].ed, a = R.lim; return h[2] - (Math.abs(h[0]) - e[0]) * Math.sin(a) - (h[2] - e[2]) * Math.cos(a); }
  /** the thief himself was knocked away */
  drop() { const { R, v } = this, car = R.car; if (this.sh) this.shield(false); if (this.over || this.gone || v.inCar !== car) return; if (v.ent) this.toss(); else { car.seat[v.seatS] = v; if (v.seatS === 1) car.driver = v; } this.gone = true; }
  hips(o) { this.p(this.t, o); const F = this.fx; o[0] = Math.max(o[0] + F[0], Math.min(o[0], this.R.W + .21)); o[1] += F[1]; o[2] += F[2]; o[4] += F[3]; }
  foot(s, F) { this.feet[s](this.t, F); }
  /** both hands round his upper arm, one from each side */
  arms(dt) {
    const { R, t, v, fx } = this, { p, S, N } = R, an = p.anim, def = p.human.model.def; let far = 0, post = 0; w.set(0, 0, 0); for (const s of [N, S]) {
      const from = s === N ? .42 : .50, to = s === N ? 1.08 : 1.15; if (s === S && t < .30 && R.has) { const h = R.holds.find(h => h.k === 'push'); if (h) { an.reach(S, R.door(h.p[0], h.p[1], h.p[2], a), R.hold('push', q), { off: [0, 0, -.02], pose: grip(def, S, 'flat'), speed: 13, key: 'push', glide: .08 }); continue; } }
      if (s === S && t >= .30 && t < from && !this.gone) { an.release(S, 15); continue; }   // the arm swings down past his own side and up again in front
      const lost = this.lost ??= {}, pull = t > from && t < to && !this.gone && !lost[s], D = pull ? this.on_(s, s === N ? .36 : .76) - R.arm - .14 : 0; if (s === N && t > .88 && D > .012) lost[N] = true;   // out of reach: this hand lets go, the other one pulls on
      if (pull && !lost[s]) { if (D > far && t > .5) { far = D; w.copy(a).sub(b).normalize(); } an.reach(s, a, q, { off: [0, .010 + this.r, -.004], pose: grip(def, s, 'limb'), speed: s === S && t < .77 ? 0 : 45, key: 'jack', glide: .24, arc: .05, bend: s === S ? [.05, -.62, -.12] : [.34, -.52, -.10] }); if (s === S) { const H = an.hands[s]; H.w = Math.max(H.w, smooth(from, .77, t)); }
        if (s === N) { R.side(a, c); const tx = c.x, tz = c.z; R.side(b, c); const x = R.W - .03, z = c.x > x + .02 && tx < x ? lerp(c.z, tz, (c.x - x) / (c.x - tx)) : 9; post = Math.max(0, HOLE[R.car.h.name].pz + .075 - z); } }   // his forearm passes in front of the post
      else if (t < to) R.float(s, dt, true, R.cM || R.cS); else an.release(s, 7);
    }
    // too far for one of the hands: he bends and leans after it
    if (far > 0) { const g = R.car.look.group; w.applyQuaternion(iq.copy(g.quaternion).invert()); const k = Math.min(1, dt * 22) * far; fx[0] = Math.max(-.16, fx[0] + w.x * R.k * k * .6); fx[1] = Math.max(-.14, fx[1] + w.y * k * .5); fx[2] = clamp(fx[2] + w.z * k * .8, -.16, .16); fx[3] = Math.min(.42, fx[3] + k * 1.6); } else for (let i = 0; i < 4; i++) fx[i] *= Math.exp(-dt * (t > 1.16 ? 7 : 1.2)); if (post > 0) fx[2] = Math.min(.16, fx[2] + post * Math.min(1, dt * 16));
  }
  /** a: middle of his upper arm at the share k from the shoulder; q: how this hand goes round it; r: how thick it is there */
  on_(s, k) {
    const { R, v } = this, vr = v.human.rig, vg = v.human.group, p = R.p, rig = p.human.rig, g = p.human.group, i = vr.i('arm' + R.S) * 3, j = vr.i('fore' + R.S) * 3, m = rig.i('arm' + s) * 3; b.fromArray(vr.wp, i); c.fromArray(vr.wp, j); a.lerpVectors(b, c, k); u.copy(c).sub(b).normalize(); d.copy(a);
    a.applyQuaternion(vg.quaternion).add(vg.position); u.applyQuaternion(vg.quaternion); f.fromArray(rig.wp, m).applyQuaternion(g.quaternion).add(g.position); f.subVectors(a, f); f.addScaledVector(u, -f.dot(u)).normalize(); n.crossVectors(u, f); if (s === 'R') n.negate(); gripQuat(n, f, q); { const K = (this.gq ??= {})[s] ??= { q: new THREE.Quaternion(), t: -9 }; if (this.t - K.t > .1) K.q.copy(q); else q.copy(K.q.slerp(q, 1 - Math.exp(-(this.t - K.t) * 16))); K.t = this.t; }
    // as thick as the arm really is on that side
    const F = fleshOf(v.human.model), P = F.by['arm' + R.S]; const l = f.copy(n).applyQuaternion(iq.copy(vg.quaternion).invert()); let r = .03; for (; r < .085; r += .004) if (F.at(vr, P, d.x - l.x * r, d.y - l.y * r, d.z - l.z * r, null) <= 0) break; this.r = r - .003; return b.fromArray(rig.wp, m).applyQuaternion(g.quaternion).add(g.position).distanceTo(a);
  }
}
