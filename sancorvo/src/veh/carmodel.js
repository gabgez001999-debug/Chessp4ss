// Car rendering: one material table per car, hinged panels, and a displacement lattice that bends every part together.
import * as THREE from '../../vendor/three.js';
import { loadPack, base } from '../core/assets.js';
import { patch, U } from '../render/common.js';
import { clamp, hash } from '../core/m.js';
import { outline } from './door.js';

export const MAT = Object.fromEntries('PAINT,PAINT2,TRIM,CHROME,RUBBER,CABIN,SEAT,HEAD,TAIL,TURN,REV,PRED,PBLUE,PLATE,UNDER,GRILLE,SCREEN,RIM,DISC,SIGN,DECAL,REFL,STEEL,LINER'.split(',').map((k, i) => [k, i]));
export const PART = { BODY: 0, DFL: 1, DFR: 2, DRL: 3, DRR: 4, HOOD: 5, TRUNK: 6 };
//            colour      rough metal coat
const TABLE = { PAINT: [0x8a1c1c, .42, .25, 1], PAINT2: [0xe8e8e8, .42, .1, 1], TRIM: [0x0d0e10, .55, 0, 0], CHROME: [0xd8dce0, .12, 1, 0], RUBBER: [0x0b0b0c, .88, 0, 0], CABIN: [0x2a2c31, .78, 0, 0], SEAT: [0x3a2a20, .55, 0, .15], HEAD: [0xf4f6ff, .2, 0, 0], TAIL: [0x7a0a0a, .25, 0, .6], TURN: [0xff8a00, .3, 0, 0], REV: [0xffffff, .3, 0, 0], PRED: [0x90090c, .18, 0, .8], PBLUE: [0x0a1c96, .18, 0, .8], PLATE: [0xe9ecef, .5, 0, 0], UNDER: [0x0a0a0b, .9, 0, 0], GRILLE: [0x08090a, .5, .3, 0], SCREEN: [0x05070a, .2, 0, .5], RIM: [0xa9adb3, .28, .92, 0], DISC: [0x8a8d92, .32, 1, 0], SIGN: [0xffd048, .4, 0, 0], DECAL: [0xffffff, .5, 0, 0], REFL: [0x2a2d31, .22, .85, 0], STEEL: [0x7c8086, .3, .9, 0], LINER: [0x030303, .95, 0, 0] };

export const LAT = [5, 4, 9];              // lattice nodes across, up, along
const DEFORM = `
precision highp sampler3D;
uniform sampler3D uDef; uniform vec3 uDefLo, uDefSize; uniform float uDmg; uniform vec4 uHP[7]; uniform vec4 uHA[7]; varying float vBend;
attribute vec4 info;
float dh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(dh(i), dh(i + vec3(1,0,0)), f.x), mix(dh(i + vec3(0,1,0)), dh(i + vec3(1,1,0)), f.x), f.y), mix(mix(dh(i + vec3(0,0,1)), dh(i + vec3(1,0,1)), f.x), mix(dh(i + vec3(0,1,1)), dh(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 bendAt(vec3 p){ return textureLod(uDef, ((p - uDefLo) / uDefSize) * (vec3(${LAT.map(v => v + '.').join(',')}) - 1.) / vec3(${LAT.map(v => v + '.').join(',')}) + .5 / vec3(${LAT.map(v => v + '.').join(',')}), 0.).xyz; }
vec3 bent(vec3 p){ vec3 d = bendAt(p); float a = length(d); return p + d + (vec3(dn(p * 7.), dn(p * 7. + 9.), dn(p * 7. + 21.)) - .5) * min(a, .5) * .34 + (dn(p * 19. + 3.) - .5) * d * .30; }
void hinge(inout vec3 p, inout vec3 n, int k){ if (k < 1 || k > 6) return; float a = uHP[k].w; if (a > 50.) { p = vec3(0., .5, 0.); return; } if (a == 0.) return; vec3 x = uHA[k].xyz; float c = cos(a), s = sin(a); vec3 q = p - uHP[k].xyz; p = uHP[k].xyz + q * c + cross(x, q) * s + x * dot(x, q) * (1. - c); n = n * c + cross(x, n) * s + x * dot(x, n) * (1. - c); }
`;
const BEND_N = `
  vBend = 0.; { vec3 hp = position, hn = objectNormal; hinge(hp, hn, int(info.y + .5)); 
  if (uDmg > 0.) { vec3 t = normalize(abs(hn.y) < .9 ? cross(hn, vec3(0., 1., 0.)) : vec3(1., 0., 0.)), b = cross(hn, t); vec3 p0 = bent(hp), p1 = bent(hp + t * .03), p2 = bent(hp + b * .03); vec3 q = cross(p1 - p0, p2 - p0); vBend = length(p0 - hp); if (vBend > 1e-4) hn = normalize(q); bentP = p0; } else bentP = hp; objectNormal = hn; }`;

