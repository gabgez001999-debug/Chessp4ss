// Light under water: shafts that fall in from the surface, specks drifting through them, and the cones of headlights that still burn.
import * as THREE from '../../vendor/three.js';
import { U } from './common.js';
import { DEPTH_GLSL } from './pipeline.js';
import { clamp } from '../core/m.js';
const K = 56, S = 170, CELL = 4.2, a = new THREE.Vector3(), h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export class Deep {
  constructor(g) {
    this.g = g; this.s = new THREE.Scene(); this.u = { tDepth: { value: null }, uZ: { value: null }, uIP: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: U.uTime, uFogCol: U.uFogCol, uFogSun: U.uFogSun, uK: { value: 1 } };
    const quad = new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), O = { glslVersion: THREE.GLSL3, uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation };
    { const G = this.G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(quad, 3)); G.setIndex([0, 1, 2, 0, 2, 3]); for (const n of ['iO', 'iD', 'iC']) { const b = new THREE.InstancedBufferAttribute(new Float32Array(K * 4), 4); b.setUsage(THREE.DynamicDrawUsage); G.setAttribute(n, b); }
      const m = new THREE.Mesh(G, new THREE.ShaderMaterial({ ...O, vertexShader: `in vec4 iO, iD, iC; out vec2 vQ; out float vZ, vD; flat out vec4 vC; void main(){ vec3 P = iO.xyz + iD.xyz * position.y, v = P - cameraPosition, s = cross(iD.xyz, v); s /= max(length(s), 1e-4); P += s * position.x * mix(iO.w, iD.w, position.y); vQ = position.xy; vC = iC; vD = length(P - cameraPosition); vec4 e = viewMatrix * vec4(P, 1.); vZ = -e.z; gl_Position = projectionMatrix * e; }`,
        fragmentShader: `precision highp float; precision highp sampler2D; in vec2 vQ; in float vZ, vD; flat in vec4 vC; layout(location=0) out vec4 O; uniform vec2 uRes; uniform float uTime, uK; uniform vec3 uFogCol, uFogSun; ${DEPTH_GLSL}
          void main(){ float zs = viewZ(gl_FragCoord.xy / uRes); if (zs < vZ) discard; float x = vQ.x, t = vQ.y, s = clamp((zs - vZ) / 1.2, 0., 1.) * clamp((vZ - .35) * .55, 0., 1.), k; vec3 c = vC.rgb;
            if (vC.a < 100.) { float w = 1. - x * x; k = w * w * smoothstep(0., .05, t) * exp(-t * 2.4) * (.45 + .55 * sin(uTime * .7 + vC.a * 6.28 + x * 3.)) * (.7 + .3 * sin(uTime * 1.9 + vC.a * 17. + x * 9.)); c *= (uFogCol * .45 + uFogSun * .5) * vec3(.42, .92, .96) * uK; }
            else k = exp(-x * x * 3.6) * smoothstep(0., .015, t) * smoothstep(1., .6, t) * exp(-t * 2.) / (.35 + t * 4.);
            O = vec4(c * max(k, 0.) * s * exp(-vD * vec3(.13, .055, .05)), 0.); }` })); m.frustumCulled = false; this.s.add(m); }
    { const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(quad, 3)); G.setIndex([0, 1, 2, 0, 2, 3]); const r = new Float32Array(S * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); G.setAttribute('iR', new THREE.InstancedBufferAttribute(r, 4)); G.instanceCount = S;
      const m = new THREE.Mesh(G, new THREE.ShaderMaterial({ ...O, vertexShader: `in vec4 iR; out vec2 vQ; out float vZ, vA; uniform float uTime; void main(){ vec3 B = vec3(9., 7., 9.), P = iR.xyz * B + vec3(sin(uTime * .21 + iR.w * 40.), uTime * -.05 + sin(uTime * .3 + iR.x * 30.) * .1, cos(uTime * .17 + iR.y * 33.)) * vec3(.35, 1., .35); P = cameraPosition + mod(P - cameraPosition + B * .5, B) - B * .5; vec4 e = viewMatrix * vec4(P, 1.); vQ = vec2(position.x, position.y * 2. - 1.); e.xy += vQ * (.0025 + iR.w * iR.w * .0055); vZ = -e.z; vA = smoothstep(4.4, 2., vZ) * smoothstep(.25, .8, vZ) * step(P.y, -.05); gl_Position = projectionMatrix * e; }`,
        fragmentShader: `precision highp float; precision highp sampler2D; in vec2 vQ; in float vZ, vA; layout(location=0) out vec4 O; uniform vec2 uRes; uniform vec3 uFogCol, uFogSun; uniform float uK; ${DEPTH_GLSL} void main(){ if (viewZ(gl_FragCoord.xy / uRes) < vZ) discard; float r = length(vQ); O = vec4((uFogCol + uFogSun) * vec3(.5, .9, .95) * smoothstep(1., .2, r) * vA * .16 * uK, 0.); }` })); m.frustumCulled = false; this.s.add(m); }
  }
  visible() { return this.g.under; }
  render(r, cam, p) {
    const u = this.u, g = this.g, A = this.G.attributes, O = A.iO.array, D = A.iD.array, C = A.iC.array, c = cam.position, d = U.uSunDir.value; u.tDepth.value = p.D.tDepth.value; u.uZ.value = p.D.uZ.value; u.uIP.value = p.D.uIP.value; u.uRes.value.set(p.w, p.h); u.uK.value = 1 - .8 * (g.night || 0); let n = 0;
    // refracted sun: never flatter than the critical angle allows
    const f = Math.hypot(d.x, d.z) || 1, sn = Math.min(1, f) / 1.33 * .72, cs = Math.sqrt(1 - sn * sn), L = 12; a.set(-d.x / f * sn, -cs, -d.z / f * sn); const i0 = Math.round(c.x / CELL), j0 = Math.round(c.z / CELL);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = i0 + i, z = j0 + j, r0 = h2(x, z); if (r0 < .34 || n >= K - 6) continue; const r1 = h2(z + 7, x - 3), px = (x + r1 - .5) * CELL, pz = (z + h2(x - 9, z + 5) - .5) * CELL, e = clamp(1.25 - Math.hypot(px - c.x, pz - c.z) / (CELL * 3)), k = n * 4; O[k] = px - a.x * 1; O[k + 1] = 0; O[k + 2] = pz - a.z * 1; O[k + 3] = .10 + r1 * .35; D[k] = a.x * L; D[k + 1] = a.y * L; D[k + 2] = a.z * L; D[k + 3] = .35 + r1 * .9; C[k] = C[k + 1] = C[k + 2] = e * (.30 + r0 * .55); C[k + 3] = r1; n++; }
    for (const q of g.cars) { if (!q.lampOn || q.sub < .5 || n > K - 2) continue; const w = q.h.dim, l = 10; if (Math.hypot(q.p.x - c.x, q.p.z - c.z) > 38) continue; for (const s of [1, -1]) { const o = q.toWorld(s * w[0] * .35, .64, w[2] / 2 - .16, {}), k = n * 4; O[k] = o.x; O[k + 1] = o.y; O[k + 2] = o.z; O[k + 3] = .10; D[k] = q.fwd.x * l; D[k + 1] = (q.fwd.y - .03) * l; D[k + 2] = q.fwd.z * l; D[k + 3] = 1.7; C[k] = 1.5 * q.lampOn; C[k + 1] = 1.42 * q.lampOn; C[k + 2] = 1.2 * q.lampOn; C[k + 3] = 200; n++; } }
    this.G.instanceCount = n; for (const k of ['iO', 'iD', 'iC']) A[k].needsUpdate = true; r.render(this.s, cam);
  }
}
