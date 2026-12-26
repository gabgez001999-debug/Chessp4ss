// Frame pipeline: shadowed HDR scene (MSAA) -> water and particles with depth -> bloom, focus, motion blur, grade.
import * as THREE from '../../vendor/three.js';
import { clamp, damp } from '../core/m.js';
import { U } from './common.js';

const VS = 'out vec2 vUv; void main(){ vUv = vec2(position.x, position.y) * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms = {}, o = {}) { this.u = uniforms; this.m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: 'precision highp float; in vec2 vUv; layout(location=0) out vec4 O;\n' + frag, uniforms, depthTest: false, depthWrite: false, ...o }); this.q = new THREE.Mesh(tri, this.m); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); }
  draw(r, target = null) { r.setRenderTarget(target); r.render(this.s, cam0); }
}
export const AGX = `vec3 agx(vec3 v){ const mat3 A = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104); const mat3 B = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);
        v = A * max(v, vec3(1e-10)); v = clamp((log2(v) + 12.47393) / (4.026069 + 12.47393), 0., 1.); vec3 x2 = v * v, x4 = x2 * x2; v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232; float l = dot(v, vec3(.2126, .7152, .0722)); v = pow(max(v, 0.), vec3(1.28)) * 1.10; v = l + 1.22 * (v - l); return max(B * v, 0.); }`;
export const DEPTH_GLSL = `uniform sampler2D tDepth; uniform vec4 uZ; uniform mat4 uIP;
float viewZ(vec2 uv){ float d = texture(tDepth, uv).r; return uZ.x * uZ.y / (uZ.y - d * (uZ.y - uZ.x)); }
vec3 viewPos(vec2 uv, float z){ vec4 p = uIP * vec4(uv * 2. - 1., .5, 1.); vec3 v = p.xyz / p.w; return v * (z / -v.z); }`;