const WM = new THREE.Matrix4(), NIL = new THREE.Matrix4().makeScale(0, 0, 0);
const cache = new Map(); export const loadCar = n => { if (!cache.has(n)) cache.set(n, CarModel.load(n)); return cache.get(n); };
export class CarModel {
  static async load(name) {
    const m = new CarModel(), p = await loadPack(base + 'car/' + name + '.z.json'), h = m.h = p.h; m.name = name; m.geo = {};
    for (const k in h.prims) {
      const e = h.prims[k], q = p.get(e.pos), P = new Float32Array(q.length); for (let i = 0; i < q.length; i++) P[i] = q[i] * e.sc[i % 3] + e.lo[i % 3];
      const A = { position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(p.get(e.nrm), 3, true), info: new THREE.BufferAttribute(p.get(e.info), 4) }; if (e.uv) A.uv = new THREE.BufferAttribute(p.get(e.uv), 2, true); const I = p.get(e.idx), nr = A.normal;
      if (k === 'glass') for (let i = 0; i < e.n; i++) { const o = i * 4, a = A.info.array, x = P[i * 3], z = P[i * 3 + 2]; a[o + 3] = a[o] === 1 ? (z > 0 ? 5 : 6) : Math.abs(nr.getX(i)) > .62 ? (x > 0 ? 3 : 4) : z > (h.glass.gh.zf1 + h.glass.gh.zr1) / 2 ? 1 : 2; }
      if (k === 'body') { // where the driver's door ends and its handle sits
        const inf = A.info.array; let z0 = 9, z1 = -9; for (let i = 0; i < e.n; i++) if (inf[i * 4 + 1] === 1) { const z = P[i * 3 + 2]; z0 = Math.min(z0, z); if (P[i * 3 + 1] < .8) z1 = Math.max(z1, z); } let bx = -9; const sy = z => { const S = h.shoulder; let j = 1; while (j < S.length - 1 && S[j][0] < z) j++; const [a, b] = [S[j - 1], S[j]]; return a[1] + (b[1] - a[1]) * clamp((z - a[0]) / (b[0] - a[0])); }; h.handle = [h.dim[0] / 2, sy(z0 + .17) - .115, z0 + .17]; for (let i = 0; i < e.n; i++) if (inf[i * 4 + 1] === 1) { const y = P[i * 3 + 1], z = P[i * 3 + 2]; if (Math.abs(z - h.handle[2]) < .09 && Math.abs(y - h.handle[1]) < .03) bx = Math.max(bx, P[i * 3]); } if (bx > 0) h.handle[0] = bx - .010; h.doorZ = [z0, z1]; h.leaf = {}; for (const q of [1, 3]) if (h.hinge[q]) h.leaf[q] = outline(P, inf, e.n, q, h.hinge[q], h.belt);
      }
      m.geo[k] = e.lods.map(([o, n]) => { const g = new THREE.BufferGeometry(); for (const a in A) g.setAttribute(a, A[a]); g.setIndex(new THREE.BufferAttribute(I.subarray(o, o + n), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .6, 0), k === 'wheel' ? .6 : 3.4); return g; });
    }
    return m;
  }
}

