// Humans: loads the packs written by tools/build_characters.py and builds skinned meshes.
import * as THREE from '../../vendor/three.js';
import { loadPack, loadTex, loadJSON, base } from '../core/assets.js';
import { patch, makeDents, U } from '../render/common.js';
import { RigDef, Rig } from './rig.js';
import { clamp } from '../core/m.js';
import { shades } from './shades.js';

const dir = base + 'char/';
const cache = new Map();
let grips = null, teethTex = null;
export const loadModel = name => { if (!cache.has(name)) cache.set(name, HumanModel.load(name)); return cache.get(name); };

function geometry(pack, e, morphs) {
  const g = new THREE.BufferGeometry(), q = pack.get(e.pos), P = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) P[i] = q[i] * e.sc[i % 3] + e.lo[i % 3];
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pack.get(e.nrm), 3, true));
  const uv = pack.get(e.uv); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, uv instanceof Uint16Array));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(pack.get(e.j), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(pack.get(e.w), 4, true));
  g.setAttribute('thin', new THREE.BufferAttribute(e.thin ? pack.get(e.thin) : new Uint8Array(e.n), 1, true));
  if (e.col) g.setAttribute('region', new THREE.BufferAttribute(pack.get(e.col), 4, true));
  const I = pack.get(e.idx); g.setIndex(new THREE.BufferAttribute(e.lods ? I.subarray(e.lods[0][0], e.lods[0][0] + e.lods[0][1]) : I, 1));
  if (e.mp) {
    const mp = pack.get(e.mp), mn = pack.get(e.mn), n = e.n * 3, pos = [], nor = [];
    for (let m = 0; m < morphs.length; m++) {
      const a = new Float32Array(n), b = new Float32Array(n);
      for (let i = 0; i < n; i++) { a[i] = mp[m * n + i] * e.ms; b[i] = mn[m * n + i] / 63; }
      pos.push(new THREE.BufferAttribute(a, 3)); nor.push(new THREE.BufferAttribute(b, 3));
    }
    g.morphAttributes.position = pos; g.morphAttributes.normal = nor; g.morphTargetsRelative = true;
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .95, 0), 1.5); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1.2, -.3, -1.2), new THREE.Vector3(1.2, 2.2, 1.2));
  if (e.lods) g.lods = e.lods.map(([o, n], i) => { if (!i) return g; const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(new THREE.BufferAttribute(I.subarray(o, o + n), 1)); q.boundingSphere = g.boundingSphere; q.boundingBox = g.boundingBox; return q; });
  return g;
}

