// Shared uniforms and the shader patch every lit material goes through:
// aerial fog, rain/water wetness, body dents and skin scattering.
import * as THREE from '../../vendor/three.js';

export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(.4, .5, .3).normalize() },
  uSunCol: { value: new THREE.Color(1, .9, .75) },
  uFogCol: { value: new THREE.Color(.62, .7, .8) },
  uFogSun: { value: new THREE.Color(1, .75, .5) },
  uFogDen: { value: .0012 },
  uFogH: { value: new THREE.Vector2(0, .012) },   // base height, falloff
  uRain: { value: 0 }, uMsaa: { value: 1 },
  uNight: { value: 0 },
  uWaterY: { value: -.6 },
  uUnder: { value: 0 },
  uMap: { value: null }, uMapK: { value: new THREE.Vector4(0, 0, 1, 1) },   // town map from above: rgb = lamp light, a = open sky; centre, 1/size, lamp power
  uCaus: { value: 1 },
  uPt: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uPtC: { value: Array.from({ length: 3 }, () => new THREE.Color(0, 0, 0)) },   // short-lived lights: explosions, muzzle flashes, fire
  uBeam: { value: new THREE.Vector4(0, 0, 0, 0) }, uBeamD: { value: new THREE.Vector3(0, 0, 1) },   // headlights of the car you sit in
};

THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
 { vec4 fw = vec4(transformed, 1.);
 #ifdef USE_BATCHING
  fw = batchingMatrix * fw;
 #endif
 #ifdef USE_INSTANCING
  fw = instanceMatrix * fw;
 #endif
  vFogW = (modelMatrix * fw).xyz; }
#endif`;
export const FOG_GLSL = `
uniform vec3 uSunDir, uFogCol, uFogSun; uniform float uFogDen, uUnder; uniform vec2 uFogH;
vec3 fogColorAt(vec3 v){ float s = max(dot(v, uSunDir), 0.); float g = pow(s, 6.) * .55 + pow(s, 40.) * .5; return mix(uFogCol, uFogSun, clamp(g, 0., 1.) * smoothstep(.45, -.05, v.y)); }
vec3 deepCol(vec3 v){ float up = v.y * .5 + .5; return (uFogCol * .55 + uFogSun * .25) * mix(vec3(.008, .07, .11), vec3(.10, .52, .56), up * up) * (1. + .8 * pow(max(dot(v, uSunDir), 0.), 6.)); }
vec3 applyFog(vec3 c, vec3 w){ vec3 d = w - cameraPosition; float l = length(d); vec3 v = d / max(l, 1e-4);
 if (uUnder > .5) return mix(deepCol(v), c, exp(-l * vec3(.16, .075, .066)));
 float hy = max(cameraPosition.y - uFogH.x, 0.); float f = uFogDen * exp(-hy * uFogH.y); float k = v.y * uFogH.y; f *= abs(k) > 1e-4 ? (1. - exp(-l * k)) / k : l;
 return mix(fogColorAt(v), c, exp(-max(f, 0.))); }`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 varying vec3 vFogW; uniform sampler2D uMap; uniform vec4 uMapK; uniform float uNight, uTime, uWaterY, uCaus; uniform vec4 uPt[3], uBeam; uniform vec3 uPtC[3], uBeamD;
 ${FOG_GLSL}
 float causticAt(vec2 p, float t){ vec2 q = p * .55; float c = 0.; for (int i = 0; i < 3; i++) { float a = float(i) * 2.1 + .3; vec2 d = vec2(cos(a), sin(a)); q += d * sin(dot(q, vec2(d.y, -d.x)) * 1.7 + t * (1.1 + float(i) * .23)) * .55; c += abs(sin(q.x * 1.3 + q.y * .7 + t * .6)); } return pow(max(1.35 - c * .62, 0.), 3.); }
