import * as T from 'three';
import { ground } from './world.js';
import { canvasTex } from './mesh.js';
// Partikel: ein Punkt-System, feste Obergrenze
const MAX = 420, P = [], pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 4), siz = new Float32Array(MAX); let geo, i0 = 0; const c = new T.Color();
export function initFx(scene) {
  for (let i = 0; i < MAX; i++) P.push({ t: 0 });
  geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('col', new T.BufferAttribute(col, 4)); geo.setAttribute('siz', new T.BufferAttribute(siz, 1));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 700 } }, vertexShader: 'attribute vec4 col;attribute float siz;uniform float h;varying vec4 c;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(siz*h/max(.2,-p.z),h*.42);}', fragmentShader: 'precision mediump float;varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.||c.a<.01)discard;gl_FragColor=vec4(c.rgb,c.a*(c.a>.95?1.:1.-d*d));\n#include <colorspace_fragment>\n}' });
  const o = new T.Points(geo, m); o.frustumCulled = false; o.renderOrder = 8; scene.add(o); fxMat = m;
  const sk = new T.BufferGeometry(); skP = new Float32Array(SK * 12); sk.setAttribute('position', new T.BufferAttribute(skP, 3)); const ix = []; for (let i = 0; i < SK; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); sk.setIndex(ix);
  skid = new T.Mesh(sk, new T.MeshBasicMaterial({ color: 0x14100f, transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -50 })); skid.frustumCulled = false; skid.renderOrder = 4; scene.add(skid);
}
let fxMat, skid, skP, skI = 0; const SK = 500;
export const setFxHeight = h => { fxMat.uniforms.h.value = h * 0.9; };
export function puff(x, y, z, vx, vy, vz, life, size, grow, color, a, grav = 0) { const p = P[i0]; i0 = (i0 + 1) % MAX; Object.assign(p, { x, y, z, vx, vy, vz, t: life, life, size, grow, a, grav }); c.set(color); p.r = c.r; p.g = c.g; p.b = c.b; }
const r = a => (Math.random() - 0.5) * 2 * a;
export function sparks(p, n, k) { for (let i = 0; i < k; i++) puff(p.x, p.y, p.z, r(4), 1 + Math.random() * 3.5, r(4), 0.25 + Math.random() * 0.4, 0.035, 0, Math.random() < 0.5 ? 0xffd27a : 0xff8a2a, 1, 9); }
export function shards(p, v, k, color = 0xcfe6ea) { for (let i = 0; i < k; i++) puff(p.x + r(0.5), p.y + r(0.2), p.z + r(0.5), v.x * 0.5 + r(2.5), 1 + Math.random() * 2.5, v.z * 0.5 + r(2.5), 0.7 + Math.random() * 0.6, 0.03 + Math.random() * 0.03, 0, color, 1, 9.8); }
export function smoke(p, color, s = 1, a = 0.35, up = 1) { puff(p.x + r(0.15), p.y, p.z + r(0.15), r(0.4), up * (0.8 + Math.random()), r(0.4), 1.2 + Math.random() * 0.8, 0.35 * s, 1.1 * s, color, a); }
export function dust(x, y, z, color, k = 1) { puff(x + r(0.2), y + 0.1, z + r(0.2), r(0.8), 0.4 + Math.random() * 0.7, r(0.8), 0.7 + Math.random() * 0.5, 0.35 * k, 1.5 * k, color, 0.3); }
export function boom(p) { for (let i = 0; i < 26; i++) puff(p.x, p.y + 0.4, p.z, r(6), Math.random() * 7, r(6), 0.45 + Math.random() * 0.4, 0.9, 2.4, i % 3 ? 0xff8a1f : 0xffd873, 0.9); for (let i = 0; i < 22; i++) puff(p.x + r(1), p.y + 0.8, p.z + r(1), r(2.2), 1.5 + Math.random() * 3, r(2.2), 1.8 + Math.random() * 1.4, 1.1, 1.8, 0x2b2624, 0.5); sparks(p, null, 24); }
export function skidmark(w, x, y, z, dx, dz) {
  const l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.09, nz = dx / l * 0.09, a = w.sk; w.sk = { x, y, z, nx, nz }; if (!a || Math.hypot(a.x - x, a.z - z) > 2.5) return; const o = skI * 12; skI = (skI + 1) % SK;
  skP.set([a.x - a.nx, a.y + 0.05, a.z - a.nz, a.x + a.nx, a.y + 0.05, a.z + a.nz, x + nx, y + 0.05, z + nz, x - nx, y + 0.05, z - nz], o); skid.geometry.attributes.position.needsUpdate = true;
}
export function clearSkids() { skP.fill(0); skid.geometry.attributes.position.needsUpdate = true; for (const p of P) p.t = 0; }
export function updateFx(dt) {
  for (let i = 0; i < MAX; i++) {
    const p = P[i]; if (p.t <= 0) { siz[i] = 0; col[i * 4 + 3] = 0; continue; } p.t -= dt; p.vy -= p.grav * dt; const k = p.grav ? 1 : 1 - 1.6 * dt; p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.grav && p.vy < 0) { const h = ground.height(p.x, p.z, p.y + 0.5) + 0.02; if (p.y < h) { p.y = h; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; } }
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; const u = Math.max(0, p.t / p.life); siz[i] = p.size + p.grow * (1 - u); col[i * 4] = p.r; col[i * 4 + 1] = p.g; col[i * 4 + 2] = p.b; col[i * 4 + 3] = p.a >= 1 ? 1 : p.a * Math.min(1, u * 1.6);
  }
  geo.attributes.position.needsUpdate = geo.attributes.col.needsUpdate = geo.attributes.siz.needsUpdate = true;
}