const place = (p, i) => Math.round(p.getX(i) * 5000) + ',' + Math.round(p.getY(i) * 5000) + ',' + Math.round(p.getZ(i) * 5000);
/** The jaw moves, the neck was modelled rigid: let the skin below follow the seam and fade out, so nothing tears open when somebody shouts. */
function neck(geo, R = .075) {
  const s = geo.skin, p = s?.attributes.position, seam = []; if (!p || s.morphAttributes.position) return; const at = new Map(); for (let i = 0; i < p.count; i++) at.set(place(p, i), i);
  for (const k of ['head', 'mouth']) { const g = geo[k], q = g?.attributes.position; if (!g?.morphAttributes.position) continue; for (let i = 0; i < q.count; i++) if (at.has(place(q, i))) seam.push([g, i, q.getX(i), q.getY(i), q.getZ(i)]); } if (!seam.length) return;
  const M = geo.head.morphAttributes, n = M.position.length, P = M.position.map(() => new Float32Array(p.count * 3)), N = M.position.map(() => new Float32Array(p.count * 3));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let L = seam.map(e => [Math.hypot(e[2] - x, e[3] - y, e[4] - z), e]).filter(e => e[0] < R).sort((a, b) => a[0] - b[0]).slice(0, 4); if (!L.length) continue; if (L[0][0] < 3e-4) L = [L[0]]; const t = 1 - L[0][0] / R, f = t * t * (3 - 2 * t); let W = 0; for (const e of L) W += e[2] = 1 / (e[0] + 1e-4) ** 2;
    for (const [, [g, j], w] of L) for (let m = 0; m < n; m++) { const a = g.morphAttributes.position[m].array, b = g.morphAttributes.normal[m].array; for (let c = 0; c < 3; c++) { P[m][i * 3 + c] += a[j * 3 + c] * w / W * f; N[m][i * 3 + c] += b[j * 3 + c] * w / W * f; } }
  }
  s.morphAttributes.position = P.map(a => new THREE.BufferAttribute(a, 3)); s.morphAttributes.normal = N.map(a => new THREE.BufferAttribute(a, 3)); s.morphTargetsRelative = true;
}
/** Skin that meets cloth dives a little under it, so no corner of a neck or an arm peeks out through a collar or a hem. */
function tuck(geo, reach = .020, deep = .005) {
  const cell = new Map(), key = (x, y, z) => Math.floor(x / reach) * 73856093 ^ Math.floor(y / reach) * 19349663 ^ Math.floor(z / reach) * 83492791, lock = new Set();
  for (const k in geo) { const p = geo[k].attributes.position; if (k.startsWith('wear')) for (let i = 0; i < p.count; i++) { const q = key(p.getX(i), p.getY(i), p.getZ(i)); let l = cell.get(q); if (!l) cell.set(q, l = []); l.push(p.getX(i), p.getY(i), p.getZ(i)); } else if (k === 'head' || k === 'mouth') for (let i = 0; i < p.count; i++) lock.add(place(p, i)); }
  for (const k of ['skin', 'hand']) {
    const p = geo[k]?.attributes.position, n = geo[k]?.attributes.normal; if (!p) continue; for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (lock.has(place(p, i))) continue; let m = reach * reach, cx = 0, cy = 0, cz = 0, hit = false; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const l = cell.get(key(x + a * reach, y + b * reach, z + c * reach)); if (l) for (let j = 0; j < l.length; j += 3) { const d = (l[j] - x) ** 2 + (l[j + 1] - y) ** 2 + (l[j + 2] - z) ** 2; if (d < m) { m = d; cx = l[j]; cy = l[j + 1]; cz = l[j + 2]; hit = true; } } }
      if (!hit) continue; const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), s = (x - cx) * nx + (y - cy) * ny + (z - cz) * nz, t2 = Math.max(0, m - s * s) / (reach * reach), go = Math.min(s + deep, .014) * (1 - t2 * t2); if (go > 0) p.setXYZ(i, x - nx * go, y - ny * go, z - nz * go);
    }
  }
}
/** the part called mouth also holds strips of outer skin: only its largest piece is really inside */
function inside(g) {
  const p = g.attributes.position, ix = g.index, at = new Map(), up = [], root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, n = new Map(); for (let i = 0; i < p.count; i++) { const k = place(p, i); if (!at.has(k)) at.set(k, i); up[i] = at.get(k); }
  for (let i = 0; i < ix.count; i += 3) { const a = root(ix.getX(i)); up[root(ix.getX(i + 1))] = a; up[root(ix.getX(i + 2))] = root(a); } for (let i = 0; i < p.count; i++) { const r = root(i); n.set(r, (n.get(r) || 0) + 1); }
  const big = [...n].sort((a, b) => b[1] - a[1])[0][0], rim = new Uint8Array(p.count); for (let i = 0; i < p.count; i++) rim[i] = root(i) === big ? 0 : 1; g.setAttribute('rim', new THREE.BufferAttribute(rim, 1));
}

