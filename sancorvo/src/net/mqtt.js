// The few packets of MQTT 3.1.1 that a game needs to find other players: connect, subscribe, publish, ping. Runs over a WebSocket.
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = enc.encode(s), o = new Uint8Array(b.length + 2); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; };
const pack = (head, ...parts) => { let n = parts.reduce((a, p) => a + p.length, 0); const L = []; let m = n; do { let d = m % 128; m = m / 128 | 0; if (m) d |= 128; L.push(d); } while (m); const o = new Uint8Array(1 + L.length + n); o[0] = head; o.set(L, 1); let i = 1 + L.length; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
export class Mqtt {
  /** on(bytes): something was said on the topic. onup(bool): the line is there or gone */
  constructor(url, topic, on, onup) { this.url = url; this.topic = topic; this.on = on; this.onup = onup; this.up = false; this.try = 0; this.buf = new Uint8Array(0); this.open(); }
  open() {
    if (this.dead) return; let w; try { w = this.w = new WebSocket(this.url, 'mqtt'); } catch { return this.again(); } w.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0); this.guard = setTimeout(() => w.close(), 9000);
    w.onopen = () => { const id = 'sc' + [...crypto.getRandomValues(new Uint8Array(9))].map(x => (x % 36).toString(36)).join(''); w.send(pack(0x10, str('MQTT'), new Uint8Array([4, 2, 0, 40]), str(id))); };
    w.onmessage = e => { if (typeof e.data === 'string') return; const a = this.buf, b = new Uint8Array(e.data), c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); this.buf = c; if (c.length > 1 << 19) return w.close(); this.parse(); };
    w.onerror = () => { }; w.onclose = () => { clearTimeout(this.guard); clearInterval(this.ping); if (this.w === w) { if (this.up) { this.up = false; this.onup?.(false); } this.again(); } };
  }
  again() { if (this.dead) return; this.try++; this.timer = setTimeout(() => this.open(), Math.min(30000, 900 * 1.8 ** Math.min(this.try, 7)) * (.7 + Math.random() * .6)); }
  parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return; let n = 0, k = 1, m = 1; for (;; k++) { if (k >= b.length) return; n += (b[k] & 127) * m; m *= 128; if (!(b[k] & 128)) break; if (k > 4) return this.w.close(); } k++; if (b.length < k + n) return; const t = b[0] >> 4, p = b.subarray(k, k + n); this.buf = b.slice(k + n);
      if (t === 2) { if (p[1] !== 0) return this.w.close(); this.w.send(pack(0x82, new Uint8Array([0, 1]), str(this.topic), new Uint8Array([0]))); this.ping = setInterval(() => { if (this.w.readyState === 1) this.w.send(new Uint8Array([0xc0, 0])); }, 25000); }
      else if (t === 9) { clearTimeout(this.guard); if (p[2] === 128) return this.w.close(); this.try = 0; this.up = true; this.onup?.(true); }
      else if (t === 3) { const l = p[0] << 8 | p[1], q = b[0] >> 1 & 3; if (dec.decode(p.subarray(2, 2 + l)) === this.topic) this.on(p.slice(2 + l + (q ? 2 : 0))); }
    }
  }
  send(bytes) { if (!this.up || this.w.readyState !== 1 || this.w.bufferedAmount > 1 << 17) return false; this.w.send(pack(0x30, str(this.topic), bytes)); return true; }
  close() { this.dead = true; clearTimeout(this.timer); clearTimeout(this.guard); clearInterval(this.ping); try { if (this.up) this.w.send(new Uint8Array([0xe0, 0])); this.w?.close(); } catch { } this.up = false; }
}
/** one conversation over several public servers at once: what one of them loses the next one brings. Everything is encrypted with a key made from the room code, the servers see neither code nor content. */
export class Bus {
  constructor(urls, on, onup) { this.urls = urls; this.on = on; this.onup = onup; this.seen = new Map(); this.L = []; }
  async open(code) {
    const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits', 'deriveKey']), P = salt => ({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('san-corvo-' + salt), iterations: 60000 });
    const t = new Uint8Array(await crypto.subtle.deriveBits(P('topic'), raw, 128)); this.key = await crypto.subtle.deriveKey(P('key'), raw, { name: 'AES-GCM', length: 128 }, false, ['encrypt', 'decrypt']); if (this.dead) return; const topic = 'sancorvo/' + [...t].map(x => x.toString(16).padStart(2, '0')).join('');
    this.L = this.urls.map(u => new Mqtt(u, topic, b => this.got(b), () => this.onup?.(this.bits)));
  }
  get bits() { return this.L.reduce((a, m, i) => a | (m.up ? 1 << i : 0), 0); }
  async got(b) {
    if (b.length < 29 || b.length > 1 << 17) return; const iv = b.subarray(0, 12), k = iv.join(), now = Date.now(); if (this.seen.has(k)) return; this.seen.set(k, now); if (this.seen.size > 900) for (const [q, t] of this.seen) if (now - t > 20000) this.seen.delete(q);
    let p; try { p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, this.key, b.subarray(12))); } catch { return; } if (!this.dead) this.on(p);
  }
  /** only: which servers (bits), without it all of them */
  async send(bytes, only = -1) { if (!this.key) return; const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, bytes)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); this.seen.set(iv.join(), Date.now()); this.L.forEach((m, i) => { if (only >> i & 1) m.send(o); }); }
  close() { this.dead = true; for (const m of this.L) m.close(); }
}
