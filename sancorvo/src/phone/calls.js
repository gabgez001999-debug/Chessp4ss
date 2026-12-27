// Calls: ringing, talking, hanging up. The other side sounds like a telephone, Milo sounds like himself.
import { Cab } from './taxi.js';
import { seen } from '../game/traffic.js';
import { baysNear, nearest, lanePt, laneYaw } from '../game/roads.js';
import { ground, warp } from '../world/layout.js';
import { rnd } from '../core/m.js';
export const BOOK = [
  { id: 'zoe', n: 'Zoe', s: 'Handy', f: 'zoe' }, { id: 'taxi', n: 'Möwe Taxi', s: 'Kommt an die nächste Straße', f: 'f1' }, { id: 'shop', n: 'Werkstatt Ritzel', s: 'Bringt dein Auto, $300', f: 'm1' }, { id: 'kane', n: 'Viktor Kane', s: 'NICHT anrufen', f: 'kane' }, { id: 'cops', n: 'Notruf', s: 'Polizei von San Corvo', f: 'cop' },
];
const OVER = Symbol('over'), CAR = { sedan: 'Marlin', gt: 'Falke GT', suv: 'Brocken', van: 'Lastwerk', piko: 'Piko', pickup: 'Dorsch', taxi: 'Taxi', police: 'Streifenwagen' };
export class Calls {
  constructor(ph) { this.ph = ph; this.g = ph.g; this.tok = 0; this.live = null; this.ring = null; this.waits = []; this.cab = new Cab(ph); this.t = 0; this.last = null; this.n = {}; this.g.systems.push({ update() { }, onEntered: (p, k) => this.onEntered(p, k), reset: () => { this.hang(); this.ring = null; this.cab.free(); this.ph.close(true); } }); }
  // ---------------------------------------------------------------- the line
  state() { const L = this.live; if (this.ring) return 'ruft an'; if (!L) return 'aufgelegt'; if (L.st === 'ring') return 'Es klingelt …'; if (L.st === 'busy') return 'Besetzt'; const s = Math.floor(L.t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  wait(t) { return new Promise(f => this.waits.push({ t, f })); }
  /** silence for a moment, and nothing more if somebody has hung up meanwhile */
  async pause(t, tok) { await this.wait(t); if (tok !== this.tok) throw OVER; }
  update(dt) { for (let i = this.waits.length; i--;) if ((this.waits[i].t -= dt) <= 0) this.waits.splice(i, 1)[0].f(); if (this.live) this.live.t += dt; const R = this.ring; if (R) { R.t += dt; if ((R.n -= dt) < 0) { R.n = 2.4; this.melody(); } if (R.t > 17) this.hang(); } this.cab.update(dt); this.news(dt); }
  tuut(t = 1, vol = .07) { this.ph.tone(425, t, vol, 'sine'); }
  melody() { const N = [659, 784, 988, 784, 1175, 988]; N.forEach((f, i) => this.ph.tone(f, .20, .13, 'triangle', i * .13)); for (const t of [0, .5]) this.ph.tone(155, .32, .10, 'sawtooth', t, 150); }
  async dial(id) {
    const ph = this.ph; if (this.live || !BOOK.some(b => b.id === id)) return; const tok = ++this.tok; this.live = { id, st: 'ring', t: 0 }; ph.ui.go('call'); try {
      await this.g.audio?.voicePack('phone'); await this.pause(.55, tok); const busy = (this.g.missions?.cur || this.g.jobs?.cur) && id !== 'cops'; if (busy) { this.live.st = 'busy'; for (let i = 0; i < 4; i++) { this.tuut(.24); await this.pause(.48, tok); } this.hang(); return; }
      const n = id === 'cops' ? 1 : 1 + (rnd() < .6 ? 1 : 0); for (let i = 0; i < n; i++) { this.tuut(1); await this.pause(i === n - 1 ? 1.25 : 2.6, tok); } await this.talk(id, tok);
    } catch (e) { if (e !== OVER) { console.error('call', e); if (tok === this.tok) this.hang(); } }
  }
  async talk(id, tok, how) { this.live.st = 'on'; this.live.t = 0; this.ph.tone(520, .04, .05); this.ph.ui.dirty = true; await this.pause(.3, tok); const A = this.g.audio, say = async (l, me) => { if (me && this.ph.p.female && A?.lines[l + '_f']) l += '_f'; await A?.say(l, me ? this.ph.p : null, me ? { prio: 1 } : { phone: 1, prio: 1 }); if (tok !== this.tok) throw OVER; await this.pause(.16, tok); }; const then = await this[id](say, how); if (tok === this.tok) { this.hang(true); then?.(); } }
  /** the red button; also: the other side has hung up */
  hang(they) { const was = this.live || this.ring, talk = this.live; this.tok++; this.live = this.ring = null; if (!was) return; if (talk) { this.g.audio?.hush(); const p = this.ph.p; p?.voiceL?.stopLine?.(); } if (they) for (const t of [0, .3, .6]) this.ph.tone(425, .16, .05, 'sine', t); else this.ph.tone(300, .07, .09, 'triangle', 0, 180); if (this.ph.on) { if (this.ph.ui.at === 'call') { this.ph.ui.stack.pop(); this.ph.ui.draw(this.ph.car ? 'book' : 'home'); this.ph.ui.stack.length = 0; if (this.ph.car && !this.cab.in) this.g.after(.9, () => { if (this.ph.on && this.ph.car && !this.live && this.ph.ui.at === 'book') this.ph.close(); }); } } }
  /** the phone goes away: so does the call */
  over() { if (this.live) this.hang(); }
  // ---------------------------------------------------------------- somebody calls him
  incoming(id, how) { const g = this.g, ph = this.ph; if (this.live || this.ring || g.missions?.cur || g.jobs?.cur || g.cine?.on || g.control?.lock || !g.playing || g.police?.stars) return false; g.audio?.voicePack('phone').catch(() => { }); this.ring = { id, how, t: 0, n: 0 }; const b = BOOK.find(b => b.id === id); if (ph.on) { ph.cam.close(); ph.ui.go('call'); } g.hud?.tip(`${b.n} ruft an. {phone} rangehen`, 12); return true; }
  async take() { const R = this.ring; if (!R) return; if (!this.ph.on && !this.ph.open('call')) return; this.ring = null; const tok = ++this.tok; this.live = { id: R.id, st: 'on', t: 0 }; this.g.hud?.tip(''); this.ph.ui.draw('call'); try { await this.g.audio?.voicePack('phone'); await this.pause(.7, tok); await this.talk(R.id, tok, R.how); } catch (e) { if (e !== OVER) console.error('call', e); } }
  /** reasons for others to call */
  news(dt) {
    const g = this.g, S = g.stats, p = this.ph.p, k = p?.inCar; if (!S || !g.playing || !p) return; if (k && k.driver === p && k.sub > .75 && !k.cab) this.sunk = 14; if (this.sunk && p.state === 'foot' && (this.sunk -= dt) <= 0) { this.sunk = 0; if (!S.sunk && S.m > 0 && this.incoming('zoe', 'g')) S.sunk = 1; } if (S.m >= 4 && !S.fcall && p.state === 'foot' && (this.fT = (this.fT ?? 24) - dt) < 0) { this.fT = 20; if (this.incoming('zoe', 'f')) S.fcall = 1; }
  }
  onEntered(p, k) { if (p === this.g.player && k.driver === p && !k.cab && k.name !== 'police') this.last = { name: k.name, color: k.look?.col?.[0]?.getHex?.(), k }; }
  // ---------------------------------------------------------------- who says what
  async zoe(say, how) {
    const g = this.g, p = this.ph.p, S = g.stats, n = this.n.zoe = (this.n.zoe || 0) + 1, z = g.missions?.M?.zoe, L = how || (z && z.inCar && z.inCar === p.inCar ? 'i' : g.police?.stars ? 'c' : p.wetK > .35 ? 'e' : S.m >= 4 ? 'fhd'[(n - 1) % 3] : S.m >= 2 && n % 3 === 0 ? 'h' : S.m > 0 ? 'bad'[(n - 1) % 3] : 'ad'[(n - 1) % 2]); if (L === 'i') { await g.audio.say('pz_i1', z); return; } await say(`pz_${L}1`); if (L === 'c' || L === 'e') this.ph.mood('worry', 3); await say(`pz_${L}2`, 1); await say(`pz_${L}3`);
  }
  async kane(say) { const S = this.g.stats, n = this.n.kane = (this.n.kane || 0) + 1; if (S.m >= 4) return void await say('pk_5'); if (n > 1) return void await say('pk_4'); await say('pk_1'); this.ph.mood('fear', 2.5); await say('pk_2', 1); await say('pk_3'); }
  async cops(say) { const P = this.g.police; if (P?.stars) return void await say('pn_4'); await say('pn_1'); this.ph.mood('worry', 3); await say('pn_2', 1); await say('pn_3'); return () => P?.add?.(1); }
  async taxi(say) { const g = this.g, c = this.cab; await say('pt_1'); if (c.busy) return void await say('pt_4'); await say('pt_2', 1); if (g.police?.stars) return void await say('pt_5'); const at = c.spot(); if (!at) return void await say('pt_6'); c.come(at); await say('pt_3'); }
  async shop(say) { const g = this.g; await say('pw_1'); await say('pw_2', 1); if (!this.last || this.ph.car === this.last.k) return void await say('pw_5'); if (g.stats.cash < 300) return void await say('pw_4'); await say('pw_3'); return () => this.bring(); }
  /** the workshop's boy parks it round the corner while nobody looks */
  async bring() {
    const g = this.g, L = this.last, me = g.player; let k = L.k, tries = 0; const old = k && g.cars.includes(k) && !k.dead ? k : null; if (old && old.seat && Object.values(old.seat).some(o => o)) return;
    const place = () => { let b = null, bd = 60; const free = (x, z) => g.cars.every(o => o === old || Math.hypot(o.p.x - x, o.p.z - z) > 5.6); baysNear(me.pos.x, me.pos.z, 60, q => { const d = Math.hypot(q.x - me.pos.x, q.z - me.pos.z); if (d < bd && d > 7 && free(q.x, q.z) && !seen(g, q.x, ground(q.x, q.z), q.z)) { bd = d; b = { x: q.x, z: q.z, yaw: q.yaw, d }; } }); if (b) return b; const e = nearest(me.pos.x, me.pos.z); if (!e) return null; for (const ds of [14, -14, 26, -26, 40, -40]) { const s = e.s + ds; if (s < 6 || s > e.e.L - 10) continue; const [x, z] = warp(...lanePt(e.e, e.e.H - 1.15, s)); if (free(x, z) && !seen(g, x, ground(x, z), z)) return { x, z, yaw: laneYaw(e.e, s), d: Math.abs(ds) }; } return null; };
    let q = null; while (!(q = place()) && tries++ < 40) await this.wait(.6); if (!q || g.missions?.cur || g.jobs?.cur) { g.hud.tip('Werkstatt Ritzel findet hier keinen Parkplatz. Ruf von einer Straße aus an.', 6); return; } const y = ground(q.x, q.z) + .06; if (old) { if (old.wrecked) { g.removeCar(old); k = null; } else { old.repair(); old.reset(q.x, y, q.z, q.yaw); } } else k = null; if (!k) { k = await g.car(L.name, q.x, y, q.z, q.yaw, { color: L.color, dirt: .02 }); L.k = k; } k.hand = 1; k.throttle = k.brake = 0; k.parked = false; k.mine = true; k.keep = true; g.after(180, () => { if (k.driver !== me) k.keep = false; }); g.hud.cash(-300, 'Werkstatt'); g.hud.blip('own', { ref: k, c: '#7ddf8a', t: 'R', edge: true }); this.own = k; g.hud.tip(`Dein ${CAR[L.name] || 'Auto'} steht ${Math.round(Math.hypot(k.p.x - me.pos.x, k.p.z - me.pos.z))} m weiter. Grün auf dem Radar.`, 6); const t = () => { if (this.own !== k) return; if (me.inCar === k || k.dead || k.wrecked) { g.hud.blip('own', null); this.own = null; } else g.after(1, t); }; t();
  }
}
