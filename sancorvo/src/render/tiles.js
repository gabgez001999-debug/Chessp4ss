// The world material: 40 tiles in texture arrays, windows with real rooms behind them, road paint, rain, night lights.
import * as THREE from '../../vendor/three.js';
import { base, progress } from '../core/assets.js';
import { patch, U } from './common.js';
import { TILE, LAY, FLAG } from '../world/kit.js';
import { rng } from '../core/m.js';

export const T = { uTC: { value: null }, uTN: { value: null }, uTL: { value: TILE.map(t => new THREE.Vector4(...t)) } };
const Z = 512, NL = TILE.length;
export const SIGNS = ['KOLIBRI COLA', 'PIZZA VOLANTE', 'Café Morgenrot', 'SOLMARE', 'BLITZ ELEKTRO', 'Tacos Ramón', 'CORVO BANK', 'Friseur Schnittig', 'DONUT DEPOT', 'Surf & Sohn', 'LOTTO · KIOSK', 'Pfandhaus Gierig', 'MODA NOVA', 'Apotheke am Pier', 'BAR NEUN LEBEN', 'Sushi Tsunami', 'WASCHSALON', 'Tattoo Reue', 'BURGER BARON', 'Buchladen Seite 1', 'ROSA FLAMINGO', 'HOTEL MIRAMAR', 'HOTEL ESTRELLA', 'THE PELICAN', 'Feinkost Fröhlich', 'GARAGE ZOE', 'POLIZEI', 'KLINIKUM', 'Fischmarkt', 'KANE IMMOBILIEN', 'PIER 9', 'PARKHAUS'];
const HUE = ['#ff3d5a', '#ffb52e', '#ffd9a0', '#3fe0ff', '#ffe34d', '#ff7a3a', '#7ec8ff', '#ff8fd0', '#ff9ad6', '#46f0c8', '#ffe34d', '#7dff8a', '#ffffff', '#5dff9a', '#c77dff', '#ff5a5a', '#8fd0ff', '#ff4d9d', '#ffc83d', '#ffe9c0', '#ff6ab8', '#4de3ff', '#ffdf5a', '#ff8a5a', '#ff5a4a', '#ffd23d', '#5aa0ff', '#ff5a5a', '#6fd8ff', '#f0d9a0', '#ff4a3a', '#6fb0ff'];
function signs(g, l) { for (let i = 0; i < 8; i++) { const k = l * 8 + i, y = i * 64, neon = k >= 20 && k < 24; g.fillStyle = neon ? '#0c0a12' : ['#16181c', '#20262e', '#2a1c1a', '#10242a'][k % 4]; g.fillRect(0, y, 512, 64); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${neon ? 'italic ' : ''}bold 42px ${k % 3 === 1 ? 'Georgia, serif' : 'Arial, Helvetica, sans-serif'}`; g.fillStyle = HUE[k]; g.fillText(SIGNS[k], 256, y + 34, 480); } }
const ADS = [['#e8203a', '#fff3d8', 'KOLIBRI COLA', 'Jetzt mit noch mehr Zucker.'], ['#14284a', '#f0c860', 'KANE IMMOBILIEN', 'Wir finden dich.'], ['#ffce2e', '#1a1a1a', 'PIKO', 'Passt immer. Außer im Unfall.'], ['#0fb5a5', '#ffffff', 'HOTEL SOLMARE', 'Meerblick. Meistens.'], ['#1a1020', '#ff5ab0', 'RADIO NOVA 98.7', 'Lauter als deine Probleme.'], ['#3a6b2a', '#f2ffd8', 'BLITZ ENERGY', 'Schlaf ist für Verlierer.']];
function ads(g, l) { for (let i = 0; i < 2; i++) { const [b, f, a, c] = ADS[l * 2 + i], y = i * 256, r = rng(l * 9 + i + 3), k = g.createLinearGradient(0, y, 512, y + 256); k.addColorStop(0, b); k.addColorStop(1, '#0a0a10'); g.fillStyle = k; g.fillRect(0, y, 512, 256); g.globalAlpha = .16; g.fillStyle = f; for (let q = 0; q < 9; q++) { g.beginPath(); g.arc(r() * 512, y + r() * 256, 20 + r() * 90, 0, 7); g.save(); g.clip(); g.fillRect(0, y, 512, 256); g.restore(); } g.globalAlpha = 1; g.fillStyle = f; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 72px Arial Black, Arial, sans-serif'; g.fillText(a, 256, y + 104, 470); g.font = 'italic 30px Georgia, serif'; g.fillText(c, 256, y + 178, 460); } }

export async function loadTiles() {
  progress.total++; const files = await Promise.all(['c', 'n', 'm'].map(async f => createImageBitmap(await (await fetch(base + `tex/tiles_${f}.webp`)).blob())));
  const cv = document.createElement('canvas'); cv.width = cv.height = Z; const g = cv.getContext('2d', { willReadFrequently: true }), C = new Uint8Array(Z * Z * 4 * NL), N = new Uint8Array(Z * Z * 4 * NL);
  const flip = (src, dst, o, f) => { for (let y = 0; y < Z; y++) for (let x = 0, a = y * Z * 4, b = o + (Z - 1 - y) * Z * 4; x < Z; x++, a += 4, b += 4) f(src, a, dst, b); };
  for (let l = 0; l < NL; l++) {
    const o = l * Z * Z * 4, get = im => { g.drawImage(im, (l % 4) * Z, (l >> 2) * Z, Z, Z, 0, 0, Z, Z); return g.getImageData(0, 0, Z, Z).data; };
    if (l < 32) { flip(get(files[0]), C, o, (s, a, d, b) => { d[b] = s[a]; d[b + 1] = s[a + 1]; d[b + 2] = s[a + 2]; }); flip(get(files[1]), N, o, (s, a, d, b) => { d[b] = s[a]; d[b + 1] = s[a + 1]; d[b + 2] = s[a + 2]; }); flip(get(files[2]), C, o, (s, a, d, b) => { d[b + 3] = s[a]; N[b + 3] = s[a + 1]; }); }
    else { g.globalAlpha = 1; if (l < 36) signs(g, l - 32); else if (l < 39) ads(g, l - 36); else { g.fillStyle = '#fff'; g.fillRect(0, 0, Z, Z); } flip(g.getImageData(0, 0, Z, Z).data, C, o, (s, a, d, b) => { d[b] = s[a]; d[b + 1] = s[a + 1]; d[b + 2] = s[a + 2]; d[b + 3] = 0; N[b] = N[b + 1] = 128; N[b + 2] = 110; N[b + 3] = 0; }); }
  }
  files.forEach(f => f.close?.()); cv.width = cv.height = 1;
  const mk = (d, srgb) => { const t = new THREE.DataArrayTexture(d, Z, Z, NL); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 6; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
  T.uTC.value = mk(C, true); T.uTN.value = mk(N, false); progress.done++; progress.onchange?.(progress);
}

const PARS = `
#ifdef INST
flat varying vec4 vInst;
#endif
flat varying vec4 vInfo; varying vec4 vTint; varying vec2 vUvW; uniform sampler2DArray uTC, uTN; uniform vec4 uTL[${NL}]; uniform float uRain;
float wh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wn(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(wh(i), wh(i + vec2(1., 0.)), f.x), mix(wh(i + vec2(0., 1.)), wh(i + vec2(1.)), f.x), f.y); }
float ln(float d, float w){ float k = fwidth(d); return 1. - smoothstep(w - k * .5, w + k * .9, abs(d)); }
float lnk(float d, float w, float k){ return 1. - smoothstep(w - k * .5, w + k * .9, abs(d)); }
float stripe(float x, float p, float d){ float k = fwidth(x) / p; float f = abs(fract(x / p) - .5) * 2.; return smoothstep(1. - d - k * 1.5, 1. - d + k * 1.5, f); }
#ifdef TOWN
// a box-shaped room behind every pane, traced per pixel
vec3 room(vec2 p, vec2 R, vec3 V, float seed, bool shop, float uNight, out float glowK){ vec2 id = floor(p / R), f = p - id * R; float r0 = wh(id + seed * 1.7), r1 = wh(id * 1.3 + seed + 7.), r2 = wh(id + seed * 3.1 + 3.); float D = shop ? 6.5 : 3.2 + r1 * 2.; vec3 o = vec3(f, 0.), v = vec3(abs(V.x) < 1e-3 ? 1e-3 : V.x, abs(V.y) < 1e-3 ? 1e-3 : V.y, max(V.z, .02)); vec3 t = (step(vec3(0.), v) * vec3(R, D) - o) / v; float k = min(t.x, min(t.y, t.z)); vec3 h = o + v * k;
 float on = shop ? .75 + .25 * step(.2, r0) : step(1. - (.12 + .34 * uNight), r0); vec3 tone = shop ? mix(vec3(1., .90, .76), vec3(.80, .92, 1.), step(.6, r1)) : mix(vec3(1., .74, .44), vec3(.86, .90, 1.), step(.72, r1) * .8); vec3 wall = mix(vec3(.62, .56, .48), vec3(.42, .50, .55), r2) * (.7 + .5 * r1); vec3 c;
 if (k == t.y) c = v.y > 0. ? vec3(.75) + smoothstep(.35, .25, abs(h.x / R.x - .5)) * smoothstep(.40, .3, abs(h.z / D - .5)) * 3. : vec3(.24, .18, .13) * (.7 + .3 * step(.5, fract(h.x * 1.4)));
 else { c = wall; vec2 q = k == t.z ? h.xy : vec2(h.z + 13., h.y); if (shop) { float sh = step(q.y, 2.3); float row = fract(q.y / .46); vec2 b = floor(vec2(q.x / .22, q.y / .46)); vec3 bk = mix(vec3(.30, .20, .13), mix(vec3(.75, .70, .62), vec3(wh(b + seed), wh(b + 3.), wh(b + 5.)), .38) * (.35 + .5 * wh(b + 9.)), step(.16, row) * step(.10, fract(q.x / .22))); c = mix(c, bk, sh * step(.25, r2)); } else { float u = wh(floor(q.xx * .6) + id + seed); c = mix(c, vec3(.16, .11, .08) * (1. + u), step(q.y, .75 + u * .5) * step(.35, u)); vec2 fr = abs(q - vec2(floor(q.x / 1.6) * 1.6 + .8, 1.65)); c = mix(c, vec3(u, .4, 1. - u) * .5, step(fr.x, .3) * step(fr.y, .22) * step(.55, fract(u * 7.))); } }
 float fall = 1. / (1. + h.z * h.z * .035); glowK = on; vec3 L = tone * on * mix(.32, 1.15, uNight) * (shop ? 1.35 : 1.) + vec3(.10, .12, .15) * (1. - uNight) * exp(-h.z * .55);
 c *= L * fall; if (!shop) { float cu = r2 * .55, e = abs(f.x / R.x - .5) * 2.; float cv = step(1. - cu, e) * step(.25, r1); vec3 cl = mix(vec3(.78, .72, .62), vec3(.5, .56, .62), r0) * (.75 + .25 * sin(f.x * 46.)); c = mix(c, cl * (L * .55 + vec3(.20, .22, .25) * (1. - uNight)), cv * .92); if (r1 > .82) { float bl = step(R.y * (.35 + r2 * .5), f.y); c = mix(c, vec3(.72, .70, .64) * (.7 + .3 * step(.3, fract(f.y * 14.))) * (L * .6 + .22 * (1. - uNight)), bl); } } return c; }
#endif
`;
const COLOR = `#include <map_fragment>
 int lay = int(vInfo.x + .5), flag = int(vInfo.z + .5); vec4 TL = uTL[lay]; vec2 tuv = vUvW / TL.xy; vec4 A = texture(uTC, vec3(tuv, vInfo.x)); vec4 B = texture(uTN, vec3(tuv, vInfo.x)); vec3 tint = vTint.rgb * vTint.rgb; vec3 glow = vec3(0.); float glass = 0., metalK = 0., aoV = vTint.a, puddle = 0.; float far = length(vViewPosition); vec3 roomC = vec3(0.);
#ifdef GROUND
 { int l2 = int(vInfo.y + .5); float mac = wn(vFogW.xz * .021) * .6 + wn(vFogW.xz * .083) * .4; vec4 A2 = texture(uTC, vec3(tuv * .27 + .31, vInfo.x)); A.rgb = mix(A.rgb, A2.rgb, mix(.38, .85, smoothstep(50., 380., far))) * (.86 + .28 * mac);
  if (flag != ${FLAG.ROAD}) { float w = 1. - vTint.a; aoV = 1.; if (w > .003) { vec4 K = texture(uTC, vec3(vUvW / uTL[l2].xy, vInfo.y)); vec4 KN = texture(uTN, vec3(vUvW / uTL[l2].xy, vInfo.y)); float k = smoothstep(.25, .75, w + (dot(K.rgb, vec3(.33)) - dot(A.rgb, vec3(.33))) * .6 + (wn(vFogW.xz * .9) - .5) * .5 * (1. - abs(w * 2. - 1.))); A.rgb = mix(A.rgb, K.rgb * (.86 + .28 * mac), k); B = mix(B, KN, k); } A.rgb *= tint;
   if (lay == ${LAY.sand}) { float wet = smoothstep(.75, .12, vFogW.y + (mac - .5) * .25); A.rgb *= mix(vec3(1.), vec3(.50, .47, .44), wet); B.z = mix(B.z, .46, wet * smoothstep(-.3, .1, vFogW.y)); B.xy = mix(B.xy, vec2(.5), wet * .7); } }
  else { aoV = 1.; float t = vUvW.x, s = vUvW.y, H = vTint.r * 255. / 8., L = (vTint.g * 255. * 256. + vTint.b * 255.) / 8., kind = floor(vTint.a * 255. + .5); vec3 wht = vec3(.74, .73, .69), yel = vec3(.80, .55, .11); float e = min(s, L - s), p = 0.; vec3 pc = wht; float at = abs(t);
   A.rgb *= 1. - .16 * (exp(-pow(abs(at - (kind == 1. ? 2.1 : 1.0)), 2.) * 5.) + exp(-pow(abs(at - (kind == 1. ? 3.6 : 2.7)), 2.) * 5.)) * step(.5, kind + 1.);
   if (kind < 2.5) { float open = step(6.2, e); if (kind == 1.) { p = max(p, ln(at - (H - 1.0) * .5 - .2, .06) * stripe(s, 6., .45) * open); float y = max(ln(at - .14, .055), 0.) * open; if (y > p) { p = y; pc = yel; } p = max(p, ln(at - H + .45, .06) * open); }
     else { float y = (kind == 2. ? ln(at - .13, .05) : ln(t, .06) * stripe(s, 6., .5)) * open; p = y; pc = yel; if (kind == 0.) { float pk = ln(at - H + 2.3, .045) * open; p = max(p, pk * .8); if (pk > y) pc = wht; float sl = step(H - 2.3, at) * lnk(fract(s / 6.2) * 6.2 - 3.1, .045, fwidth(s)) * open * step(12., e); if (sl > p) { p = sl * .8; pc = wht; } } else if (ln(at - H + .35, .05) > p) { p = ln(at - H + .35, .05); pc = wht; } }
     float cw = step(1.3, e) * step(e, 4.3) * stripe(t + 40., 1.15, .52); if (cw > 0.) { p = max(p, cw); pc = wht; } float sd = s < L * .5 ? -1. : 1.; float st = ln(e - 5.3, .17) * step(0., t * sd * DRV) * step(at, H - .3); if (st > 0.) { p = max(p, st); pc = wht; } }
   else if (kind == 4.) { float y = max(ln(t - .13, .05), ln(t + .13, .05) * stripe(s, 7., .5)); p = y; pc = yel; float q = ln(at - H + .4, .055), sd = s < L * .5 ? -1. : 1.; q = max(q, ln(e - 1.4, .17) * step(.2, t * sd * DRV) * step(at, H - .5)); if (q > p) { p = q; pc = wht; } }
   float worn = smoothstep(.12, .62, wn(vFogW.xz * 5.) * .5 + wn(vFogW.xz * 1.3) * .55); p *= mix(.35, .95, worn); A.rgb = mix(A.rgb, pc * (.82 + .3 * A.r * 3.), p); B.z = mix(B.z, .62, p); vec2 mh = floor(vFogW.xz / 17.); vec2 mp0 = (mh + .3 + .4 * vec2(wh(mh), wh(mh + 5.))) * 17.; float md = length(vFogW.xz - mp0); if (wh(mh + 2.) > .6 && kind < 3.) { float mk = 1. - smoothstep(.34, .36, md); A.rgb = mix(A.rgb, vec3(.09) * (1. + step(.5, fract(vFogW.x * 14.)) * step(.5, fract(vFogW.z * 14.))), mk); B.z = mix(B.z, .45, mk); } }
  float up = smoothstep(.7, .95, normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz).y); puddle = uRain * up * smoothstep(.52, .70, wn(vFogW.xz * .33) * .65 + wn(vFogW.xz * 1.7) * .35 + uRain * .08); float wet = uRain * (.35 + .65 * up); A.rgb *= mix(1., .55, wet); B.z = mix(mix(B.z, B.z * .55, wet), .05, puddle); B.xy = mix(B.xy, vec2(.5), puddle); }
