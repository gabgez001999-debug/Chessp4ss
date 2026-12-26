// Skeleton maths. Every bone is bound with identity rotation, so a local quaternion is simply
// "how far is this bone turned away from the bind pose, relative to its parent".
import * as THREE from '../../vendor/three.js';
import { qMul, qInvMul, qRot, qAxis, qFromTo, qNlerp, qBasis, clamp } from '../core/m.js';

const T = new Float32Array(32), V = new Float32Array(24);
export const FINGERS = ['th', 'in', 'mi', 'ri', 'pi'];

/** Static data shared by all instances of one character model. */
export class RigDef {
  constructor(bones) {
    const n = this.n = bones.length;
    this.names = bones.map(b => b.n); this.idx = Object.fromEntries(bones.map((b, i) => [b.n, i]));
    this.parent = Int16Array.from(bones, b => b.p);
    this.bind = new Float32Array(n * 3); this.tail = new Float32Array(n * 3); this.off = new Float32Array(n * 3);
    bones.forEach((b, i) => { this.bind.set(b.h, i * 3); this.tail.set(b.t, i * 3); });
    for (let i = 0; i < n; i++) { const p = this.parent[i]; for (let k = 0; k < 3; k++) this.off[i * 3 + k] = this.bind[i * 3 + k] - (p < 0 ? 0 : this.bind[p * 3 + k]); }
    this.kids = Array.from({ length: n }, (_, i) => { const r = []; for (let j = i + 1; j < n; j++) { let p = this.parent[j]; while (p > i) p = this.parent[p]; if (p === i) r.push(j); } return r; });
    this.hipH = bones[0].h[1];
    this.hand = { L: this.handFrame('L'), R: this.handFrame('R') };
    this.dir = new Float32Array(n * 3); this.len = new Float32Array(n);
    for (let i = 0; i < n; i++) { let l = 0; for (let k = 0; k < 3; k++) { const d = this.tail[i * 3 + k] - this.bind[i * 3 + k]; this.dir[i * 3 + k] = d; l += d * d; } l = Math.sqrt(l) || 1; this.len[i] = l; for (let k = 0; k < 3; k++) this.dir[i * 3 + k] /= l; }
  }
  p(name) { const i = this.idx[name] * 3; return new THREE.Vector3(this.bind[i], this.bind[i + 1], this.bind[i + 2]); }
  /** Anatomical axes of a hand in bind space: forward (to knuckles), side (to thumb), palm (out of the palm). */
  handFrame(s) {
    const w = this.p('hand' + s), mi = this.p('mi1' + s), ix = this.p('in1' + s), pi = this.p('pi1' + s);
    const f = mi.clone().sub(w).normalize(), side = ix.clone().sub(pi); side.addScaledVector(f, -side.dot(f)).normalize();
    const palm = new THREE.Vector3().crossVectors(f, side); if (palm.y > 0) palm.negate();   // arms hang in an A-pose, palms face the ground
    const fingers = {};
    for (const fn of FINGERS) {
      const a = this.p(fn + '1' + s), t = new THREE.Vector3().fromArray(this.tail, this.idx[fn + '3' + s] * 3), d = t.clone().sub(a).normalize();
      let flex, spread;
      if (fn === 'th') {
        // the thumb closes across the palm towards the index base
        const to = ix.clone().lerp(mi, .5).addScaledVector(palm, .035).sub(a).normalize();
        flex = new THREE.Vector3().crossVectors(d, to).normalize(); spread = new THREE.Vector3().crossVectors(flex, d).normalize();
      } else { flex = new THREE.Vector3().crossVectors(d, palm).normalize(); spread = palm.clone(); }
      fingers[fn] = { d, flex, spread };
    }
    // right-handed frame for grips: x = palm x f, y = out of the palm, z = towards the finger tips
    const x = new THREE.Vector3().crossVectors(palm, f), q = new Float32Array(4); qBasis(q, 0, x.x, x.y, x.z, palm.x, palm.y, palm.z, f.x, f.y, f.z);
    return { w, f, side, palm, x, q, fingers, mcp: mi.clone().sub(w), size: mi.distanceTo(w) };
  }
}

