// Things lying about that are worth having: guns, cash, bandages, and Kane's lost parcels.
import * as THREE from '../../vendor/three.js';
import { patch } from '../render/common.js';
import { gunGeometry, GUNS } from './weapons.js';
import { ground, warp } from '../world/layout.js';
import { G, mask, ALL } from '../phys/phys.js';
import { clamp, lerp, rnd } from '../core/m.js';
import { INK } from '../ui/map.js';
import { GUN } from '../ui/hud.js';
const a = new THREE.Vector3(), SOL = mask(ALL, G.WORLD | G.PROP | G.VEH); let M = null, ringG = null;
const PACKS = [[-20, 318], [560, 312], [505, 8], [-70, 46], [-400, 158], [372, 156], [-128, -536], [-395, -112], [246, -276], [138, -196], [352, -118], [-290, -362]];
function mats() {
  if (M) return M; const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = '#a77d4e'; c.fillRect(0, 0, 128, 128); c.fillStyle = 'rgba(70,45,20,.18)'; for (let i = 0; i < 60; i++) c.fillRect(rnd() * 128, rnd() * 128, 26, 1); c.fillStyle = '#d9c79c'; c.fillRect(54, 0, 20, 128); c.fillStyle = '#23180f'; c.beginPath(); c.moveTo(18, 86); c.quadraticCurveTo(30, 66, 60, 62); c.quadraticCurveTo(78, 44, 98, 50); c.lineTo(116, 58); c.lineTo(98, 62); c.quadraticCurveTo(92, 86, 62, 90); c.lineTo(52, 104); c.lineTo(50, 90); c.closePath(); c.fill(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const S = (o, k) => patch(new THREE.MeshStandardMaterial(o), { key: k }); const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const d = c2.getContext('2d'); d.fillStyle = '#8c8a72'; d.fillRect(0, 0, 128, 128); for (let i = 0; i < 128; i += 3) { d.fillStyle = `rgba(40,38,26,${.05 + rnd() * .09})`; d.fillRect(0, i, 128, 1); d.fillRect(i, 0, 1, 128); } d.fillStyle = '#5d2f22'; d.fillRect(0, 15, 128, 8); d.fillStyle = '#23321f'; d.font = '700 52px Barlow Condensed, sans-serif'; d.textAlign = 'center'; d.fillText('$', 64, 100); const t2 = new THREE.CanvasTexture(c2); t2.colorSpace = THREE.SRGBColorSpace; t2.wrapS = THREE.RepeatWrapping; return M = { sack: S({ map: t2, roughness: .95 }, 'pk1'), pack: S({ map: t, roughness: .85 }, 'pk1'), cash: S({ color: 0x6f9a5c, roughness: .8 }, 'pk0'), band: S({ color: 0xe9e2cc, roughness: .8 }, 'pk0'), med: S({ color: 0xf1efe8, roughness: .45 }, 'pk0'), red: S({ color: 0xc8202a, roughness: .5 }, 'pk0'), gun: S({ vertexColors: true, roughness: .38, metalness: .45 }, 'gun'), ring: {} };
}
const box = (w, h, d, m, y = h / 2) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.y = y; o.castShadow = true; o.receiveShadow = true; return o; };
let sackG = null;
/** a bag full of notes: round below, tied off above, a little crooked */
function sackGeo() { if (sackG) return sackG; const P = [[.001, 0], [.15, .004], [.205, .05], [.222, .13], [.205, .22], [.158, .295], [.092, .342], [.046, .362], [.050, .374], [.085, .425], [.070, .432], [.034, .385], [.001, .38]].map(q => new THREE.Vector2(...q)), g = new THREE.LatheGeometry(P, 26), A = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < A.count; i++) { const x = A.getX(i), y = A.getY(i), z = A.getZ(i), a = Math.atan2(z, x), t = y / .36, k = 1 + (y < .345 ? .045 * Math.sin(a * 3 + y * 11) * Math.min(1, y * 9) + .018 * Math.sin(a * 7 - y * 23) * Math.min(1, y * 9) : .13 * Math.sin(a * 8)); A.setXYZ(i, x * k + .02 * t * t, y, z * k * .88); U.setXY(i, U.getX(i) * 2, clamp(y / .44)); } g.computeVertexNormals(); return sackG = g; }
export class Pickups {
  constructor(g) { this.g = g; this.L = []; g.pickups = this; ringG ??= new THREE.RingGeometry(.40, .47, 40).rotateX(-Math.PI / 2); }
  mesh(k) { const m = mats(), o = new THREE.Group(); if (k in GUNS) { const q = new THREE.Mesh(gunGeometry(k), m.gun); q.geometry.boundingBox || q.geometry.computeBoundingBox(); q.position.y = -q.geometry.boundingBox.min.y; q.castShadow = true; o.add(q); } else if (k === 'cash') { o.add(box(.158, .03, .07, m.cash), box(.03, .032, .072, m.band)); } else if (k === 'med') { o.add(box(.34, .22, .12, m.med), box(.13, .042, .122, m.red, .13), box(.042, .13, .123, m.red, .13)); } else if (k === 'sack') { const q = new THREE.Mesh(sackGeo(), m.sack); q.castShadow = q.receiveShadow = true; o.add(q); } else o.add(box(.38, .24, .28, m.pack)); return o; }
  add(kind, p, o = {}) {
    const g = this.g, r = g.phys.ray(p.x, p.y + .8, p.z, 0, -1, 0, 6, SOL), y = r ? r.y : ground(p.x, p.z, p.y + 1); if (y < .02 && g.seaDepth(p.x, p.z) > 0) return null; const m = this.mesh(kind); m.position.set(p.x, y + .004, p.z); m.rotation.y = o.ry ?? rnd() * 6.28; g.scene.add(m); const it = { kind, n: o.n ?? 1, m, x: p.x, y, z: p.z, t: g.t, life: o.life ?? 0, on: o.on, id: o.id };
    if (o.ring !== 0) { const c = kind === 'pack' || kind === 'sack' ? 0xffd05a : kind === 'med' ? 0x7ddf8a : kind === 'cash' ? 0x7ddf8a : 0xffb347, q = it.ring = new THREE.Mesh(ringG, M.ring[c] ??= patch(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), transparent: true, opacity: .8, depthWrite: false }), { key: 'ring' })); q.position.set(p.x, y + .035, p.z); q.renderOrder = 3; g.scene.add(q); } this.L.push(it); return it;
  }
  gun(kind, p, ammo) { const near = this.L.find(i => i.kind === kind && Math.hypot(i.x - p.x, i.z - p.z) < .7); const x = p.x + (near ? .5 : 0); return this.add(kind, { x, y: p.y, z: p.z }, { n: ammo, life: 50 }); }
  drop(it) { it.m.removeFromParent(); it.ring?.removeFromParent(); const i = this.L.indexOf(it); if (i >= 0) this.L.splice(i, 1); }
  /** Kane's parcels still out there */
  parcels(done) { const g = this.g; this.done = done; for (const it of [...this.L]) if (it.kind === 'pack' && it.id !== undefined) this.drop(it); PACKS.forEach(([u, v], i) => { g.hud?.blip('p' + i, null); if (done.includes(i)) return; let [x, z] = warp(u, v), y = ground(x, z, 30); for (let k = 0; k < 40; k++) { const A = k * 2.4, R = k * .35, X = x + Math.cos(A) * R, Z = z + Math.sin(A) * R, Y = ground(X, Z, 30), n = g.phys.near(X, Y + .6, Z, SOL); if (!n || !n.inside && n.d > .75) { x = X; z = Z; y = Y; break; } } this.add('pack', { x, y, z }, { id: i }); g.hud?.blip('p' + i, { x, z, c: '#ffe27a', k: 'pack', r: 5 }); }); }
  get total() { return PACKS.length; }
  take(it, p) {
    const g = this.g, h = g.control, k = it.kind; if (k in GUNS) { const fresh = !(k in h.guns); h.give(k, it.n); if (fresh) { h.equip(k); g.hud?.tip(`${GUN[k]} gefunden. Zielen: {aim}, schießen: {fire}, wechseln: {next}`); } g.sfx('pickup', null, .7); } else if (k === 'cash') { g.hud?.cash(it.n); } else if (k === 'med') { if (p.hp >= p.max) return false; p.hp = p.max; g.sfx('pickup', null, .7); } else if (it.id !== undefined) { this.done.push(it.id); g.hud?.blip('p' + it.id, null); const n = this.done.length, all = n === PACKS.length; g.hud?.cash(all ? 25000 : 1500); g.hud?.big(`${n} von ${PACKS.length}`, INK.amber, all ? 'Alle Päckchen gefunden. Kane weint irgendwo.' : 'Kanes Päckchen gefunden', 2.6); g.sfx('ui_ok', null, .8); if (all) h.give('rocket', 8); g.save?.(); } it.on?.(it, p); return true;
  }
  update(s) {
    const g = this.g, p = g.player; if (!p) return; const cp = g.cam.position; for (const it of [...this.L]) {
      if (it.fly !== undefined) { it.fly += s / .2; const h = it.by.bone('handR', a), k = clamp(it.fly); it.m.position.lerpVectors(it.p0, h, k * k); it.m.scale.setScalar(lerp(1, .35, k)); if (k >= 1) this.drop(it); continue; }
      const d = Math.hypot(it.x - cp.x, it.z - cp.z); it.m.visible = d < 90; if (it.ring) { it.ring.visible = d < 60; const q = 1 + .08 * Math.sin(g.t * 3 + it.x); it.ring.scale.set(q, 1, q); } if (it.life && g.t - it.t > it.life) { this.drop(it); continue; }
      if (g.cine?.on || p.dead || p.inCar || it.hold) continue; const dx = it.x - p.pos.x, dz = it.z - p.pos.z; if (Math.abs(it.y - p.pos.y) < 1.1 && dx * dx + dz * dz < 1.15) { if (this.take(it, p) === false) continue; it.fly = 0; it.by = p; it.p0 = it.m.position.clone(); it.ring?.removeFromParent(); }
    }
  }
  onDeath(p, kind, by) { if (by !== this.g.player || p === by || p.inCar) return; const n = p.role === 'goon' ? 60 + rnd() * 120 : p.role === 'cop' ? 40 + rnd() * 60 : 10 + rnd() * 50; this.g.after(1.6, () => { if (p.gone) return; const q = p.bone('hips', a); this.add('cash', { x: q.x + .75, y: q.y + .3, z: q.z + .2 }, { n: Math.round(n), life: 60 }); }); }
  reset() { for (const it of [...this.L]) if (it.life) this.drop(it); }
}
