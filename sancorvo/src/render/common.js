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
  uRain: { value: 0 },
  uNight: { value: 0 },
  uWaterY: { value: -.6 },
  uUnder: { value: 0 },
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
uniform vec3 uSunDir, uFogCol, uFogSun; uniform float uFogDen; uniform vec2 uFogH;
vec3 fogColorAt(vec3 v){ float s = max(dot(v, uSunDir), 0.); float g = pow(s, 6.) * .55 + pow(s, 40.) * .5; return mix(uFogCol, uFogSun, clamp(g, 0., 1.) * smoothstep(.45, -.05, v.y)); }
vec3 applyFog(vec3 c, vec3 w){ vec3 d = w - cameraPosition; float l = length(d); vec3 v = d / max(l, 1e-4);
 float hy = max(cameraPosition.y - uFogH.x, 0.); float f = uFogDen * exp(-hy * uFogH.y); float k = v.y * uFogH.y; f *= abs(k) > 1e-4 ? (1. - exp(-l * k)) / k : l;
 return mix(fogColorAt(v), c, exp(-max(f, 0.))); }`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 varying vec3 vFogW;
 ${FOG_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW);\n#endif';

const DENT_V = `
uniform vec4 uDent[DENTS]; uniform vec4 uDentD[DENTS]; varying float vDent;
void dents(inout vec3 p, inout vec3 n){ vDent = 0.;
 for (int i = 0; i < DENTS; i++) { vec4 c = uDent[i]; if (c.w <= 0.) continue; vec4 d = uDentD[i];
  vec3 q = p - c.xyz; float r = length(q) / c.w; if (r > 2.2) continue;
  float press = exp(-r * r * 2.6), ring = exp(-(r - 1.25) * (r - 1.25) * 9.);   // pushed in, bulging out around the contact
  p += d.xyz * d.w * (press - ring * .28);
  n = normalize(n + d.xyz * (d.w / c.w) * press * r * 1.6 * sign(dot(q, q)) - normalize(q + 1e-5) * (d.w / c.w) * (press - ring) * 1.1 * length(d.xyz));
  vDent = max(vDent, press * clamp(d.w / c.w * 2., 0., 1.)); } }`;

/** Dent slots for one body: contact point + radius, push direction + depth (metres). */
export const DENTS = 6;
export const makeDents = () => ({ uDent: { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, 0, 0, 0)) }, uDentD: { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, 0, 0, 0)) } });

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
    if (opts.skin) f = rep(f, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, .62, .58), clamp(uFlush + vDent * .55, 0., 1.) * SKINK);');
    if (opts.end) f = rep(f, '#include <opaque_fragment>', opts.end + '\n#include <opaque_fragment>');
    if (opts.key === 'crowd') f = '#define CROWD\n' + f;
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  return mat;
}
