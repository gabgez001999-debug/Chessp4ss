// The same interface between two tabs of one browser, with a delay and losses on request. For tests.
const now = () => performance.now();
export class TabLink {
  constructor(id, code, on, { lag = 0, loss = 0, jit = 0 } = {}) { Object.assign(this, { id, code, on, lag, loss, jit, P: new Map(), t0: now(), kind: 'tab', tr: 0 }); }
  async open() { const c = this.c = new BroadcastChannel('sancorvo-' + this.code); c.onmessage = e => { const m = e.data; if (m.f === this.id || m.to && m.to !== this.id) return; const go = () => this.got(m); if (!this.lag) return go(); if (m.k !== undefined) { if (Math.random() < this.loss) return; setTimeout(go, this.lag + Math.random() * this.jit); } else { const t = Math.max(now() + this.lag + Math.random() * this.jit, this.tr); this.tr = t + .01; setTimeout(go, t - now()); } }; this.on.line?.(true); this.post({ hi: 1 }); }
  get age() { return now() - this.t0; }
  get ups() { return this.P.size; }
  post(m) { this.c?.postMessage({ f: this.id, ...m }); }
  got(m) { if (this.dead) return; if (!this.P.has(m.f)) { if (m.by) return; this.P.set(m.f, {}); this.on.peer(m.f, true); if (m.hi) this.post({ hi: 1, to: m.f }); } if (m.by) { this.P.delete(m.f); this.on.peer(m.f, false); } else if (m.k !== undefined) this.on.state(m.f, m.k, m.d); else if (m.ev) this.on.event(m.f, JSON.parse(m.ev)); }
  state(k, d) { this.post({ k, d: d.slice() }); }
  send(o, to) { this.post({ ev: JSON.stringify(o), to }); }
  rtt() { return this.lag * 2 + this.jit; }
  how() { return 'Tab'; }
  close() { if (this.dead) return; this.post({ by: 1 }); this.dead = true; setTimeout(() => this.c?.close(), 50); }
}