let plateTex; const PLATES = 16;
/** 16 number plates in one texture */
function plates() {
  if (plateTex) return plateTex; const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  for (let i = 0; i < PLATES; i++) { const x = (i % 4) * 256, y = (i >> 2) * 128, r = n => Math.floor(hash(i * 7 + n, 5) * 1e4); g.fillStyle = '#f2f3f0'; g.fillRect(x, y, 256, 128); g.fillStyle = '#d9743a'; g.fillRect(x, y, 256, 26); g.fillStyle = '#fff'; g.font = 'bold 19px Arial'; g.textAlign = 'center'; g.fillText('SAN CORVO', x + 128, y + 20); g.fillStyle = '#14284a'; g.font = 'bold 66px Arial Narrow, Arial'; g.fillText(`${r(1) % 9 + 1}${L[r(2) % 23]}${L[r(3) % 23]}${L[r(4) % 23]} ${String(r(5) % 1000).padStart(3, '0')}`, x + 128, y + 98, 236); g.strokeStyle = '#14284a'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 246, 118); }
  plateTex = new THREE.CanvasTexture(c); plateTex.colorSpace = THREE.SRGBColorSpace; plateTex.anisotropy = 4; return plateTex;
}

let decalTex;
function decals() {
  if (decalTex) return decalTex; const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d'); g.clearRect(0, 0, 1024, 256); g.fillStyle = '#10141c'; g.textAlign = 'center'; g.font = '900 150px Arial Black, Arial, sans-serif'; g.fillText('POLICE', 580, 150, 760); g.font = 'bold 40px Arial'; g.fillText('SAN CORVO CITY', 580, 214, 700);
  g.save(); g.translate(104, 118); g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, r = i % 2 ? 62 : 88; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } g.closePath(); g.fillStyle = '#c99a2e'; g.fill(); g.beginPath(); g.arc(0, 0, 44, 0, 7); g.fillStyle = '#14284a'; g.fill(); g.fillStyle = '#f0c860'; g.font = 'bold 34px Arial'; g.fillText('SCPD', 0, 12, 80); g.restore();
  decalTex = new THREE.CanvasTexture(c); decalTex.colorSpace = THREE.SRGBColorSpace; decalTex.anisotropy = 4; return decalTex;
}