#endif`;
// town light: street lamps light everything below them at night, tall buildings close off the sky
THREE.ShaderChunk.aomap_fragment = `#if defined( USE_FOG ) && defined( STANDARD )
 { vec4 mp = texture2D(uMap, (vFogW.xz - uMapK.xy) * uMapK.z + .5); float hy = max(vFogW.y - 3.4 - 7. * smoothstep(60., -420., vFogW.z), 0.); vec3 nw = inverseTransformDirection(normal, viewMatrix); float open = mix(1., mp.a, exp(-hy * .055)) * mix(1., .55 + .45 * smoothstep(-.6, .5, nw.y), .8);
  reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= mix(open, 1., .25);
  vec3 lamp = mp.rgb * mp.rgb * uNight * uMapK.w * exp(-hy * .17); reflectedLight.indirectDiffuse += lamp * (.62 + .38 * nw.y) * BRDF_Lambert(material.diffuseContribution); vec3 rv = reflect(vFogW - cameraPosition, nw); float up = max(normalize(rv).y, 0.), sm = 1. - material.roughness; reflectedLight.indirectSpecular += lamp * material.specularColorBlended * (.10 + 1.6 * sm * sm * pow(up, 2. + 26. * sm * sm));
  for (int i = 0; i < 3; i++) { vec3 d = uPt[i].xyz - vFogW; float r2 = dot(d, d), R2 = uPt[i].w * uPt[i].w; if (r2 < R2) { float a = 1. - r2 / R2; vec3 l = d / sqrt(r2 + 1e-4); vec3 c = uPtC[i] * a * a / (1. + r2 * .12); reflectedLight.directDiffuse += c * (.18 + .82 * max(dot(nw, l), 0.)) * BRDF_Lambert(material.diffuseContribution); reflectedLight.directSpecular += c * material.specularColorBlended * pow(max(dot(normalize(rv), l), 0.), 2. + 60. * sm * sm) * sm; } }
  if (uBeam.w > 0.) { vec3 d = vFogW - uBeam.xyz; float l = length(d); if (l < 75.) { vec3 v = d / l; vec3 sd = vec3(uBeamD.z, 0., -uBeamD.x); float f = dot(v, uBeamD), h = dot(v, sd), e = v.y - uBeamD.y; float k = smoothstep(.80, .97, f) * exp(-h * h * 9.) * (smoothstep(.055, -.03, e) * .9 + .10) * smoothstep(.6, 2.5, l); vec3 c = vec3(1., .93, .80) * uBeam.w * k * 26. / (6. + l * l * .16) * smoothstep(75., 45., l); reflectedLight.directDiffuse += c * max(dot(nw, -v), .12) * BRDF_Lambert(material.diffuseContribution); reflectedLight.directSpecular += c * material.specularColorBlended * pow(max(dot(normalize(rv), -v), 0.), 2. + 40. * sm * sm) * sm; } }
  if (vFogW.y < uWaterY) { float dp = uWaterY - vFogW.y; reflectedLight.directDiffuse *= 1. + causticAt(vFogW.xz + vFogW.y * .3, uTime) * uCaus * exp(-dp * .12) * smoothstep(0., .8, dp) * 2.2 * max(nw.y, .15); reflectedLight.directDiffuse *= exp(-dp * vec3(.16, .05, .035)); reflectedLight.indirectDiffuse *= exp(-dp * vec3(.12, .035, .025)); } }
#endif`;
// (kept as a chunk so every lit material picks it up)
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW);\n#endif';

