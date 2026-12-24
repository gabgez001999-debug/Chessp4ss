import * as T from 'three';
import { clamp, lerp, canvasTex } from './mesh.js';
import { ground } from './world.js';
import { WR } from './car.js';
import { Actor } from './people.js';
import * as A from './audio.js';
// Filmregie: Einstellungen mit Schnitt, Kamerafahrt, Dialog, Zeitlupe und Blenden
const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1, 0), a1 = V(), a2 = V(), a3 = V(), a4 = V(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), e1 = new T.Euler();
const ease = u => u * u * (3 - 2 * u), pt = (o, p) => typeof p === 'function' ? p(o) : o.copy(p);
let scene, cam, F = null, onEnd = null; const drives = [];
export const film = { an: false, slow: 1, on: null };
export const cast = {};
export function initFilm(s, c) { scene = s; cam = c; }
export function rufe() { if (!cast.nico) for (const k of ['nico', 'mara', 'krall', 'bruno']) cast[k] = new Actor(scene, k); return cast; }

// ---------- Kamera-Einstellungen ----------
const flat = (a, b, o) => { o.copy(b).sub(a); o.y = 0; return o.normalize(); };
export const K = {
  // feste Punkte: von p nach q, Blick von l nach m
  fest: (p, q, l, m, fov = 40, fov2 = fov) => { const P = V(...p), Q = V(...(q || p)), L = V(...l), M = V(...(m || l)); return { fov, fov2, pos: (o, u) => o.lerpVectors(P, Q, u), look: (o, u) => o.lerpVectors(L, M, u) }; },
  // über die Schulter von a auf b
  schulter: (a, b, s = 1, fov = 34) => { const A_ = a.headPos(V()), B = b.headPos(V()), d = flat(A_, B, V()), r = V(-d.z, 0, d.x); const P = A_.clone().addScaledVector(d, -0.95).addScaledVector(r, 0.42 * s); P.y += 0.1; const L = B.clone(); L.y -= 0.1; return { fov, fov2: fov - 2, pos: (o, u) => o.copy(P).addScaledVector(d, u * 0.1), look: o => o.copy(L) }; },
  // Nahaufnahme, langsam näher
  nah: (b, a, s = 1, fov = 25, w = 0.5) => { const B = b.headPos(V()), d = a ? flat(B, a.root ? a.headPos(a3) : a, V()) : V(0, 0, -1).applyQuaternion(b.root.getWorldQuaternion(q1)), k = d.clone().applyAxisAngle(UP, w * s), P = B.clone().addScaledVector(k, 1.45); P.y += 0.02; return { fov, fov2: fov - 3, pos: (o, u) => o.copy(P).addScaledVector(k, -u * 0.12), look: o => { b.headPos(o); o.y -= 0.045; o.addScaledVector(a4.set(-k.z, 0, k.x), 0.05 * s); return o; } }; },
  // beide von der Seite
  zwei: (a, b, s = 1, D = 3, h = 0.05, fov = 36) => { const A_ = a.headPos(V()), B = b.headPos(V()), M = A_.clone().lerp(B, 0.5), d = flat(A_, B, V()), r = V(-d.z, 0, d.x).multiplyScalar(s), P = M.clone().addScaledVector(r, D); P.y += h; M.y -= 0.32; return { fov, fov2: fov, pos: (o, u) => o.copy(P).addScaledVector(d, (u - 0.5) * 0.35), look: o => o.copy(M) }; },
  // ans Auto geheftet (Koordinaten im Auto)
  auto: (c, p, q, l, m, fov = 40, fov2 = fov, fest) => { const P = V(...p), Q = V(...(q || p)), L = V(...l), M = V(...(m || l)), w = o => { e1.setFromQuaternion(c.body.q, 'YXZ'); if (!fest) { e1.x = 0; e1.z = 0; } return o.applyQuaternion(q2.setFromEuler(e1)).add(c.body.pos); }; return { fov, fov2, frei: fest, pos: (o, u) => w(o.lerpVectors(P, Q, u)), look: (o, u) => w(o.lerpVectors(L, M, u)) }; },
  // steht fest und schwenkt mit
  schwenk: (p, c, h = 0.3, fov = 34, fov2 = fov, q) => { const P = V(...p), Q = V(...(q || p)); return { fov, fov2, pos: (o, u) => o.lerpVectors(P, Q, u), look: o => o.copy(c.body ? c.body.pos : c.root ? c.headPos(a3) : c).setY((c.body ? c.body.pos.y : c.root ? a3.y : c.y) + h) }; },
};
// ---------- Autos nach Drehbuch ----------
export function fahr(c, pts, dur, art = 'ein') {
  stopp(c); const cv = new T.CatmullRomCurve3(pts.map(p => V(p[0], 0, p[1])), false, 'centripetal'), d = { c, cv, dur, t: 0, art, len: cv.getLength(), v: 0 }; c.driver = 'film'; drives.push(d); step(d, 0); return d;
}
export function stopp(c) { const i = drives.findIndex(d => d.c === c); if (i >= 0) drives.splice(i, 1); }
function step(d, dt) {
  d.t += dt; const u = clamp(d.t / d.dur, 0, 1), k = d.art === 'ein' ? 1 - (1 - u) * (1 - u) : d.art === 'aus' ? u * u : u, c = d.c, b = c.body; d.cv.getPointAt(k, a1); d.cv.getTangentAt(Math.min(0.999, Math.max(0.001, k)), a2); const v = d.len / d.dur * (d.art === 'ein' ? 2 * (1 - u) : d.art === 'aus' ? 2 * u : 1), acc = dt ? clamp((v - d.v) / dt, -9, 9) : 0; d.v = v; const yaw = Math.atan2(-a2.x, -a2.z), h = ground.height(a1.x, a1.z), f = ground.height(a1.x + a2.x * 1.3, a1.z + a2.z * 1.3), r = ground.height(a1.x - a2.x * 1.3, a1.z - a2.z * 1.3); d.p = lerp(d.p || 0, acc * 0.0075, Math.min(1, dt * 7));
  b.pos.set(a1.x, Math.max(h, (f + r) / 2) + 0.53, a1.z); b.q.setFromEuler(e1.set(Math.atan2(f - r, 2.6) + d.p, yaw, 0, 'YXZ')); b.v.set(a2.x * v, 0, a2.z * v); b.w.set(0, 0, 0); b.sleep = true; const dy = d.y === undefined ? 0 : Math.atan2(Math.sin(yaw - d.y), Math.cos(yaw - d.y)); d.y = yaw; if (dt && v > 0.5) c.steer = lerp(c.steer, clamp(Math.atan(dy / dt * 2.55 / v), -0.55, 0.55), Math.min(1, dt * 8)); for (const w of c.wheels) { w.w = v / WR; w.spin += w.w * dt; w.c = 0.096; } c.synced = false; c.rpm = 900 + (v % 9) * 420; return u >= 1;
}
// ---------- Ablauf ----------
let S, T0, dur, spec, note, black = 1, blackTo = 0, blackV = 2, noise = 0, shakeF = 0;
const setBlack = v => { black = v; const e = $('schwarz'); e.style.opacity = v; e.hidden = v <= 0.003; };
export const wackel = v => { shakeF = Math.max(shakeF, v); };
export function blende(v, sp = 2) { blackTo = v; blackV = sp; if (sp > 90) setBlack(v); }
export function dreh(def, done) {
  rufe(); for (const k in cast) cast[k].reset(); F = def; onEnd = done; S = -1; film.an = true; film.slow = 1; shakeF = 0; document.body.classList.add('film'); $('film').hidden = false; $('karte').hidden = true; sag(null); setBlack(1); blackTo = 0; blackV = 1.6; if (def.musik !== undefined) A.music(def.musik); if (def.vor) def.vor(cast); for (const k in cast) if (cast[k].root.visible) cast[k].update(0.016); next();
}
function next() {
  A.hush(); S++; for (const k in cast) cast[k].talk = 0; const s = F.bild[S]; if (!s) return ende(); T0 = 0; note = null; film.slow = s.slow || 1; if (s.tu) s.tu(cast); for (const k in cast) if (cast[k].root.visible) cast[k].update(0.0001);
  if (s.sagt) { const [id, text, mood, von] = s.sagt, a = cast[id]; a.talk = 1; if (mood !== undefined) a.mood = mood; if (!von) for (const k in cast) if (k !== id && cast[k].root.visible && !cast[k].blind) cast[k].look = a; sag(a.name, text); A.speak(text, a.L); dur = 0.9 + text.length * 0.06; } else sag(null); if (s.t) dur = s.sagt ? Math.max(dur, s.t) : s.t;
  if (s.cam) spec = s.cam(cast); if (s.titel) { $('karteA').textContent = s.titel[0]; $('karteB').textContent = s.titel[1]; } $('karte').hidden = !s.titel; if (s.auf) { setBlack(1); blackTo = 0; blackV = s.auf; }
}
function ende() { const f = onEnd; schluss(); if (f) f(); }
export function schluss() { if (!film.an) return; film.an = false; film.slow = 1; A.hush(); sag(null); drives.length = 0; for (const k in cast) cast[k].reset(); document.body.classList.remove('film'); $('film').hidden = true; $('karte').hidden = true; setBlack(0); F = null; }
export function sag(n, t) { const e = $('unter'); e.hidden = !n; if (n) { $('unterN').textContent = n; $('unterT').textContent = t; } }
export function filmTaste(k) { if (T0 < 0.25 && S === 0) return; if (k === 'ok') next(); else if (k === '0') ende(); }
export function filmTick(dt) {
  const s = F.bild[S]; T0 += dt; const u = clamp(T0 / dur, 0, 1), sd = dt * film.slow; for (let i = drives.length - 1; i >= 0; i--) if (step(drives[i], sd)) { drives[i].c.body.v.set(0, 0, 0); drives.splice(i, 1); } for (const k in cast) cast[k].update(sd); if (s.lauf) s.lauf(sd, T0, cast);
  if (s.sagt && T0 > dur - 0.55 && !A.speaking()) cast[s.sagt[0]].talk = 0;
  // Kamera mit leichtem Handkamera-Zittern
  noise += dt; const e = spec.linear ? u : ease(u); spec.pos(cam.position, e); spec.look(a1, e); if (!spec.frei) { const g = ground.height(cam.position.x, cam.position.z) + 0.22; if (cam.position.y < g) cam.position.y = g; } const d = cam.position.distanceTo(a1) * 0.0045; a1.x += Math.sin(noise * 1.1) * d; a1.y += Math.sin(noise * 1.7 + 1) * d; cam.up.copy(UP); cam.lookAt(a1); shakeF = Math.max(0, shakeF - dt * 1.5); if (shakeF) { cam.rotateX((Math.random() - 0.5) * 0.07 * shakeF); cam.rotateY((Math.random() - 0.5) * 0.07 * shakeF); }
  const f = lerp(spec.fov, spec.fov2, e); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.near = 0.1; cam.updateProjectionMatrix(); }
  if (s.ab && T0 > dur - 1 / s.ab) { blackTo = 1; blackV = s.ab; } if (black !== blackTo) setBlack(black < blackTo ? Math.min(blackTo, black + blackV * dt) : Math.max(blackTo, black - blackV * dt));
  if (T0 >= dur && (!s.sagt || !A.speaking() || T0 > dur + 3)) next();
}

