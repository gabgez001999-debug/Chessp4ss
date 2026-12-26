// The bracket of a cheap dashcam: a short arm on a suction cup. The car's own accelerations, wheel hop, road joints and the engine shake it, and because it is springy it rings on.
import { clamp, lerp, rnd } from '../core/m.js';
const H = 1 / 480, N = 192, TAU = Math.PI * 2, EARTH = 9.81, noise = () => (rnd() + rnd() + rnd() - 1.5) * 2;
/** pitch, yaw, roll: natural frequency, damping, where it hits the stop, and rad/s² per g sideways, up, ahead */
const AX = [{ w: TAU * 13.5, z: .060, stop: .23, a: [0, -88, 58], give: .15 }, { w: TAU * 17, z: .075, stop: .17, a: [54, 0, 0], give: .11 }, { w: TAU * 11, z: .070, stop: .20, a: [-78, 0, 0], give: .13 }];
const HOP = TAU * 11.5, ROUGH = { asphalt: 1, stone: 1.35, wood: 2.6, planks: 2.6, grass: 4.2, sand: 3.4, metal: 1.6 };
export class Mount {
  constructor() { this.x = [0, 0, 0]; this.v = [0, 0, 0]; this.slip = [0, 0, 0]; this.hist = new Float32Array(N * 3); this.n = 0; this.acc = 0; this.hx = this.hv = this.bx = this.bv = this.rx = this.rv = 0; this.ph = 0; this.next = 12; this.q = []; this.G = [0, 0, 0]; this.A = [0, 0, 0]; this.pv = null; this.rattle = 0; }
  /** somebody straightens it */
  reset() { this.slip.fill(0); this.x.fill(0); this.v.fill(0); this.pv = null; }
  /** car k moved by dt; p = the bracket in the car's own frame */
  step(dt, k, p) {
    if (dt <= 0) return; const o = this._o ??= {}, w = this._w ??= {}, d = this._d ??= {}, l = this._l ??= {}; k.toWorld(p.x, p.y, p.z, o); k.velAt(o.x, o.y, o.z, w); let T = [0, 0, 0]; if (this.pv) { d.x = (w.x - this.pv.x) / dt; d.y = (w.y - this.pv.y) / dt; d.z = (w.z - this.pv.z) / dt; k.dirLocal(d, l); T = [l.x, l.y, l.z].map(v => clamp(v / EARTH, -34, 34)); } (this.pv ??= {}).x = w.x; this.pv.y = w.y; this.pv.z = w.z;
    const s = k.speed, on = k.w.reduce((n, q) => n + (q.on ? 1 : 0), 0) / 4, rough = k.w.reduce((n, q) => n + (q.on ? ROUGH[q.surf] ?? 1.2 : 0) + (q.flat && q.on ? 5 : 0), 0) / 4, W = rough * .00108 * Math.sqrt(s), B = Math.sqrt(rough) * .017 * Math.sqrt(s), A0 = this.A, crank = k.engine && !k.wrecked ? TAU * k.rpm / 60 : 0, load = clamp(k.load ?? k.throttle ?? 0);
    for (let i = 0; i < 3; i++) this.G[i] = lerp(this.G[i], T[i], Math.min(1, dt * 14)); if (on > .4 && s > 2 && (this.next -= s * dt) < 0) { this.next = 5 + rnd() * rnd() * 60; const j = (rnd() < .5 ? 1 : -1) * (.3 + rnd()) * Math.min(1.6, Math.sqrt(s / 14)); this.q.push([0, j], [(k.h.axle[0] - k.h.axle[1]) / s, j * .8]); }   // front wheels, then the rear ones
    this.acc += dt; let n = Math.min(60, Math.floor(this.acc / H)), m = n; this.acc = Math.min(H, this.acc - n * H); const q = H ** .5;
    while (n--) {
      for (let i = this.q.length; i--;) if ((this.q[i][0] -= H) <= 0) { const j = this.q.splice(i, 1)[0][1]; this.hv += j * .11; this.bv += j * .030; this.rv += j * .012 * (rnd() - .5); }
      this.hv += (-HOP * HOP * this.hx - .26 * HOP * this.hv) * H + W * noise() * q * HOP * .1; this.hx += this.hv * H; this.bv += (-67 * this.bx - 4.4 * this.bv) * H + B * noise() * q; this.bx += this.bv * H; this.rv += (-48 * this.rx - 3.6 * this.rv) * H + B * .7 * noise() * q; this.rx += this.rv * H; this.ph += crank * H;
      const u = 1 - n / m, ax = lerp(A0[0], T[0], u), ay = lerp(A0[1], T[1], u) + this.hx * HOP * HOP * .1 + (.075 * Math.sin(this.ph * 2) * (.5 + load) + .013 * Math.sin(this.ph)) * (crank ? 1 : 0), az = lerp(A0[2], T[2], u);
      for (let i = 0; i < 3; i++) { const X = AX[i]; this.v[i] += (-X.w * X.w * this.x[i] - 2 * X.z * X.w * this.v[i] + X.a[0] * ax + X.a[1] * ay + X.a[2] * az) * H; this.x[i] += this.v[i] * H; if (Math.abs(this.x[i]) > X.stop) { const g = Math.sign(this.x[i]); this.slip[i] = clamp(this.slip[i] + g * Math.min(.05, Math.abs(this.v[i]) * .004), -X.give, X.give); this.rattle = Math.max(this.rattle, Math.min(1, Math.abs(this.v[i]) * .06)); this.x[i] = g * X.stop; this.v[i] *= -.38; } }
      const h = (this.n++ % N) * 3; this.hist[h] = this.x[0] + this.slip[0] + this.bx; this.hist[h + 1] = this.x[1] + this.slip[1]; this.hist[h + 2] = this.x[2] + this.slip[2] + this.rx;
    }
    this.A = T;
  }
  /** the sensor is read line by line: where the picture pointed while row i was read (out: 13 vectors, top first), and the mean of it */
  rows(out, mean, T = .026) { const n = out.length; mean.set(0, 0, 0); for (let i = 0; i < n; i++) { const a = clamp(T * (1 - i / (n - 1)) / H, 0, Math.min(N - 2, Math.max(0, this.n - 2))), k = Math.floor(a), f = a - k, g = j => ((((this.n - 1 - j) % N) + N) % N) * 3, p = g(k), r = g(k + 1), h = this.hist; out[i].set(lerp(h[p], h[r], f), lerp(h[p + 1], h[r + 1], f), lerp(h[p + 2], h[r + 2], f)); mean.add(out[i]); } mean.multiplyScalar(1 / n); for (const o of out) o.sub(mean); }
}