/** Per-instance pose: local quats in, bone matrices out. */
export class Rig {
  constructor(def) {
    this.def = def; const n = def.n;
    this.lq = new Float32Array(n * 4); this.wq = new Float32Array(n * 4); this.wp = new Float32Array(n * 3);
    this.root = new Float32Array(def.bind.subarray(0, 3));
    for (let i = 0; i < n; i++) this.lq[i * 4 + 3] = 1;
    const size = Math.ceil(Math.sqrt(n * 4) / 4) * 4;
    this.boneMatrices = new Float32Array(size * size * 4);
    this.boneTexture = new THREE.DataTexture(this.boneMatrices, size, size, THREE.RGBAFormat, THREE.FloatType); this.boneTexture.needsUpdate = true;
    this.frame = -1; this.dirty = true; this.bones = [];
    this.fk(); this.write();
  }
  // the renderer treats this object as a THREE.Skeleton
  update() { if (this.dirty) { this.boneTexture.needsUpdate = true; this.dirty = false; } }
  computeBoneTexture() { return this; }
  dispose() { this.boneTexture.dispose(); }
  i(name) { return this.def.idx[name]; }
  reset() { this.lq.fill(0); for (let i = 3; i < this.lq.length; i += 4) this.lq[i] = 1; this.root.set(this.def.bind.subarray(0, 3)); }
  bone(i) {
    const { lq, wq, wp, def } = this, p = def.parent[i], a = i * 4, b = i * 3;
    if (p < 0) { wq[a] = lq[a]; wq[a + 1] = lq[a + 1]; wq[a + 2] = lq[a + 2]; wq[a + 3] = lq[a + 3]; wp.set(this.root, b); return; }
    qMul(wq, a, wq, p * 4, lq, a);
    qRot(wp, b, wq, p * 4, def.off[b], def.off[b + 1], def.off[b + 2]);
    wp[b] += wp[p * 3]; wp[b + 1] += wp[p * 3 + 1]; wp[b + 2] += wp[p * 3 + 2];
  }
  fk() { for (let i = 0; i < this.def.n; i++) this.bone(i); }
  fkFrom(i) { for (const k of this.def.kids[i]) this.bone(k); }
  /** Set a world rotation, keeps lq in sync and moves the children along. */
  setWorld(i, q, o = 0, kids = true) {
    const a = i * 4, p = this.def.parent[i]; const { wq, lq } = this;
    wq[a] = q[o]; wq[a + 1] = q[o + 1]; wq[a + 2] = q[o + 2]; wq[a + 3] = q[o + 3];
    if (p < 0) lq.set(wq.subarray(a, a + 4), a); else qInvMul(lq, a, wq, p * 4, wq, a);
    if (kids) this.fkFrom(i);
  }
  /** Rotate bone i in world space by quaternion q (pre-multiplied). */
  turn(i, q, o = 0) { qMul(T, 0, q, o, this.wq, i * 4); this.setWorld(i, T); }
  pos(i, v) { return v.set(this.wp[i * 3], this.wp[i * 3 + 1], this.wp[i * 3 + 2]); }
  tip(i, v) { const d = this.def, o = i * 3; qRot(V, 0, this.wq, i * 4, d.tail[o] - d.bind[o], d.tail[o + 1] - d.bind[o + 1], d.tail[o + 2] - d.bind[o + 2]); return v.set(this.wp[o] + V[0], this.wp[o + 1] + V[1], this.wp[o + 2] + V[2]); }
  /** bind-space direction -> current world direction of bone i */
  axis(i, d, v) { qRot(V, 0, this.wq, i * 4, d.x, d.y, d.z); return v.set(V[0], V[1], V[2]); }