/** Inside of elbows and back of knees: soft weights make the cloth cave in and turn inside out in a sharp bend. Split it cleanly along the fold instead, the outside stays soft. */
function crease(geo, def) {
  const v = new THREE.Vector3(), u1 = new THREE.Vector3(), u2 = new THREE.Vector3(), inn = new THREE.Vector3(), cut = new THREE.Vector3();
  for (const s of 'LR') for (const [a, aT, b, bT, c, w] of [['arm', 'armT', 'fore', 'foreT', 'hand', .013], ['thigh', null, 'calf', null, 'foot', .02]]) {
    const A = def.p(a + s), E = def.p(b + s), H = def.p(c + s), ia = [def.idx[a + s], aT ? def.idx[aT + s] : -1], ib = [def.idx[b + s], bT ? def.idx[bT + s] : -1]; u1.copy(E).sub(A).normalize(); u2.copy(H).sub(E).normalize(); inn.copy(u2).sub(u1); if (a === 'thigh') inn.set(0, 0, -1); inn.addScaledVector(cut.copy(u1).add(u2).normalize(), -inn.dot(cut)).normalize();
    for (const k in geo) {
      if (!/^(skin|hand|wear|body)/.test(k)) continue; const { position: p, skinIndex: J, skinWeight: W } = geo[k].attributes, j = J.array, q = W.array; for (let i = 0; i < p.count; i++) {
        let wa = 0, wb = 0; for (let n = 0; n < 4; n++) { const b0 = j[i * 4 + n], x = q[i * 4 + n]; if (ia.includes(b0)) wa += x; else if (ib.includes(b0)) wb += x; } if (!wa || !wb) continue; v.set(p.getX(i), p.getY(i), p.getZ(i)).sub(E); const along = v.dot(cut), side = v.addScaledVector(cut, -along).dot(inn) / (v.length() || 1), t = clamp((side + .15) / .7), f = t * t * (3 - 2 * t); if (f <= 0) continue;
        const x = clamp(along / w * .5 + .5), want = x * x * (3 - 2 * x), sum = wa + wb, nb = (wb / sum + (want - wb / sum) * f) * sum, ka = (sum - nb) / wa, kb = nb / wb; for (let n = 0; n < 4; n++) { const b0 = j[i * 4 + n]; if (ia.includes(b0)) q[i * 4 + n] = Math.round(q[i * 4 + n] * ka); else if (ib.includes(b0)) q[i * 4 + n] = Math.round(q[i * 4 + n] * kb); }
      }
    }
  }
}

/** Heroes wear one mesh from collar to hem. Its sewn pieces, largest first: 1 top, 2 legs, 0 stays as it was made (shirts, ties). */
const PIECES = { milo: [1, 2, 0, 1], zoe: [2, 1], kane: [2, 1] }, SHIRT = (u, v) => u > .305 && u < .385 && v < .47 || u > .34 && u < .492 && v < .19 || u > .86 && v > .2 && v < .47;
function pieces(g, L, name) {
  const p = g.attributes.position, uv = g.attributes.uv, ix = g.index, at = new Map(), up = new Int32Array(p.count), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, A = new Map(), out = new Uint8Array(p.count * 4), q = new THREE.Vector3(), r = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const k = place(p, i); if (!at.has(k)) at.set(k, i); up[i] = at.get(k); } for (let i = 0; i < ix.count; i += 3) { const a = root(ix.getX(i)); up[root(ix.getX(i + 1))] = a; up[root(ix.getX(i + 2))] = root(a); }
  for (let i = 0; i < ix.count; i += 3) { const a = root(ix.getX(i)); q.fromBufferAttribute(p, ix.getX(i)); r.fromBufferAttribute(p, ix.getX(i + 1)).sub(q); s.fromBufferAttribute(p, ix.getX(i + 2)).sub(q); A.set(a, (A.get(a) || 0) + r.cross(s).length()); } const rank = new Map([...A].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, L[i] ?? 0]));
  const zone = Array.from({ length: p.count }, (_, i) => rank.get(root(i)) ?? 0); if (name === 'kane') { for (let i = 0; i < p.count; i++) up[i] = i; for (let i = 0; i < ix.count; i += 3) { const a = root(ix.getX(i)); up[root(ix.getX(i + 1))] = a; up[root(ix.getX(i + 2))] = root(a); } const n = new Map(); for (let i = 0; i < p.count; i++) { const e = root(i), c = n.get(e) || n.set(e, [0, 0]).get(e); c[0]++; if (SHIRT(uv.getX(i), uv.getY(i))) c[1]++; } for (let i = 0; i < p.count; i++) { const c = n.get(root(i)); if (c[1] > c[0] / 2) zone[i] = 0; } }   // shirt and tie, whole pieces only
  for (let i = 0; i < p.count; i++) if (zone[i]) out[i * 4 + zone[i] - 1] = 255; g.setAttribute('region', new THREE.BufferAttribute(out, 4, true));
}
/** How bright the cloth of every figure is as made: top, legs, hair. A dye swaps the colour and keeps folds, seams and wear. 0: nothing to dye there. */
const LUM = { milo: [.048, .082, .023], zoe: [.0055, .0925, .0081], kane: [.022, .022, .055], cop: [.0134, .0055, .0056], goon: [.328, 0, .0062], f1: [.318, .124, .377], f2: [.323, .332, .0056], f3: [0, .292, .0154], f4: [.31, .0914, .0112], m1: [.323, .0862, .0022], m2: [.337, .093, .0184], m3: [0, .0863, .0067], m4: [.352, .352, .076] };
const DYE = `uniform vec4 uDye[3]; vec3 dye(vec3 c, float k, vec4 d, float print) { if (d.a <= 0. || k < .01) return c; float l = dot(c, vec3(.2126, .7152, .0722)) * d.a; return mix(c, min(d.rgb * (.12 + .88 * min(l, 2.4)), vec3(.9)), k * (1. - print * smoothstep(5., 9., l))); }`;   // print: letters and pictures on the cloth stay