// ---------- Scheinwerfer bei Nacht: hellen die Fahrbahn auf, ohne echtes Licht zu rechnen ----------
export class Kegel {
  constructor(s) {
    this.nx = 6; this.nz = 9; const g = new T.PlaneGeometry(1, 1, this.nx, this.nz); this.m = new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.OneFactor, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -70, side: T.DoubleSide, map: canvasTex(64, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'; for (const x of [22, 42]) { c.save(); c.translate(x, 92); c.scale(1, 3.6); const q = c.createRadialGradient(0, 0, 0, 0, -4, 22); q.addColorStop(0, 'rgba(255,236,196,1)'); q.addColorStop(0.5, 'rgba(230,200,150,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(-60, -60, 120, 80); c.restore(); } }, false) })); this.m2 = this.m.clone(); this.m.renderOrder = this.m2.renderOrder = 6; this.m.frustumCulled = this.m2.frustumCulled = false; s.add(this.m, this.m2); this.aus();
  }
  aus() { this.m.visible = this.m2.visible = false; }
  an(c) {
    this.m.visible = this.m2.visible = true; const b = c.body; a1.set(0, 0, -1).applyQuaternion(b.q); const l = Math.hypot(a1.x, a1.z) || 1, fx = a1.x / l, fz = a1.z / l, p = this.m.geometry.attributes.position; let i = 0; for (let j = 0; j <= this.nz; j++) for (let k = 0; k <= this.nx; k++) { const d = 24 * (1 - j / this.nz) + 1.6, w = (k / this.nx - 0.5) * (3.4 + d * 0.5), x = b.pos.x + fx * d - fz * w, z = b.pos.z + fz * d + fx * w; p.setXYZ(i++, x, ground.height(x, z) + 0.09, z); } p.needsUpdate = true;
  }
}
