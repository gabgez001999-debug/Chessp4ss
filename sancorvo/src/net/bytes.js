// Small binary messages: a writer that grows and a reader that never runs past the end.
const TAU = Math.PI * 2;
export class Out {
  constructor(n = 1600) { this.b = new ArrayBuffer(n); this.v = new DataView(this.b); this.n = 0; }
  room(k) { if (this.n + k <= this.b.byteLength) return; const b = new ArrayBuffer((this.n + k) * 2); new Uint8Array(b).set(new Uint8Array(this.b, 0, this.n)); this.b = b; this.v = new DataView(b); }
  u8(x) { this.room(1); this.v.setUint8(this.n, x); this.n += 1; return this; }
  i8(x) { this.room(1); this.v.setInt8(this.n, Math.max(-127, Math.min(127, Math.round(x)))); this.n += 1; return this; }
  u16(x) { this.room(2); this.v.setUint16(this.n, x, true); this.n += 2; return this; }
  i16(x) { this.room(2); this.v.setInt16(this.n, Math.max(-32767, Math.min(32767, Math.round(x))), true); this.n += 2; return this; }
  u32(x) { this.room(4); this.v.setUint32(this.n, x >>> 0, true); this.n += 4; return this; }
  f32(x) { this.room(4); this.v.setFloat32(this.n, x, true); this.n += 4; return this; }
  /** an angle on two bytes */
  ang(a) { return this.u16(Math.round(((a / TAU) % 1 + 1) % 1 * 65536) & 65535); }
  add(o) { this.room(o.n); new Uint8Array(this.b).set(new Uint8Array(o.b, 0, o.n), this.n); this.n += o.n; return this; }
  get bytes() { return new Uint8Array(this.b, 0, this.n); }
}
/** reads what somebody else wrote: numbers only, NaN and endless values become 0 */
export class In {
  constructor(u) { this.v = new DataView(u.buffer, u.byteOffset, u.byteLength); this.n = 0; this.len = u.byteLength; }
  get left() { return this.len - this.n; }
  at(k) { const n = this.n; if (n + k > this.len) throw new RangeError('short'); this.n = n + k; return n; }
  u8() { return this.v.getUint8(this.at(1)); }
  i8() { return this.v.getInt8(this.at(1)); }
  u16() { return this.v.getUint16(this.at(2), true); }
  i16() { return this.v.getInt16(this.at(2), true); }
  u32() { return this.v.getUint32(this.at(4), true); }
  f32() { const x = this.v.getFloat32(this.at(4), true); return Number.isFinite(x) ? x : 0; }
  ang() { const a = this.u16() / 65536 * TAU; return a > Math.PI ? a - TAU : a; }
}
export const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(s); };
export const unb64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return u; };
/** a random name of n characters that nobody mixes up when reading it aloud */
export const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const code = (n = 6) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => ABC[x & 31]).join('');
export const tidy = s => String(s || '').toUpperCase().replace(/O/g, '0').replace(/[^2-9A-HJ-NP-Z]/g, '').slice(0, 8);
export const uid32 = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1;