const SHELLS = 7;
/** Stack copies of the hair mesh; the shader pushes them outwards and thins them into strands. */
function shells(g, def, n) {
  const N = g.attributes.position.count, out = new THREE.BufferGeometry(), idx = g.index.array;
  for (const k of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'thin']) {
    const a = g.attributes[k], A = new a.array.constructor(a.array.length * n); for (let i = 0; i < n; i++) A.set(a.array, i * a.array.length);
    out.setAttribute(k, new THREE.BufferAttribute(A, a.itemSize, a.normalized));
  }
  const sh = new Float32Array(N * n), I = new Uint32Array(idx.length * n), fl = new Float32Array(N * n * 3);
  // comb direction: away from the crown, following the skull and falling down
  const h = def.p('head'), crown = new THREE.Vector3(h.x, h.y + .165, h.z - .035), v = new THREE.Vector3(), nn = new THREE.Vector3(), p = g.attributes.position, q = g.attributes.normal;
  for (let j = 0; j < N; j++) {
    v.fromBufferAttribute(p, j).sub(crown); v.y -= .03; v.z += .012; nn.fromBufferAttribute(q, j); v.normalize(); v.addScaledVector(nn, -v.dot(nn)).normalize();
    for (let i = 0; i < n; i++) { const o = (i * N + j) * 3; fl[o] = v.x; fl[o + 1] = v.y; fl[o + 2] = v.z; }
  }
  for (let i = 0; i < n; i++) { sh.fill(i / (n - 1), i * N, (i + 1) * N); for (let j = 0; j < idx.length; j++) I[i * idx.length + j] = idx[j] + i * N; }
  out.setAttribute('shell', new THREE.BufferAttribute(sh, 1)); out.setAttribute('flow', new THREE.BufferAttribute(fl, 3)); out.setIndex(new THREE.BufferAttribute(I, 1));
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox; return out;
}
let strandTex;
function strands() {
  if (strandTex) return strandTex;
  const n = 256, d = new Uint8Array(n * n * 4); let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n * n; i++) { const a = r(); d[i * 4] = a * 255; d[i * 4 + 1] = r() * 255; d[i * 4 + 2] = r() * 255; d[i * 4 + 3] = 255; }
  strandTex = new THREE.DataTexture(d, n, n); strandTex.wrapS = strandTex.wrapT = THREE.RepeatWrapping; strandTex.magFilter = THREE.LinearFilter; strandTex.minFilter = THREE.LinearMipmapLinearFilter; strandTex.generateMipmaps = true; strandTex.needsUpdate = true;
  return strandTex;
}
export function hairMaterial(map, wet, dent, len, dyes) {
  const m = new THREE.MeshPhysicalMaterial({ map, alphaTest: .05, alphaToCoverage: true, roughness: .78, side: THREE.DoubleSide, specularIntensity: .1 });
  return patch(m, {
    key: 'hair', hair: true, wet, dents: dent, uniforms: { uHairLen: { value: len }, uStrand: { value: strands() }, uHairSpec: { value: 1 }, uMsaa: U.uMsaa, uDye: { value: dyes } },
    vertPars: 'attribute float shell; attribute vec3 flow; varying vec3 vFlow; varying float vShell; uniform float uHairLen;',
    vertBegin: 'transformed += (objectNormal * .62 + flow * shell * .95 - vec3(0., shell * .18, 0.)) * shell * uHairLen; vShell = shell;',
    vert: '{ vec3 fl = flow;\n#ifdef USE_SKINNING\n fl = (skinMatrix * vec4(fl, 0.)).xyz;\n#endif\n vFlow = normalize((modelViewMatrix * vec4(fl, 0.)).xyz); }',
    fragPars: 'uniform sampler2D uStrand; uniform float uMsaa;' + DYE,
    // skylight glides along the strands too, so dark hair keeps its texture in the shade
    end: '{ vec3 Vw = normalize(vViewPosition), T = normalize(vFlow + normal * (hairN - .5) * .5); float tv = dot(T, Vw), nv = clamp(dot(normal, Vw), 0., 1.), sh = pow(max(1. - tv * tv, 0.), 3.) * (.15 + 1.5 * hairN * hairN); outgoingLight += reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(.006)) * sh * (.045 + .20 * pow(1. - nv, 3.)); }',
    replace: { '#include <map_fragment>': `#include <map_fragment>
      diffuseColor.rgb = dye(diffuseColor.rgb, 1., uDye[2], 0.);
      { vec4 a0 = texture2D(uStrand, vMapUv * vec2(1.9, 2.1)), a1 = texture2D(uStrand, vMapUv * 3.3 + .37); float k = a0.r * .65 + a1.g * .35; hairN = a1.b;
        diffuseColor.a *= vShell < .01 ? 1. : smoothstep(vShell * .62 + .12, vShell * .62 + .30, k);
        diffuseColor.rgb *= mix(.55, 1.12, vShell) * mix(.78, 1.2, a1.r); }`,
      // hair thins out towards the forehead: keep the soft edge of the texture, spread over the four samples of a pixel plus a little grain
      '#include <alphatest_fragment>': `{ float a = smoothstep(.10, .92, diffuseColor.a), h = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (uMsaa > .5) { a = clamp(a + (h - .5) * .24, 0., 1.); if (a < .13) discard; } else { if (a < .2 + h * .6) discard; a = 1.; } diffuseColor.a = a; }` },
  });
}

