// Where one can walk, wade, swim or not go at all, one byte for each square metre. node tools/lite/mask.mjs <out dir>
// 0 land, 1..200 water that many decimetres deep, 255 closed
import fs from 'fs';
import { game, ground, unwarp } from '../dev/noderig.mjs';
import { CITY, HARB, PIER, PIER9, terrain, behindQuay, decks } from '../../src/world/layout.js';
const g = await game(); void g; const X0 = -500, Z0 = -470, W = 1160, H = 850, M = new Uint8Array(W * H), D = new Int16Array(W * H), { u0, u1, v0, v1 } = CITY;
const onDeck = (x, z) => decks.some(d => { const dx = x - d.x, dz = z - d.z, c = Math.cos(d.ry), s = Math.sin(d.ry); return Math.abs(dx * c - dz * s) < d.hx && Math.abs(dx * s + dz * c) < d.hz; });
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = X0 + i + .5, z = Z0 + j + .5, [u, v] = unwarp(x, z), dk = onDeck(x, z), h = dk ? 9 : behindQuay(u, v) ? HARB.y : terrain(u, v); D[j * W + i] = dk ? 9999 : Math.max(-9999, h * 100);
  const town = u > u0 - 1.5 && u < u1 + 1.5 && v > v0 - 1.5 && v < CITY.prom + 1, harb = u > HARB.u0 - 1 && u < HARB.u1 + 1 && v > HARB.v0 && v < HARB.v1 + 1 || u > 416 && u < 442 && v > 96 && v < 127, p9 = Math.abs(u - PIER9.u) < PIER9.w / 2 + 1 && v > PIER9.v0 - 2 && v < PIER9.v1, sea = z > 100 && z < 372 && x > -492 && x < 652;
  M[j * W + i] = dk && z > 100 ? 0 : town || harb || p9 ? (h > -.05 ? 0 : Math.min(200, Math.max(1, Math.round(-h * 10)))) : sea ? (h > .04 ? 0 : Math.min(200, Math.max(1, Math.round(-h * 10)))) : 255;
}
// run lengths: value, count (1..255)
const o = []; for (let i = 0; i < M.length;) { let n = 1; while (n < 255 && i + n < M.length && M[i + n] === M[i]) n++; o.push(M[i], n); i += n; }
fs.writeFileSync(process.argv[2] + '/mask.bin', Buffer.from(o)); fs.writeFileSync(process.argv[2] + '/depth.bin', Buffer.from(D.buffer)); fs.writeFileSync(process.argv[2] + '/maskraw.bin', M); console.log('mask', W, H, 'KB', o.length >> 10, 'decks', decks.length, decks.map(d => [d.x, d.z, d.hx, d.hz].map(Math.round).join(' ')).join(' | ')); process.exit(0);
