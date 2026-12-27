// San Corvo: load, title, play, pause, save.
import { Game } from './game/game.js';
import { Input } from './game/input.js';
import { Control } from './game/player.js';
import { Traffic } from './game/traffic.js';
import { Folk } from './game/npc.js';
import { Police } from './game/police.js';
import { Pickups } from './game/pickups.js';
import { Missions } from './game/missions.js';
import { Cine, drone } from './cine/cine.js';
import { Hud } from './ui/hud.js';
import { Touch } from './ui/touch.js';
import { Menu } from './ui/menu.js';
import { progress } from './core/assets.js';
import { ground, warp } from './world/layout.js';
import { clamp } from './core/m.js';
import { warm } from './game/warm.js';
import { DashCam } from './cam/dashcam.js';
import { Phone } from './phone/phone.js';
import { Online } from './ui/online.js';
import { Wardrobe } from './ui/wardrobe.js';
import { Shop } from './game/shop.js';
import { Jobs } from './game/jobs.js';
import { tidy } from './net/bytes.js';
const KEY = 'sancorvo1', app = document.getElementById('app'), cv = document.getElementById('cv'), load = document.getElementById('load');
/** set by the Windows program: its save file and a key for writing it */
const PC = window.SC_PC || null, host = m => window.chrome?.webview ? (window.chrome.webview.postMessage(m), true) : false;
const read = () => { if (PC?.save?.v) return PC.save; try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }, write = o => { const s = JSON.stringify(o); try { localStorage.setItem(KEY, s); } catch { } if (PC) fetch('save', { method: 'PUT', body: s, headers: { 'X-Key': PC.key }, keepalive: true }).catch(() => { }); };
const coarse = matchMedia('(pointer: coarse)').matches, phone = coarse && Math.min(screen.width, screen.height) < 700;
function guess() { try { const c = document.createElement('canvas').getContext('webgl2'), e = c.getExtension('WEBGL_debug_renderer_info'), r = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; c.getExtension('WEBGL_lose_context')?.loseContext(); if (/swiftshader|llvmpipe|software|basic render/i.test(r)) return 'low'; if (!coarse && /nvidia|radeon|geforce|rtx|gtx|apple m|arc/i.test(r)) return 'high'; } catch { } return 'mid'; }
const DEF = { q: '', all: 1, music: .8, voice: 1, sfx: 1, sens: 1, inv: 1, subs: 1, steer: 'arrows', rot: 0, dash: 0, name: '', ava: null };
export async function start(hot = {}) {
  if (window.SC_STOP) return;   // index.html has found that this browser cannot do it, and says so
  const st = hot?.v ? hot : read() || {}, set = { ...DEF, ...st.set }; if (!set.q) set.q = guess(); const q = new URLSearchParams(location.search); if (q.get('q')) set.q = q.get('q'); const g = window.game = new Game(cv, { quality: set.q, dpr: q.get('dpr') ? +q.get('dpr') : 0 });
  const bar = document.getElementById('lb'), txt = document.getElementById('lt'), T = 78; progress.onchange = p => { const k = clamp(p.done / Math.max(T, p.total)); bar.style.transform = `scaleX(${k})`; txt.textContent = Math.round(k * 100) + ' %'; };
  const fit = () => { const W = innerWidth, H = innerHeight, rot = !!set.rot && coarse && W < H; app.rot = rot; app.classList.toggle('rot', rot); const w = rot ? H : W, h = rot ? W : H; app.classList.toggle('tall', h > w * 1.05); if (g.pipe) g.resize(w, h); }; addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250)); fit();
  try { await g.load(); } catch (e) { console.error(e); progress.onchange = null; txt.textContent = 'Laden fehlgeschlagen. Prüfe die Verbindung und lade die Seite neu.'; load.classList.add('err'); throw e; }
  const hud = new Hud(g, app); hud.build(); g.input = new Input(cv, g); const dash = new DashCam(g, app), tel = new Phone(g, app), touch = new Touch(g, app), cine = new Cine(g, app), me = await g.person('milo', { hero: true, x: 0, y: 5, z: 80, name: 'Milo' }); me.friend = true; const ctl = new Control(g, me); g.control = ctl; new Traffic(g); new Folk(g); new Police(g); new Pickups(g); g.systems.push(g.traffic, g.folk, g.police, g.pickups); const mis = new Missions(g);
  const S = g.stats = { cash: 0, m: 0, packs: [], radio: 0, ...st.stats }; let started = !!st.stats; g.playing = false;
  const A = {
    set, saved: () => started && (S.m > 0 || S.free), opt(k, v) { set[k] = v; const a = g.audio.vol; if (['all', 'music', 'voice', 'sfx'].includes(k)) a[k] = v; else if (k === 'q') g.preset(v); else if (k === 'sens') g.input.sens = v; else if (k === 'inv') g.input.inv = v; else if (k === 'subs') hud.subs = !!v; else if (k === 'steer') touch.steerBy = v; else if (k === 'dash') dash.auto = v; else if (k === 'rot') { fit(); } save(); },
    full() { if (PC && host('full')) return; try { document.fullscreenElement ? document.exitFullscreen() : app.requestFullscreen({ navigationUI: 'hide' }).catch(() => { }); } catch { } }, exit() { save(); setTimeout(() => { if (!host('quit')) window.close(); }, 200); }, film(id) { menu.fid = id; this.pause('film'); }, way(p) { ctl.way = p; hud.way(p || mis.goalP, p ? '#d78bff' : undefined); },
    resume() { menu.hide(); g.paused = g.input.mute = false; g.audio.pause(false); g.input.flush(); if (g.input.mode === 'keys') g.input.lock(); g.playing = true; }, pause(p = 'pause') { if (!g.playing || g.paused || menu.open) return; if (g.net) g.input.mute = true; else g.paused = true; g.input.unlock(); touch.update(0); menu.show(p); },
    async go(a) {
      if (a === 'redo' || a === 'abort') { this.resume(); mis[a](); return; } if (a === 'quit') { g.paused = g.input.mute = false; g.audio.pause(false); menu.hide(); on.stop(); jobs.quit(); mis.stop(); save(); title(); return; }
      if (a === 'new' || a === 'free' || a === 'cont') this.play(a);
    },
    play(a) {
      return new Promise(done => { menu.hide(); if (g.input.mode === 'keys') g.input.lock(); hud.fade(1, .5, async () => { dr = null; if (a === 'new') { S.m = 0; S.cash = 0; S.packs = []; S.free = false; ctl.guns = { fist: 0 }; ctl.cur = 'fist'; g.player.armor = 0; } if (a === 'free') S.free = true; started = true; g.clock = 1 / 60 * 1; g.holdTime = false; hud.show = true; g.playing = true; g.audio.score(null); await mis.begin(a); save(); done(); }); });
    },
  };
  const save = g.save = () => { const own = g.jobs?.own, o = { v: 1, set, stats: { ...S, guns: ctl.pockets(), cur: ctl.cur, armor: Math.round(g.player.armor || 0), ...own } }; write(o); return o; }; if (S.guns) { ctl.guns = { fist: 0, ...S.guns }; ctl.wp = (ctl.wp?.dispose(), null); ctl.equip(S.cur in ctl.guns ? S.cur : 'fist'); } me.armor = S.armor || 0; for (const k of ['all', 'music', 'voice', 'sfx']) g.audio.vol[k] = set[k]; g.input.sens = set.sens; g.input.inv = set.inv; hud.subs = !!set.subs; touch.steerBy = set.steer; dash.auto = set.dash; g.audio.st = S.radio ?? 0; g.input.onMode = m => { app.classList.toggle('touch', m === 'touch'); hud.last = {}; if (hud.objS) hud.obj(hud.objS); }; g.input.onMode(g.input.mode);
  const menu = A.menu = new Menu(g, app, A), on = new Online(g, app, A), ward = new Wardrobe(g, app, A), shop = new Shop(g, app, A), jobs = new Jobs(g, app, A); let dr = null; g.app = A;
  function title() { g.playing = false; hud.show = false; hud.obj(''); hud.tip(''); hud.bar(''); g.input.unlock(); g.hour = 18.1; g.holdTime = true; g.rain = g.rainT = 0; dr = drone(g); ctl.lock = true; g.police.reset(); g.police.on = false; const [x, z] = warp(-30, 110), p = g.player; if (p.inCar) p.leave(true); if (p.rag) p.stopRag(.01); p.dead = false; p.hp = p.max; p.state = 'foot'; p.place(x, ground(x, z), z, 0); p.want.speed = 0; menu.show('title'); g.audio.score('title', { fade: 2 }); }
  if (window.claude?.hot?.snapshot) window.claude.hot.snapshot(save);
  if (PC) { g.audio.unlock(); setInterval(() => fetch('alive').catch(() => { }), 5000); }
  g.pickups.parcels(S.packs); title(); g.update(1 / 60); dr?.step(1 / 60); g.finishCamera(1 / 60); if (!q.has('cold')) await warm(g).catch(e => console.error('warm', e)); hud.f.v = 1; hud.fade(0, 1.4); load.classList.add('off'); setTimeout(() => load.remove(), 900); const room = tidy(q.get('raum')); if (room.length > 3) { on.code = room; on.why = ''; menu.show('net'); menu.stack = ['title']; }   // somebody sent a link
  // the system can take the graphics away (long time in the background, driver reset): save, come back, or offer to
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); save(); g.playing = false; g.audio.pause(true); const d = document.createElement('div'); d.id = 'lost'; d.innerHTML = '<p>Die Grafik wurde unterbrochen.</p><button class="go main">Neu laden</button>'; d.querySelector('button').onclick = () => location.reload(); setTimeout(() => app.append(d), 2500); }); cv.addEventListener('webglcontextrestored', () => location.reload());
  // film scenes last longer than a phone waits before it goes dark
  let awake = null; setInterval(async () => { if (!awake && g.playing && !g.paused && !document.hidden && navigator.wakeLock) try { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; }); } catch { awake = {}; } }, 4000);
  let last = 0; const loop = t => { requestAnimationFrame(loop); if (document.hidden) { last = t; return; } const dt = Math.min(.1, (t - last) / 1000 || .016); last = t; tick(dt); };
  const tick = g.tick = (dt, draw = true) => { menu.pad(); if (g.playing && !g.paused && !menu.open && (g.input.hit.pause || g.input.q.has('pause')) && !cine.on) { g.input.q.delete('pause'); A.pause(); } if (g.playing && !g.paused && g.input.hit.map && !cine.on) A.pause('map'); if (dr) { cine.on = false; } const eye = ward.on ? ward : shop.on ? shop : dr; g.dr = dr; g.update(dt); if (eye) { eye.step(dt); g.finishCamera(dt); } touch.update(dt); if (draw && (!g.paused || g.frame % 6 === 0 || draw === 2)) g.render(dt); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); if (dash.on) coarse ? dash.stop() : dash.film.hold(true); if (tel.cam.film) coarse ? tel.cam.cut() : tel.cam.film.hold(true); g.audio.pause(true, !coarse && on.vox.live); if (g.playing && !cine.on) A.pause(); } else if (!g.paused || cine.on) g.audio.pause(false); }); addEventListener('pagehide', () => { save(); on.net?.link?.close?.(); }); addEventListener('pageshow', e => { if (e.persisted && on.net) A.go('quit'); }); addEventListener('pointerdown', () => { g.audio.unlock(); g.audio.pause(false); }, true);
  if (!q.has('manual')) requestAnimationFrame(loop); window.READY = 1;
}
const H = window.claude?.hot; if (H?.ready) H.ready(start); else start(H?.data ?? {});
