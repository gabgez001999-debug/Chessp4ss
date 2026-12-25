// Humans: loads the packs written by tools/build_characters.py and builds skinned meshes.
import * as THREE from '../../vendor/three.js';
import { loadPack, loadTex, loadJSON, base } from '../core/assets.js';
import { patch, makeDents, U } from '../render/common.js';
import { RigDef, Rig } from './rig.js';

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
export function hairMaterial(map, wet, dent, len) {
  const m = new THREE.MeshPhysicalMaterial({ map, alphaTest: .3, alphaToCoverage: true, roughness: .78, side: THREE.DoubleSide, specularIntensity: .1 });
  return patch(m, {
    key: 'hair', hair: true, wet, dents: dent, uniforms: { uHairLen: { value: len }, uStrand: { value: strands() }, uHairSpec: { value: 1 } },
    vertPars: 'attribute float shell; attribute vec3 flow; varying vec3 vFlow; varying float vShell; uniform float uHairLen;',
    vertBegin: 'transformed += (objectNormal * .62 + flow * shell * .95 - vec3(0., shell * .18, 0.)) * shell * uHairLen; vShell = shell;',
    vert: '{ vec3 fl = flow;\n#ifdef USE_SKINNING\n fl = (skinMatrix * vec4(fl, 0.)).xyz;\n#endif\n vFlow = normalize((modelViewMatrix * vec4(fl, 0.)).xyz); }',
    fragPars: 'uniform sampler2D uStrand;',
    replace: { '#include <map_fragment>': `#include <map_fragment>
      { vec4 a0 = texture2D(uStrand, vMapUv * vec2(1.9, 2.1)), a1 = texture2D(uStrand, vMapUv * 3.3 + .37); float k = a0.r * .65 + a1.g * .35; hairN = a1.b;
        diffuseColor.a *= vShell < .01 ? 1. : smoothstep(vShell * .62 + .12, vShell * .62 + .30, k);
        diffuseColor.rgb *= mix(.55, 1.12, vShell) * mix(.78, 1.2, a1.r); }` },
  });
}