const DENT_V = `
uniform vec4 uDent[DENTS]; uniform vec4 uDentD[DENTS]; uniform vec4 uFlat, uFlatC; varying float vDent;
void dents(inout vec3 p, inout vec3 n){ vDent = 0.;
 for (int i = 0; i < DENTS; i++) { vec4 c = uDent[i]; if (c.w <= 0.) continue; vec4 d = uDentD[i];
  vec3 q = p - c.xyz; float r = length(q) / c.w; if (r > 2.2) continue;
  float press = exp(-r * r * 2.6), ring = exp(-(r - 1.25) * (r - 1.25) * 9.);   // pushed in, bulging out around the contact
  p += d.xyz * d.w * (press - ring * .28);
  n = normalize(n + d.xyz * (d.w / c.w) * press * r * 1.6 * sign(dot(q, q)) - normalize(q + 1e-5) * (d.w / c.w) * (press - ring) * 1.1 * length(d.xyz));
  vDent = max(vDent, press * clamp(d.w / c.w * 2., 0., 1.)); }
 if (uFlatC.w > 0.) { vec3 q = p - uFlatC.xyz; float e = dot(p, uFlat.xyz) - uFlat.w;   // pressed against a pane: nothing gets past it, flesh spreads sideways and loses its colour
  if (dot(q, q) < uFlatC.w * uFlatC.w && e > -.008) { float m = max(e, 0.), k = smoothstep(-.0035, .0008, e); vec3 t = q - uFlat.xyz * dot(q, uFlat.xyz); p += normalize(t + 1e-5) * m * .3 - uFlat.xyz * m; n = normalize(mix(n, uFlat.xyz, k * .9)); vDent = -k; } } }`;

/** Dent slots for one body: contact point + radius, push direction + depth (metres). */
export const DENTS = 6;
export const makeDents = () => ({ uDent: { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, 0, 0, 0)) }, uDentD: { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, 0, 0, 0)) }, uFlat: { value: new THREE.Vector4(0, 0, 1, 0) }, uFlatC: { value: new THREE.Vector4(0, 0, 0, 0) } });

const SKIN_F = `
uniform float uFlush;
#ifdef CROWD
#define SKINK vRegion.a
#else
#define SKINK 1.
#endif
void RE_Direct_Skin(const in IncidentLight L, const in vec3 gP, const in vec3 N, const in vec3 Vw, const in vec3 cN, const in PhysicalMaterial m, inout ReflectedLight R) {
 float nl = dot(N, L.direction);
 // light bleeds further in red than in blue: a cheap stand-in for subsurface scattering
 vec3 w = vec3(.38, .14, .07) * SKINK; vec3 k = clamp((nl + w) / ((1. + w) * (1. + w)), 0., 1.);
 R.directDiffuse += k * L.color * BRDF_Lambert(m.diffuseColor);
 float thru = pow(clamp(dot(Vw, -normalize(L.direction + N * .35)), 0., 1.), 4.) * vThin;
 R.directDiffuse += thru * L.color * vec3(.55, .10, .04) * RECIPROCAL_PI;
 float s = saturate(nl); vec3 irr = s * L.color;
 PhysicalMaterial a = m; a.roughness = min(m.roughness * 1.45, 1.);
 R.directSpecular += irr * (BRDF_GGX(L.direction, Vw, N, m) * .45 + BRDF_GGX(L.direction, Vw, N, a) * .75);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
`;

