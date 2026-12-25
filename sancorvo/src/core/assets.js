// Asset loading with one shared progress counter.
import * as THREE from '../../vendor/three.js';

export const base = new URL('../../assets/', import.meta.url).href;
export const vendor = new URL('../../vendor/', import.meta.url).href;
export const progress = { done: 0, total: 0, onchange: null };
let version = '';
export const setVersion = v => { version = v ? '?v=' + v : ''; };

const track = p => { progress.total++; const f = () => { progress.done++; progress.onchange?.(progress); }; p.then(f, f); return p; };

async function fetchRetry(url, n = 3) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url); return r; }
    catch (e) { if (i >= n - 1) throw e; await new Promise(f => setTimeout(f, 400 * (i + 1))); }
  }
}
export async function inflate(buf) {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(s).arrayBuffer();
}
export const loadBuffer = url => track((async () => { const b = await (await fetchRetry(url + version)).arrayBuffer(); return url.endsWith('z') ? inflate(b) : b; })());
export const loadJSON = url => track((async () => (await fetchRetry(url + version)).json())());

const VIEW = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
/** SCPK container: json header + typed arrays, written by tools/mhlib.py Pack. */
export async function loadPack(url) {
  const b = await loadBuffer(url), d = new DataView(b), n = d.getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), o = 8 + n;
  return { h, get: a => new VIEW[a[2]](b, o + a[0], a[1]) };
}

const texCache = new Map();
const loader = new THREE.TextureLoader();
export function loadTex(url, { srgb = true, repeat = false, aniso = 4, mip = true, flip = false } = {}) {
  const key = url + srgb + repeat;
  if (texCache.has(key)) return texCache.get(key);
  const p = track(new Promise((res, rej) => loader.load(url + version, t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flip; t.anisotropy = aniso;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    res(t);
  }, undefined, () => rej(new Error('texture ' + url)))));
  texCache.set(key, p); return p;
}