#else
 if (lay < 16 || lay == ${LAY.container} || lay == ${LAY.misc}) A.rgb *= tint; else if (lay >= 32) { } else A.rgb = mix(A.rgb, A.rgb * tint, B.a);
 A.rgb *= 1. - uRain * .22; B.z *= 1. - uRain * .35;
 if (flag == ${FLAG.METAL}) metalK = .92; else if (flag == ${FLAG.NIGHT}) glow = A.rgb * uNight * 3.2; else if (flag == ${FLAG.GLOW}) glow = A.rgb * 2.6; else if (flag == ${FLAG.SHINY}) { B.z = .12; } 
 #ifdef INST
 else if (flag == 9) { float cy = mod(uTime + vInst.x * 12., 24.); float on = vInfo.y < .5 ? step(12., cy) : vInfo.y < 1.5 ? step(10., cy) * step(cy, 12.) : step(cy, 10.); glow = A.rgb * on * 7.; A.rgb *= .16; }
 #endif
 else if (flag == ${FLAG.BLINK}) glow = A.rgb * 6. * step(.5, fract(uTime * .55 + vInfo.y * .37));
 #ifdef TOWN
 if (lay >= 16 && lay < 31 && A.a > .02) { glass = A.a; vec3 nw = normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz), tw = normalize(vec3(nw.z, 0., -nw.x)); vec3 V = normalize(vFogW - cameraPosition); vec3 vt = vec3(dot(V, tw), V.y, -dot(V, nw)); float gk; vec2 R = TL.xy / TL.zw; bool shop = lay == ${LAY.f_shopA} || lay == ${LAY.f_shopB} || lay == ${LAY.f_lobby}; roomC = room(vUvW, R, vt, vInfo.y, shop, uNight, gk); vec3 flat_ = (gk * vec3(1., .78, .5) * mix(.10, .48, uNight) + .03); roomC = mix(roomC, flat_, smoothstep(140., 320., far)); vec3 gt = lay == ${LAY.f_curtain} ? vec3(.62, .82, .95) : lay == ${LAY.f_fins} ? vec3(.8, .72, .55) : vec3(.88, .95, .94); A.rgb = mix(A.rgb, vec3(.012), glass); glow = roomC * gt * glass * .8; }
 #endif