  /** Two-bone IK. Keeps the twist of the animated pose, bends towards `pole` (world point) if given. */
  ik(a, b, c, tx, ty, tz, w = 1, px, py, pz) {
    if (w <= 0) return;
    const P = this.wp, A = a * 3, B = b * 3, C = c * 3;
    if (w < 1) { tx = P[C] + (tx - P[C]) * w; ty = P[C + 1] + (ty - P[C + 1]) * w; tz = P[C + 2] + (tz - P[C + 2]) * w; }
    const l1 = Math.hypot(P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]), l2 = Math.hypot(P[C] - P[B], P[C + 1] - P[B + 1], P[C + 2] - P[B + 2]);
    let dx = tx - P[A], dy = ty - P[A + 1], dz = tz - P[A + 2], d = Math.hypot(dx, dy, dz) || 1e-5;
    dx /= d; dy /= d; dz /= d; d = clamp(d, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * .9985);
    // bend direction: current elbow, blended to the pole
    let ex = P[B] - P[A], ey = P[B + 1] - P[A + 1], ez = P[B + 2] - P[A + 2];
    if (px !== undefined) { ex = px - P[A]; ey = py - P[A + 1]; ez = pz - P[A + 2]; }
    let k = ex * dx + ey * dy + ez * dz; ex -= dx * k; ey -= dy * k; ez -= dz * k; let el = Math.hypot(ex, ey, ez);
    if (el < 1e-4) { ex = 0; ey = 0; ez = 1; k = dz; ex -= dx * k; ey -= dy * k; ez -= dz * k; el = Math.hypot(ex, ey, ez) || 1; }
    ex /= el; ey /= el; ez /= el;
    const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const mx = dx * ca + ex * sa, my = dy * ca + ey * sa, mz = dz * ca + ez * sa;   // new upper direction
    qFromTo(T, 8, (P[B] - P[A]) / l1, (P[B + 1] - P[A + 1]) / l1, (P[B + 2] - P[A + 2]) / l1, mx, my, mz);
    qMul(T, 12, T, 8, this.wq, a * 4); this.setWorld(a, T, 12);
    const bx = P[A] + dx * d - P[B], by = P[A + 1] + dy * d - P[B + 1], bz = P[A + 2] + dz * d - P[B + 2], bl = Math.hypot(bx, by, bz) || 1;
    const cx = P[C] - P[B], cy = P[C + 1] - P[B + 1], cz = P[C + 2] - P[B + 2];
    qFromTo(T, 8, cx / l2, cy / l2, cz / l2, bx / bl, by / bl, bz / bl);
    qMul(T, 12, T, 8, this.wq, b * 4); this.setWorld(b, T, 12);
  }

  /** Spread forearm/upper-arm roll over the twist bones so wrists do not pinch. */
  twist() {
    for (const s of 'LR') {
      const fore = this.i('fore' + s), hand = this.i('hand' + s), ft = this.i('foreT' + s), arm = this.i('arm' + s), at = this.i('armT' + s), d = this.def.dir;
      this.roll(hand, d, fore * 3, .62, ft); this.roll(arm, d, arm * 3, -.55, at);
    }
  }
  /** Extract the roll of lq[src] around axis d and give a share of it to the twist bone. */
  roll(src, d, o, k, dst) {
    const q = this.lq, a = src * 4, t = q[a] * d[o] + q[a + 1] * d[o + 1] + q[a + 2] * d[o + 2]; let ang = 2 * Math.atan2(t, q[a + 3]);
    if (ang > Math.PI) ang -= 2 * Math.PI; else if (ang < -Math.PI) ang += 2 * Math.PI;
    if (k < 0) { // upper arm: twist bone inherits the roll already, take part of it off the shoulder skin
      qAxis(this.lq, dst * 4, d[o], d[o + 1], d[o + 2], 0);
    } else qAxis(this.lq, dst * 4, d[o], d[o + 1], d[o + 2], ang * k);
    this.bone(dst);
  }

  /**
   * Pose a hand. pose = {th:[spread,curl1,curl2,curl3], in:[...], mi, ri, pi} in radians.
   */
  fingers(s, pose, w = 1) {
    const H = this.def.hand[s], sg = s === 'L' ? 1 : -1;
    for (const f of FINGERS) {
      const p = pose[f], F = H.fingers[f], b = this.i(f + '1' + s);
      qAxis(T, 0, F.spread.x, F.spread.y, F.spread.z, p[0] * sg); qAxis(T, 4, F.flex.x, F.flex.y, F.flex.z, p[1]); qMul(T, 8, T, 0, T, 4);
      if (w >= 1) this.lq.set(T.subarray(8, 12), b * 4); else qNlerp(this.lq, b * 4, this.lq, b * 4, T, 8, w);
      for (let j = 1; j < 3; j++) { qAxis(T, 0, F.flex.x, F.flex.y, F.flex.z, p[j + 1]); if (w >= 1) this.lq.set(T.subarray(0, 4), (b + j) * 4); else qNlerp(this.lq, (b + j) * 4, this.lq, (b + j) * 4, T, 0, w); }
    }
  }
  write() {
    const m = this.boneMatrices, { wq, wp, def } = this, B = def.bind;
    for (let i = 0; i < def.n; i++) {
      const a = i * 4, b = i * 3, o = i * 16, x = wq[a], y = wq[a + 1], z = wq[a + 2], w = wq[a + 3];
      const xx = x * x * 2, yy = y * y * 2, zz = z * z * 2, xy = x * y * 2, xz = x * z * 2, yz = y * z * 2, wx = w * x * 2, wy = w * y * 2, wz = w * z * 2;
      const m0 = 1 - yy - zz, m1 = xy + wz, m2 = xz - wy, m4 = xy - wz, m5 = 1 - xx - zz, m6 = yz + wx, m8 = xz + wy, m9 = yz - wx, m10 = 1 - xx - yy;
      const cx = B[b], cy = B[b + 1], cz = B[b + 2];
      m[o] = m0; m[o + 1] = m1; m[o + 2] = m2; m[o + 3] = 0; m[o + 4] = m4; m[o + 5] = m5; m[o + 6] = m6; m[o + 7] = 0; m[o + 8] = m8; m[o + 9] = m9; m[o + 10] = m10; m[o + 11] = 0;
      m[o + 12] = wp[b] - (m0 * cx + m4 * cy + m8 * cz); m[o + 13] = wp[b + 1] - (m1 * cx + m5 * cy + m9 * cz); m[o + 14] = wp[b + 2] - (m2 * cx + m6 * cy + m10 * cz); m[o + 15] = 1;
    }
    this.dirty = true;
  }
}

