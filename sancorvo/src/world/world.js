// Turns the city description into meshes and keeps the instanced street furniture sorted around the camera.
import * as THREE from '../../vendor/three.js';
import { City, townMap } from './city.js';
import { worldMaterial, loadTiles } from '../render/tiles.js';
import { U } from '../render/common.js';
import { Props, Wheel } from './props.js';
import { Water, bedTexture, sea } from '../render/water.js';
import { terrain, unwarp, behindQuay } from './layout.js';
import { setBoards } from './sets.js';
import { dressArmory } from './armory.js';

export class World {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); this.group.name = 'world'; scene.add(this.group); this.city = new City(); }
  async load() {
    await loadTiles(); const c = this.city.build(); this.mats = { ground: worldMaterial('ground'), town: worldMaterial('town') }; const m = townMap(c); U.uMap.value = m.tex; U.uMapK.value.copy(m.k); this.mapK = m.k; this.meshes = [];
    for (const q of c.chunks) { const me = new THREE.Mesh(q.k.geometry(), this.mats[q.kind]); me.castShadow = q.kind === 'town'; me.receiveShadow = true; me.matrixAutoUpdate = false; me.name = q.kind; this.group.add(me); this.meshes.push(me); if (q.tag) (this.tags ??= {})[q.tag] = me; q.geo = me.geometry; if (q.kind === 'town') q.k = null; }
    this.mats.kit = worldMaterial('kit', { double: true }); this.props = new Props(this.group, c.items); this.wheel = new Wheel(this.group, c.wheelAt, this.mats.kit); this.wheel.cab.material = this.props.mat; this.tags.burnt.visible = false; this.lamps = [...setBoards(this.group, c), ...dressArmory(this.group, c, this.mats.kit)]; { const q = c.tarp.at, m = this.tarp = new THREE.Mesh(c.tarp.geometry(), this.mats.kit); m.position.set(q.x, q.y, q.z); m.rotation.y = c.garage.ry; m.castShadow = m.receiveShadow = true; this.group.add(m); }
    return this;
  }
  makeWater(renderer, sky) { const k = this.mapK, bed = bedTexture((x, z) => { const [u, v] = unwarp(x, z); return behindQuay(u, v) ? -9 : terrain(u, v); }, k.x, k.y, 1 / k.z); return this.water = new Water(renderer, bed, k, sky.u); }
  /** the warehouse on Pier 9 before and after the fire: picture and colliders together */
  burn(on) { this.tags.hall.visible = !on; this.tags.burnt.visible = !!on; for (const s of this.city.solids) if (s.set) s.col?.setEnabled(on ? s.set === 'burnt' : s.set === 'hall'); }
  update(dt, cam, force, eye) { this.props.update(cam, force, eye); this.wheel.update(dt); }
}