class HumanModel {
  static async load(name) {
    const m = new HumanModel(); m.name = name;
    const pack = m.pack = await loadPack(dir + name + '.binz');
    m.def = new RigDef(pack.h.bones); m.def.grips = (await (grips ??= loadJSON(base + 'grips.json').catch(() => ({}))))[name]; m.morphs = pack.h.morphs; m.hero = !!pack.h.hero; m.lash = pack.h.lash; m.hairLen = pack.h.hairLen;
    m.geo = {}; for (const k in pack.h.prims) m.geo[k] = geometry(pack, pack.h.prims[k], m.morphs);
    if (m.geo.hair && m.hero) m.geo.hair = shells(m.geo.hair, m.def, SHELLS);
    const t = {}, L = (k, f, o) => loadTex(dir + `${name}_${f}.webp`, o).then(x => { t[k] = x; });
    if (m.hero) {
      const wears = Object.keys(m.geo).filter(k => k.startsWith('wear')); { const p = m.geo.teeth.attributes.position; let z = -9, lo = 9, hi = -9; for (let i = 0; i < p.count; i++) { z = Math.max(z, p.getZ(i)); lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); } m.oral = new THREE.Vector4(z, (lo + hi) / 2, .034, 0); } t.teeth = await (teethTex ??= loadTex(dir + 'teeth.webp'));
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
    this.wet = { value: 0 }; this.flush = { value: 0 }; this.dent = makeDents(); this.meshes = []; this.faces = [];
    this.face = Object.fromEntries(model.morphs.map(n => [n, 0]));
    if (model.hero) this.buildHero(); else this.buildCrowd();
  }
  add(key, mat, o = {}) {
    const g = this.model.geo[key]; if (!g) return;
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
    const oral = { uniforms: { uOral: { value: this.model.oral } }, vertPars: 'varying vec3 vBind;', vertBegin: 'vBind = position;', fragPars: 'varying vec3 vBind; uniform vec4 uOral;', frag: '{ float inM = (1. - smoothstep(.030, .040, abs(vBind.x))) * (1. - smoothstep(.034, .046, abs(vBind.y - uOral.y))); float z = smoothstep(uOral.x - uOral.z, uOral.x + .001, vBind.z); diffuseColor.rgb *= mix(1., .05 + .95 * z * z, inM); }' };
    const skin = (map, n) => {
      const m = P({ map, roughness: .47, metalness: 0, specularIntensity: .72, envMapIntensity: .8 });
      return patch(m, { dents: dent, skin: true, wet, flush, key: n ? 'n' : '', uniforms: n && { skinN: { value: n } }, fragPars: n && 'uniform sampler2D skinN;', replace: n && { '#include <roughnessmap_fragment>': SKIN_ROUGH, '#include <normal_fragment_maps>': SKIN_NORM } });
    };
    this.add('head', skin(t.head, t.headn)); this.add('hand', skin(t.hand, t.handn)); this.add('skin', skin(t.skin)); { const m = P({ map: t.skin, roughness: .5, envMapIntensity: .5 }); this.add('mouth', patch(m, { dents: dent, skin: true, wet, flush, ...oral, key: 'oral' }), { cast: false }); }
    for (const k in this.model.geo) if (k.startsWith('wear')) this.add(k, patch(P({ map: t[k], normalMap: t[k + 'n'], roughness: .84, sheen: .25, sheenRoughness: .6, sheenColor: new THREE.Color(.5, .5, .55), side: THREE.DoubleSide }), { dents: dent, wet, key: 'cloth' }));
    this.add('eye', patch(P({ map: t.eye, roughness: .28, specularIntensity: .5 }), { key: 'eye', frag: '', dents: dent }), { cast: false });
    this.add('cornea', patch(P({ color: 0xffffff, transparent: true, opacity: .1, roughness: .02, specularIntensity: 1, depthWrite: false }), { key: 'cornea', dents: dent, end: 'float cl = dot(outgoingLight - totalDiffuse, vec3(.3333)); diffuseColor.a = clamp(cl * 1.4, 0., .95); outgoingLight = (outgoingLight - totalDiffuse) / max(diffuseColor.a, .02);' }), { cast: false, receive: false, order: 2 });
    this.add('teeth', patch(P({ map: t.teeth, color: 0xf2e2c8, roughness: .26, envMapIntensity: .3 }), { key: 'teeth', ...oral }), { cast: false });
    this.add('tongue', patch(P({ color: 0xa5504c, roughness: .4, envMapIntensity: .4 }), { key: 'tongue', ...oral }), { cast: false });
    this.add('brow', patch(S({ map: t.brow, transparent: true, depthWrite: false, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'brow', dents: dent }), { cast: false, order: 1 });
    this.add('lash', patch(S({ map: t.lash, color: 0x0c0908, transparent: true, opacity: this.model.lash ?? .8, depthWrite: false, side: THREE.DoubleSide, roughness: 1, envMapIntensity: .2 }), { key: 'lash', dents: dent }), { cast: false, order: 3 });
    this.add('hair', hairMaterial(t.hair, wet, dent, this.model.hairLen ?? .012));
  }
  buildCrowd() {
    const t = this.model.tex; this.tint = [new THREE.Color(1, 1, 1), new THREE.Color(1, 1, 1), new THREE.Color(1, 1, 1)]; this.lod = 0;
    const m = new THREE.MeshPhysicalMaterial({ map: t.atlas, normalMap: t.atlasn, roughness: .82, specularIntensity: .55, alphaTest: .42, side: THREE.DoubleSide });
    this.body = this.add('body', patch(m, { dents: this.dent, skin: true, wet: this.wet, flush: this.flush, key: 'crowd', uniforms: { uTint: { value: this.tint } },
      vertPars: 'attribute vec4 region; varying vec4 vRegion;', vertBegin: 'vRegion = region;', fragPars: 'varying vec4 vRegion; uniform vec3 uTint[3];',
      replace: { '#include <map_fragment>': '#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(1.), uTint[0], vRegion.r) * mix(vec3(1.), uTint[1], vRegion.g) * mix(vec3(1.), uTint[2], vRegion.b);', '#include <roughnessmap_fragment>': 'float roughnessFactor = mix(roughness, .5, vRegion.a);' } }));
  }
  /** 0 = close, 1 = mid, 2 = far */
  setLod(i) { const l = this.model.geo.body?.lods; if (!l || this.lod === i) return; this.lod = i; this.body.geometry = l[Math.min(i, l.length - 1)]; this.body.castShadow = i < 2; }
  /** Push face weights to the GPU. */
  updateFace() {
    const n = this.model.morphs;
    for (const m of this.faces) for (let i = 0; i < n.length; i++) m.morphTargetInfluences[i] = this.face[n[i]];
  }
  dispose() { this.rig.dispose(); this.group.removeFromParent(); }
}
