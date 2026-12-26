// Measures, in the running game or in a cutscene, how deep anything is inside anything else (skinned vertices, not guesses). See play.html?probe=2
import * as THREE from '../../vendor/three.js';
import { inside } from '../../src/char/limbs.js'; import { fleshOf } from '../../src/char/flesh.js'; import { G, mask, ALL } from '../../src/phys/phys.js';
const V = new THREE.Vector3(), U = new THREE.Vector3(), M = new THREE.Matrix4(), WALL = mask(ALL, G.WORLD | G.PROP | G.VEH), SOLID = mask(ALL, G.WORLD | G.PROP), PARTS = ['handL', 'handR', 'fingL', 'fingR', 'foreL', 'foreR', 'footL', 'footR', 'calfL', 'calfR', 'head', 'chest', 'spine1', 'hips', 'thighL', 'thighR'], ARM = /^(arm|fore|hand)/, OWN = /^(arm|fore|hand|calf|foot|neck)/;
export function probe(g) {
  const R = new Map(), name = p => p.name || p.human.model.name, note = (k, d, t, x, y, z) => { if (!(d > .008)) return; let r = R.get(k); if (!r) R.set(k, r = { d: 0, t: 0, n: 0, a: t, b: t }); if (d > .02) { if (!r.n) r.a = t; r.n++; r.b = t; } const c = U.set(x, y, z).project(g.cam), see = Math.abs(c.x) < 1 && Math.abs(c.y) < 1 && Math.abs(c.z) < 1 ? U.set(x, y, z).distanceTo(g.cam.position) : 99; if (d > r.d) { r.d = d; r.t = t; r.p = [x, y, z].map(q => +q.toFixed(2)); } if (see < 12 && d > (r.s || 0)) { r.s = d; r.st = t; r.sd = see; } };
  const pts = (p, f) => { const F = fleshOf(p.human.model); for (const n of PARTS) { const P = F.by[n]; if (!P) continue; const e = /hand|fing/.test(n) ? 4 : 9, v = P.V.filter((_, i) => i % e === 0), A = F.skin(p.human.rig, v, new Float32Array(v.length * 3)); for (let i = 0; i < v.length; i++) f(n, A[i * 3], A[i * 3 + 1], A[i * 3 + 2]); } };
  const mesh = (m, f) => { m.updateWorldMatrix(true, true); m.traverseVisible(o => { const a = o.geometry?.attributes.position; if (!a || o.isSprite || o.isPoints) return; const e = Math.max(1, Math.floor(a.count / 140)); for (let i = 0; i < a.count; i += e) f(V.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld)); }); };
  return {
    step(t) {
      const L = g.people.filter(p => !p.gone && p.human.group.visible && p.pos.distanceTo(g.cam.position) < 30); for (const p of L) {
        const gr = p.human.group, near = L.filter(o => o !== p && o.pos.distanceTo(p.pos) < 1.7), rag = p.state === 'rag' || p.dead ? '~' : '', me = name(p) + rag, F = fleshOf(p.human.model), own = p.inCar, O = {}; pts(p, (n, X, Y, Z) => {
          V.set(X, Y, Z).applyQuaternion(gr.quaternion).add(gr.position); const { x, y, z } = V; const h = g.phys.depth(x, y, z, own ? SOLID : WALL, null, p.col, c => { const T = g.phys.tagOf(c); return T?.kind !== 'ground' && T?.ref !== p && T?.kind !== 'char' && T?.kind !== 'rag'; }); if (h) note(`${me} ${n} > ${h.tag?.kind || '?'}:${h.tag?.mat || h.tag?.ref?.name || ''}`, h.d, t, x, y, z);
          for (const o of near) note(`${me} ${n} > ${name(o)}${o.state === 'rag' || o.dead ? '~' : ''}`, inside(o, x, y, z, null), t, x, y, z); if (/hand|fing/.test(n)) { const Q = {}; const d = F.depth(p.human.rig, X, Y, Z, OWN, Q); note(`${me} ${n} > eigen ${Q.P?.name}`, d, t, x, y, z); }
        });
        for (const [k, m] of [['held', p.held?.m], ['waffe', p.weapon?.m?.visible !== false && p.weapon?.m]]) if (m && m.parent) mesh(m, v => { const x = v.x, y = v.y, z = v.z; const h = own ? null : g.phys.depth(x, y, z, WALL, null, p.col, c => { const T = g.phys.tagOf(c); return T?.kind !== 'ground' && T?.kind !== 'char' && T?.kind !== 'rag' && T?.ref !== p.held; }); if (h) note(`${me} ${k} > ${h.tag?.kind || '?'}:${h.tag?.mat || ''}`, h.d, t, x, y, z); for (const o of near) note(`${me} ${k} > ${name(o)}`, inside(o, x, y, z, null), t, x, y, z); note(`${me} ${k} > eigen`, inside(p, x, y, z, null, ARM), t, x, y, z); });
      }
      // cars against walls and each other: the solver's own contact depths
      for (const c of g.cars) if (!c.gone && c.age > .3 && V.set(c.p.x, c.p.y, c.p.z).distanceTo(g.cam.position) < 60) for (const k of c.cols) g.phys.w.contactPairsWith(k, o => g.phys.w.contactPair(k, o, m => { for (let i = 0; i < m.numContacts(); i++) note(`auto ${c.name || c.s?.name || ''} > ${g.phys.tagOf(o)?.kind}:${g.phys.tagOf(o)?.mat || ''}`, -m.contactDist(i), t, c.p.x, c.p.y, c.p.z); }));
      // the camera
      const c = g.cam.position; const h = g.phys.depth(c.x, c.y, c.z, SOLID); if (h) note(`kamera > ${h.tag?.kind}:${h.tag?.mat || ''}`, h.d, t, c.x, c.y, c.z); for (const p of L) note(`kamera > ${name(p)}`, inside(p, c.x, c.y, c.z, null) + .05, t, c.x, c.y, c.z);
    },
    report(min = .015) { return [...R].filter(([, r]) => r.d > min).sort((a, b) => (b[1].s || 0) - (a[1].s || 0) || b[1].d - a[1].d).map(([k, r]) => `${r.s ? `im Bild ${(r.s * 100).toFixed(1).padStart(5)} cm @${r.st.toFixed(1)} aus ${r.sd.toFixed(1)} m` : 'nicht im Bild'.padEnd(29)} | ${(r.d * 100).toFixed(1).padStart(5)} cm  ${k}  @${r.t.toFixed(2)} [${r.p}]${r.n ? `  >2cm ${r.a.toFixed(1)}-${r.b.toFixed(1)} x${r.n}` : ''}`); }
  };
}