/** the stand-in that throws a hero's shadow: all solid parts in one mesh, corners closer than a cell melted together */
function solid(geo) {
  const P = [], S = [], W = [], I = [], cell = { hand: .011, head: .017 };
  for (const k in geo) {
    if (!/^(head|skin|hand|hair|wear)/.test(k)) continue; const { position: p, skinIndex: s, skinWeight: w } = geo[k].attributes, ix = geo[k].index, n = k === 'hair' ? ix.count / SHELLS : ix.count, c = cell[k.replace(/\d/, '')] || .022, seen = new Map(), to = new Int32Array(p.count).fill(-1);
    const id = i => { if (to[i] >= 0) return to[i]; const key = Math.round(p.getX(i) / c) * 1e6 + Math.round(p.getY(i) / c) * 1e3 + Math.round(p.getZ(i) / c); let v = seen.get(key); if (v === undefined) { v = P.length / 3; seen.set(key, v); P.push(p.getX(i), p.getY(i), p.getZ(i)); S.push(s.getX(i), s.getY(i), s.getZ(i), s.getW(i)); W.push(w.getX(i), w.getY(i), w.getZ(i), w.getW(i)); } return to[i] = v; };
    for (let i = 0; i < n; i += 3) { const a = id(ix.getX(i)), b = id(ix.getX(i + 1)), d = id(ix.getX(i + 2)); if (a !== b && b !== d && a !== d) I.push(a, b, d); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4)); g.setIndex(I); g.boundingSphere = geo.wear0?.boundingSphere ?? geo.skin.boundingSphere; return g;
}
const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

