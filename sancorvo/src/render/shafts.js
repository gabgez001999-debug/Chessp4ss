// Light made visible by dust, smoke or rain: thin additive slices through a prism (a doorway) or a cone (a headlamp).
import * as THREE from '../../vendor/three.js';
import { U } from './common.js';
const geo = new Map(); function slices(n) { let g = geo.get(n); if (g) return g; g = new THREE.BufferGeometry(); const P = new Float32Array(n * 12), I = []; for (let i = 0; i < n; i++) { const z = (i + .5) / n; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], j) => P.set([x, y, z], (i * 4 + j) * 3)); const a = i * 4; I.push(a, a + 1, a + 2, a, a + 2, a + 3); } g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); geo.set(n, g); return g; }
export class Shaft {
  /** o: {n slices, col, a strength, grow, round, noise, fall}; place it with set(p, u, v, d): centre of the opening, half width, half height, direction * length */
  constructor(g, o = {}) {
    this.g = g; const n = o.n || 14; this.u = { P: { value: new THREE.Vector3() }, A: { value: new THREE.Vector3(1, 0, 0) }, B: { value: new THREE.Vector3(0, 1, 0) }, D: { value: new THREE.Vector3(0, 0, 1) }, col: { value: new THREE.Color(o.col ?? 0xffe6c0) }, k: { value: new THREE.Vector4((o.a ?? .5) / n, o.grow ?? 0, o.round ? 1 : 0, o.fall ?? 1.4) }, nz: { value: new THREE.Vector2(o.noise ?? .7, o.scale ?? .35) }, uTime: U.uTime };
    this.m = new THREE.Mesh(slices(n), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: this.u,
      vertexShader: 'uniform vec3 P, A, B, D; uniform vec4 k; out vec3 q; out vec3 w; out float vd; void main(){ q = position; w = P + (A * position.x + B * position.y) * (1. + k.y * position.z) + D * position.z; vec4 v = viewMatrix * vec4(w, 1.); vd = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: `precision highp float; in vec3 q; in vec3 w; in float vd; uniform vec3 col; uniform vec4 k; uniform vec2 nz; uniform float uTime; layout(location=0) out vec4 O;
        float h(vec3 p){ p = fract(p * vec3(.1031, .11369, .13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
        float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
        void main(){ float e = k.z > .5 ? exp(-dot(q.xy, q.xy) * 3.2) * smoothstep(1., .7, length(q.xy)) : smoothstep(1., .86, abs(q.x)) * smoothstep(1., .86, abs(q.y)); vec3 p = w * nz.y + vec3(uTime * .05, -uTime * .02, uTime * .035); float n = mix(1., n3(p) * .65 + n3(p * 2.7 + 4.) * .35, nz.x) ; O = vec4(col * k.x * e * pow(1. - q.z, k.w) * n * n * 2.2 * smoothstep(.15, 1.1, vd), 0.); }` })); this.m.frustumCulled = false; this.m.renderOrder = 8; g.scene.add(this.m);
  }
  set(p, u, v, d) { this.u.P.value.set(...p); this.u.A.value.set(...u); this.u.B.value.set(...v); this.u.D.value.set(...d); return this; }
  get on() { return this.m.visible; } set on(v) { this.m.visible = v; }
  dispose() { this.m.removeFromParent(); this.m.material.dispose(); }
}
