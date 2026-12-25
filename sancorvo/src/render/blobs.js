// Soft dark patches where shoes, bodies and cars nearly touch the ground: without them everything seems to float at dusk and at night.
import * as THREE from '../../vendor/three.js';
import { G as GR, ALL, mask } from '../phys/phys.js';
import { clamp } from '../core/m.js';
const FL = mask(ALL, GR.WORLD | GR.PROP | GR.VEH), K = 128, a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), s = new THREE.Vector3(), M = new THREE.Matrix4();
export class Blobs {
  constructor(g) {
    this.g = g; const G = new THREE.PlaneGeometry(2, 2); this.k = new THREE.InstancedBufferAttribute(new Float32Array(K * 2), 2); this.k.setUsage(THREE.DynamicDrawUsage); G.setAttribute('k', this.k);
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: 'in vec2 k; out vec2 q; flat out vec2 w; void main(){ q = position.xy; w = k; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'precision highp float; in vec2 q; flat in vec2 w; layout(location=0) out vec4 O; void main(){ float e; if (w.y > .5) { vec2 d = abs(q) - vec2(.62, .80); e = 1. - smoothstep(-.12, .36, length(max(d, 0.)) + min(max(d.x, d.y), 0.)); } else { float r = length(q); e = smoothstep(1., .12, r); e *= e; } O = vec4(0., 0., 0., e * w.x); }' });
    this.m = new THREE.InstancedMesh(G, m, K); this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.m.frustumCulled = false; this.m.renderOrder = 2; this.m.count = 0; g.scene.add(this.m);
  }
  /** patch at p on a surface with normal n, long axis t */
  put(p, hx, hz, al, box = 0) { const i = this.i; if (i >= K || al < .02) return; s.crossVectors(n, t).normalize(); t.crossVectors(s, n); M.makeBasis(a.copy(s).multiplyScalar(hx), b.copy(t).multiplyScalar(hz), n); M.setPosition(p.x + n.x * .008, p.y + n.y * .008, p.z + n.z * .008); this.m.setMatrixAt(i, M); this.k.array[i * 2] = al; this.k.array[i * 2 + 1] = box; this.i++; }
  /** the real surface under a point (the drawn one, not the formula): height, normal in n */
  floor(x, y, z, body) { const h = this.g.phys.ray(x, y + .45, z, 0, -1, 0, 1.6, FL, body); if (!h || h.ny < .4) return null; n.set(h.nx, h.ny, h.nz); return h.y; }
  update(cam) {
    const g = this.g, c = cam.position; this.i = 0; const p = this.p_ ??= new THREE.Vector3(), q = this.q_ ??= new THREE.Vector3();
    for (const o of g.people) { if (o.inCar || o.under || o.gone || !o.human?.group.visible || o.sub > .1) continue; const d = Math.hypot(o.pos.x - c.x, o.pos.y - c.y, o.pos.z - c.z), f = clamp(1.4 - d / 30); if (f <= 0) continue; o.bone('hips', q); const y = this.floor(q.x, Math.min(q.y, o.pos.y + 1), q.z); if (y === null) continue; p.set(q.x, y, q.z); t.set(Math.sin(o.yaw), 0, Math.cos(o.yaw)); const up = clamp(1.3 - (q.y - y)); this.put(p, .34 + up * .1, .30 + up * .35, f * (.26 + up * .3) * clamp(2.2 - (q.y - y)));
      if (d < 14 && o.state !== 'rag') for (const S of ['L', 'R']) { o.bone('toe' + S, p); o.bone('foot' + S, q); const low = Math.min(p.y - .02, q.y - .075), x = p.x * .55 + q.x * .45, z = p.z * .55 + q.z * .45, h = this.floor(x, low + .1, z); if (h === null) continue; t.set(p.x - q.x, 0, p.z - q.z); if (t.lengthSq() < 1e-6) t.set(0, 0, 1); t.normalize(); p.set(x + t.x * .02, h, z + t.z * .02); this.put(p, .085, .185, .8 * clamp(1.3 - d / 12) * Math.exp(-Math.max(0, low - h) * 16)); } }
    for (const k of g.cars) { const d = Math.hypot(k.p.x - c.x, k.p.y - c.y, k.p.z - c.z), f = clamp(1.4 - d / 60); if (f <= 0 || k.sub > .1 || k.up.y < .5) continue; const w = k.h.dim, h = d < 40 ? this.floor(k.p.x, k.p.y + .3, k.p.z, k.b) : (n.set(0, 1, 0), k.p.y); if (h === null) continue; if (k.on > 1) n.set(k.up.x, k.up.y, k.up.z); t.set(k.fwd.x, k.fwd.y, k.fwd.z); p.set(k.p.x, h + .012, k.p.z); this.put(p, w[0] * .5 + .22, w[2] * .5 + .22, f * .72 * Math.exp(-Math.max(0, k.p.y - h) * 1.6), 1); }
    this.m.count = this.i; this.m.instanceMatrix.needsUpdate = this.k.needsUpdate = true;
  }
}