/** Finger angles (radians): [spread, knuckle, middle joint, end joint]. The bind pose is slightly fanned and bent, so
 *  closed poses pull the fingers together (index towards the little finger = negative, little finger = positive). */
export const HANDS = {
  relaxed: { th: [.02, .22, .16, .14], in: [-.10, .10, .24, .14], mi: [-.03, .20, .32, .18], ri: [.06, .28, .38, .2], pi: [.16, .32, .40, .22] },
  open: { th: [-.25, -.1, 0, 0], in: [.03, -.18, -.12, -.06], mi: [0, -.18, -.12, -.06], ri: [-.01, -.18, -.12, -.06], pi: [-.03, -.16, -.12, -.06] },
  flat: { th: [.16, .16, .05, .03], in: [-.13, -.24, -.16, -.08], mi: [-.03, -.24, -.16, -.08], ri: [.08, -.24, -.16, -.08], pi: [.22, -.22, -.16, -.08] },
  fist: { th: [.12, .60, .62, .55], in: [-.20, 1.16, 1.58, .62], mi: [-.06, 1.22, 1.60, .62], ri: [.07, 1.26, 1.60, .62], pi: [.22, 1.30, 1.54, .62] },
  point: { th: [.12, .62, .66, .5], in: [-.08, -.12, -.06, -.02], mi: [-.02, 1.20, 1.56, .62], ri: [.09, 1.24, 1.58, .62], pi: [.22, 1.28, 1.52, .62] },
  peace: { th: [.10, .66, .70, .62], in: [-.17, -.10, -.06, -.02], mi: [.13, -.08, -.05, -.02], ri: [.08, 1.24, 1.58, .62], pi: [.20, 1.28, 1.52, .62] },
  up: { th: [-.55, -.30, -.12, -.10], in: [-.20, 1.16, 1.58, .62], mi: [-.06, 1.22, 1.60, .62], ri: [.07, 1.26, 1.60, .62], pi: [.22, 1.30, 1.54, .62] },
  claw: { th: [-.2, .1, .4, .4], in: [.02, 0, .8, .6], mi: [0, 0, .85, .6], ri: [0, 0, .85, .6], pi: [0, 0, .8, .6] },
};
const FR = { th: .0095, in: .0085, mi: .0088, ri: .0083, pi: .0074 };   // finger radius (m)

/**
 * Close a hand around an object, joint by joint, and stop where flesh meets surface. Nothing is guessed, so
 * fingers neither float nor cut through what they hold.
 * sdf(x,y,z): signed distance in the grip frame of the hand (x = to the thumb, y = out of the palm, z = to the finger tips), origin = middle knuckle.
 */