const FRAG_COL = `#include <map_fragment>
 int mid = int(vInfo.x + .5); vec4 tb = uTab[mid]; vec3 bc = uCol[mid]; float ao = vInfo.z / 255.; float roughT = tb.x, metT = tb.y, coatT = tb.z; vec3 glow = vec3(0.); vec3 P = vObj;
 float lodF = clamp(length(vViewPosition) * .06, 0., 1.);
 if (mid == 0 || mid == 1) {
  if (mid == 0 && uLivery > .5) { bool door = vInfoF.y > .5 && vInfoF.y < 4.5; if (door || P.y > uDoorZ.x) bc = uCol[1]; if (door && abs(P.x) > .5 && P.y < .9) { vec2 e = vec2(-P.z * sign(P.x) - .16, P.y - uDoorZ.y) / vec2(1.36, .34) + .5; if (all(lessThan(abs(e - .5), vec2(.5)))) { vec4 k = texture2D(uDecal, e); bc = mix(bc, k.rgb, k.a); } } }
  float dirt = smoothstep(.62, .15, P.y) * (.5 + .5 * sin(P.z * 9. + sin(P.x * 7.) * 2.)) * uDirt; bc = mix(bc, vec3(.20, .17, .13), dirt * .55); roughT = mix(roughT, .8, dirt); coatT *= 1. - dirt * .8;
  float scr = smoothstep(.05, .26, vBend); if (scr > 0.) { float n = dn2(P * vec3(130., 46., 38.)) * .45 + dn2(P * vec3(60., 150., 22.)) * .35 + dn2(P * 13.) * .25; float k = smoothstep(.60, .70, n + scr * .16) * scr; bc = mix(bc, mix(vec3(.30, .31, .33), vec3(.10, .09, .085), dn2(P * 9.)), k); metT = mix(metT, .6, k); roughT = mix(roughT + scr * .15, .55, k); coatT *= 1. - k; }
 } else if (mid == 15) { vec2 g = P.xy * vec2(34., 38.); g.x += step(.5, fract(g.y * .5)) * .5; vec2 f = abs(fract(g) - .5); float w = smoothstep(.30, .40, max(f.x * 1.1, f.y * .9 + f.x * .5)); bc *= mix(mix(.12, 1.8, w), .5, lodF); }
 else if (mid == 4) { float r = length(P.yz); float t = step(uTyre * .985, r); float a = atan(P.y, P.z); if (t > .5) bc *= .55 + .7 * smoothstep(.12, .3, abs(fract(a * 14. + abs(P.x) * 9.) - .5)); else bc *= 1. + .8 * smoothstep(.45, .5, abs(fract((r - uTyre * .8) * 34.) - .5)) * step(.82, r / uTyre); }
 else if (mid == 7) { float l = uLamp.x; float tn = P.x > 0. ? uTurn.x : uTurn.y; vec3 w = vec3(1., .96, .88) * (l * 14. + .25); glow = mix(w, vec3(1., .42, .02) * 9., tn); if (uSmash.x > .5 && P.x > 0. || uSmash.y > .5 && P.x < 0.) { glow = vec3(0.); bc *= .15; } }
 else if (mid == 8) { float tn = P.x > 0. ? uTurn.x : uTurn.y; vec2 q = fract(P.xy * vec2(62., 62.)) - .5; float led = mix(1. - smoothstep(.12, .46, length(q)), .45, lodF); glow = vec3(1., .035, .02) * (uLamp.y * .9 + uLamp.z * 3.4) * (led * 1.5 + .28); float o = smoothstep(uTailX - .16, uTailX - .10, abs(P.x)); glow = mix(glow, vec3(1., .40, .02) * 8. * (led + .3), o * tn); if (uLamp.w > .5 && abs(P.x) < uTailX - .2) glow = vec3(3.2); if (uSmash.z > .5 && P.x > 0. || uSmash.w > .5 && P.x < 0.) { glow = vec3(0.); bc *= .3; } }
 else if (mid == 11) { int k = int((abs(P.x) - .05) / .175); glow = vec3(1., .02, .03) * uStrobe.x * (mod(float(k) + uStrobe.z, 2.) < 1. ? 26. : 7.); }
 else if (mid == 12) { int k = int((abs(P.x) - .05) / .175); glow = vec3(.04, .12, 1.) * uStrobe.y * (mod(float(k) + uStrobe.z, 2.) < 1. ? 30. : 8.); }
 else if (mid == 13 && vUvP.x >= 0.) { bc = texture2D(uPlate, (vUvP + vec2(mod(uPlateId, 4.), 3. - floor(uPlateId / 4.))) * .25).rgb; }
 else if (mid == 16) { vec2 q = P.xy; float on = uCabin; vec2 a = q - uDash; float d1 = abs(length(a - vec2(-.07, .0)) - .031), d2 = abs(length(a - vec2(.07, .0)) - .031); float g = smoothstep(.0028, .0008, min(d1, d2)); float an = uGauge.x * 4.2 - 2.1, an2 = uGauge.y * 4.2 - 2.1; vec2 n1 = vec2(sin(an) * -1., cos(an)), n2 = vec2(sin(an2) * -1., cos(an2)); vec2 b1 = a - vec2(.07, 0.), b2 = a - vec2(-.07, 0.); float h1 = smoothstep(.0022, .0006, abs(b1.x * n1.y - b1.y * n1.x)) * step(0., dot(b1, n1)) * step(length(b1), .027), h2 = smoothstep(.0022, .0006, abs(b2.x * n2.y - b2.y * n2.x)) * step(0., dot(b2, n2)) * step(length(b2), .027); glow = (vec3(.35, .75, 1.) * g * .7 + vec3(1., .25, .08) * (h1 + h2) * 1.6) * on; if (abs(q.x) < .114 && abs(q.y - uDash.y + .018) < .050) { vec2 u = vec2(q.x, q.y - uDash.y) * 40.; float road = smoothstep(.10, .03, abs(sin(u.x * .7 + sin(u.y) * .6))) + smoothstep(.1, .03, abs(sin(u.y * .9 + u.x * .3))); glow = mix(vec3(.02, .05, .09), vec3(.25, .55, .9), clamp(road, 0., 1.)) * .8 * on; } }
 else if (mid == 19) glow = vec3(1., .72, .2) * (.35 + uNight * 2.6) * uSignOn;
 else if (mid == 5 || mid == 6) { bc *= .85 + .3 * dn2(P * 60.) * (1. - lodF); glow = bc * uCabin * .30; ao = max(ao, .42); }
 diffuseColor.rgb = bc; `;

