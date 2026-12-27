// Direct lines between up to eight devices (WebRTC). The first words go over public message servers, encrypted; after that the devices talk to each other.
// Who cannot be reached directly (strict mobile networks) stays in the game over those servers, with a thinner stream.
import { Bus } from './mqtt.js';
const SERVERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt'];
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }];
const enc = new TextEncoder(), dec = new TextDecoder(), now = () => performance.now();
export const MAX = 8;
const mono = t => { try { const c = RTCRtpReceiver.getCapabilities('audio').codecs.filter(c => /opus/i.test(c.mimeType)); if (c.length) t.setCodecPreferences(c); } catch { } return t; };
/** nothing is sent while nobody speaks */
const dtx = d => d.replace(/(a=fmtp:\d+ [^\r\n]*useinbandfec=1)(?![^\r\n]*usedtx)/g, '$1;usedtx=1');
const gather = (pc, t) => new Promise(ok => { if (pc.iceGatheringState === 'complete') return ok(); const f = () => { if (pc.iceGatheringState === 'complete') ok(); }; pc.addEventListener('icegatheringstatechange', f); setTimeout(ok, t); });
export class Mesh {
  constructor(id, code, on, o = {}) { this.id = id; this.code = code; this.on = on; this.o = o; this.P = new Map(); this.t0 = now(); this.q = 0; this.hiT = 0; this.last = {}; this.kind = 'web'; }
  async open() {
    this.bus = new Bus(this.o.servers || SERVERS, b => this.heard(b), bits => { this.on.line?.(!!bits); if (bits) this.hi(); }); await this.bus.open(this.code); this.iv = setInterval(() => this.tick(), 400); this.vis = () => { if (!document.hidden) { this.hiT = 0; this.tick(); } }; document.addEventListener?.('visibilitychange', this.vis);
  }
  get age() { return now() - this.t0; }
  get ups() { let n = 0; for (const P of this.P.values()) if (P.up) n++; return n; }
  // ---------------------------------------------------------------- over the servers
  say(o) { const j = enc.encode(JSON.stringify(o)), b = new Uint8Array(9 + j.length); b[0] = 1; b.set(enc.encode(this.id), 1); b.set(j, 9); this.bus?.send(b); }
  hi(to) { this.hiT = now(); this.say({ t: 'hi', to, a: Math.round(this.age), b: this.bus.bits, c: this.ups + 1 }); }
  heard(b) {
    if (this.dead) return; const from = dec.decode(b.subarray(1, 9)); if (!/^[a-z0-9]{8}$/.test(from) || from === this.id) return; let P = this.P.get(from);
    if (b[0] === 2) { if (P) { P.seen = now(); if (P.up && !P.direct) this.on.state(from, b[9], b.subarray(10)); } return; } if (b[0] !== 1) return; let m; try { m = JSON.parse(dec.decode(b.subarray(9))); } catch { return; } if (!m || typeof m !== 'object') return; if (m.t === 'ev') return this.relayed(P, m); if (m.to && m.to !== this.id) return;
    if (!P) { if (m.t !== 'hi' && m.t !== 'of') return; if (this.P.size >= 24) return; P = { id: from, t0: now(), seen: now(), n: 0, tries: 0, next: 0, bits: 0, rtt: 120, ice: [], rx: -1, pend: new Map() }; this.P.set(from, P); if (this.ups + 1 < MAX) this.hi(from); } P.seen = now();
    if (m.t === 'hi') { P.bits = m.b | 0; P.age = +m.a || 0; if (m.c >= MAX && this.age < 6000 && !P.up && P.age > this.age) return this.on.full?.(); if (!P.pc && !P.direct && this.id < from && now() > P.next && this.ups + 1 < MAX) this.call(P); }
    else if (m.t === 'of') this.answer(P, m); else if (m.t === 'an') { if (P.pc && m.n === P.n && !P.pc.remoteDescription) P.pc.setRemoteDescription({ type: 'answer', sdp: String(m.d) }).then(() => this.flush(P)).catch(() => this.lost(P)); }
    else if (m.t === 'ic') { if (m.n === P.n && Array.isArray(m.c)) { P.ice.push(...m.c.slice(0, 20)); this.flush(P); } } else if (m.t === 'by') this.drop(P); else if (m.t === 'pi') this.say({ t: 'po', to: from, x: m.x }); else if (m.t === 'po') P.rtt = Math.min(900, Math.max(5, now() - m.x) || 300);
  }
  /** events over several servers can overtake each other: put them back in line */
  relayed(P, m) {
    if (!P || !Number.isInteger(m.q)) return; P.seen = now(); if (P.rx < 0) P.rx = m.q - 1; if (m.q <= P.rx || P.pend.size > 200) return; P.pend.set(m.q, m); const run = () => { while (P.pend.has(P.rx + 1)) { const e = P.pend.get(++P.rx); P.pend.delete(P.rx); if (!P.up && Array.isArray(e.to) && e.to.includes(this.id)) this.rise(P); if (P.up && Array.isArray(e.to) && e.to.includes(this.id)) this.on.event(P.id, e.d); } }; run(); if (P.pend.size) setTimeout(() => { if (P.pend.size && !P.pend.has(P.rx + 1)) { P.rx = Math.min(...P.pend.keys()) - 1; run(); } }, 500);
  }
  // ---------------------------------------------------------------- the direct line
  pc(P) {
    this.hang(P); const pc = P.pc = new RTCPeerConnection({ iceServers: this.o.ice ?? ICE, bundlePolicy: 'max-bundle' }), n = P.n; P.ice.length = 0; P.out = []; P.told = false; pc.onicecandidate = e => { if (!e.candidate || P.pc !== pc) return; P.out.push(e.candidate.toJSON()); if (P.told && !P.outT) P.outT = setTimeout(() => { P.outT = 0; if (P.pc === pc && P.out.length) this.say({ t: 'ic', to: P.id, n, c: P.out.splice(0) }); }, 150); };
    pc.onconnectionstatechange = () => { if (P.pc !== pc) return; const s = pc.connectionState; if (s === 'failed' || s === 'closed') this.lost(P); else if (s === 'disconnected') setTimeout(() => { if (P.pc === pc && pc.connectionState === 'disconnected') this.lost(P); }, 5000); }; clearTimeout(P.dial); P.dial = setTimeout(() => { if (P.pc === pc && !P.direct) this.lost(P); }, 14000); return pc;
  }
  chan(P, c) {
    c.binaryType = 'arraybuffer'; if (c.label === 'r') P.r = c; else P.u = c; c.onopen = () => { if (P.r === c && !P.direct) { P.direct = true; P.tries = 0; clearTimeout(P.dial); P.seen = now(); this.rise(P); } }; if (c.readyState === 'open') c.onopen(); c.onclose = () => { if (P.r === c) this.lost(P); };
    c.onmessage = e => { P.seen = now(); if (typeof e.data === 'string') { if (e.data.length > 1 << 16) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m === 'bye') return this.drop(P); if (P.up) this.on.event(P.id, m); return; } const b = new Uint8Array(e.data); if (!b.length) return; if (b[0] === 250) { b[0] = 251; try { P.u?.send(b); } catch { } return; } if (b[0] === 251) { if (b.length === 9) { const r = now() - new DataView(b.buffer).getFloat64(1); if (r >= 0 && r < 5000) P.rtt = P.rtt > r ? r : P.rtt + (r - P.rtt) * .1; } return; } if (P.up) this.on.state(P.id, b[0], b.subarray(1)); };
  }
  async call(P) { P.n++; P.next = now() + 4000; try { const pc = this.pc(P); try { P.tx = mono(pc.addTransceiver('audio', { direction: 'sendrecv' })); this.sing(P); } catch { P.tx = null; } this.chan(P, pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 })); this.chan(P, pc.createDataChannel('r')); await pc.setLocalDescription(await pc.createOffer()); await gather(pc, 900); if (P.pc !== pc) return; P.told = true; P.out.length = 0; this.say({ t: 'of', to: P.id, n: P.n, d: dtx(pc.localDescription.sdp) }); } catch { this.lost(P); } }
  async answer(P, m) {
    if (!(m.n > P.n) || this.id < P.id || this.ups + (P.up ? 0 : 1) >= MAX) return; P.n = m.n; try { const pc = this.pc(P); pc.ondatachannel = e => { if (P.pc === pc) this.chan(P, e.channel); }; await pc.setRemoteDescription({ type: 'offer', sdp: String(m.d) }); const t = pc.getTransceivers?.().find(t => t.receiver.track?.kind === 'audio'); if (t) { t.direction = 'sendrecv'; P.tx = mono(t); this.sing(P); } this.flush(P); await pc.setLocalDescription(await pc.createAnswer()); await gather(pc, 900); if (P.pc !== pc) return; P.told = true; P.out.length = 0; this.say({ t: 'an', to: P.id, n: P.n, d: dtx(pc.localDescription.sdp) }); } catch { this.lost(P); }
  }
  // a line for the voice is always laid, so nothing has to be agreed upon again when somebody picks up the microphone
  /** what everybody hears from now on: a track, or null */
  talk(t) { this.mic = t; for (const P of this.P.values()) this.sing(P); }
  async sing(P) { const s = P.tx?.sender; if (!s) return; try { await s.replaceTrack(this.mic || null); if (!this.mic) return; const p = s.getParameters(); if (p.encodings?.length) { p.encodings[0].maxBitrate = 32000; await s.setParameters(p); } } catch { } }
  /** their voice, if there is a direct line */
  track(id) { const P = this.P.get(id); return P?.direct ? P.tx?.receiver.track || null : null; }
  flush(P) { if (!P.pc?.remoteDescription) return; for (const c of P.ice.splice(0)) P.pc.addIceCandidate(c).catch(() => { }); }
  hang(P) { const pc = P.pc; clearTimeout(P.dial); clearTimeout(P.outT); P.outT = 0; P.pc = P.u = P.r = P.tx = null; P.direct = false; if (pc) { pc.onicecandidate = pc.onconnectionstatechange = pc.ondatachannel = null; try { pc.close(); } catch { } } }
  lost(P) { if (!P.pc) return; this.hang(P); P.tries++; P.next = now() + Math.min(60000, 1500 * 2 ** Math.min(P.tries, 6)); }
  rise(P) { if (P.up || this.ups + 1 >= MAX) return; P.up = true; this.on.peer(P.id, true); }
  drop(P) { this.hang(P); this.P.delete(P.id); if (P.up) { P.up = false; this.on.peer(P.id, false); } }
  // ---------------------------------------------------------------- twice a second
  tick() {
    const t = now(), gap = t - (this.tkT || t); this.tkT = t; if (gap > 3000) for (const P of this.P.values()) P.seen += gap;   // it was us who slept
    let thin = false; for (const P of [...this.P.values()]) {
      if (P.direct) { if (P.u?.readyState === 'open' && t - (P.pingT || 0) > 1500) { P.pingT = t; const b = new Uint8Array(9); b[0] = 250; new DataView(b.buffer).setFloat64(1, t); try { P.u.send(b); } catch { } } continue; } thin = true; if (t - P.seen > 16000) { this.drop(P); continue; } if (!P.up && t - P.t0 > 7000) this.rise(P); if (P.up && t - (P.pingT || 0) > 5000) { P.pingT = t; this.say({ t: 'pi', to: P.id, x: t }); } if (!P.pc && this.id < P.id && t > P.next && P.tries < 9) this.call(P);
    } const every = thin ? 3500 : this.age < 9000 ? 1600 : this.P.size ? 20000 : 5000; if (this.bus.bits && t - this.hiT > every) this.hi();
  }
  // ---------------------------------------------------------------- what the game says
  /** newest state, may get lost. kind 0 is me, the others the world around me */
  state(kind, bytes) {
    let bits = -1, thin = false; const b = new Uint8Array(bytes.length + 1); b[0] = kind; b.set(bytes, 1); for (const P of this.P.values()) { if (!P.up) continue; if (P.direct) { if (P.u?.readyState === 'open' && P.u.bufferedAmount < 48000) try { P.u.send(b); } catch { } } else { thin = true; bits &= P.bits; } }
    if (!thin) return; const t = now(); if (t - (this.last[kind] || 0) < (kind ? 420 : 140)) return; this.last[kind] = t; const m = new Uint8Array(b.length + 9); m[0] = 2; m.set(enc.encode(this.id), 1); m.set(b, 9); bits &= this.bus.bits; this.bus.send(m, bits ? bits & -bits : -1);
  }
  /** must arrive, in order. to: one peer or nobody in particular */
  send(o, to) { const s = JSON.stringify(o), far = []; for (const P of this.P.values()) { if (!P.up || to && P.id !== to) continue; if (P.direct && P.r?.readyState === 'open') try { P.r.send(s); continue; } catch { } far.push(P.id); } if (far.length) this.say({ t: 'ev', to: far, q: this.q++, d: o }); }
  rtt(id) { return this.P.get(id)?.rtt ?? 120; }
  how(id) { const P = this.P.get(id); return !P ? '' : P.direct ? 'direkt' : 'über Server'; }
  close() { if (this.dead) return; this.dead = true; clearInterval(this.iv); document.removeEventListener?.('visibilitychange', this.vis); for (const P of this.P.values()) if (P.direct) try { P.r.send('"bye"'); } catch { } this.say({ t: 'by' }); for (const P of [...this.P.values()]) setTimeout(() => this.hang(P), 300); setTimeout(() => this.bus?.close(), 600); this.P.clear(); }
}
