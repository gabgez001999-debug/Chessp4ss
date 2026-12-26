// What the sensor and the cheap wide lens of a dashcam make of the scene: rows read one after another, barrel shape, slow exposure, glare, wipers, noise.
import * as THREE from '../../vendor/three.js';
import { Pass, AGX } from '../render/pipeline.js';
import { U } from '../render/common.js';
import { clamp } from '../core/m.js';
/** half the angle across the picture's diagonal */
export const HALF = 60 * Math.PI / 180;
/** the flat picture that covers the lens for aspect a: tangents of its half width and height */
export const cover = a => { const R = Math.hypot(a, 1), t = Math.tan(HALF) * 1.04 / R; return [t * a, t]; };
const T = () => ({ value: null }), F = v => ({ value: v });
export class Lens {
  constructor(r) {
    this.r = r; this.rows = Array.from({ length: 13 }, () => new THREE.Vector3()); const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }; this.e = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, o)); this.fresh = true;
    // brightness of the picture, middle and road first; the camera follows it slowly, faster when it gets too bright
    this.meter = new Pass(`uniform sampler2D t, tO; uniform float dt, first, base; void main(){ float s = 0., w = 0.; for (int y = 0; y < 6; y++) for (int x = 0; x < 9; x++) { vec2 p = (vec2(x, y) + .5) / vec2(9., 6.); vec3 c = min(texture(t, p).rgb, vec3(30.)); float k = 1. - .75 * smoothstep(.45, .95, p.y); s += log2(max(dot(c, vec3(.2126, .7152, .0722)) * base, 1e-4)) * k; w += k; } float ev = clamp(-2.35 - s / w, -2.6, 3.4) * .62, o = texture(tO, vec2(.5)).r; O = vec4(first > .5 ? ev : mix(o, ev, 1. - exp(-dt * (ev < o ? 2.6 : 1.1))), 0., 0., 1.); }`, { t: T(), tO: T(), dt: F(0), first: F(1), base: F(1) });
    this.p = new Pass(`uniform sampler2D t, tB, tW, tE; uniform vec3 rs[13]; uniform vec2 tanH, px; uniform float aspect, thM, base, time, night, sun, rain, wipe, wiping, glitch, clean; uniform vec4 crack;
      ${AGX}
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec2 gaze(vec2 q, vec3 o){ float l = length(q) + 1e-6, a = l / length(vec2(aspect, 1.)) * thM; vec2 d = q / l; vec3 v = vec3(d * sin(a), -cos(a)); v += cross(o, v); return v.xy / (max(-v.z, .05) * tanH) * .5 + .5; }
      vec3 S(vec2 u){ return min(texture(t, clamp(u, vec2(.0015), vec2(.9985))).rgb, vec3(60.)); }
      float box(vec2 p, vec2 b, float s){ vec2 d = abs(p) - b; return smoothstep(s, -s, max(d.x, d.y)); }
      void main(){ vec2 uv = vUv; if (glitch > 0.) { float r = floor(uv.y * 34.); uv.x = fract(uv.x + (h(vec2(r, floor(time * 24.))) - .5) * glitch * step(.55, h(vec2(r, floor(time * 9.)))) * .6); }
        vec2 q = (uv * 2. - 1.) * vec2(aspect, 1.); float row = (1. - uv.y) * 12.; int i = int(min(row, 11.)); vec3 o = mix(rs[i], rs[i + 1], row - float(i));
        // rain on the glass: soft lenses, wiped away in two arcs
        float drop = 0., arm = 0.; vec2 bend = vec2(0.); if (clean < .5 && rain > .02) { float since = 1.; for (int k = 0; k < 2; k++) { vec2 P = vec2(k == 0 ? -.72 : .50, -1.62) * vec2(max(aspect, 1.) / 1.78, 1.), e = q - P; float L = length(e), an = atan(e.y, e.x), A0 = .16, A1 = 1.86, u = (an - A0) / (A1 - A0); if (L < 2.35 && L > .45 && u > 0. && u < 1.) { float w0 = acos(1. - 2. * u) / 6.28318; since = min(since, min(fract(wipe - w0), fract(wipe + w0))); } float now = A0 + (A1 - A0) * (.5 - .5 * cos(wipe * 6.28318)), d = abs(sin(an - now)) * L; if (cos(an - now) > 0. && L < 2.38) arm = max(arm, smoothstep(.062, .018, d) * smoothstep(2.40, 2.30, L)); }
          float wet = rain * smoothstep(.02, .75, since + (1. - wiping)); for (int k = 0; k < 3; k++) { vec2 g = q * (3.2 + float(k) * 2.1) + float(k) * 7.3; g.y += time * .05 * h(vec2(floor(g.x), 3. + float(k))); vec2 id = floor(g), f = fract(g) - .5; float n = h(id + float(k) * 3.1), T = step(1. - wet * .85, h(id + 4.4 + floor(wipe + h(id)) * wiping)); vec2 c = (vec2(h(id + 1.7), h(id + 9.1)) - .5) * .5; float r = .14 + .22 * n, d = length((f - c) * vec2(1., .82 + .3 * n)), m = smoothstep(r, r * .35, d) * T; bend += (f - c) / r * m * -.055; drop = max(drop, m); } }
        // a cracked windscreen, far too close to be sharp
        float cr = 0.; if (crack.w > 0.) { vec2 e = q - crack.xy; float r = length(e), a = atan(e.y, e.x), k = a * 2.4 + sin(r * 5. + a * 3.) * .16 + crack.z; float ray = smoothstep(.040, .0, abs(fract(k) - .5) * r * .42), ring = smoothstep(.10, .0, abs(fract(log(r + .03) * 2.2 + floor(k) * .37) - .5)) * step(h(vec2(floor(k), floor(log(r + .03) * 2.2))), .6); cr = max(ray, ring * .7) * smoothstep(crack.w * 2.4, crack.w * .5, r); cr = max(cr, smoothstep(.16, .02, r)); bend += vec2(cos(a * 5.), sin(a * 4.)) * cr * .012; }
        vec2 u = gaze(q, o) + bend, c = q / vec2(aspect, 1.); float r2 = dot(c, c); vec3 col = S(u); { vec2 k = (u - .5) * r2 * .0042; col.r = S(u - k).r; col.b = S(u + k).b; }
        vec2 s = px * 1.35; vec3 av = (S(u + vec2(s.x, 0.)) + S(u - vec2(s.x, 0.)) + S(u + vec2(0., s.y)) + S(u - vec2(0., s.y))) * .25; col = max(col + (col - av) * .75, col * .5); col = mix(col, av * 1.06, drop * .6);
        // glare: the glass is never clean
        vec3 veil = textureLod(tW, clamp(u, .02, .98), 0.).rgb, st = vec3(0.); { vec2 d = normalize(q - vec2(-.1, -1.9)) / vec2(aspect, 1.); for (int k = 1; k <= 5; k++) { float a = float(k) * .030; st += (texture(tW, u + d * a).rgb + texture(tW, u - d * a).rgb) * (1. - float(k) * .17); } } col += texture(tB, u).rgb * .30 + veil * (.10 + .16 * night) + st * (.018 + .05 * night) * (1. + rain);
        // the top of the dashboard mirrors itself in the slanted glass
        if (clean < .5) { vec2 m = q + vec2(-o.y, o.x) * 2.6; float g = smoothstep(-1.05, -.2, m.y) * smoothstep(1.0, .0, m.y) * (.6 + .4 * sin(m.x * 2.1 + .7)); for (int k = 0; k < 2; k++) { vec2 e = m - vec2(k == 0 ? -.78 : .62, .02); float b = box(e, vec2(.34, .060), .02); g += b * (-.75 + .9 * smoothstep(.25, .75, abs(fract(e.x * 17.) - .5) * 2.)); } vec2 e = m - vec2(-1.18, -.42); e = mat2(.99, .14, -.14, .99) * e; g += box(e, vec2(.19, .12), .012) * 1.5; col += max(g, 0.) * (vec3(.92, .97, 1.) * sun * .055 + texture(tW, vec2(.5, .4)).rgb * .03); }
        col *= 1. - arm * .90 * (1. - clean); col = mix(col, vec3(dot(col, vec3(.33))) * .55 + .10 * sun, cr * .62);
        float ev = texture(tE, vec2(.5)).r; col *= base * exp2(ev); col = agx(col * 1.12); float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l), col, .90); col = (col - .40) * 1.16 + .41; col = col * vec3(.985, 1.01, 1.0) + vec3(.004, .010, .012) * (1. - l);
        float gain = max(ev, 0.) + night * 1.2, n1 = h(floor(gl_FragCoord.xy * .7) + fract(time) * 91.) - .5, n2 = h(floor(gl_FragCoord.xy * .35) + fract(time * 1.3) * 57.) - .5; col += n1 * (.018 + .022 * gain) * (1.15 - l) + vec3(n2, -n2 * .5, n2 * .8) * .016 * gain * (1. - l); col *= 1. - r2 * .30 * smoothstep(.2, 1.9, r2 + .35);
        if (glitch > 0.) { vec2 b = floor(uv * vec2(aspect, 1.) * 18.); float g = h(b + floor(time * 15.)); col = mix(col, vec3(h(b + 1.), h(b + 2.), h(b + 3.)) * step(.5, g), step(1. - glitch * .35, g) * .8); col *= 1. - smoothstep(.75, 1., glitch); }
        O = vec4(clamp(col, 0., 1.), 1.); }`, { t: T(), tB: T(), tW: T(), tE: T(), rs: { value: this.rows }, tanH: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() }, aspect: F(1.78), thM: F(HALF), base: F(1), time: U.uTime, night: U.uNight, sun: F(1), rain: F(0), wipe: F(0), wiping: F(0), glitch: F(0), clean: F(0), crack: { value: new THREE.Vector4() } });
  }
  /** last step of a pipeline: src = finished HDR scene, mips = its glare */
  draw(p, src, target, dt, exposure) {
    const { r, meter: m, p: L } = this, u = L.u, a = p.w / p.h; m.u.t.value = src; m.u.tO.value = this.e[0].texture; m.u.dt.value = dt; m.u.first.value = this.fresh ? 1 : 0; m.u.base.value = exposure; m.draw(r, this.e[1]); this.e.reverse(); this.fresh = false;
    u.t.value = src; u.tB.value = p.mips[0].texture; u.tW.value = p.mips[Math.min(3, p.mips.length - 1)].texture; u.tE.value = this.e[0].texture; u.aspect.value = a; u.tanH.value.set(...cover(a)); u.px.value.set(1 / p.w, 1 / p.h); u.base.value = exposure; u.sun.value = clamp(U.uSunDir.value.y * 2.2) * (1 - U.uNight.value); L.draw(r, target);
  }
}