#endif
 diffuseColor.rgb = A.rgb;`;
const NORM = `{ vec3 mn = vec3(B.xy * 2. - 1., 0.); mn.xy *= mix(1., .25, smoothstep(60., 260., far)); mn.z = sqrt(max(1. - dot(mn.xy, mn.xy), .05)); vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vUvW), s1 = dFdy(vUvW); vec3 N0 = normalize(vNormal) * faceDirection, c1 = cross(q1, N0), c0 = cross(N0, q0); vec3 tt = c1 * s0.x + c0 * s1.x, bb = c1 * s0.y + c0 * s1.y; float d = max(dot(tt, tt), dot(bb, bb)); float sc = d == 0. ? 0. : inversesqrt(d); normal = normalize(tt * sc * mn.x + bb * sc * mn.y + N0 * mn.z);
 if (puddle > 0.) { vec2 rp = vFogW.xz * 3.; float rr = 0.; vec2 gd = vec2(0.); for (int i = 0; i < 2; i++) { vec2 id = floor(rp + float(i) * .5), f = fract(rp + float(i) * .5) - .5; float ph = fract(uTime * 1.4 + wh(id + float(i))); float l = length(f); gd += f / max(l, .01) * sin((l - ph * .5) * 60.) * smoothstep(.09, 0., abs(l - ph * .5)) * (1. - ph); } normal = normalize(normal + (viewMatrix * vec4(gd.x, 0., gd.y, 0.)).xyz * .22 * puddle * uRain); } }`;

/** kind: 'ground' | 'town' | 'kit' (props) | 'leaf' */
export function worldMaterial(kind, o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide, ...o.mat });
  return patch(m, {
    key: 'world' + kind + (o.inst ? 'i' : '') + (o.key || ''), uniforms: { ...T, ...o.uniforms }, vertPars: `attribute vec4 tint, info; flat varying vec4 vInfo;