class HumanModel {
  static async load(name) {
    const m = new HumanModel(); m.name = name;
    const pack = m.pack = await loadPack(dir + name + '.z.json');
    m.def = new RigDef(pack.h.bones); m.def.grips = (await (grips ??= loadJSON(base + 'grips.json').catch(() => ({}))))[name]; m.morphs = pack.h.morphs; m.hero = !!pack.h.hero; m.lash = pack.h.lash; m.hairLen = pack.h.hairLen;
    m.geo = {}; for (const k in pack.h.prims) m.geo[k] = geometry(pack, pack.h.prims[k], m.morphs); crease(m.geo, m.def); if (m.hero) { tuck(m.geo); for (const k in m.geo) if (k.startsWith('wear')) pieces(m.geo[k], k === 'wear0' ? PIECES[name] || [] : [], name); }
    if (m.geo.hair && m.hero) m.geo.hair = shells(m.geo.hair, m.def, SHELLS); if (m.hero) { m.geo.solid = solid(m.geo); const h = m.geo.hair, n = h.index.count / SHELLS, I = []; for (const s of [0, 2, 4, 6]) for (let i = 0; i < n; i++) I.push(h.index.getX(s * n + i)); const q = m.geo.hairLow = new THREE.BufferGeometry(); for (const k in h.attributes) q.setAttribute(k, h.attributes[k]); q.setIndex(I); q.boundingSphere = h.boundingSphere; q.boundingBox = h.boundingBox; }
    const t = {}, L = (k, f, o) => loadTex(dir + `${name}_${f}.webp`, o).then(x => { t[k] = x; });
    if (m.hero) {
      const wears = Object.keys(m.geo).filter(k => k.startsWith('wear')); { const p = m.geo.teeth.attributes.position; let z = -9, lo = 9, hi = -9; for (let i = 0; i < p.count; i++) { z = Math.max(z, p.getZ(i)); lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); } m.oral = new THREE.Vector4(z, (lo + hi) / 2, .034, 0); neck(m.geo); inside(m.geo.mouth); } t.teeth = await (teethTex ??= loadTex(dir + 'teeth.webp'));
      await Promise.all([L('head', 'head', { aniso: 8 }), L('headn', 'headn', { srgb: false }), L('hand', 'hand', { aniso: 8 }), L('handn', 'handn', { srgb: false }), L('skin', 'skin'), L('hair', 'hair'), L('eye', 'eye'), L('brow', 'brow'), L('lash', 'lash'),
        ...wears.flatMap(w => [L(w, w, { aniso: 8 }), L(w + 'n', w + 'n', { srgb: false })])]);
    } else await Promise.all([L('atlas', 'atlas'), L('atlasn', 'atlasn', { srgb: false })]);
    m.tex = t; return m;
  }
}

const SKIN_ROUGH = `
 vec4 skn = texture2D(skinN, vMapUv); float roughnessFactor = roughness * mix(.8, 1.25, skn.b);`;
const SKIN_NORM = `{
 vec3 mn = vec3(skn.xy * 2. - 1., 0.); mn.xy *= 1.15; mn.z = sqrt(max(1. - dot(mn.xy, mn.xy), .05));
 vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
 vec3 N0 = normalize(vNormal), c1 = cross(q1, N0), c0 = cross(N0, q0); vec3 T = c1 * s0.x + c0 * s1.x, B = c1 * s0.y + c0 * s1.y; float d = max(dot(T, T), dot(B, B)); float sc = d == 0. ? 0. : inversesqrt(d);
 normal = normalize(T * sc * mn.x - B * sc * mn.y + N0 * mn.z); }`;

