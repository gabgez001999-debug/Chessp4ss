// Everything that was filmed or photographed: kept in the browser's own database, in memory where that is not allowed.
const PC = () => window.SC_PC || null;
export class Clips {
  constructor() { this.list = []; this.mem = new Map(); this.max = matchMedia('(pointer: coarse)').matches ? 350e6 : 900e6; this.ready = this.open(); this.saver = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null; }
  async open() {
    try { this.db = await new Promise((ok, no) => { const r = indexedDB.open('sancorvo-film', 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data'); }; r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error); }); this.list = [...await this.q('meta', 'readonly', s => s.getAll()), ...this.list].sort((a, b) => b.t - a.t); navigator.storage?.persist?.().catch?.(() => { }); } catch { this.db = null; }
  }
  q(store, mode, f) { return new Promise((ok, no) => { const t = this.db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || r?.error); }); }
  get size() { return this.list.reduce((n, c) => n + (c.size || 0), 0); }
  /** kind: dash, video, photo */
  async add(kind, blob, m = {}) {
    await Promise.race([this.ready, new Promise(f => setTimeout(f, 4000))]); const c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, t: Date.now(), size: blob.size, mime: blob.type, lock: 0, ...m }; this.list.unshift(c); let kept = false; if (this.db) try { await this.q('data', 'readwrite', s => s.put(blob, c.id)); await this.q('meta', 'readwrite', s => s.put(c)); kept = true; } catch { } if (!kept) { this.mem.set(c.id, blob); c.mem = 1; } await this.tidy(c); return c;
  }
  async blob(id) { if (this.mem.has(id)) return this.mem.get(id); try { return await this.q('data', 'readonly', s => s.get(id)) || null; } catch { return null; } }
  async del(id) { this.list = this.list.filter(c => c.id !== id); this.mem.delete(id); if (this.db) try { await this.q('data', 'readwrite', s => s.delete(id)); await this.q('meta', 'readwrite', s => s.delete(id)); } catch { } }
  async lock(id, v) { const c = this.list.find(c => c.id === id); if (!c) return; c.lock = v ? 1 : 0; if (this.db && !c.mem) try { await this.q('meta', 'readwrite', s => s.put(c)); } catch { } }
  /** like every dashcam: when the card is full the oldest unlocked film goes */
  async tidy(keep) { while (this.size > this.max) { const o = [...this.list].reverse().find(c => !c.lock && c !== keep); if (!o) return; await this.del(o.id); } }
  /** whether films can leave the game here: true, false, or null while that is still unknown */
  can() { if (!this.saver) return Promise.resolve(true); return Promise.race([this.saver.then(d => !!d), new Promise(f => setTimeout(() => f(null), 1500))]); }
  static name(c) { const d = new Date(c.t), z = n => String(n).padStart(2, '0'), e = /mp4/.test(c.mime) ? 'mp4' : /webm/.test(c.mime) ? 'webm' : /png/.test(c.mime) ? 'png' : 'jpg'; return `San Corvo ${{ dash: 'Dashcam', video: 'Video', photo: 'Foto' }[c.kind]} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.${e}`; }
  /** hand the file to the person: must run inside a tap. '' = done, else what went wrong */
  async save(c) {
    const b = await this.blob(c.id); if (!b) return 'Die Datei ist nicht mehr da.'; const n = Clips.name(c); if (this.saver) { const d = await this.saver; if (!d) return 'Speichern geht in dieser Ansicht nicht. Öffne das Spiel auf claude.ai.'; try { await d.save({ filename: n, data: b }); return ''; } catch (e) { return e?.code === 'declined' ? null : e?.code === 'rate_limited' ? 'Kurz warten und noch mal tippen.' : e?.code === 'host_unavailable' ? 'Diese App kann keine Dateien speichern. Öffne das Spiel im Browser.' : 'Speichern hat nicht geklappt.'; } }
    const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return '';
  }
}
/** film a canvas together with a sound stream. Feature by feature, because phones differ */
const KINDS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4D0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
export class Film {
  static get able() { return typeof MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function'; }
  static kind() { return KINDS.find(k => { try { return MediaRecorder.isTypeSupported(k); } catch { return false; } }) || ''; }
  constructor(cv, sound, { fps = 30, rate = 5e6 } = {}) {
    const s = this.s = cv.captureStream(fps); for (const t of sound?.getAudioTracks?.() || []) s.addTrack(t); const k = Film.kind(); this.parts = []; const o = { videoBitsPerSecond: rate, audioBitsPerSecond: 128000 }; if (k) o.mimeType = k; const m = this.m = new MediaRecorder(s, o); this.mime = (m.mimeType || k || 'video/mp4').split(';')[0]; m.ondataavailable = e => { if (e.data?.size) this.parts.push(e.data); }; this.done = new Promise(f => { m.onstop = f; }); m.onerror = () => { this.bad = true; }; this.t = 0; m.start(1000);
  }
  get size() { return this.parts.reduce((n, b) => n + b.size, 0); }
  hold(on) { try { if (on && this.m.state === 'recording') this.m.pause(); else if (!on && this.m.state === 'paused') this.m.resume(); } catch { } }
  /** some phones never report the end: take what is there after a while */
  async stop() { try { if (this.m.state !== 'inactive') this.m.stop(); } catch { } await Promise.race([this.done, new Promise(f => setTimeout(f, 3000))]); for (const t of this.s.getVideoTracks()) t.stop(); return this.parts.length ? new Blob(this.parts, { type: this.mime }) : null; }
}