// Kajiya-Kay strands: two highlights that run along the comb direction
const HAIR_F = `
varying vec3 vFlow; varying float vShell; uniform float uHairSpec;
void RE_Direct_Hair(const in IncidentLight L, const in vec3 gP, const in vec3 N, const in vec3 Vw, const in vec3 cN, const in PhysicalMaterial m, inout ReflectedLight R) {
 vec3 T = normalize(vFlow + N * (hairN - .5) * .55); vec3 H = normalize(L.direction + Vw);
 float th = dot(T, H), s = sqrt(max(1. - th * th, 0.)), nl = dot(N, L.direction), vis = smoothstep(-.35, .55, nl);
 float t2 = dot(normalize(T + N * .22), H), s2 = sqrt(max(1. - t2 * t2, 0.));
 R.directDiffuse += (.35 * vis + .65 * max(nl, 0.)) * sqrt(max(1. - pow2(dot(T, L.direction)), 0.)) * L.color * BRDF_Lambert(m.diffuseColor) * 1.25;
 R.directSpecular += vis * L.color * uHairSpec * (pow(s, 110.) * .022 + pow(s2, 22.) * .22 * m.diffuseColor) * (.35 + .9 * hairN);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;

/**
 * Hook shared behaviour into a built-in material.
 * opts: dents {uDent,uDentD}, skin bool, wet {value}, vert/vertPars/frag/fragPars extra GLSL, uniforms
 */
export function patch(mat, opts = {}) {
  mat.fog = true;
  const key = [opts.dents ? 'd' : '', opts.skin ? 's' : '', opts.wet ? 'w' : '', opts.key || ''].join('|');
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, opts.uniforms, opts.dents, opts.wet && { uWet: opts.wet }, opts.skin && { uFlush: opts.flush || { value: 0 } });
    let v = sh.vertexShader, f = sh.fragmentShader;
    const rep = (s, a, b) => { if (!s.includes(a)) console.warn('patch: missing', a, mat.type); return s.replace(a, b); };
    for (const k in opts.replace || {}) { if (f.includes(k)) f = f.replace(k, opts.replace[k]); else v = rep(v, k, opts.replace[k]); }
    if (opts.vertPars) v = opts.vertPars + '\n' + v;
    if (opts.dents) {
      v = `#define DENTS ${DENTS}\n` + DENT_V + '\n' + v;
      // position is final after skinning; the normal was already written, so correct the varying as well
      v = rep(v, '#include <displacementmap_vertex>', `#include <displacementmap_vertex>
        { vec3 dn = normalize(transformedNormal); vec3 wn = (transpose(viewMatrix) * vec4(dn, 0.)).xyz; vec3 wp = (modelMatrix * vec4(transformed, 1.)).xyz; vec3 p0 = wp;
          dents(wp, wn); if (wp != p0) { transformed = (wp - modelMatrix[3].xyz) * mat3(modelMatrix); vNormal = normalize((viewMatrix * vec4(wn, 0.)).xyz); } }`);
    }
    if (opts.skin) v = rep('attribute float thin; varying float vThin;\n' + v, '#include <begin_vertex>', opts.key === 'crowd' ? '#include <begin_vertex>\n vThin = 0.;' : '#include <begin_vertex>\n vThin = thin;');
    if (opts.vert) v = rep(v, '#include <project_vertex>', opts.vert + '\n#include <project_vertex>');
    if (opts.vertBegin) v = rep(v, '#include <begin_vertex>', '#include <begin_vertex>\n' + opts.vertBegin);
    if (opts.skin) { f = 'varying float vThin;\n' + f; f = rep(f, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN_F); }
    if (opts.hair) f = 'float hairN = .5;\n' + rep(f, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_F);
    if (opts.dents) f = 'varying float vDent;\n' + f;
    if (opts.fragPars) f = opts.fragPars + '\n' + f;
    if (opts.frag) f = rep(f, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + opts.frag);
    if (opts.wet) {
      f = 'uniform float uWet;\n' + f;
      f = rep(f, '#include <lights_physical_fragment>', `float wetK = uWet; diffuseColor.rgb *= mix(vec3(1.), ${opts.skin ? 'vec3(.92)' : 'diffuseColor.rgb * .35 + .32'}, wetK); roughnessFactor = mix(roughnessFactor, ${opts.skin ? '.18' : 'roughnessFactor * .42'}, wetK);\n#include <lights_physical_fragment>`);
    }
    if (opts.skin) f = rep(f, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, .62, .58), clamp(uFlush + max(vDent, 0.) * .55, 0., 1.) * SKINK); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.34))) * vec3(1.85, 1.5, 1.28), clamp(-vDent, 0., 1.) * .6 * SKINK);');
    // a face that turned inside out in a sharp bend (elbow, armpit) is the bottom of a deep fold: no light gets there
    if (opts.dents && !opts.hair) f = rep(f, '#include <opaque_fragment>', '{ vec3 ng = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); outgoingLight *= mix(1., mix(.55, 1., smoothstep(-.25, .30, dot(ng, normalize(vNormal)))), step(vViewPosition.z, 9.)); }\n#include <opaque_fragment>');
    if (opts.end) f = rep(f, '#include <opaque_fragment>', opts.end + '\n#include <opaque_fragment>');
    if (opts.key === 'crowd') f = '#define CROWD\n' + f;
    if (opts.debug) console.log(f);
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  return mat;
}
