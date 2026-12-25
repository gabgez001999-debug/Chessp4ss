// every grip of every model: how deep is the skin of each finger inside the thing it holds, and does it touch at all? (mm)
import { game, THREE } from './noderig.mjs'; import { grip, HOLD, FRAME } from '../../src/char/person.js'; import { loadModel, Human } from '../../src/char/human.js'; import { fleshOf } from '../../src/char/flesh.js'; import { SHAPES } from '../../src/char/rig.js';
const names = process.argv[2]?.split(',') ?? ['milo', 'zoe', 'kane', 'cop', 'goon', 'm1', 'f1'], kinds = process.argv[3]?.split(',') ?? Object.keys(HOLD), F = ['hand', 'th', 'in', 'mi', 'ri', 'pi']; let bad = 0;
for (const n of names) {
  const m = await loadModel(n), h = new Human(m), d = m.def, rig = h.rig, fl = fleshOf(m);
  for (const k of kinds) for (const s of 'LR') {
    const g = grip(d, s, k), H = d.hand[s], o = d.p('mi1' + s), sg = s === 'L' ? 1 : -1; rig.reset(); rig.fingers(s, g); rig.fk(); rig.twist?.();
    const V = [...fl.by['hand' + s].V.filter(i => (fl.p[i * 3] - o.x) * H.f.x + (fl.p[i * 3 + 1] - o.y) * H.f.y + (fl.p[i * 3 + 2] - o.z) * H.f.z > -.078), ...fl.fing[s].V], B = fl.skin(rig, V, new Float32Array(V.length * 3)), D = {}, N = {}; const hb = d.idx['hand' + s] * 3, sh = [rig.wp[hb] - d.bind[hb], rig.wp[hb + 1] - d.bind[hb + 1], rig.wp[hb + 2] - d.bind[hb + 2]];
    for (let i = 0; i < V.length; i++) { const x = B[i * 3] - sh[0] - o.x, y = B[i * 3 + 1] - sh[1] - o.y, z = B[i * 3 + 2] - sh[2] - o.z, e = (k === 'pistol' ? FRAME : HOLD[k])(x * H.side.x + y * H.side.y + z * H.side.z, x * H.palm.x + y * H.palm.y + z * H.palm.z - (g.lift || 0), x * H.f.x + y * H.f.y + z * H.f.z); const bn = d.names?.[fl.dom[V[i]]] ?? Object.keys(d.idx).find(q => d.idx[q] === fl.dom[V[i]]), f = /^(th|in|mi|ri|pi)[123]/.test(bn) ? bn.slice(0, 2) : 'hand'; D[f] = Math.min(D[f] ?? 9, e); }
    if (/pistol|fore/.test(k) && /^[mf]\d/.test(n)) continue; if (k === 'pistol') delete D.in; const soft = f => f === 'hand' || f === 'th' ? .003 : 0, worst = Math.min(...F.map(f => (D[f] ?? 9) + soft(f)));   // the web of the thumb is soft if (worst < -.0035) bad++; console.log((worst < -.0035 ? 'FAIL ' : 'ok   ') + n.padEnd(5) + s + ' ' + k.padEnd(7) + F.map(f => f + ' ' + ((D[f] ?? 9) * 1000).toFixed(1).padStart(6)).join('  ') + '  th ' + g.th.map(x => x.toFixed(2)).join(' '));
  }
}
console.log(bad ? bad + ' FAILED' : 'all good'); process.exit(0);
