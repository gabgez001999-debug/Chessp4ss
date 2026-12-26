// Everything that can turn up later is drawn once behind the loading screen. Phones build shaders and send textures to the graphics chip
// at first sight; without this the first explosion of a chase would be a hiccup.
import * as THREE from '../../vendor/three.js';
import { Human, loadModel } from '../char/human.js';
import { CarLook, loadCar } from '../veh/carmodel.js';
import { bagMesh, phoneMesh, wrenchMesh, parcelMesh, cellScreen } from '../char/held.js';
import { gunGeometry, GUNS } from './weapons.js';
import { Shaft } from '../render/shafts.js';
import { patch } from '../render/common.js';
import { ORDER } from './player.js';

export async function warm(g, tell = () => { }) {
  const { r, scene, cam, pipe: p, fx } = g, box = new THREE.Group(), keep = g.kept = [box], nap = () => new Promise(f => setTimeout(f, 0)), C = cam.position; box.position.copy(C); scene.add(box);
  const put = o => { o.traverse(m => { m.frustumCulled = false; }); box.add(o); return o; }, F = p.fx, was = { d: F.dofAmt, n: g.r.shadowMap.enabled };
  const looks = [], folk = g.casters.more = []; for (const n of ['milo', 'zoe', 'kane', 'cop', 'goon', 'f1', 'f2', 'f3', 'f4', 'm1', 'm2', 'm3', 'm4']) { const h = new Human(await loadModel(n)); h.rig.write?.(); keep.push(h); folk.push(h); put(h.group); }
  for (const n of ['sedan', 'gt', 'suv', 'van', 'piko', 'pickup', 'taxi', 'police']) { const k = new CarLook(await loadCar(n)); looks.push(k); keep.push(k); put(k.group); }
  for (const k of ORDER) if (GUNS[k].muzzle) put(g.pickups.mesh(k)); for (const k of ['cash', 'med', 'pack']) put(g.pickups.mesh(k)); for (const m of [bagMesh(), phoneMesh(), wrenchMesh(), parcelMesh(), cellScreen()]) put(m);
  put(new THREE.Mesh(gunGeometry('pistol'), patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'panel' })));
  const shaft = new Shaft(g, { n: 2, a: .001 }); shaft.set(C.toArray(), [.1, 0, 0], [0, .1, 0], [0, 0, 1]); keep.push(shaft); const M = g.missions.mark, marks = M ? [M.wall, M.ring, M.tip] : [], mv = marks.map(m => m.visible); for (const m of marks) m.visible = true;
  fx.smoke(C, { x: 0, y: 0, z: 0 }, .01, 0x888888, .1, .01); const rain = fx.rainM.visible; fx.rainM.visible = true; F.dofAmt = .3; tell();
  try { r.setRenderTarget(p.A); await Promise.race([r.compileAsync(scene, cam), new Promise(f => setTimeout(f, 9000))]); } catch (e) { console.warn('warm', e); } r.setRenderTarget(null); tell();
  for (let i = 0; i < 3; i++) { for (const k of looks) k.setLod(i); p.cut(); g.render(1 / 60); await nap(); }
  for (const a of p.after) if (!a.visible()) { r.autoClear = false; r.setRenderTarget(p.B); a.render(r, cam, p); } r.setRenderTarget(null); await nap();
  F.dofAmt = was.d; fx.rainM.visible = rain; marks.forEach((m, i) => m.visible = mv[i]); shaft.m.removeFromParent(); scene.remove(box); g.casters.more = null; g.dash?.warm(); p.cut();
}
