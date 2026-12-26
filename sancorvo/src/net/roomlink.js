// The same interface as mesh.js for the page inside Claude, where the outside network is closed: everything travels in the presence of a shared room.
// Presence is "latest wins", so events stay in a short numbered list until everybody has had the chance to see them.
import { b64, unb64 } from './bytes.js';
const now = () => performance.now();
export class RoomLink {
  constructor(id, code, on) { this.id = id; this.code = code; this.on = on; this.P = new Map(); this.t0 = now(); this.ev = []; this.q = 1; this.my = { i: id, s: {}, e: [] }; this.kind = 'room'; }
  async open() {
    const room = await Promise.race([window.claude.use('room'), new Promise((_, no) => setTimeout(() => no(new Error('room')), 70000))]); if (!room) throw new Error('room'); if (this.dead) return; const R = this.R = await room.join('sc-' + this.code.toLowerCase()); if (this.dead) { R.leave?.(); return; }
    R.onPeers(({ peers }) => this.look(peers)); R.onConnection?.(c => this.on.line?.(typeof c === 'object' ? !!(c.connected ?? c.state === 'connected') : !!c)); this.on.line?.(true); this.iv = setInterval(() => this.push(), 66); this.push(true); this.look(R.peers());
  }
  get age() { return now() - this.t0; }
  get ups() { return this.P.size; }
  look(L) {
    const here = new Set(); for (const q of L || []) { const p = q.presence; if (q.sameTab || !p || typeof p !== 'object' || typeof p.i !== 'string' || !/^[a-z0-9]{8}$/.test(p.i) || p.i === this.id) continue; here.add(p.i); let P = this.P.get(p.i); if (!P) { if (this.P.size > 6) continue; P = { id: p.i, eq: -1, s: {} }; this.P.set(p.i, P); this.on.peer(p.i, true); }
      if (Array.isArray(p.e)) { const first = P.eq < 0; for (const e of p.e) { if (!Array.isArray(e) || !(e[0] > P.eq)) continue; P.eq = e[0]; if (first && !e[3]) { } if (!e[1] || e[1] === this.id) this.on.event(p.i, e[2]); } if (P.eq < 0) P.eq = 0; }
      if (p.s && typeof p.s === 'object') for (const k in p.s) { const v = p.s[k]; if (typeof v !== 'string' || v.length > 6000 || P.s[k] === v) continue; P.s[k] = v; try { this.on.state(p.i, +k, unb64(v)); } catch { } } }
    for (const id of [...this.P.keys()]) if (!here.has(id)) { this.P.delete(id); this.on.peer(id, false); }
  }
  state(kind, bytes) { this.my.s[kind] = b64(bytes); this.dirty = true; }
  send(o, to) { this.ev.push([this.q++, to || 0, o, now()]); this.dirty = true; }
  push(force) {
    if (!this.R || !this.dirty && !force) return; const t = now(); this.dirty = false; while (this.ev.length && (t - this.ev[0][3] > 2600 || this.ev.length > 24)) this.ev.shift(); const e = this.ev.map(x => x.slice(0, 3)), s = {}; let left = 3900 - JSON.stringify(e).length; for (const k of Object.keys(this.my.s).sort((a, b) => a - b)) { const v = this.my.s[k]; if (v.length + 8 < left) { s[k] = v; left -= v.length + 8; } } this.R.presence({ i: this.id, e, s })?.catch?.(() => { }); if (this.ev.length) this.dirty = true;
  }
  rtt() { return 160; }
  how() { return 'Raum'; }
  close() { if (this.dead) return; this.dead = true; clearInterval(this.iv); this.R?.leave?.(); }
}