#ifdef USE_INSTANCING
attribute vec4 inst; flat varying vec4 vInst;
#endif
 varying vec4 vTint; varying vec2 vUvW;\n` + (o.vertPars || ''), vertBegin: 'vInfo = info; vTint = tint; vUvW = uv;\n#ifdef USE_INSTANCING\n vInst = inst;\n#endif\n' + (o.vert || ''),
    fragPars: (o.inst ? '#define INST\n' : '') + (kind === 'ground' ? '#define GROUND\n#define DRV -1.\n' : kind === 'town' ? '#define TOWN\n' : '') + PARS + (o.fragPars || ''),
    replace: { '#include <map_fragment>': COLOR + (o.frag || ''), '#include <roughnessmap_fragment>': 'float roughnessFactor = B.z;', '#include <metalnessmap_fragment>': 'float metalnessFactor = metalK;', '#include <normal_fragment_maps>': NORM, '#include <emissivemap_fragment>': 'totalEmissiveRadiance += glow;', '#include <lights_physical_fragment>': '#include <lights_physical_fragment>\n if (glass > 0.) { material.specularColor = mix(material.specularColor, vec3(.13), glass); material.specularColorBlended = mix(material.specularColorBlended, vec3(.13), glass); material.roughness = mix(material.roughness, .05, glass); }', '#include <aomap_fragment>': 'reflectedLight.indirectDiffuse *= aoV; reflectedLight.indirectSpecular *= mix(aoV, 1., .3); reflectedLight.directDiffuse *= mix(aoV, 1., .5);\n#include <aomap_fragment>' },
  });
}