/** One living instance. `group` goes into the scene, `rig` is posed by the animator. */
export class Human {
  constructor(model) {
    this.model = model; this.rig = new Rig(model.def); this.group = new THREE.Group(); this.group.name = model.name;
    this.dyes = [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)); this.wet = { value: 0 }; this.flush = { value: 0 }; this.dent = makeDents(); this.meshes = []; this.faces = [];
    this.face = Object.fromEntries(model.morphs.map(n => [n, 0]));
    if (model.hero) this.buildHero(); else this.buildCrowd();
  }
  add(key, mat, o = {}) {
    const g = o.geo || this.model.geo[key]; if (!g) return;
    const m = new THREE.SkinnedMesh(g, mat); m.name = key; m.bindMode = 'detached'; m.skeleton = this.rig; m.bindMatrix.identity(); m.bindMatrixInverse.identity();
    m.boundingSphere = g.boundingSphere; m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true; m.renderOrder = o.order ?? 0;
    if (g.morphAttributes.position) { this.faces.push(m); }
    m.updateMatrixWorld = function (f) { THREE.Object3D.prototype.updateMatrixWorld.call(this, f); };
    this.group.add(m); this.meshes.push(m); return m;
  }
  buildHero() {
    const t = this.model.tex, { wet, dent, flush } = this;
    const P = o => new THREE.MeshPhysicalMaterial(o), S = o => new THREE.MeshStandardMaterial(o);
    // little light gets behind the lips
    const oral = { uniforms: { uOral: { value: this.model.oral } }, vertPars: 'varying vec3 vBind; attribute float rim;', vertBegin: 'vBind = position + vec3(rim * 9., 0., 0.);', fragPars: 'varying vec3 vBind; uniform vec4 uOral; float oralK = 1.;', end: 'outgoingLight = totalDiffuse + (outgoingLight - totalDiffuse) * oralK * oralK;', frag: '{ float inM = (1. - smoothstep(.030, .040, abs(vBind.x))) * (1. - smoothstep(.034, .046, abs(vBind.y - uOral.y))); float z = smoothstep(uOral.x - uOral.z, uOral.x + .001, vBind.z); oralK = mix(1., .05 + .95 * z * z, inM); diffuseColor.rgb *= oralK; }' };
    const skin = (map, n) => {
      const m = P({ map, roughness: .47, metalness: 0, specularIntensity: .72, envMapIntensity: .8 });
      return patch(m, { dents: dent, skin: true, wet, flush, key: n ? 'n' : '', uniforms: n && { skinN: { value: n } }, fragPars: n && 'uniform sampler2D skinN;', replace: n && { '#include <roughnessmap_fragment>': SKIN_ROUGH, '#include <normal_fragment_maps>': SKIN_NORM } });
    };
    this.add('head', skin(t.head, t.headn)); this.add('hand', skin(t.hand, t.handn)); this.add('skin', skin(t.skin)); { const m = P({ map: t.skin, roughness: .5, envMapIntensity: .5 }); this.add('mouth', patch(m, { dents: dent, skin: true, wet, flush, ...oral, key: 'oral' }), { cast: false }); }
    for (const k in this.model.geo) if (k.startsWith('wear')) this.add(k, patch(P({ map: t[k], normalMap: t[k + 'n'], roughness: .84, sheen: .25, sheenRoughness: .6, sheenColor: new THREE.Color(.5, .5, .55), side: THREE.DoubleSide }), { dents: dent, wet, key: 'cloth', uniforms: { uDye: { value: this.dyes } }, vertPars: 'attribute vec4 region; varying vec2 vRegion;', vertBegin: 'vRegion = region.rg;', fragPars: 'varying vec2 vRegion;' + DYE, replace: { '#include <map_fragment>': '#include <map_fragment>\n diffuseColor.rgb = dye(dye(diffuseColor.rgb, vRegion.x, uDye[0], 1.), vRegion.y, uDye[1], 1.);' } }));
    this.add('eye', patch(P({ map: t.eye, roughness: .28, specularIntensity: .5 }), { key: 'eye', frag: '', dents: dent }), { cast: false });
    this.add('cornea', patch(P({ color: 0xffffff, transparent: true, opacity: .1, roughness: .02, specularIntensity: 1, depthWrite: false }), { key: 'cornea', dents: dent, end: 'float cl = dot(outgoingLight - totalDiffuse, vec3(.3333)); diffuseColor.a = clamp(cl * 1.4, 0., .95); outgoingLight = (outgoingLight - totalDiffuse) / max(diffuseColor.a, .02);' }), { cast: false, receive: false, order: 2 });
    this.add('teeth', patch(P({ map: t.teeth, color: 0xf2e2c8, roughness: .26, envMapIntensity: .3 }), { key: 'teeth', ...oral }), { cast: false });
    this.add('tongue', patch(P({ color: 0xa5504c, roughness: .4, envMapIntensity: .4 }), { key: 'tongue', ...oral }), { cast: false });
    this.add('brow', patch(S({ map: t.brow, transparent: true, depthWrite: false, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'brow', dents: dent }), { cast: false, order: 1 });
    this.add('lash', patch(S({ map: t.lash, color: 0x0c0908, transparent: true, opacity: this.model.lash ?? .8, depthWrite: false, side: THREE.DoubleSide, roughness: 1, envMapIntensity: .2 }), { key: 'lash', dents: dent }), { cast: false, order: 3 });
    this.hair = this.add('hair', hairMaterial(t.hair, wet, dent, this.model.hairLen ?? .012, this.dyes)); this.throwers = this.meshes.filter(m => m.castShadow); this.inner = this.meshes.filter(m => /teeth|tongue|cornea|lash/.test(m.name)); this.outer = this.meshes.filter(m => /^(eye|brow)$/.test(m.name));
    this.solid = this.add('solid', plain, { receive: false }); this.solid.visible = false; this.meshes.pop(); this.level = 2;
  }
  /** shadow: 0 on screen, 1 none, 2 stand-in, 3 the real thing */
  caster(m) {
    if (this.solid) { this.solid.visible = m === 2; if (m) for (const x of this.throwers) x.castShadow = m === 3; return; }
    const l = this.model.geo.body.lods; if (!m) this.body.geometry = l[Math.min(this.lod, l.length - 1)]; else { this.body.castShadow = m > 1 && this.lod < 2; if (m === 2) this.body.geometry = l[1]; }
  }
  /** heroes: 2 whole face, 1 eyes only, 0 seen from behind or far away */
  detail(n) { if (this.level === n || !this.solid) return; this.level = n; for (const m of this.inner) m.visible = n > 1; for (const m of this.outer) m.visible = n > 0; this.hair.geometry = n > 1 ? this.model.geo.hair : this.model.geo.hairLow; }
  buildCrowd() {
    const t = this.model.tex; this.tint = [new THREE.Color(1, 1, 1), new THREE.Color(1, 1, 1), new THREE.Color(1, 1, 1)]; this.lod = 0;
    const m = new THREE.MeshPhysicalMaterial({ map: t.atlas, normalMap: t.atlasn, roughness: .82, specularIntensity: .55, alphaTest: .42, side: THREE.DoubleSide });
    this.body = this.add('body', patch(m, { dents: this.dent, skin: true, wet: this.wet, flush: this.flush, key: 'crowd', uniforms: { uTint: { value: this.tint }, uDye: { value: this.dyes } },
      vertPars: 'attribute vec4 region; varying vec4 vRegion;', vertBegin: 'vRegion = region;', fragPars: 'varying vec4 vRegion; uniform vec3 uTint[3];' + DYE,
      replace: { '#include <map_fragment>': '#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(1.), uTint[0], vRegion.r) * mix(vec3(1.), uTint[1], vRegion.g) * mix(vec3(1.), uTint[2], vRegion.b); diffuseColor.rgb = dye(dye(dye(diffuseColor.rgb, vRegion.r, uDye[0], 1.), vRegion.g, uDye[1], 1.), vRegion.b, uDye[2], 0.);', '#include <roughnessmap_fragment>': 'float roughnessFactor = mix(roughness, .5, vRegion.a);' } }));
  }
  /** what can be changed on this figure: top, legs, hair */
  static parts(name) { return LUM[name] || []; }
  /** colours for top, legs and hair as 0xrrggbb, -1 = as made */
  dress(c = []) { const B = LUM[this.model.name] || [], k = new THREE.Color(); this.dyes.forEach((u, i) => { const h = c[i] ?? -1; if (h < 0 || !B[i]) u.set(0, 0, 0, 0); else { k.setHex(h); u.set(k.r, k.g, k.b, 1 / B[i]); } }); this.glasses(c[3] > 0 ? c[3] : 0); return this; }
  glasses(n) {
    if (this.model.name === 'goon' || n === (this.specN || 0)) return; this.specN = n; const o = this.specs; if (o) { o.removeFromParent(); for (const k of ['meshes', 'outer']) { const i = this[k]?.indexOf(o) ?? -1; if (i >= 0) this[k].splice(i, 1); } this.specs = null; }
    const q = shades(this.model, n); if (!q) return; this.specs = this.add('specs', q.mat, { geo: q.geo, cast: false }); this.outer?.push(this.specs); if (this.solid) this.specs.visible = this.level > 0;
  }
  /** 0 = close, 1 = mid, 2 = far */
  setLod(i) { const l = this.model.geo.body?.lods; if (!l || this.lod === i) return; this.lod = i; this.body.geometry = l[Math.min(i, l.length - 1)]; if (this.specs) this.specs.visible = i < 2; }
  /** Push face weights to the GPU. */
  updateFace() {
    const n = this.model.morphs;
    for (const m of this.faces) for (let i = 0; i < n.length; i++) m.morphTargetInfluences[i] = this.face[n[i]];
  }
  dispose() { this.rig.dispose(); this.group.removeFromParent(); }
}