export class Pipeline {
  constructor(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.cam = camera; this.w = 0; this.h = 0; this.scale = 1; this.samples = 4; this.after = [];   // after: things drawn on top with scene colour + depth at hand
    const gl = renderer.getContext(); this.type = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.D = { tDepth: { value: null }, uZ: { value: new THREE.Vector4() }, uIP: { value: new THREE.Matrix4() } }; this.tScene = { value: null }; this.res = { value: new THREE.Vector2() };
    this.fx = { exposure: 1, bloom: .55, focus: 0, dofAmt: 0, aperture: 1, blur: 0, radial: 0, ca: .35, vig: .32, grain: .035, sat: 1.08, contrast: 1.10, tint: new THREE.Vector3(1, 1, 1), lift: new THREE.Vector3(0, 0, 0), fade: 0, flash: 0, wet: 0, under: 0, hurt: 0, bars: 0, shock: new THREE.Vector4(.5, .5, 0, 0), slow: 0 };
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.first = true; this.build(); this.auto = { t: 0, n: 0, acc: 0, scale: 1 };
  }
  build() {
    const { D, tScene, res } = this, T = () => ({ value: null });
    this.copy = new Pass('uniform sampler2D t; void main(){ O = vec4(texture(t, vUv).rgb, 1.); }', { t: T() });
    this.down = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 S(vec2 o){ vec3 c = min(texture(t, vUv + o * px).rgb, vec3(60.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 2.4, l); c /= 1. + max(l - 8., 0.) * .06; } return c; }
      void main(){ vec3 c = S(vec2(0.)) * 4. + (S(vec2(-1.)) + S(vec2(1.)) + S(vec2(1., -1.)) + S(vec2(-1., 1.))) * 2. + (S(vec2(-2., 0.)) + S(vec2(2., 0.)) + S(vec2(0., 2.)) + S(vec2(0., -2.))); O = vec4(c / 16., 1.); }`, { t: T(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = texture(t, vUv).rgb * 4.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) if (x != 0 || y != 0) c += texture(t, vUv + vec2(x, y) * px).rgb * (x * y == 0 ? 2. : 1.); O = vec4(c / 16. * k, 1.); }`, { t: T(), px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    // focus: half-res gather with a rotated golden-angle spiral, radius from the circle of confusion
    this.dof = new Pass(`uniform sampler2D t; uniform float focus, amt; uniform vec2 px; ${DEPTH_GLSL} float coc(float z){ return clamp(amt * abs(z - focus) / max(z, .05) * 11., 0., 15.) * (z < focus ? .8 : 1.); }
      void main(){ float z0 = viewZ(vUv), c0 = coc(z0); vec3 s = texture(t, vUv).rgb; float w = 1., m = 0.; float a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.28; for (int i = 1; i <= 26; i++) { float r = sqrt(float(i) / 26.); a += 2.39996; vec2 o = vec2(cos(a), sin(a)) * r; vec2 uv = vUv + o * px * 15.; float z = viewZ(uv), c = coc(z); float reach = z < z0 ? c : min(c, c0 * 1.2); float k = smoothstep(r * 15. - 2., r * 15. + 1., reach); vec3 q = min(texture(t, uv).rgb, vec3(24.)); k *= 1. + dot(q, vec3(.12)); s += q * k; w += k; m = max(m, k > .3 ? reach : 0.); } O = vec4(s / w, clamp(max(m, c0) / 2.5, 0., 1.)); }`, { t: tScene, focus: { value: 5 }, amt: { value: 0 }, px: { value: new THREE.Vector2() }, ...D });
    // the spiral leaves grain; a small box over it, weighted by blur, makes it smooth glass
    this.dofS = new Pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec4 s = vec4(0.); float w = 0., a = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec4 d = texture(t, vUv + vec2(x, y) * px); float k = .04 + d.a; s.rgb += d.rgb * k; w += k; a += d.a; } O = vec4(s.rgb / w, a / 9.); }`, { t: T(), px: { value: new THREE.Vector2() } });
    this.final = new Pass(`uniform sampler2D t, tBloom, tDof, tDirt; ${DEPTH_GLSL} uniform mat4 uRe; uniform vec2 px; uniform float time, exposure, bloom, dofOn, blur, radial, ca, vig, grain, sat, contrast, fade, flash, wet, under, hurt, bars, aspect, slow; uniform vec3 tint, lift; uniform vec4 shock; uniform vec4 sunS;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      ${AGX}
      vec3 S(vec2 uv){ vec3 c = texture(t, uv).rgb; if (dofOn > .5) { vec4 d = texture(tDof, uv); c = mix(c, d.rgb, d.a); } return c; }
      void main(){ vec2 uv = vUv, c = uv - .5; 
        if (under > 0.) uv += vec2(sin(uv.y * 14. + time * 1.7), cos(uv.x * 11. + time * 1.3)) * .0045 * under;
        if (shock.w > 0.) { vec2 d = (uv - shock.xy) * vec2(aspect, 1.); float r = length(d), e = r - shock.z; uv -= normalize(d + 1e-5) * exp(-e * e * 260.) * shock.w * .05 / vec2(aspect, 1.); }
        float drop = 0.; if (wet > .01) { vec2 g = uv * vec2(aspect, 1.) * 9.; for (int k = 0; k < 2; k++) { vec2 q = g * (1. + float(k) * .9) + float(k) * 7.3; q.y += time * (.12 + .25 * h(vec2(floor(q.x), 3.))) * (1.4 - wet); vec2 id = floor(q), f = fract(q) - .5; float n = h(id + float(k)); vec2 o = (vec2(h(id + 1.7), h(id + 9.1)) - .5) * .6; float r = .10 + .22 * n; float d = length((f - o) * vec2(1., .85)); float m = smoothstep(r, r * .6, d) * step(1. - wet * .75, h(id + 4.4)); uv += (f - o) * m * -.10; drop = max(drop, m); } }
        vec3 col; float bl = max(blur, 0.);
        if (bl > .001 || radial > .001) { float z = viewZ(uv); vec3 vp = viewPos(uv, z); vec4 pp = uRe * vec4(vp, 1.); vec2 pu = pp.xy / pp.w * .5 + .5; vec2 v = clamp((uv - pu) * bl, -.05, .05) + (uv - .5) * radial * smoothstep(.05, .5, length(uv - .5)) * smoothstep(1.5, 9., z); float j = h(gl_FragCoord.xy + time) - .5; vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 8; i++) { float a = (float(i) + j) / 8. - .5; vec3 q = min(S(uv - v * a), vec3(40.)); s += q; w += 1.; } col = s / w; }
        else col = S(uv);
        if (ca > 0.) { vec2 k = c * dot(c, c) * ca * .022; vec3 s0 = S(uv); float m = exp(-dot(abs(col - s0), vec3(3.))); col.r += (S(uv - k).r - s0.r) * .85 * m; col.b += (S(uv + k).b - s0.b) * .85 * m; }
        vec3 b = texture(tBloom, uv).rgb; col = col + b * bloom * .22;
        // lens ghosts and a halo from the sun
        if (sunS.z > .001) { vec2 s = sunS.xy, d = s - .5; vec3 g = vec3(0.); for (int i = 0; i < 5; i++) { float k = -.35 - float(i) * .38; vec2 q = (uv - .5 - d * k) * vec2(aspect, 1.); float r = .03 + .035 * h(vec2(float(i), 2.)); float m = smoothstep(r, r * .86, length(q)) * (.25 + .75 * smoothstep(r * .5, r, length(q))); g += m * mix(vec3(1., .55, .25), vec3(.3, .7, 1.), h(vec2(float(i), 5.))) * .05; } vec2 q = (uv - s) * vec2(aspect, 1.); float an = atan(q.y, q.x), l = length(q); g += vec3(1., .75, .5) * (exp(-l * 5.5) * .35 + exp(-abs(q.y) * 60.) * exp(-abs(q.x) * 2.2) * .28 + pow(max(sin(an * 7. + .4), 0.), 24.) * exp(-l * 6.) * .22); col += g * sunS.z * sunS.w; }
        col *= exposure * (1. + flash * 6.); col += flash * vec3(1.2, 1., .8) * .5;
        col = agx(col); float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l), col, sat); col = (col - .42) * contrast + .42; col = col * tint + lift * (1. - col);
        if (under > 0.) col = mix(col, col * vec3(.72, 1.02, 1.08), under);
        float v = 1. - dot(c, c) * vig * 2.2; col *= v; if (hurt > 0.) col = mix(col, col * vec3(1.15, .25, .2), hurt * smoothstep(.15, .75, length(c * vec2(1., 1.1)))); 
        if (slow > 0.) col = mix(col, vec3(l) * vec3(.92, .98, 1.08), slow * .35);
        col = pow(max(col, 0.), vec3(1.)); col += (h(gl_FragCoord.xy * .5 + fract(time) * 91.) - .5) * grain * (1.2 - l); col *= 1. - fade; if (bars > 0. && (vUv.y < bars || vUv.y > 1. - bars)) col = vec3(0.); O = vec4(col, 1.); }`,
      { t: tScene, tBloom: T(), tDof: T(), tDirt: T(), uRe: { value: new THREE.Matrix4() }, px: res, time: U.uTime, dofOn: { value: 0 }, aspect: { value: 1 }, sunS: { value: new THREE.Vector4() }, ...D, ...Object.fromEntries(['exposure', 'bloom', 'blur', 'radial', 'ca', 'vig', 'grain', 'sat', 'contrast', 'fade', 'flash', 'wet', 'under', 'hurt', 'bars', 'slow'].map(k => [k, { value: 0 }])), tint: { value: this.fx.tint }, lift: { value: this.fx.lift }, shock: { value: this.fx.shock } });
    this.probeP = new Pass('uniform sampler2D t; void main(){ O = vec4(texture(t, vUv).r, 0., 0., 1.); }', { t: T() });
  }
  /** Some browsers cannot resolve multisampled depth. Test it once with a real triangle instead of trusting the version string. */
  probe() {
    const { r } = this, a = new THREE.WebGLRenderTarget(8, 8, { samples: 4, type: this.type, depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedIntType) }), b = new THREE.WebGLRenderTarget(8, 8), s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial()); s.add(m); m.position.z = -.5;
    let ok = false; try { const c = r.autoClear; r.autoClear = true; r.setRenderTarget(a); r.render(s, cam0); this.probeP.u.t.value = a.depthTexture; this.probeP.draw(r, b); const p = new Uint8Array(4); r.readRenderTargetPixels(b, 4, 4, 1, 1, p); ok = Math.abs(p[0] - 128) < 8; r.autoClear = c; } catch { } r.setRenderTarget(null); a.dispose(); b.dispose(); this.samples = ok ? 4 : 0; return ok;
  }
  resize(w, h) {
    w = Math.max(64, Math.round(w)); h = Math.max(64, Math.round(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.A?.dispose(); this.B?.dispose(); this.dofT?.dispose(); this.dofU?.dispose(); this.mips?.forEach(m => m.dispose());
    const o = { type: this.type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }; const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter;
    this.A = new THREE.WebGLRenderTarget(w, h, { ...o, samples: this.samples, depthTexture: d }); this.B = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false }); this.dofT = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...o, depthBuffer: false }); this.dofU = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...o, depthBuffer: false }); this.mips = []; let x = w >> 1, y = h >> 1; for (let i = 0; i < 6 && Math.min(x, y) > 6; i++) { this.mips.push(new THREE.WebGLRenderTarget(x, y, { ...o, depthBuffer: false })); x >>= 1; y >>= 1; }
    this.res.value.set(w, h); this.D.tDepth.value = d; this.first = true;
  }
  /** keep the frame rate by trading pixels */
  adapt(dt, target = 1 / 58) { const a = this.auto; a.acc += dt; a.n++; if (a.acc < .7) return false; const ms = a.acc / a.n; a.acc = a.n = 0; const s = a.scale; if (ms > target * 1.22) a.scale = Math.max(.5, s * .9); else if (ms < target * 1.05 && s < 1) { a.up = (a.up || 0) + 1; if (a.up > 5) { a.scale = Math.min(1, s * 1.06); a.up = 0; } } else a.up = 0; return a.scale !== s; }
  render(dt, target = null) {
    const { r, scene, cam, A, B, D, fx, final } = this, u = final.u; D.uZ.value.set(cam.near, cam.far, 0, 0); D.uIP.value.copy(cam.projectionMatrixInverse);
    U.uMsaa.value = this.samples ? 1 : 0; r.info.reset(); r.setRenderTarget(A); r.autoClear = true; r.render(scene, cam);
    let cur = A; const on = this.after.filter(a => a.visible());
    if (on.length) { this.copy.u.t.value = A.texture; r.autoClear = false; this.copy.draw(r, B); this.tScene.value = A.texture; r.setRenderTarget(B); for (const a of on) a.render(r, cam, this); cur = B; }
    r.autoClear = false; this.tScene.value = cur.texture;
    // bloom pyramid
    let src = cur.texture, w = this.w, h = this.h; const M = this.mips; for (let i = 0; i < M.length; i++) { const p = this.down; p.u.t.value = src; p.u.px.value.set(1 / w, 1 / h); p.u.first.value = i ? 0 : 1; p.draw(r, M[i]); src = M[i].texture; w = M[i].width; h = M[i].height; }
    for (let i = M.length - 1; i > 0; i--) { const p = this.up; p.u.t.value = M[i].texture; p.u.px.value.set(1 / M[i].width, 1 / M[i].height); p.u.k.value = .95; p.draw(r, M[i - 1]); }
    if (this.end) return this.end(this, cur.texture, target, dt);   // a different eye: the dashcam
    u.tBloom.value = M[0].texture; u.dofOn.value = fx.dofAmt > .004 ? 1 : 0; if (u.dofOn.value) { const q = this.dof.u; q.focus.value = fx.focus; q.amt.value = fx.dofAmt; q.px.value.set(1.35 / this.w, 1.35 / this.h).multiplyScalar(this.h / 720); this.dof.draw(r, this.dofT); this.dofS.u.t.value = this.dofT.texture; this.dofS.u.px.value.set(1 / this.dofT.width, 1 / this.dofT.height); this.dofS.draw(r, this.dofU); u.tDof.value = this.dofU.texture; }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (this.first) { this.prevVP.copy(this.vp); this.first = false; } u.uRe.value.multiplyMatrices(this.prevVP, cam.matrixWorld); this.prevVP.copy(this.vp);
    for (const k of ['exposure', 'bloom', 'radial', 'ca', 'vig', 'grain', 'sat', 'contrast', 'fade', 'flash', 'wet', 'under', 'hurt', 'bars', 'slow']) u[k].value = fx[k]; u.blur.value = fx.blur * clamp(.0166 / Math.max(dt, .004), .3, 1.5); u.aspect.value = this.w / this.h; this.sunFlare?.(u.sunS.value);
    final.draw(r, target);
  }
  /** camera jumped: do not smear between shots */
  cut() { this.first = true; }
}
