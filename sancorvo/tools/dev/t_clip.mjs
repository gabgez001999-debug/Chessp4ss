// where hands and feet go during the fighting clips (metres, in front of the hips)
import { game } from './noderig.mjs';
const g = await game(), m = await g.person('milo', { x: 0, z: 60, yaw: 0 });
const R = m.human.rig, P = n => { const i = R.i(n) * 3; return [R.wp[i], R.wp[i + 1], R.wp[i + 2]].map(v => v.toFixed(2)).join(','); };
for (const [k, b] of [['jab', ['handL', 'handR']], ['cross', ['handL', 'handR']], ['hook', ['handL', 'handR']], ['kick', ['footL', 'footR', 'hips']]]) { for (const S of m.anim.acts) S.out = 1; m.anim.acts.length = 0; m.anim.play(k, { fade: .01, hold: true, rate: 1 }); const L = []; for (let t = 0; t < 1.2; t += .05) { m.anim.update(.05); if (m.anim.acts.length) L.push((t + .05).toFixed(2) + ' ' + b.map(P).join(' | ')); } console.log(k + '\n' + L.join('\n')); }
process.exit(0);