/** One car's look. Everything that changes per car lives in uniforms, so all cars share the same shader programs. */
export class CarLook {
  constructor(model, { color = 0x8a1c1c, color2 = 0xe8e8e8, seat, plate = 0, livery = 0, dirt = .25, rim } = {}) {
    this.model = model; const h = model.h, T = Object.entries(TABLE); this.group = new THREE.Group(); this.lod = 0;
    const col = T.map(([, v]) => new THREE.Color(v[0])), tab = T.map(([, v]) => new THREE.Vector4(v[1], v[2], v[3], 0)); col[0].set(color); col[1].set(color2); if (seat) col[MAT.SEAT].set(seat); if (rim) col[MAT.RIM].set(rim); this.col = col; this.tab = tab;
    const L = this.lat = new Float32Array(LAT[0] * LAT[1] * LAT[2] * 4), half = this.half = new Uint16Array(L.length); this.def = new THREE.Data3DTexture(half, ...LAT); Object.assign(this.def, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, unpackAlignment: 1 }); this.def.needsUpdate = true;
    this.lo = new THREE.Vector3(...h.lo).addScalar(-.04); this.size = new THREE.Vector3(...h.hi).addScalar(.04).sub(this.lo);
    const HP = Array.from({ length: 7 }, () => new THREE.Vector4()), HA = Array.from({ length: 7 }, () => new THREE.Vector4(0, 1, 0, 0)); for (const k in h.hinge) { const [x, y, z, a, s] = h.hinge[k]; HP[k].set(x, y, z, 0); HA[k].set(a === 'x' ? 1 : 0, a === 'y' ? 1 : 0, 0, s); } this.HP = HP; this.HA = HA; this.open = new Float32Array(7);
    const D0 = h.name === 'police' ? [1.36, .66] : [9, 9], u = this.u = { uCol: { value: col }, uTab: { value: tab }, uDef: { value: this.def }, uDefLo: { value: this.lo }, uDefSize: { value: this.size }, uDmg: { value: 0 }, uHP: { value: HP }, uHA: { value: HA }, uLamp: { value: new THREE.Vector4(0, 0, 0, 0) }, uTurn: { value: new THREE.Vector2() }, uSmash: { value: new THREE.Vector4(0, 0, 0, 0) }, uStrobe: { value: new THREE.Vector3() }, uPlate: { value: plates() }, uPlateId: { value: plate % PLATES }, uDecal: { value: decals() }, uDirt: { value: dirt }, uLivery: { value: livery }, uDoorZ: { value: new THREE.Vector2(...D0) }, uTyre: { value: h.r }, uTailX: { value: h.dim[0] / 2 - .02 }, uCabin: { value: .35 }, uDash: { value: new THREE.Vector2(h.wheel[0], h.wheel[1] + .078) }, uGauge: { value: new THREE.Vector2() }, uSignOn: { value: 1 }, uCrack: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)) }, uGone: { value: [0, 0, 0, 0, 0, 0, 0] } };
    this.wet = { value: 0 };
    const vp = 'flat varying vec4 vInfoF; varying vec3 vObj; varying vec2 vUvP; varying float vAo;\n#define vInfo vec4(vInfoF.xy, vAo, vInfoF.w)\n';
    const mk = (kind, bend) => {
      const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, clearcoat: 1, clearcoatRoughness: .035, side: THREE.DoubleSide }); m.defines = { ...m.defines, CARV: '' };
      return patch(m, { key: 'car' + kind, wet: this.wet, uniforms: u, vertPars: (bend ? DEFORM : 'attribute vec4 info; varying float vBend;\n') + 'attribute vec2 uv2x;\n' + vp + 'vec3 bentP;\n',
        fragPars: vp + 'varying float vBend; uniform vec3 uCol[24]; uniform vec4 uTab[24]; uniform vec4 uLamp, uSmash; uniform vec2 uTurn, uDoorZ, uDash, uGauge; uniform vec3 uStrobe; uniform sampler2D uPlate, uDecal; uniform float uPlateId, uDirt, uLivery, uTyre, uTailX, uCabin, uSignOn;\nfloat dh2(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); } float dn2(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(dh2(i), dh2(i + vec3(1,0,0)), f.x), mix(dh2(i + vec3(0,1,0)), dh2(i + vec3(1,1,0)), f.x), f.y), mix(mix(dh2(i + vec3(0,0,1)), dh2(i + vec3(1,0,1)), f.x), mix(dh2(i + vec3(0,1,1)), dh2(i + vec3(1,1,1)), f.x), f.y), f.z); }',
        replace: { '#include <beginnormal_vertex>': '#include <beginnormal_vertex>\n' + (bend ? BEND_N : 'vBend = 0.; bentP = position;'), '#include <begin_vertex>': 'vec3 transformed = bentP; vInfoF = info; vAo = info.z; vObj = position; vUvP = uv2x;', '#include <map_fragment>': FRAG_COL, '#include <roughnessmap_fragment>': 'float roughnessFactor = roughT;', '#include <metalnessmap_fragment>': 'float metalnessFactor = metT;', '#include <emissivemap_fragment>': 'totalEmissiveRadiance += glow;',
          '#include <aomap_fragment>': 'reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix(ao * ao, 1., .12); reflectedLight.directSpecular *= mix(ao, 1., .6);\n#ifdef USE_CLEARCOAT\n clearcoatSpecularIndirect *= mix(ao, 1., .15);\n#endif\n#include <aomap_fragment>', '#include <lights_physical_fragment>': '#include <lights_physical_fragment>\n material.clearcoat = coatT * (1. - wetK * 0.);' } });
    };
    const depth = b => { const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'cardepth' + b; m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = DEFORM + 'vec3 bentP;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 objectNormal = vec3(normal); vec3 hq = position; hinge(hq, objectNormal, int(info.y + .5)); vBend = 0.; vec3 transformed = uDmg > 0. ? bent(hq) : hq;'); }; return m; };
    for (const k in model.geo) for (const g of model.geo[k]) if (!g.attributes.uv2x) g.setAttribute('uv2x', g.attributes.uv || new THREE.BufferAttribute(new Int16Array(g.attributes.position.count * 2).fill(-1), 2, true));
    const M = (g, mat) => { const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o; };
    this.body = M(model.geo.body[0], mk('body', true)); this.body.customDepthMaterial = depth(1); this.group.add(this.body); this.mWheel = mk('wheel', false);
    this.wheels = [0, 1, 2, 3].map(i => { const g = new THREE.Group(), w = g.spin = new THREE.Object3D(); const left = i % 2 === 0; w.rotation.order = 'YXZ'; if (!left) w.rotation.y = Math.PI; g.position.set((left ? 1 : -1) * h.track, h.r, h.axle[i < 2 ? 0 : 1]); return g; }); this.tyres = new THREE.InstancedMesh(model.geo.wheel[0], this.mWheel, 4); this.tyres.castShadow = this.tyres.receiveShadow = true; this.tyres.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h.r, (h.axle[0] + h.axle[1]) / 2), Math.hypot((h.axle[0] - h.axle[1]) / 2 + h.r, h.track + .3) + .1); this.group.add(this.tyres); this.turnWheels();
    this.steer = new THREE.Group(); this.steer.position.set(...h.wheel); this.steer.rotation.set(h.tilt, 0, 0); this.sw = M(model.geo.steer[0], this.mWheel); this.sw.castShadow = false; this.steer.add(this.sw); this.group.add(this.steer);
    const gm = new THREE.MeshPhysicalMaterial({ color: 0x0b1013, roughness: .04, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.25 });
    patch(gm, { key: 'carglass', uniforms: u, vertPars: DEFORM + vp + 'attribute vec2 uv2x; vec3 bentP;\n', fragPars: vp + 'varying float vBend; uniform vec4 uCrack[3]; uniform float uGone[7]; uniform vec4 uLamp, uSmash; uniform float uDmg;\nfloat ch(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
      replace: { '#include <beginnormal_vertex>': '#include <beginnormal_vertex>\n' + BEND_N, '#include <begin_vertex>': 'vec3 transformed = bentP; vInfoF = info; vAo = info.z; vObj = position; vUvP = uv2x;',
        '#include <map_fragment>': `#include <map_fragment>
        bool lens = vInfoF.x > .5; int wid = int(vInfoF.w + .5); float base = lens ? .06 : (wid == 1 ? .20 : .42); float crack = 0.; vec3 cp = vObj;
        for (int i = 0; i < 3; i++) if (uCrack[i].w > 0.) { vec3 d = vObj - uCrack[i].xyz; vec2 e = wid > 2 ? d.zy : d.xy; float r = length(e), a = atan(e.y, e.x); if (r < uCrack[i].w) { float k = a * 2.4 + sin(r * 23. + a * 3.) * .16; float ray = smoothstep(.06, .0, abs(fract(k) - .5) * r * 2.2) ; float ring = smoothstep(.07, .0, abs(fract(log(r + .02) * 3.1 + floor(k) * .37) - .5)) * step(ch(vec2(floor(k), floor(log(r + .02) * 3.1))), .75); crack = max(crack, max(ray, ring) * smoothstep(uCrack[i].w, uCrack[i].w * .4, r)); crack = max(crack, smoothstep(.05, .015, r)); } }
        if (uGone[wid] > .5) { vec2 e = wid > 2 ? vObj.zy : vObj.xy; float s = ch(floor(e * 11. + sin(e.yx * 17.))); if (s < .93 || lens) discard; crack = .5; } diffuseColor.rgb = lens ? vec3(.8) : mix(diffuseColor.rgb, vec3(.72, .80, .80), crack); diffuseColor.a = max(base, crack * .85);`,
        '#include <roughnessmap_fragment>': 'float roughnessFactor = mix(roughness, .6, crack);' }, end: 'vec3 sp = outgoingLight - totalDiffuse; float sl = clamp(max(sp.r, max(sp.g, sp.b)), 0., 1.); float al = clamp(diffuseColor.a + sl * .8, 0., 1.); outgoingLight = (totalDiffuse * diffuseColor.a + sp) / max(al, .02); diffuseColor.a = al;' });
    this.glass = new THREE.Mesh(model.geo.glass[0], gm); this.glass.renderOrder = 4; this.group.add(this.glass);
  }
  setLod(i) { if (i === this.lod) return; this.lod = i; const g = this.model.geo; this.body.geometry = g.body[i]; this.glass.geometry = g.glass[i]; this.tyres.geometry = g.wheel[i]; this.sw.visible = i < 1; }
  /** the four wheels as one draw */
  turnWheels() { this.wheels.forEach((w, i) => { if (!w.visible) { this.tyres.setMatrixAt(i, NIL); return; } w.updateMatrix(); w.spin.updateMatrix(); this.tyres.setMatrixAt(i, WM.multiplyMatrices(w.matrix, w.spin.matrix)); }); this.tyres.instanceMatrix.needsUpdate = true; }
  /** 0..1 per panel, see PART */
  setOpen(p, t) { this.open[p] = t; const s = this.HA[p].w, max = p <= 4 ? 1.12 : p === 5 ? .95 : 1.05; if (this.HP[p].w < 50) this.HP[p].w = t * max * s; }
  drop(p) { this.HP[p].w = 99; }
  hasPart(p) { return this.HP[p].w < 50; }
  uploadLattice() { const { lat, half } = this, f = THREE.DataUtils.toHalfFloat; let any = 0; for (let i = 0; i < lat.length; i++) { half[i] = f(lat[i]); any = Math.max(any, Math.abs(lat[i])); } this.def.needsUpdate = true; this.u.uDmg.value = any > 1e-4 ? 1 : 0; }
  /** trilinear lattice lookup on the CPU (attached lights, colliders, hands) */
  bendAt(p, out) {
    const { lat, lo, size } = this, c = [clamp((p.x - lo.x) / size.x) * (LAT[0] - 1), clamp((p.y - lo.y) / size.y) * (LAT[1] - 1), clamp((p.z - lo.z) / size.z) * (LAT[2] - 1)], i = c.map((v, k) => Math.min(Math.floor(v), LAT[k] - 2)), f = c.map((v, k) => v - i[k]); out.set(0, 0, 0);
    for (let n = 0; n < 8; n++) { const a = n & 1, b = n >> 1 & 1, d = n >> 2, w = (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (d ? f[2] : 1 - f[2]), o = ((i[2] + d) * LAT[1] + i[1] + b) * LAT[0] * 4 + (i[0] + a) * 4; out.x += lat[o] * w; out.y += lat[o + 1] * w; out.z += lat[o + 2] * w; } return out;
  }
  /** push the lattice at a local point: dir = local direction * depth in metres */
  hit(p, dir, radius = .9) {
    const { lat, lo, size } = this, D = dir.length(); if (D < 1e-4) return 0; let mx = 0;
    for (let z = 0; z < LAT[2]; z++) for (let y = 0; y < LAT[1]; y++) for (let x = 0; x < LAT[0]; x++) {
      const px = lo.x + size.x * x / (LAT[0] - 1), py = lo.y + size.y * y / (LAT[1] - 1), pz = lo.z + size.z * z / (LAT[2] - 1), d = Math.hypot(px - p.x, (py - p.y) * .8, pz - p.z) / radius; if (d >= 1.6) continue; const w = Math.exp(-d * d * 1.7), o = ((z * LAT[1] + y) * LAT[0] + x) * 4, stiff = Math.abs(pz) < size.z * .2 ? .5 : 1, cur = Math.hypot(lat[o], lat[o + 1], lat[o + 2]), room = clamp(1 - cur / .62); const k = w * stiff * room; lat[o] += dir.x * k; lat[o + 1] += (dir.y + D * .10 * (py > .8 ? 1 : -.3)) * k; lat[o + 2] += dir.z * k; mx = Math.max(mx, cur);
    }
    this.uploadLattice(); return mx;
  }
  repair() { this.lat.fill(0); this.uploadLattice(); this.u.uSmash.value.set(0, 0, 0, 0); this.u.uGone.value.fill(0); this.u.uCrack.value.forEach(c => c.set(0, 0, 0, 0)); for (let i = 1; i < 7; i++) { this.HP[i].w = 0; this.open[i] = 0; } }
  dispose() { this.group.removeFromParent(); this.def.dispose(); this.tyres.dispose(); for (const m of [this.body, this.glass]) m.material.dispose(); this.mWheel.dispose(); }
}
