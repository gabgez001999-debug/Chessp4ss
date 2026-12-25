// The town from above: one painted sheet for radar, GPS and the big map.
import { AU, SV, AW, SW, HARB, CITY, PIER, PIER9, warp, terrain, hillRoad, HILL_W } from '../world/layout.js';
import { route } from '../game/roads.js';
import { clamp, damp } from '../core/m.js';
const X0 = -640, Z0 = -760, X1 = 720, Z1 = 520, S = 1.25; // world metres, pixels per metre
const C = { sea: [22, 52, 74], sand: [150, 128, 92], land: [52, 62, 66], hill: [58, 74, 60], quay: [70, 76, 86] };
export const INK = { amber: '#ffb347', coral: '#ff5a5f', teal: '#45d0bd', blue: '#6db4ff', white: '#f6f1e7' };
export class Atlas {
  constructor(g) {
    this.g = g; const W = this.W = (X1 - X0) * S | 0, H = this.H = (Z1 - Z0) * S | 0, cv = this.cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), q = 5, w = Math.ceil((X1 - X0) / q), h = Math.ceil((Z1 - Z0) / q), sm = document.createElement('canvas'); sm.width = w; sm.height = h; const sc = sm.getContext('2d'), im = sc.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = X0 + (i + .5) * q, z = Z0 + (j + .5) * q, [u, v] = unw(x, z), y = terrain(u, v); let k = y < 0 ? C.sea : v > 122 && u < 436 ? C.sand : u > HARB.u0 && v > HARB.v0 ? C.quay : v < CITY.v0 || u < CITY.u0 ? C.hill : C.land; const s = y < 0 ? clamp(1 + y / 26, .55, 1) : v < CITY.v0 || u < CITY.u0 ? clamp(.8 + y / 170, .8, 1.35) : 1, o = (j * w + i) * 4; im.data[o] = k[0] * s; im.data[o + 1] = k[1] * s; im.data[o + 2] = k[2] * s; im.data[o + 3] = 255; }
    sc.putImageData(im, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(sm, 0, 0, w * q * S, h * q * S); c.setTransform(S, 0, 0, S, -X0 * S, -Z0 * S); c.lineJoin = c.lineCap = 'round';
    const line = (f, a, b, n, wd, col) => { c.beginPath(); for (let i = 0; i <= n; i++) { const [x, z] = f(a + (b - a) * i / n); i ? c.lineTo(x, z) : c.moveTo(x, z); } c.lineWidth = wd; c.strokeStyle = col; c.stroke(); }, slab = (x, z, w, l, col) => { c.fillStyle = col; c.fillRect(x - w / 2, z, w, l); };
    { const p = g.w.city.pierAt, k = g.w.city.pier9, h = g.w.city.wheelAt; slab(p.x, p.z, p.w, p.L, '#9a8264'); slab(h.x, h.z - 14, 28, 28, '#9a8264'); slab(k.x, k.z, k.w, k.L, '#555c68'); }
    c.fillStyle = '#5a6674'; for (const s of g.w.city.solids) { if (s.deck || s.ramp || s.rail || s.hy < 1.5 || s.y + s.hy < 5) continue; c.save(); c.translate(s.x, s.z); c.rotate(-(s.ry || 0)); c.fillRect(-s.hx, -s.hz, s.hx * 2, s.hz * 2); c.restore(); }
    for (const [d, a] of [[3, '#20272f'], [0, 0]]) { c.beginPath(); hillRoad.forEach((p, i) => { const [x, z] = warp(p.u, p.v); i ? c.lineTo(x, z) : c.moveTo(x, z); }); c.lineWidth = HILL_W * 2 + d; c.strokeStyle = a || '#c4c8cc'; c.stroke(); SV.forEach((v, j) => line(u => warp(u, v), AU[0], AU[AU.length - 1], 70, SW[j] + d, a || (SW[j] >= 15 ? '#e2ded2' : '#b4bac2'))); AU.forEach((u, i) => line(v => warp(u, v), SV[SV.length - 1], SV[0], 40, AW[i] + d, a || (AW[i] >= 15 ? '#e2ded2' : '#b4bac2'))); line(u => warp(u, SV[0]), AU[8], HARB.u0 + 20, 6, 11 + d, a || '#b4bac2'); }
    this.path = null; this.goal = null;
  }
  /** gps: where to, in what colour */
  to(p, col = INK.amber) { if (!p) { this.goal = null; this.path = null; return; } if (this.goal && Math.hypot(this.goal.x - p.x, this.goal.z - p.z) < 3) { this.goal = { x: p.x, z: p.z, col }; return; } this.goal = { x: p.x, z: p.z, col }; this.T = 0; }
  gps(dt, me) { const G = this.goal; if (!G) return; if ((this.T -= dt) > 0) return; this.T = 1; const d = Math.hypot(G.x - me.x, G.z - me.z); if (d < 26) { this.path = null; this.len = d; return; } const r = route(me.x, me.z, G.x, G.z); let L = 0; for (let i = 1; i < r.length; i++) L += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); this.len = L; this.path = r; }
  /** c: 2d context, view centre (x,z), px per metre, turn, blips */
  draw(c, w, h, x, z, k, rot, blips, o = {}) {
    c.save(); c.translate(w / 2, h * (o.cy ?? .5)); c.rotate(rot); c.scale(k, k); c.translate(-x, -z); c.fillStyle = '#122b3e'; const R = Math.hypot(w, h) / k; c.fillRect(x - R, z - R, R * 2, R * 2); c.drawImage(this.cv, X0, Z0, this.W / S, this.H / S); if (this.path) { c.beginPath(); this.path.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.lineJoin = c.lineCap = 'round'; c.lineWidth = Math.max(7, 5 / k); c.strokeStyle = 'rgba(12,16,24,.55)'; c.stroke(); c.lineWidth = Math.max(5, 3.4 / k); c.strokeStyle = this.goal.col; c.stroke(); } c.restore();
    const cs = Math.cos(rot), sn = Math.sin(rot), u = o.px || 1, cy = h * (o.cy ?? .5); for (const b of blips) { let dx = (b.x - x) * k, dz = (b.z - z) * k, X = dx * cs - dz * sn, Y = dx * sn + dz * cs; if (o.round) { const m = o.round, a = X, b1 = Y + cy - h / 2, L = Math.hypot(a, b1); if (L > m) { if (!b.edge) continue; X = a / L * m; Y = b1 / L * m - cy + h / 2; } } X += w / 2; Y += cy; glyph(c, X, Y, b, u); }
  }
}
function glyph(c, x, y, b, u) {
  c.save(); c.translate(x, y); c.scale(u, u); const r = b.r || 5; if (b.k === 'me') { c.rotate(b.a || 0); c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 6.5); c.lineTo(0, 3.2); c.lineTo(-6, 6.5); c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = '#0d1420'; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke(); c.fill(); }
  else { c.beginPath(); if (b.k === 'pack') { c.rect(-r * .8, -r * .8, r * 1.6, r * 1.6); } else c.arc(0, 0, b.t ? 8 : r, 0, 7); c.fillStyle = b.c; c.strokeStyle = '#0d1420'; c.lineWidth = 2; c.stroke(); c.fill(); if (b.t) { c.fillStyle = '#0d1420'; c.font = "700 12px 'Barlow Condensed',sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.t, 0, .8); } } c.restore();
}
const unw = (x, z) => { let u = x, v = z; for (let i = 0; i < 3; i++) { const a = x - 10 * Math.sin(v / 95); v = z - 9 * Math.sin(u / 120 + .6); u = a; } return [u, v]; };
export const MAPBOX = { X0, Z0, X1, Z1 };
