// A stand-in for claude.use('room') between pages of one browser, for tests: presence only, with the limits of the real one
// (4 KiB of JSON for the merged object, sent whole about 30 times a second, one delivery per frame, names checked, a peer that goes silent is gone).
(() => {
  const me = Math.random().toString(36).slice(2, 12) + 'aaaaaa', bytes = s => new TextEncoder().encode(s).length, err = (code, message) => Promise.reject({ code, message });
  const room = name => {
    const ch = new BroadcastChannel('room-' + name), M = new Map(), subs = new Set(), mine = { peer: me, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: Object.freeze({}), updatedAt: Date.now() }; let left = false, due = 0, snap = Object.freeze([mine]), told = new Map(), queued = false, sent = 0;
    const deliver = () => { queued = false; if (left) return; const now = new Map(snap.map(p => [p.peer, p])), ch_ = { peers: snap, joined: [], left: [], updated: [] }; for (const [k, p] of now) { const o = told.get(k); if (!o) ch_.joined.push(p); else if (o !== p) ch_.updated.push(p); } for (const [k, p] of told) if (!now.has(k)) ch_.left.push(p); told = now; for (const f of subs) f(ch_); };
    const mark = () => { snap = Object.freeze([Object.freeze({ ...mine }), ...[...M.values()].map(x => x.p)]); if (!queued) { queued = true; setTimeout(deliver, 16); } };
    const send = () => { due = 0; if (!left) { sent++; ch.postMessage({ k: 'p', from: me, p: JSON.stringify(mine.presence) }); } };
    ch.onmessage = ({ data: d }) => { if (left) return; if (d.k === 'bye') { if (M.delete(d.from)) mark(); return; } if (d.k === 'hi') { send(); } const o = M.get(d.from); if (o && (d.k === 'hi' || o.s === d.p)) { o.t = Date.now(); return; } const s = d.p || '{}'; M.set(d.from, { s, t: Date.now(), p: Object.freeze({ peer: d.from, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: Object.freeze(JSON.parse(s)), updatedAt: Date.now() }) }); mark(); };
    const iv = setInterval(() => { if (left) return; send(); let g = false; for (const [k, x] of M) if (Date.now() - x.t > 9000) { M.delete(k); g = true; } if (g) mark(); }, 2500); ch.postMessage({ k: 'hi', from: me });
    return Object.freeze({ name, connected: () => !left, peers: () => snap,
      presence(patch) { if (left) return err('invalid_argument', 'left'); const m = { ...mine.presence }; for (const k in patch) if (patch[k] === null) delete m[k]; else m[k] = patch[k]; const n = bytes(JSON.stringify(m)); window.roomMax = Math.max(window.roomMax || 0, n); if (n > 4096) { window.roomOver = (window.roomOver || 0) + 1; return err('invalid_argument', 'over 4 KiB'); } mine.presence = Object.freeze(JSON.parse(JSON.stringify(m))); mark(); if (!due) due = setTimeout(send, 33); return Promise.resolve(); },
      emit: () => err('not_permitted', 'topic'), on: () => () => { }, onPeers(f) { subs.add(f); mark(); told = new Map(); return () => subs.delete(f); }, onConnection(f) { setTimeout(() => f(true), 0); return () => { }; },
      async leave() { if (left) return; left = true; clearInterval(iv); ch.postMessage({ k: 'bye', from: me }); subs.clear(); setTimeout(() => ch.close(), 50); }, get sent() { return sent; } });
  };
  const lobby = room('_lobby'), rooms = new Map(); const ns = Object.freeze({ ...lobby, async join(name) { if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) return err('invalid_argument', 'name'); const o = rooms.get(name); if (o?.connected()) return o; const r = room(name); rooms.set(name, r); return r; } });
  window.claude = Object.freeze({ use: async n => { await new Promise(f => setTimeout(f, 300)); return n === 'room' ? ns : null; } });
})();