export function solveGrip(def, s, sdf, { start = HANDS.open, max = [1.45, 1.7, .95], thumb = [1.0, .9, .9], spread, only, press = .0012 } = {}) {
  const H = def.hand[s], sg = s === 'L' ? 1 : -1, out = {}, P = new Float32Array(12), Q = new Float32Array(4), A = new Float32Array(8), v = new Float32Array(3), o = def.p('mi1' + s);
  const local = (x, y, z) => { x -= o.x; y -= o.y; z -= o.z; return sdf(x * H.side.x + y * H.side.y + z * H.side.z, x * H.palm.x + y * H.palm.y + z * H.palm.z, x * H.f.x + y * H.f.y + z * H.f.z); };
  for (const f of FINGERS) {
    const F = H.fingers[f], a = (start[f] || HANDS.open[f]).slice(), b = def.idx[f + '1' + s]; if (spread?.[f] !== undefined) a[0] = spread[f]; else if (f !== 'th') a[0] = HANDS.fist[f][0];
    out[f] = a; if (only && !only.includes(f)) { out[f] = start[f].slice(); continue; }
    const lim = f === 'th' ? thumb : max, r = FR[f] * def.hipH / .95;
    // distance of one phalanx (sampled along its length) to the object
    const dist = j => {
      qAxis(A, 0, F.spread.x, F.spread.y, F.spread.z, a[0] * sg); qAxis(A, 4, F.flex.x, F.flex.y, F.flex.z, a[1]); qMul(Q, 0, A, 0, A, 4);
      P[0] = def.bind[b * 3]; P[1] = def.bind[b * 3 + 1]; P[2] = def.bind[b * 3 + 2];
      for (let k = 0; k <= j; k++) {
        const i = (b + k) * 3; if (k) { qAxis(A, 0, F.flex.x, F.flex.y, F.flex.z, a[k + 1]); qMul(A, 4, Q, 0, A, 0); Q.set(A.subarray(4, 8)); }
        qRot(v, 0, Q, 0, def.tail[i] - def.bind[i], def.tail[i + 1] - def.bind[i + 1], def.tail[i + 2] - def.bind[i + 2]);
        if (k < j) { P[0] += v[0]; P[1] += v[1]; P[2] += v[2]; }
      }
      let m = 9; for (let t = .25; t <= 1.01; t += .25) m = Math.min(m, local(P[0] + v[0] * t, P[1] + v[1] * t, P[2] + v[2] * t)); return m - r * (j === 2 ? .86 : 1) + press;
    };
    const gap = j => { let d = 9; for (let k = j; k < 3; k++) d = Math.min(d, dist(k) + (k > j ? .004 : 0)); return d; };
    // stop at contact; a joint that starts out touching may still turn as long as it does not press deeper
    for (let j = 0; j < 3; j++) { let n = 0, d0 = gap(j); while (a[j + 1] < lim[j] && n++ < 120) { a[j + 1] += .02; const d = gap(j); if (d <= 0 && d < d0 - 1e-5) { a[j + 1] -= .02; break; } d0 = d; } }
  }
  return out;
}
/** The thumb has to find its own way round an object: search its four angles for a pose that touches `goal` without entering the shape. */
export function solveThumb(def, s, sdf, goal, r = FR.th * def.hipH / .95) {
  const H = def.hand[s], F = H.fingers.th, sg = s === 'L' ? 1 : -1, b = def.idx['th1' + s], o = def.p('mi1' + s), Q = new Float32Array(4), A = new Float32Array(8), v = new Float32Array(3), P = new Float32Array(12);
  const cost = a => {
    qAxis(A, 0, F.spread.x, F.spread.y, F.spread.z, a[0] * sg); qAxis(A, 4, F.flex.x, F.flex.y, F.flex.z, a[1]); qMul(Q, 0, A, 0, A, 4); let x = def.bind[b * 3], y = def.bind[b * 3 + 1], z = def.bind[b * 3 + 2], c = 0;
    for (let k = 0; k < 3; k++) {
      const i = (b + k) * 3; if (k) { qAxis(A, 0, F.flex.x, F.flex.y, F.flex.z, a[k + 1]); qMul(A, 4, Q, 0, A, 0); Q.set(A.subarray(4, 8)); } qRot(v, 0, Q, 0, def.tail[i] - def.bind[i], def.tail[i + 1] - def.bind[i + 1], def.tail[i + 2] - def.bind[i + 2]);
      for (let q = k ? .0 : .5; q <= 1.01; q += .25) { const X = x + v[0] * q - o.x, Y = y + v[1] * q - o.y, Z = z + v[2] * q - o.z; P[0] = X * H.side.x + Y * H.side.y + Z * H.side.z; P[1] = X * H.palm.x + Y * H.palm.y + Z * H.palm.z; P[2] = X * H.f.x + Y * H.f.y + Z * H.f.z; const pen = r * (k === 2 ? .9 : 1) - sdf(P[0], P[1], P[2]); if (pen > .001) c += (pen * 1000 - 1) ** 2 * 1.5; if (k === 2 && q > .4) c += Math.min(Math.abs(pen) * 1000, 12) * .4; } x += v[0]; y += v[1]; z += v[2];
    }
    return c + ((P[0] - goal[0]) ** 2 + (P[1] - goal[1]) ** 2 + (P[2] - goal[2]) ** 2) * 1e6 * .04 + (Math.abs(a[0]) * 1.5 + a[2] * a[2] + a[3] * a[3]) * .8;
  };
  let best = 1e9, a = [0, 0, 0, 0]; for (let i = -1.4; i <= 1.41; i += .28) for (let j = -.5; j <= 1.1; j += .27) for (let k = -.1; k <= .9; k += .25) for (let l = -.1; l <= .9; l += .33) { const c = cost([i, j, k, l]); if (c < best) { best = c; a = [i, j, k, l]; } }
  const lim = [[-1.5, 1.5], [-.6, 1.2], [-.15, 1.0], [-.15, 1.1]]; for (let st = .14; st > .004; st *= .6) for (let n = 0; n < 6; n++) for (let j = 0; j < 4; j++) for (const d of [-st, st]) { const q = a.slice(); q[j] = clamp(q[j] + d, ...lim[j]); const c = cost(q); if (c < best) { best = c; a = q; } }
  a.cost = best; return a;
}
// distance functions for the things hands hold (grip frame, metres)
const len = Math.hypot;
export const SHAPES = {
  /** bar across the palm: steering wheel rim, handle, tube. `tilt` turns it diagonally over the palm */
  bar: (r, y = .012, z = -.004, tilt = .0) => (px, py, pz) => { const c = Math.cos(tilt), sn = Math.sin(tilt), q = pz * c - px * sn; return len(py - y - r, q - z) - r; },
  box: (hx, hy, hz, cx, cy, cz, r = .004, rot = 0) => (x, y, z) => { if (rot) { const c = Math.cos(rot), s = Math.sin(rot), X = x - cx, Z = z - cz; x = cx + X * c + Z * s; z = cz - X * s + Z * c; } const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r; return len(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; },
  /** steering wheel: a tube bent to radius R. `al` = how far the palm lies over the front of the rim, `tilt` = rim runs diagonally over the palm */
  rim: (R, r, y0, z0, al, tilt) => { const ct = Math.cos(tilt), st = Math.sin(tilt), ca = Math.cos(al), sa = Math.sin(al); return (x, y, z) => { y -= y0; z -= z0; const u = x * ct + z * st, w = -x * st + z * ct, ra = R - y * sa + w * ca, ax = y * ca + w * sa; return len(len(ra, u) - R, ax) - r; }; },
  ball: (r, cx, cy, cz) => (x, y, z) => len(x - cx, y - cy, z - cz) - r,
  union: (...f) => (x, y, z) => Math.min(...f.map(g => g(x, y, z))),
};
export function mixHand(a, b, t, out) {
  out ??= { th: [0, 0, 0, 0], in: [0, 0, 0, 0], mi: [0, 0, 0, 0], ri: [0, 0, 0, 0], pi: [0, 0, 0, 0] };
  for (const f of FINGERS) for (let i = 0; i < 4; i++) out[f][i] = a[f][i] + (b[f][i] - a[f][i]) * t;
  return out;
}
export { qBasis };
