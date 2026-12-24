import * as T from 'three';
import { onKey, held, heldFor, axis, driveAxis, releaseAll, bindPad, isTouch } from './input.js';
import * as A from './audio.js';
import { World, rayBody, pointIn } from './physics.js';
import { buildWorld, ground, statics, syncProps, setView, night, setTime, props, breakProp, killProp, resetPlay, addProp, ring, surface } from './world.js';
import { Car, cars, carQuality, hooks, NAME, WR } from './car.js';
import { ViewModel, Cockpit, ITEMS } from './hands.js';
import * as D from './drops.js';
import * as fx from './fx.js';
import * as Y from './story.js';
import { film, filmTick, filmTaste, initFilm } from './cutscene.js';
import { MB, vcMat, clamp, lerp } from './mesh.js';

const $ = id => document.getElementById(id), V = () => new T.Vector3(), v1 = V(), v2 = V(), v3 = V(), v4 = V();
const store = { get(k) { try { return JSON.parse(localStorage.getItem('spielebox.' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('spielebox.' + k, JSON.stringify(v)); } catch (e) { /* privat */ } } };
let ui = 'lade', mode = 'frei', R, scene, cam, phys, vm, cockpit, clock = 0, last = 0, shake = 0, toastT = 0;
const P = { pos: V(), v: V(), yaw: 0, pitch: 0, car: null, hp: 100, hunger: 100, durst: 100, ammo: 12, cam: 0, step: 0, air: false, look: 0, lookV: 0, dead: 0, target: null, turn: 0, hurt: 0 };
const cs = { pos: V(), yaw: 0, off: V(), vel: V(), pv: V() };
const G = { next: 12, time: 0, gate: 0, score: 0, over: false, count: 0, boxT: 0 };

// ---------- Vollbild ----------
const el = document.documentElement, fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
let hadFs = false, fsTry = 0;
function wantFs() {
  A.unlock(); const f = el.requestFullscreen || el.webkitRequestFullscreen; fsTry++;
  const no = () => { if (ui !== 'tor') return; $('tor').classList.add('nein'); $('torText').textContent = 'Dein Browser lässt kein Vollbild zu.'; $('torKnopf').textContent = 'Ohne Vollbild weiter'; };
  if (!f) return no(); try { const r = f.call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(no); } catch (e) { no(); } setTimeout(() => { if (!fsEl()) no(); }, 1200);
}
function torOk() { if (ui !== 'tor') return; A.unlock(); if (fsEl() || $('tor').classList.contains('nein')) return pastGate(); wantFs(); }
let afterGate = 'menu'; function pastGate() { show(afterGate); }
const fsChange = () => { if (fsEl()) { hadFs = true; if (ui === 'tor') pastGate(); } else if (hadFs) { hadFs = false; if (ui === 'spiel') { afterGate = 'pause'; } else afterGate = ui === 'tor' ? afterGate : ui; $('tor').classList.remove('nein'); $('torText').textContent = 'Das Spiel läuft nur im Vollbild.'; $('torKnopf').textContent = 'Vollbild an'; show('tor'); } };
document.addEventListener('fullscreenchange', fsChange); document.addEventListener('webkitfullscreenchange', fsChange);

// ---------- Oberfläche ----------
let sel = 0;
function show(s) {
  const was = ui; ui = s; for (const k of ['tor', 'menu', 'kapitel', 'pause', 'ende']) $(k).hidden = k !== s; $('hud').hidden = s !== 'spiel'; document.body.dataset.ui = s; if (s !== 'spiel') { A.silence(); A.hush(); releaseAll(); } sel = 0; focus(0); if (s === 'menu' || s === 'kapitel') { if (Y.story.an) { Y.schlussStory(); start('frei', true); ui = s; } kapitelListe(); best(); cam.fov = 48; cam.updateProjectionMatrix(); }
  if (s === 'pause') grafikText(); if (s === 'spiel') { camFov(); if (was !== 'spiel') last = performance.now(); }
}
const btns = () => $(ui) ? [].slice.call($(ui).querySelectorAll('button:not([hidden]):not([disabled])')) : [];
function focus(d) { const b = btns(); if (!b.length) return; sel = (sel + d + b.length) % b.length; b.forEach((x, i) => x.classList.toggle('an', i === sel)); if (d) A.synth('menue'); }
function best() { const t = store.get('zeit'), s = store.get('crash'); $('bestZeit').textContent = t ? 'Bestzeit ' + fmt(t) : 'Noch keine Bestzeit'; $('bestCrash').textContent = s ? 'Rekord ' + s + ' Punkte' : 'Noch kein Rekord'; }
const fmt = t => Math.floor(t / 60) + ':' + ('0' + (t % 60).toFixed(1)).slice(-4);
const acts = { voll: torOk, frei: () => start('frei'), zeit: () => start('zeit'), crash: () => start('crash'), story: () => show('kapitel'), k1: () => kap(0), k2: () => kap(1), k3: () => kap(2), k4: () => kap(3), k5: () => kap(4), naechst: () => kap(Math.min(4, Y.story.kapitel + 1)), weiter: () => show('spiel'), auf: () => { if (P.car) P.car.flip(); show('spiel'); }, neu: () => { if (mode !== 'story') return start(mode); if (G.fertig) return kap(Y.story.kapitel); G.over = false; P.dead = 0; P.hp = 100; show('spiel'); Y.nochmal(); }, menu: () => show('menu'), grafik: () => { wahl = NAMEN[(NAMEN.indexOf(wahl) + 1) % 4]; store.set('grafik', wahl); setStufe(wahl === 'auto' ? (schwach ? 4 : 0) : WAHL[wahl]); grafikText(); } };
document.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) acts[b.dataset.a](); });
document.addEventListener('mouseover', e => { const b = e.target.closest('button[data-a]'); if (b) { const i = btns().indexOf(b); if (i >= 0 && i !== sel) { sel = i; focus(0); } } });
history.replaceState({ a: 1 }, ''); history.pushState({ a: 2 }, ''); addEventListener('popstate', () => { history.pushState({ a: 2 }, ''); back(); });
let backT = 0; function back() { const n = performance.now(); if (n - backT < 250) return; backT = n; if (ui === 'spiel') show('pause'); else if (ui === 'pause') show('spiel'); else if (ui === 'ende' || ui === 'kapitel') show('menu'); }
onKey((k, e) => {
  if (k === 'back') { if (e.fresh) back(); return; }
  if (ui === 'spiel') { if (e.fresh) gameKey(k); return; }
  if (!e.fresh && k === 'ok') return; if (k === 'up' || k === 'left') focus(-1); if (k === 'down' || k === 'right') focus(1);
  if (k === 'ok') { const b = btns()[sel]; if (b) acts[b.dataset.a](); } if (ui === 'menu' && e.fresh && '1234'.includes(k)) acts[['story', 'frei', 'zeit', 'crash'][k - 1]](); else if (ui === 'kapitel' && e.fresh && '12345'.includes(k) && k <= offen()) kap(k - 1);
});
function toast(t, s = 2.6) { $('meldung').textContent = t; $('meldung').classList.add('an'); toastT = s; }
let gangT; function gangAnzeige() { const e = $('gang'); e.classList.remove('neu'); void e.offsetWidth; e.classList.add('neu'); }

// ---------- Spielstart ----------
let gate;
const offen = () => clamp(store.get('kapitel') || 1, 1, 5);
function kapitelListe() { const n = offen(), f = store.get('kapitel') || 1; Y.KAPITEL.forEach((k, i) => { const b = $('k' + (i + 1)); b.disabled = i >= n; b.querySelector('strong').textContent = k.name; b.querySelector('small').textContent = i >= n ? 'Noch gesperrt' : i < f - 1 ? 'Geschafft' : k.was; }); $('bestStory').textContent = f > 5 ? 'Alle Kapitel geschafft' : f > 1 ? 'Weiter mit Kapitel ' + n : 'Fünf Kapitel mit Zwischenszenen'; }
function kap(k) { start('story', true); G.fertig = false; show('spiel'); Y.spiele(k); }
function start(m, quiet) {
  if (m !== 'story' && Y.story.an) Y.schlussStory(); $('mess').hidden = true; $('endeNaechst').hidden = true; $('endeNeu').textContent = 'Nochmal';
  mode = m; D.resetDrops(); fx.clearSkids(); resetPlay(m === 'crash'); G.over = false; G.time = m === 'crash' ? 120 : 0; G.gate = 0; G.score = 0; G.count = m === 'zeit' ? 3.99 : 0; G.next = m === 'frei' ? 9 : 1e9;
  cars.forEach(c => { c.armor = 1; if (c.lost) { c.lost.forEach(l => { c.scene.remove(l.h); phys.remove(l.b); }); c.lost = null; } c.driver = c.ai ? 'ki' : null; if (c.ai) { c.ai.i = c.ai.s; c.ai.stop = false; c.ai.fern = false; c.ai.f = undefined; } Object.assign(c.inp, { gas: 0, brake: 0, steer: 0, hand: 0 }); c.reset(); if (m === 'zeit' && c.ai && c.ai.dir < 0) { c.ai.stop = true; c.driver = null; c.body.pos.set(-370, ground.height(-370, 370) + 0.6, 370); } }); // im Rennen kein Gegenverkehr
  const c = cars[0]; if (m === 'zeit') { const p = ring[4], q = ring[5]; c.home = [p.x, p.z, Math.atan2(p.x - q.x, p.z - q.z)]; } else c.home = HOME.slice(); c.reset();
  Object.assign(P, { hp: 100, hunger: m === 'frei' ? 82 : 100, durst: m === 'frei' ? 78 : 100, ammo: 12, dead: 0, pitch: 0, hurt: 0, cam: P.cam }); vm.clear(); vm.tool = 'frei'; vm.empty = false; vm.anim = null; vm.show();
  gate.visible = m === 'zeit'; if (m === 'zeit') setGate(); enter(c, true); rahmenO = -1; $('modus').hidden = m === 'frei' || m === 'story'; if (quiet) return; show('spiel');
  toast(m === 'frei' ? 'Fahr los mit 2. Gleich fällt eine Kiste vom Himmel.' : m === 'zeit' ? 'Eine Runde, zwölf Tore.' : 'Zwei Minuten. Mach alles kaputt.', 4);
}
const HOME = [2.2, 30, 0];
function setGate() { const n = ring.length, i = (4 + Math.round((G.gate + 1) * n / 12)) % n, p = ring[i], q = ring[(i + 1) % n]; gate.position.set(p.x, ground.height(p.x, p.z), p.z); gate.rotation.y = Math.atan2(p.x - q.x, p.z - q.z); }
function finish(title, text, rec) { G.over = true; $('endeTitel').textContent = title; $('endeText').textContent = text; $('endeRekord').hidden = !rec; setTimeout(() => { if (ui === 'spiel' && G.over) show('ende'); }, 900); }

// ---------- Ein- und Aussteigen ----------
function enter(c, quiet) { if (c.driver === 'ki') { c.ai = Object.assign({}, c.ai, { stop: true }); } c.driver = 'spieler'; c.body.wake(); P.car = c; cockpit.attach(c); cs.yaw = yawOf(c); cs.pos.copy(c.body.pos); cs.off.set(0, 0, 0); cs.vel.set(0, 0, 0); cs.pv.copy(c.body.v); P.look = 0; if (!quiet) { A.synth('tuer'); A.play('achse', 0.35, 1.5, 0.35); } $('cockpit').hidden = false; camFov(); }
function exit() {
  const c = P.car; if (Math.abs(c.speed()) > 4) return toast('Erst anhalten, dann aussteigen.'); const b = c.body;
  for (const [x, z] of [[-1.55, 0.1], [1.55, 0.1], [0, 3], [0, -3.1]]) { b.toWorld(v1.set(x, 0, z), v2); if (blocked(v2, 0.33)) continue; P.pos.set(v2.x, ground.height(v2.x, v2.z, b.pos.y + 0.6), v2.z); P.yaw = yawOf(c); P.pitch = 0; P.v.set(0, 0, 0); c.driver = null; Object.assign(c.inp, { gas: 0, brake: 0, steer: 0, hand: 0 }); P.car = null; cockpit.attach(null); A.engine(800, 0, 0); A.silence(); A.synth('tuer'); $('cockpit').hidden = true; vm.cr = vm.cr.map((q, i) => i === 1 ? -0.46 : q); camFov(); return; }
  toast('Tür blockiert.');
}
const yawOf = c => { v1.set(0, 0, -1).applyQuaternion(c.body.q); return Math.atan2(-v1.x, -v1.z); }, near = [];
function blocked(p, r) { statics.near(p.x, p.z, r, near); for (const o of near) { if (o.y1 < p.y + 0.4) continue; v3.set(p.x, p.y + 0.5, p.z); if (o.r !== undefined ? Math.hypot(o.x - p.x, o.z - p.z) < o.r + r : pointIn({ x: o.x, z: o.z, c: o.c, s: o.s, hx: o.hx + r, hz: o.hz + r, y0: -99, y1: 999 }, v3, v4)) return true; } for (const c of cars) { c.body.toLocal(p, v3); if (Math.abs(v3.x) < 0.9 + r && Math.abs(v3.z) < 2.2 + r && Math.abs(v3.y) < 1.4) return true; } return false; }

function gameKey(k) {
  if (film.an) return filmTaste(k);
  if (P.dead || G.over) return;
  if (P.car) {
    if (k === '0' && mode === 'story' && Y.story.sitz) return toast('Jetzt nicht.'); if (k === '0') return mode === 'zeit' ? toast('Im Rennen bleibst du sitzen.') : exit(); if (k === '9') { P.cam = (P.cam + 1) % 2; camFov(); cs.yaw = yawOf(P.car); return; } if (k === 'ok' && P.car.upY() < 0.35 && P.car.body.v.length() < 3) P.car.flip(); return;
  }
  if (k === '0') { const c = nearCar(); return c ? vm.busy || enter(c) : toast('Kein Auto in der Nähe.'); }
  if (vm.busy) return;
  if (k === '3') { if (vm.item) return toast('Erst mit 1 ablegen.'); const L = ['frei', 'pistole', 'hammer'], t = L[(L.indexOf(vm.tool) + 1) % 3]; vm.switchTo(t); return toast({ frei: 'Hand', pistole: 'Pistole', hammer: 'Hammer' }[t], 1.2); }
  if (k === '1') { if (vm.item) { const i = vm.item; vm.clear(); eye(v1); fwd(v2); D.throwItem(i, v1.addScaledVector(v2, 0.45), v2.multiplyScalar(2).setY(0.6)); A.play('klick', 0.6, 0.6); } return; }
  if (k === '5' && !P.air) { P.v.y = 4.1; P.air = true; return; }
  if (k === 'ok') {
    if (vm.item) return use(); const t = P.target;
    if (t && t.kind === 'kiste') return vm.open(() => D.openCrate(t.c)); if (t && t.kind === 'ding') return vm.take(t.it.kind, () => D.takeItem(t.it));
    if (vm.tool === 'pistole') return fire(); if (vm.tool === 'hammer') return vm.swing(strike); vm.punch(() => strike(true));
  }
}
function use() {
  const k = vm.item, d = ITEMS[k], cb = () => { P.hunger = Math.min(100, P.hunger + (d.hunger || 0)); P.durst = Math.min(100, P.durst + (d.durst || 0)); P.hp = Math.min(100, P.hp + 8); };
  if (d.art === 'essen') vm.eat(cb); else if (d.art === 'trinken') vm.drink(cb); else vm.reload(() => { P.ammo = 12; vm.empty = false; toast('Nachgeladen: 12 Schuss', 1.6); });
}
function nearCar() { let b = null, bd = 3.4; for (const c of cars) { const l = c.body.toLocal(v1.copy(P.pos).setY(P.pos.y + 0.6), v2), d = Math.hypot(Math.max(0, Math.abs(l.x) - 0.88), Math.max(0, Math.abs(l.z) - 2.1)); if (d < bd && Math.abs(l.y) < 2) { bd = d; b = c; } } return bd < 1.7 ? b : null; }

// ---------- Schießen, Hämmern, Explosion ----------
const eye = o => o.set(P.pos.x, P.pos.y + 1.66, P.pos.z), fwd = o => o.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch));
function cast(o, d, max) {
  let best = max, hit = null; for (const b of phys.bodies) { if (v3.copy(b.pos).sub(o).dot(d) < -3) continue; const t = rayBody(b, o, d, best); if (t < best) { best = t; hit = { b }; } }
  for (let t = 0.3; t < best; t += 0.35) { v3.copy(o).addScaledVector(d, t); const h = ground.height(v3.x, v3.z, v3.y + 0.4); if (v3.y < h) { best = t; hit = { gnd: true }; break; } statics.near(v3.x, v3.z, 0.05, near); let s = null; for (const q of near) if (pointIn(q, v3, v4)) { s = q; break; } if (s) { best = Math.max(0, t - 0.2); hit = { s }; break; } }
  if (hit) { hit.t = best; hit.p = V().copy(o).addScaledVector(d, best); } return hit;
}
function fire() {
  if (P.ammo <= 0) { A.play('leer', 1, 1.3); vm.empty = true; return toast('Leer. Hol dir ein Magazin aus einer Kiste.'); }
  P.ammo--; vm.empty = P.ammo === 0; vm.shoot(); A.play('schuss', 1.3, 0.78 + Math.random() * 0.06); A.play('rumms', 0.7, 1.7); A.play('klick', 0.35, 1.8, 0.45); P.pitch = Math.min(1.2, P.pitch + 0.012);
  const o = eye(V()), d = fwd(V()); // leichte Zielhilfe, weil eine Fernbedienung grob zielt
  let bA = 0.055, bT = null; const tryT = p => { v3.copy(p).sub(o); const l = v3.length(); if (l > 45 || l < 0.5) return; const a = v3.divideScalar(l).angleTo(d); if (a < bA) { bA = a; bT = v3.clone(); } };
  for (const q of props) if (!q.dead && q.body && !q.d.tall) tryT(q.body.pos); for (const c of cars) if (!c.wheels[0].off && c.g.position.distanceTo(o) < 30) c.wheels.forEach(w => { if (!w.off) tryT(w.g.getWorldPosition(v4)); }); if (bT) d.copy(bT);
  const h = cast(o, d, 90); if (!h) return; const p = h.p;
  if (h.b && h.b.car) {
    const c = h.b.car; h.b.wake(); h.b.impulse(v1.copy(d).multiplyScalar(60), p); let done = false; c.wheels.forEach((w, i) => { if (!w.off && w.g.getWorldPosition(v2).distanceTo(p) < 0.42) { c.flat(i); done = true; } });
    if (!done) { h.b.toLocal(p, v2); const sd = v2; for (const [k, t] of [['g_vorn', sd.z < -0.05 && sd.z > -0.95], ['g_hinten', sd.z > 0.7], ['g_rechts', sd.x > 0], ['g_links', sd.x <= 0]]) if (sd.y > 0.3 && t && !c.parts[k].off) { c.breakGlass(c.parts[k]); done = true; break; } if (!done) { c.damage(sd.clone(), h.b.dirLocal(d, V()), 2.6); if (sd.z < -1) c.engine = Math.max(0, c.engine - 7); fx.sparks(p, null, 8); A.play(A.pick('hammer', 4), 0.6, 1.6); } }
  } else if (h.b) {
    const b = h.b; b.wake(); b.impulse(v1.copy(d).multiplyScalar(Math.min(9 * b.m, 34)), p); if (b.prop) { const q = b.prop; if (q.d.boom) pending.push(q); else if (q.d.glass) smash(q); else { fx.sparks(p, null, 5); q.d.wood ? A.synth('holz') : A.play(A.pick('hammer', 4), 0.6, 1.3); } } else if (b.crate) { A.synth('holz'); fx.shards(p, v1.set(0, 0, 0), 5, 0xb98652); }
  } else if (h.s) { if (h.s.prop) A.play(A.pick('hammer', 4), 0.5, 1.7); else A.play(A.pick('quer', 2), 0.5, 0.9 + Math.random() * 0.3); h.s.tree ? fx.shards(p, v1.set(0, 0, 0), 7, 0x8a6238) : fx.sparks(p, null, 6); for (let i = 0; i < 3; i++) fx.dust(p.x, p.y, p.z, 0xd9cdbb, 0.4); }
  else for (let i = 0; i < 5; i++) fx.dust(p.x, p.y, p.z, surface(p.x, p.z) ? 0x9a938a : 0xa58a63, 0.5);
}
function strike(fist) {
  const o = eye(V()), d = fwd(V()); let h = null; for (const a of [0, -0.25, -0.55]) { v2.copy(d); v2.y += a; v2.normalize(); h = cast(o, v2, fist === true ? 1.7 : 2.3); if (h && !h.gnd) break; } if (!h) return; const p = h.p, F = fist === true ? 0.3 : 1; shake = Math.max(shake, 0.12 * F);
  if (h.b && h.b.car) { const c = h.b.car; if (fist === true) return A.synth('tuer', 0.7); A.play(A.pick('hammer', 4), 1.2, 0.8 + Math.random() * 0.2); fx.sparks(p, null, 10); if (c.repair()) toast(c.dmg > 0 ? NAME[c.type] + ' repariert: ' + Math.round(100 - c.dmg) + ' %' : NAME[c.type] + ' ist wie neu', 1.6); else toast('Hier ist nichts kaputt.', 1.4); }
  else if (h.b) { const b = h.b; b.wake(); b.impulse(v1.copy(d).multiplyScalar(Math.min(5 * b.m, 120) * F).setY(20 * F), p); if (b.prop && b.prop.d.glass) smash(b.prop); else if (b.prop && b.prop.d.boom && F === 1 && Math.random() < 0.3) pending.push(b.prop); else if (b.crate) { A.synth('holz'); if (F === 1 && b.crate.state === 'zu') D.openCrate(b.crate); } else b.prop && !b.prop.d.wood ? A.play(A.pick('hammer', 4), F, 0.7) : A.synth('holz', F); }
  else if (h.s) { if (h.s.prop && F === 1 && h.s.breakP < 1000) breakProp(h.s.prop, p, v1.copy(d).multiplyScalar(5)); A.play(A.pick('hammer', 4), 0.8 * F, h.s.tree ? 0.45 : 0.9); fx.sparks(p, null, h.s.tree || F < 1 ? 0 : 7); } else { A.play('landen', 0.6 * F); fx.dust(p.x, p.y, p.z, 0xa58a63, 0.7); }
}
function smash(q) { fx.shards(q.body.pos, v1.set(0, 0, 0), 14, 0x4f9a48); A.synth('glas', 0.8); killProp(q); G.score += 5; }
const pending = []; // Explosionen erst nach dem Physikschritt
function explode(q) {
  if (q.dead) return; const p = q.body.pos.clone(); killProp(q); fx.boom(p); const l = p.distanceTo(cam.position); A.play('explosion', 1.6 / (1 + l * 0.02), 0.8); A.play('rumms', 1.4 / (1 + l * 0.02), 0.6); shake = Math.max(shake, 1.2 / (1 + l * 0.06)); G.score += 60;
  for (const b of phys.bodies) { v1.copy(b.pos).sub(p); const L = v1.length(); if (L > 9) continue; b.wake(); const f = 1 - L / 9; v1.divideScalar(L || 1); v1.y += 0.55; b.v.addScaledVector(v1, f * (b.car ? 6.5 : Math.min(16, 500 / b.m))); b.w.x += (Math.random() - 0.5) * f * (b.car ? 2 : 9); b.w.z += (Math.random() - 0.5) * f * (b.car ? 2 : 9); if (b.car) { v2.copy(v1).normalize().negate(); b.toLocal(v3.copy(p), v3); v3.x = clamp(v3.x, -0.86, 0.86); v3.y = clamp(v3.y, -0.2, 0.35); v3.z = clamp(v3.z, -2.1, 2.1); b.car.damage(v3.clone(), b.dirLocal(v2.negate(), V()), f * 13); } if (b.prop && b.prop.d.boom && !b.prop.dead && f > 0.3) setTimeout(() => pending.push(b.prop), 90 + Math.random() * 200); }
  const w = P.car ? P.car.body.pos : P.pos, L = w.distanceTo(p); if (L < 8) hurt((1 - L / 8) * (P.car ? 25 : 80));
}
function hurt(x) { if (P.dead || G.over || film.an) return; if (mode === 'story') x *= 0.45; P.hp -= x; P.hurt = Math.min(1, P.hurt + x / 30); if (P.hp <= 0) die('Du bist ohnmächtig geworden.'); }
function die(t) { P.hp = 0; if (mode === 'story') return Y.scheitert('Du bist ohnmächtig geworden.'); P.dead = 3.2; toast(t + ' Du wachst in der Stadt wieder auf.', 3.2); }
function revive() { if (P.car && P.car.engine > 0 && mode !== 'frei') { P.hp = 60; return; } if (P.car) { P.car.driver = null; P.car = null; cockpit.attach(null); A.silence(); $('cockpit').hidden = true; } P.pos.set(6.4, 0.2, 26); P.yaw = 0; P.pitch = 0; P.v.set(0, 0, 0); P.hp = 70; P.hunger = Math.max(P.hunger, 45); P.durst = Math.max(P.durst, 45); vm.clear(); const c = cars[0]; if (c.engine <= 0) { c.home = HOME.slice(); c.reset(); } camFov(); }

// ---------- Rückmeldungen der Autos ----------
const crashQ = { v: 0 }; let sndT = 0, thumpT = 0, scrapeV = 0;
function wire() {
  hooks.crash = (c, p, v, gnd) => { if (!gnd) Y.treffer(c, v); if (v > crashQ.v) { crashQ.v = v; crashQ.p = p.clone(); crashQ.c = c; crashQ.g = gnd; } };
  hooks.glass = (p, v, k = 1) => { const l = p ? p.distanceTo(cam.position) : 0; A.synth('glas', k / (1 + l * 0.05)); if (p) fx.shards(p, v, 16 * k); };
  hooks.shift = c => { if (c.driver !== 'spieler') return; A.play('schalten', 1.1, 0.92 + Math.random() * 0.12); if (c.gear > 0 && c.want > c.gear && c.rpm > 5200) { A.synth('ablassen', 1); if (Math.random() < 0.5) A.play('fehlzuendung', 0.4, 0.8, 0.14); } cockpit.shift(); gangAnzeige(); };
  hooks.detach = (p, v) => { const l = p.distanceTo(cam.position); A.play(A.pick('crash', 3), 0.8 / (1 + l * 0.05), 0.7); fx.sparks(p, null, 10); };
  hooks.thump = (c, v) => { if (clock - thumpT < 0.09) return; const l = c.g.position.distanceTo(cam.position); if (l > 40) return; thumpT = clock; A.synth('daempfer', clamp(v / 4, 0.15, 1) / (1 + l * 0.12)); };
  hooks.scrape = (p, c) => { if (c.driver === 'spieler') scrapeV = 1; if (Math.random() < 0.25) fx.sparks(p, null, 2); };
  hooks.tyre = p => { A.synth('reifen', 1 / (1 + p.distanceTo(cam.position) * 0.05)); for (let i = 0; i < 5; i++) fx.smoke(p, 0xe8e2d8, 0.7, 0.35); }; hooks.dead = c => { if (c.driver === 'spieler' && mode !== 'zeit' && mode !== 'story') toast('Motorschaden. Steig mit 0 aus und nimm den Hammer.', 4); };
  phys.onBreak = (o, p, v) => { breakProp(o.prop, p, v); G.score += 15; A.play(A.pick('hammer', 4), 1, 0.5); if (o.prop.kind === 'hydrant') o.prop.water = 9; };
}
function crashFx() {
  const q = crashQ; if (!q.v) return; const v = q.v, l = q.p.distanceTo(cam.position), k = 1 / (1 + l * 0.045), me = q.c === P.car; if (clock - sndT > 0.07 || v > 6) { sndT = clock; if (q.g) A.play('achse', clamp(v / 6, 0.2, 1.1) * k, 0.8); else { A.play(A.pick('crash', 3), clamp(v / 7, 0.18, 1.5) * k, 0.85 + Math.random() * 0.25); if (v > 5) A.play('crash_schwer', clamp(v / 12, 0.3, 1.4) * k, 0.85 + Math.random() * 0.2); if (v > 8) A.play('rumms', clamp(v / 12, 0.4, 1.4) * k, 0.8); } }
  if (!q.g || v > 3) { fx.sparks(q.p, null, Math.min(26, v * 2 | 0)); if (v > 6) for (let i = 0; i < 6; i++) fx.smoke(q.p, 0xb8aea2, 1.3, 0.35); } if (me) { shake = Math.max(shake, clamp(v / 11, 0.1, 1.4)); if (v > 8) hurt((v - 8) * 3); } q.v = 0;
}

// ---------- Zu Fuß ----------
function walk(dt) {
  const f = axis('down', 'up'), tn = axis('6', '4'), st = axis('left', 'right'), look = axis('8', '2'); const run = heldFor('up') > 0.9; P.turn = lerp(P.turn, tn, Math.min(1, dt * (tn ? 5 : 14))); P.yaw += P.turn * dt * 2.05; P.pitch = clamp(P.pitch + look * dt * 1.15, -1.25, 1.2); if (!look && f && Math.abs(P.pitch) > 0.02) P.pitch *= 1 - dt * 0.5;
  const sp = f > 0 ? (run ? 5.6 : 3.3) : 2.4, l = Math.hypot(f, st) || 1, sx = -Math.sin(P.yaw) * f / l + Math.cos(P.yaw) * st / l, sz = -Math.cos(P.yaw) * f / l - Math.sin(P.yaw) * st / l, k = Math.min(1, dt * (P.air ? 2 : 11)); P.v.x += (sx * sp - P.v.x) * k; P.v.z += (sz * sp - P.v.z) * k; P.v.y -= 9.81 * dt; P.pos.addScaledVector(P.v, dt);
  // Hindernisse
  statics.near(P.pos.x, P.pos.z, 0.34, near); for (const o of near) { if (o.y1 < P.pos.y + 0.35 || o.y0 > P.pos.y + 1.7) continue; if (o.r !== undefined) { const dx = P.pos.x - o.x, dz = P.pos.z - o.z, d = Math.hypot(dx, dz) || 1, m = o.r + 0.33; if (d < m) { P.pos.x += dx / d * (m - d); P.pos.z += dz / d * (m - d); } } else { const dx = P.pos.x - o.x, dz = P.pos.z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c, ex = o.hx + 0.33 - Math.abs(lx), ez = o.hz + 0.33 - Math.abs(lz); if (ex > 0 && ez > 0) { let mx = 0, mz = 0; if (ex < ez) mx = ex * (Math.sign(lx) || 1); else mz = ez * (Math.sign(lz) || 1); P.pos.x += mx * o.c + mz * o.s; P.pos.z += -mx * o.s + mz * o.c; } } }
  let floor = ground.height(P.pos.x, P.pos.z, P.pos.y + 0.45);
  for (const b of phys.bodies) { const R = b.rad + 0.5; if (b.debris || Math.abs(b.pos.x - P.pos.x) > R || Math.abs(b.pos.z - P.pos.z) > R) continue; const lp = b.toLocal(v1.set(P.pos.x, Math.max(P.pos.y + 0.5, Math.min(b.pos.y, P.pos.y + 1.6)), P.pos.z), v2).sub(b.off), H = b.half; const ex = H.x + 0.3 - Math.abs(lp.x), ez = H.z + 0.3 - Math.abs(lp.z); if (ex <= 0 || ez <= 0 || Math.abs(lp.y) > H.y + 0.35) continue; if (ex < ez) v3.set(ex * (Math.sign(lp.x) || 1), 0, 0); else v3.set(0, 0, ez * (Math.sign(lp.z) || 1)); v3.applyQuaternion(b.q); v3.y = 0; const rel = v4.copy(b.v).sub(P.v).dot(v3) / (v3.length() || 1); P.pos.add(v3); if (b.m < 60 && v3.lengthSq() > 1e-6) { b.wake(); b.v.addScaledVector(v3.normalize(), -Math.min(1.4, 26 / b.m)); } else if (b.car && rel > 3) { hurt(rel * 5); P.v.addScaledVector(v3.normalize(), rel); P.v.y = 3; A.play('landen', 1.2); } }
  if (P.pos.y <= floor) { if (P.air && P.v.y < -3) { A.play('landen', clamp(-P.v.y / 8, 0.3, 1)); if (P.v.y < -9) hurt((-P.v.y - 9) * 8); } P.pos.y = P.pos.y < floor - 0.02 && !P.air ? lerp(P.pos.y, floor, Math.min(1, dt * 18)) : floor; P.v.y = 0; P.air = false; } else if (P.pos.y > floor + 0.25) P.air = true; else if (!P.air) { P.pos.y = floor; P.v.y = 0; }
  const h = Math.hypot(P.v.x, P.v.z); if (!P.air && h > 0.6) { P.step += h * dt; if (P.step > 1.45) { P.step = 0; A.play(A.pick('schritt', 4), surface(P.pos.x, P.pos.z) ? 0.8 : 0.45, surface(P.pos.x, P.pos.z) ? 1 : 0.7); } } P.pos.x = clamp(P.pos.x, -385, 385); P.pos.z = clamp(P.pos.z, -385, 385);
  // Kamera
  eye(cam.position); cam.position.y += Math.sin(vm.bob * 2) * 0.022 * Math.min(1, h / 3); cam.rotation.set(P.pitch + shake * (Math.random() - 0.5) * 0.05, P.yaw + shake * (Math.random() - 0.5) * 0.05, 0, 'YXZ');
  // Was liegt vor mir?
  let bt = null, bs = 1e9; const dir = fwd(V()), e = eye(V()), chk = (p, max, o, w = 1) => { v3.copy(p).sub(e); const dy = v3.y; v3.y = 0; const d = v3.length(); if (d > max || dy < -2.4 || dy > 1) return; const a = Math.abs(Math.atan2(v3.x * dir.z - v3.z * dir.x, v3.x * dir.x + v3.z * dir.z)); if (d > 0.7 && a > 0.75) return; const s = (d * 0.35 + a * 2) * w; if (s < bs) { bs = s; bt = o; } };
  if (!vm.item) { for (const c of D.crates) { if (c.state === 'zu') chk(c.body.pos, 2.1, { kind: 'kiste', c, p: c.body.pos }); else if (c.open > 0.9) for (const it of c.items) chk(D.itemPos(it), 2.1, { kind: 'ding', it, p: it.m.position }); } for (const it of D.loose) if (it.body.v.lengthSq() < 4) chk(it.body.pos, 1.9, { kind: 'ding', it, p: it.body.pos }); } P.target = bt;
}

// ---------- Fahren ----------
function drive(dt) {
  const c = P.car, I = c.inp, b = c.body, go = !(G.count > 0.99) && !G.over && !P.dead; I.gas = go ? driveAxis() : 0; I.brake = held('5') || !go ? 1 : 0; I.hand = held('3') ? 1 : 0; I.steer = axis('6', '4'); A.horn(held('7')); if (I.gas || I.steer) b.wake();
  const v = c.speed(), first = P.cam === 0; P.lookV = axis('right', 'left'); const back = held('down'); P.look = lerp(P.look, back ? Math.PI * (P.look < 0 ? -0.85 : 0.85) : P.lookV * 1.25, Math.min(1, dt * 9));
  A.engine(c.engine > 0 ? c.rpm + (c.engine < 40 ? Math.random() * 500 : 0) : 0, c.load, c.engine > 0 ? 0.62 : 0, first); const onA = c.wheels.some(w => w.ground && w.sf === 1); const av = Math.abs(v); A.loops.quietsch.set(c.onGround && onA ? clamp(c.slip * 0.5, 0, 0.6) : 0, 0.85 + clamp(av / 60, 0, 0.35)); A.loops.rollen.set(c.onGround ? clamp(av / 45, 0, 0.5) * (onA ? 0.5 : 1.1) : 0, clamp(0.5 + av / 40, 0.5, 1.4)); const rim = c.wheels.some(w => w.off || (w.flat && w.ground)); A.loops.metall.set(scrapeV > 0.05 || (rim && av > 1.5) ? clamp(av / 14, 0, 0.5) * Math.max(scrapeV, rim ? 0.5 : 0) : 0, 0.9); scrapeV *= 1 - Math.min(1, dt * 9);
  // Kopf reagiert auf Beschleunigung
  v1.copy(b.v).sub(cs.pv).divideScalar(Math.max(dt, 0.004)); cs.pv.copy(b.v); if (v1.lengthSq() > 90000) v1.setLength(300); b.dirLocal(v1, v2); cs.vel.addScaledVector(v2, -dt * 0.22).addScaledVector(cs.off, -dt * 130).multiplyScalar(Math.max(0, 1 - dt * 13)); cs.off.addScaledVector(cs.vel, dt); cs.off.x = clamp(cs.off.x, -0.13, 0.13); cs.off.y = clamp(cs.off.y, -0.07, 0.06); cs.off.z = clamp(cs.off.z, -0.16, 0.12);
  if (first) {
    b.toWorld(v1.set(-0.36 + cs.off.x + Math.sin(P.look) * -0.06, (c.type === 'coupe' ? 0.56 : 0.6) + cs.off.y, 0.17 + cs.off.z), cam.position); cam.quaternion.copy(b.q).multiply(q1.setFromEuler(e1.set(-0.045 + cs.off.y * 0.5 + shake * (Math.random() - 0.5) * 0.09, P.look + c.steer * 0.14 + shake * (Math.random() - 0.5) * 0.09, -cs.off.x * 0.35, 'YXZ')));
  } else {
    v1.set(0, 0, -1).applyQuaternion(b.q); let y = Math.atan2(-v1.x, -v1.z); const vh = Math.hypot(b.v.x, b.v.z); if (vh > 5 && v > 0) y += angle(Math.atan2(-b.v.x, -b.v.z) - y) * 0.45; cs.yaw += angle(y - cs.yaw) * Math.min(1, dt * 4.5); cs.pos.lerp(b.pos, Math.min(1, dt * 18)); const Y = cs.yaw + P.look * 1.15, D_ = 5.6 + clamp(av / 30, 0, 1) * 1.6; cam.position.set(cs.pos.x + Math.sin(Y) * D_, cs.pos.y + 1.75, cs.pos.z + Math.cos(Y) * D_);
    for (let i = 0; i < 6; i++) { statics.near(cam.position.x, cam.position.z, 0.3, near); if (!near.some(o => o.wall && pointIn({ x: o.x, z: o.z, c: o.c, s: o.s, hx: o.hx + 0.3, hz: o.hz + 0.3, y0: -9, y1: o.y1 }, cam.position, v3))) break; cam.position.x = lerp(cam.position.x, cs.pos.x, 0.2); cam.position.z = lerp(cam.position.z, cs.pos.z, 0.2); }
    cam.position.y = Math.max(cam.position.y, ground.height(cam.position.x, cam.position.z) + 0.6); cam.lookAt(v2.set(b.pos.x, cs.pos.y + 0.75, b.pos.z)); cam.rotateZ(shake * (Math.random() - 0.5) * 0.05); cam.rotateX(shake * (Math.random() - 0.5) * 0.05);
  }
  P.pos.copy(b.pos);
}
const q1 = new T.Quaternion(), e1 = new T.Euler(), angle = a => Math.atan2(Math.sin(a), Math.cos(a));
function camFov() { cam.fov = P.car ? (P.cam === 0 ? 66 : 58) : 64; cam.near = P.car && P.cam === 0 ? 0.05 : 0.12; cam.updateProjectionMatrix(); }

// ---------- Regeln ----------
let rahmenO = -1;
function rules(dt) {
  toastT -= dt; if (toastT < 0) $('meldung').classList.remove('an'); P.hurt = Math.max(0, P.hurt - dt * 1.3); const ro = P.dead ? clamp((3.2 - P.dead) * 0.7, 0, 1) : P.hurt * 0.55; if (ro !== rahmenO) { rahmenO = ro; $('rahmen').style.opacity = ro; $('rahmen').hidden = ro <= 0; } $('rahmen').classList.toggle('tot', !!P.dead);
  if (P.dead) { P.dead -= dt; if (P.dead <= 0) { P.dead = 0; revive(); } return; }
  if (mode === 'frei') {
    const run = !P.car && heldFor('up') > 0.9 ? 1.7 : 1; P.hunger = Math.max(0, P.hunger - dt * 0.23 * run); P.durst = Math.max(0, P.durst - dt * 0.31 * run); if (P.hunger <= 0 || P.durst <= 0) { P.hp -= dt * 1.6; if (P.hp <= 0) die(P.hunger <= 0 ? 'Vor Hunger umgekippt.' : 'Verdurstet.'); } else if (P.hunger > 50 && P.durst > 50) P.hp = Math.min(100, P.hp + dt * 0.7);
    if ((G.next -= dt) < 0) { G.next = 38 + Math.random() * 22; if (D.crates.length < 4) { D.dropCrate(P.pos.x, P.pos.z, true); toast('Eine Kiste kommt runter. Folge dem orangen Rauch.', 4); } }
  } else if (mode === 'story') { P.hp = Math.min(100, P.hp + dt * 1.2); if (!G.over) Y.storyTick(dt); }
  else if (mode === 'zeit' && !G.over) {
    if (G.count > 0) { const a = Math.floor(G.count); G.count -= dt; const b = Math.floor(G.count); if (a !== b || a === 3 && !G.said) { G.said = true; $('zahl').textContent = b > 0 ? b : b === 0 ? 'Los!' : ''; A.synth('signal', b === 0 ? 2 : 1); } if (G.count <= 0) { $('zahl').textContent = ''; G.said = false; } } if (G.count < 1) G.time += dt;
    v1.copy(P.pos).sub(gate.position); const y = gate.rotation.y, lz = v1.x * Math.sin(y) + v1.z * Math.cos(y), lx = v1.x * Math.cos(y) - v1.z * Math.sin(y); if (Math.abs(lz) < 3 && Math.abs(lx) < 6.5) { A.synth('signal', 1.4); if (++G.gate >= 12) { const o = store.get('zeit'), r = !o || G.time < o; if (r) store.set('zeit', +G.time.toFixed(2)); finish('Ziel', 'Deine Zeit: ' + fmt(G.time), r); gate.visible = false; } else setGate(); } if (P.car && P.car.engine <= 0 && !G.over) finish('Motorschaden', 'Das Rennen ist vorbei.', false); $('modus').textContent = fmt(G.time) + '   Tor ' + Math.min(12, G.gate + 1) + ' von 12';
  } else if (mode === 'crash' && !G.over) {
    G.time -= dt; let s = G.score; for (const c of cars) s += c.score * (c === P.car ? 1 : 3); for (const p of props) if (p.body && !p.dead && !p.cnt && p.body.v.lengthSq() > 16) { p.cnt = true; G.score += 10; } G.total = Math.round(s); $('modus').textContent = fmt(Math.max(0, G.time)) + '   ' + G.total + ' Punkte'; if (G.time <= 0) { const o = store.get('crash') || 0, r = G.total > o; if (r) store.set('crash', G.total); finish('Zeit um', G.total + ' Punkte Schaden angerichtet', r); }
  }
}
// ---------- Anzeige ----------
const cache = {}; const set = (id, t) => { if (cache[id] !== t) { cache[id] = t; $(id).textContent = t; } }, wid = (id, x) => { const t = Math.round(x); if (cache[id] !== t) { cache[id] = t; $(id).style.transform = 'scaleX(' + t / 100 + ')'; $(id).parentNode.classList.toggle('knapp', t < 25); } };
let bildN = 0, hudT = 0, legend = '';
const LEG = { auto: [['2', 'Gas'], ['8', 'Rückwärts'], ['5', 'Bremse'], ['4', 'Links'], ['6', 'Rechts'], ['3', 'Handbremse'], ['7', 'Hupe'], ['9', 'Kamera'], ['0', 'Aussteigen']], fuss: [['↑ ↓', 'Gehen'], ['← →', 'Seitlich gehen'], ['4 6', 'Links, rechts schauen'], ['2 8', 'Hoch, runter schauen'], ['3', 'Werkzeug'], ['5', 'Springen']] };
function hud(dt) {
  if ((hudT -= dt) > 0) return; hudT = 0.066; const c = P.car; wid('hp', P.hp); wid('hu', P.hunger); wid('du', P.durst);
  if (c) { set('kmh', String(Math.round(Math.abs(c.speed()) * 3.6))); set('gang', c.gear < 0 ? 'R' : String(c.gear)); wid('rpm', c.rpm / 70); $('rpm').parentNode.classList.toggle('rot', c.rpm > 6000); if ((bildN = (bildN + 1) % 2) === 0) diagram(c); }
  const t = P.target; let a = ''; if (c) { if (c.upY() < 0.35 && c.body.v.length() < 3) a = 'OK|Auto umdrehen'; else if (c.engine <= 0) a = '0|Aussteigen und mit dem Hammer reparieren'; } else if (!vm.busy) { if (vm.item) { const d = ITEMS[vm.item]; a = 'OK|' + d.name + (d.art === 'essen' ? ' essen' : d.art === 'trinken' ? ' trinken' : ' einlegen') + '|1|Fallen lassen'; } else if (t) a = 'OK|' + (t.kind === 'kiste' ? 'Kiste auspacken' : ITEMS[t.it.kind].name + ' nehmen'); else { const n = nearCar(); if (n) a = (vm.tool === 'hammer' && !n.pristine ? 'OK|Reparieren|' : '') + '0|Einsteigen'; else if (vm.tool === 'pistole') a = 'OK|Schießen'; else if (vm.tool === 'hammer') a = 'OK|Zuschlagen'; } }
  if (cache.aktion !== a) { cache.aktion = a; const e = $('aktion'); e.textContent = ''; e.hidden = !a; const q = a.split('|'); for (let i = 0; i + 1 < q.length; i += 2) { const k = document.createElement('kbd'), s = document.createElement('span'); k.textContent = q[i]; s.textContent = q[i + 1]; e.append(k, s); } }
  const l = c ? 'auto' : 'fuss'; if (l !== legend) { legend = l; const e = $('tasten'); e.textContent = ''; for (const [k, s] of LEG[l]) { const d = document.createElement('div'), b = document.createElement('kbd'); b.textContent = k; d.append(b, s); e.append(d); } e.classList.remove('leise'); clearTimeout(legT); legT = setTimeout(() => e.classList.add('leise'), 14000); }
  const w = !c && vm.tool === 'pistole'; $('muni').hidden = !w; if (w) set('muniZ', String(P.ammo)); $('kreuz').hidden = !!c || vm.busy; $('ueber').hidden = mode !== 'frei';
  // Wegweiser zur nächsten Kiste bzw. zum nächsten Tor
  let g = null, bd = 1e9; const zi = mode === 'story' && Y.story.ziel; if (zi) { g = zi; bd = Math.hypot(zi.x - P.pos.x, zi.z - P.pos.z); } else if (mode === 'frei') for (const k of D.crates) { if (k.state === 'offen') continue; const d = k.body.pos.distanceTo(P.pos); if (d < bd) { bd = d; g = k.body.pos; } } else if (mode === 'zeit' && gate.visible) { g = gate.position; bd = g.distanceTo(P.pos); } const m = $('weg'); if (!g || bd < 3) m.hidden = true; else { m.hidden = false; v1.copy(g); v1.y += zi ? 0.6 : mode === 'zeit' ? 5 : 1.2; v1.project(cam); let x = v1.x, y = v1.y; if (v1.z > 1) { x = -x; y = -1; x = x < 0 ? -1 : 1; } x = clamp(x, -0.68, 0.86); y = clamp(y, -0.35, 0.74); m.style.transform = `translate(-50%,-50%) translate(${((x * 0.5 + 0.5) * innerWidth).toFixed(0)}px,${((0.5 - y * 0.5) * innerHeight).toFixed(0)}px)`; set('wegT', (zi ? zi.t + ' ' : mode === 'zeit' ? 'Tor ' : 'Kiste ') + Math.round(bd) + ' m'); }
}
let legT, dctx; function diagram(c) { // Schadensbild von oben mit den vier Stoßdämpfern
  dctx = dctx || $('bild').getContext('2d'); const x = dctx, col = (P, m) => P.off ? null : (h => h > 0.75 ? '#f2eee6' : h > 0.4 ? '#ffcc00' : '#ff5a3c')(P.hp / m); x.clearRect(0, 0, 150, 190); const pt = c.parts, f = (k, X, Y, W, H) => { const q = col(pt[k], pt[k].max); if (q) { x.fillStyle = q; x.fillRect(X, Y, W, H); } else { x.strokeStyle = '#ff5a3c'; x.lineWidth = 2; x.strokeRect(X + 1, Y + 1, W - 2, H - 2); } };
  f('stossV', 46, 10, 58, 9); f('haube', 49, 22, 52, 40); f('tuerL', 44, 68, 9, 48); f('tuerR', 97, 68, 9, 48); f('klappe', 49, 142, 52, 25); f('stossH', 46, 170, 58, 9); x.fillStyle = 'rgba(242,238,230,.35)'; x.fillRect(57, 66, 36, 72); x.fillStyle = c.engine > 60 ? '#1f7a4d' : c.engine > 25 ? '#d08a00' : '#c1121c'; x.fillRect(63, 32, 24, 20);
  c.wheels.forEach((w, i) => { const L = i % 2 === 0, X = L ? 28 : 110, Y = i < 2 ? 28 : 126; if (!w.off) { x.fillStyle = w.flat ? '#ff5a3c' : '#0d1113'; x.fillRect(X, Y, 12, 30); x.strokeStyle = '#f2eee6'; x.lineWidth = 1.5; x.strokeRect(X, Y, 12, 30); } const bx = L ? 8 : 132, k = clamp(w.c / 0.26, 0, 1); x.fillStyle = 'rgba(242,238,230,.25)'; x.fillRect(bx, Y - 6, 9, 42); x.fillStyle = k > 0.78 ? '#ff5a3c' : '#ffcc00'; x.fillRect(bx, Y - 6 + 42 * (1 - k), 9, 42 * k); });
}

// ---------- Bildschleife mit automatischer Auflösung ----------
// Stufen: [Detail, Auflösung]. Automatik geht so weit runter, bis es flüssig ist.
const STUFEN = [[2, 1], [2, 0.8], [1, 0.8], [1, 0.67], [0, 0.6], [0, 0.5], [0, 0.4]], WAHL = { auto: 'Automatisch', hoch: 0, mittel: 3, niedrig: 5 }, NAMEN = ['auto', 'hoch', 'mittel', 'niedrig'];
const schwach = /Android/i.test(navigator.userAgent) || (navigator.hardwareConcurrency || 4) <= 4;
let wahl = store.get('grafik') || 'auto', stufe = store.get('stufe'), fT = 0, fN = 0, ziel = 58, vorher = 0, gut = 0, ruhe = 2, hochVerbot = 0, base = 1; export const stats = { fps: 0 };
if (typeof stufe !== 'number' || !STUFEN[stufe]) stufe = schwach ? 4 : 0;
function setStufe(n) { stufe = clamp(n, 0, STUFEN.length - 1); const q = STUFEN[stufe][0]; setView(q); carQuality(q); resize(); ruhe = 1; vorher = 0; if (wahl === 'auto') store.set('stufe', stufe); }
function grafikText() { $('grafik').textContent = 'Grafik: ' + { auto: 'Automatisch', hoch: 'Hoch', mittel: 'Mittel', niedrig: 'Niedrig' }[wahl]; $('fps').textContent = stats.fps ? 'Zuletzt ' + Math.round(stats.fps) + ' Bilder pro Sekunde' : ''; }
function resize() { const w = innerWidth, h = innerHeight; base = Math.min(devicePixelRatio || 1, 1.5, 1920 / w); const k = Math.max(Math.min(base * STUFEN[stufe][1], 1920 / w), Math.min(base, 480 / w)); R.setPixelRatio(k); R.setSize(w, h, false); cam.aspect = vm.cam.aspect = w / h; cam.updateProjectionMatrix(); vm.cam.updateProjectionMatrix(); fx.setFxHeight(h * k); }
function adapt(dt) {
  fT += dt; fN++; if (fT < 1.2) return; const f = stats.fps = fN / fT; fT = fN = 0; if (wahl !== 'auto') return; if (ruhe > 0) { ruhe--; return; }
  // Fernseher mit 50 Hz: mehr als 50 geht nicht, also dort zufrieden sein
  if (vorher && f > 46 && f < 51.5 && Math.abs(f - vorher) < 1.5) ziel = 48;
  if (f < ziel - 3 && stufe < STUFEN.length - 1) { const n = stufe + (f < 32 ? 2 : 1); gut = 0; hochVerbot = 40; setStufe(n); vorher = f; } else if (f >= ziel - 1 && stufe > 0) { if (hochVerbot > 0) hochVerbot--; else if (++gut > 8) { gut = 0; hochVerbot = 60; setStufe(stufe - 1); } } else gut = 0;
}
// Physik in gleich großen Teilschritten pro Bild: kein Zittern zwischen Bild und Bewegung
function sim(dt) {
  const d = Math.min(dt, 0.05), n = clamp(Math.ceil(d * 115), 1, 6), h = d / n; for (let i = 0; i < n; i++) phys.step(h); while (pending.length) { const q = pending.shift(); if (!q.dead) explode(q); } crashFx();
}
function carFx(c, dt) {
  const d = c.g.position.distanceTo(cam.position); if (d > 90) return; const f = P.cam === 0 && c === P.car; if (c.engine < 60 && c.driver || c.engine <= 0) { const k = 1 - c.engine / 60; if (Math.random() < dt * (4 + k * 16)) { c.body.toWorld(v1.set(f ? 0.3 : 0, 0.42, -1.4), v2); fx.smoke(v2, c.engine > 25 ? 0xe9e6e0 : 0x37322f, 0.8 + k, f ? 0.16 : 0.35, 1.3); } if (c.engine <= 0 && c.dmg > 85 && Math.random() < dt * 22) { c.body.toWorld(v1.set((Math.random() - 0.5) * 0.7, 0.35, -1.4), v2); fx.puff(v2.x, v2.y, v2.z, 0, 1.6, 0, 0.45, 0.35, 0.2, Math.random() < 0.5 ? 0xff8a1f : 0xffd873, 0.8); } }
  const sp = Math.abs(c.speed()); for (const w of c.wheels) { if (!w.ground || w.off || !w.p && w.px === undefined) { w.sk = null; continue; } if (w.sf === 1) { if (w.slip > 0.25 && !c.body.sleep) { fx.skidmark(w, w.px, w.py, w.pz, c.body.v.x, c.body.v.z); if (Math.random() < dt * 22 * Math.min(1.5, w.slip)) fx.dust(w.px, w.py, w.pz, 0xe8e2da, 0.9); } else w.sk = null; } else { w.sk = null; if (sp > 4 && Math.random() < dt * Math.min(18, sp * 0.8)) fx.dust(w.px, w.py, w.pz, w.sf === 2 ? 0xc6a87a : 0xa99a62, 1.1); } }
}
let orbit = 2.2;
export function tick(dt) {
  const echt = dt; if (film.an) dt *= film.slow; clock += dt; const play_ = ui === 'spiel';
  if (play_ || ui === 'menu' || ui === 'kapitel' || ui === 'ende') { const bodies = phys.bodies.filter(b => b.car); for (const c of cars) { if (c.ai) c.ai.cam = c.ai.v ? null : cam.position; c.think(dt, bodies); } sim(dt); }
  if (play_ && film.an) { filmTick(echt); A.musicTick(); toastT -= echt; }
  else if (play_) { shake = Math.max(0, shake - dt * 2.4); if (P.car) drive(dt); else walk(dt); vm.update(dt, P.car ? 0 : Math.hypot(P.v.x, P.v.z), P.turn, axis('8', '2')); rules(dt); }
  else if (ui === 'menu' || ui === 'kapitel' || ui === 'lade' || ui === 'tor') { orbit += dt * 0.09; const b = cars[0].body.pos, w = innerWidth / innerHeight > 1.1 ? 1 : 0; cam.position.set(b.x + Math.cos(orbit) * 5.7, b.y + 0.55, b.z + Math.sin(orbit) * 5.7); cam.lookAt(v1.set(b.x - Math.sin(orbit) * 1.75 * w, b.y + 0.3 - (1 - w), b.z + Math.cos(orbit) * 1.75 * w)); }
  D.updateDrops(dt, cam.position); for (const c of cars) { c.frame(dt, cam.position); if (ui === 'spiel') carFx(c, dt); } for (const o of props) if (o.water > 0) { o.water -= dt; for (let i = 0; i < 2; i++) fx.puff(o.x, ground.height(o.x, o.z) + 0.1, o.z, (Math.random() - 0.5) * 1.6, 6.5 + Math.random() * 2, (Math.random() - 0.5) * 1.6, 1.5, 0.22, 0.4, 0xd5ecf4, 0.6, 9.8); }
  cockpit.camPos = cam.position; cockpit.update(dt, play_ && !film.an && !!P.car && P.cam === 0); Y.licht(night); syncProps(cam.position); fx.updateFx(dt); sky.position.copy(cam.position); if (play_ && !film.an) hud(dt);
}
function render() { R.clear(); R.render(scene, cam); if (ui === 'spiel' && !P.car && !P.dead && !film.an) { R.clearDepth(); R.render(vm.scene, vm.cam); } }
function loop(t) { requestAnimationFrame(loop); if (document.hidden || stats.halt) { last = t; return; } const dt = Math.min(0.1, Math.max(0.001, (t - last) / 1000)); last = t; if (ui !== 'pause' && ui !== 'tor' || ui === 'tor' && !hadFs) tick(dt); render(); if (ui === 'spiel' || ui === 'menu') adapt(dt); }
document.addEventListener('visibilitychange', () => { A.mute(document.hidden); if (document.hidden && ui === 'spiel') show('pause'); });

let sky;
function init() {
  try { R = new T.WebGLRenderer({ canvas: $('bildschirm'), antialias: !schwach && !isTouch, powerPreference: 'high-performance', stencil: false }); } catch (e) { $('torTitel').textContent = 'Kein WebGL'; $('torText').textContent = 'Dieser Browser kann keine 3D-Grafik anzeigen. Probiere Chrome auf der Box.'; $('torKnopf').hidden = true; return; }
  R.autoClear = false; scene = new T.Scene(); cam = new T.PerspectiveCamera(60, 1, 0.1, 900); phys = new World(ground, statics); fx.initFx(scene); buildWorld(scene, phys); sky = scene.getObjectByName('sky'); D.initDrops(scene, phys); vm = new ViewModel(); cockpit = new Cockpit();
  new Car(scene, phys, 'limousine', 0xb3191f, ...HOME); [['kombi', 0x2f5f86, -47.6, 13, 0], ['coupe', 0xf0b400, -53.6, 13, 0], ['limousine', 0xe9e6df, -38.6, 13, 0], ['coupe', 0x1d3b33, -92.3, -40, Math.PI], ['kombi', 0x7a7f84, 40, -87.7, Math.PI / 2], ['limousine', 0x26282c, 87.6, 32, Math.PI], ['coupe', 0x8c2f5b, 20, 92.3, -Math.PI / 2]].forEach(a => new Car(scene, phys, a[0], a[1], a[2], a[3], a[4]));
  [[60, 'kombi', 0xd9d2c2, 1], [190, 'limousine', 0x476a4a, 1], [300, 'coupe', 0x3a6ea5, -1]].forEach(([i, t, c, d]) => { const p = ring[i], q = ring[i + d], l = Math.hypot(q.x - p.x, q.z - p.z), k = new Car(scene, phys, t, c, p.x - (q.z - p.z) / l * 2.1, p.z + (q.x - p.x) / l * 2.1, Math.atan2(p.x - q.x, p.z - q.z)); k.ai = { i, s: i, dir: d }; k.driver = 'ki'; });
  const m = new MB(); for (const s of [-1, 1]) m.cyl(s * 6, 3, 0, 0.12, 0.12, 6, 0xe9e6df, 8); for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) m.box(-5.5 + i, 5.25 + j * 0.6, 0, 1, 0.6, 0.08, (i + j) % 2 ? 0x141414 : 0xffffff); gate = new T.Mesh(m.build(), vcMat); gate.visible = false; scene.add(gate);
  initFilm(scene, cam); Y.initStory({ P, cars, phys, scene, vm, toast, enter: c => { enter(c, true); }, fuss: (x, z, yaw) => { if (P.car) { P.car.driver = null; P.car = null; cockpit.attach(null); } A.silence(); $('cockpit').hidden = true; P.pos.set(x, ground.height(x, z), z); P.yaw = yaw; P.pitch = 0; P.v.set(0, 0, 0); P.air = false; camFov(); },
    film: an => { if (an) { if (P.car) { P.car.driver = null; P.car = null; cockpit.attach(null); } A.silence(); $('cockpit').hidden = true; $('meldung').classList.remove('an'); } else { P.hp = Math.max(P.hp, 80); vm.anim = null; vm.tool = 'frei'; vm.show(); P.target = null; } G.over = false; },
    text: t => { $('modus').hidden = !t; if (t) set('modus', t); }, mess: (t, x) => { $('mess').hidden = !t; if (t) { set('messT', t); wid('messB', x * 100); $('messB').parentNode.classList.toggle('rot', x > 0.6); } }, ansage: t => { toast(t, 4.5); camFov(); }, vorbei: () => G.over, boom: o => { if (!pending.includes(o)) pending.push(o); },
    verloren: t => { finish('Gescheitert', t, false); $('endeNeu').textContent = 'Nochmal versuchen'; $('endeNaechst').hidden = true; },
    fertig: (k, K) => { const f = store.get('kapitel') || 1; if (k + 2 > f) store.set('kapitel', k + 2); G.fertig = true; $('mess').hidden = $('modus').hidden = true; if (k === 4) finish('Ende', 'Krall sitzt. Die Werkstatt bleibt.', false); else finish('Kapitel ' + (k + 1) + ' geschafft', K.name, false); $('endeNaechst').hidden = k === 4; $('endeNeu').textContent = 'Kapitel wiederholen'; } });
  wire(); addEventListener('resize', resize); setStufe(wahl === 'auto' ? stufe : WAHL[wahl]); camFov(); if (isTouch) { $('fern').hidden = false; document.body.classList.add('touch'); bindPad($('fern')); }
  A.preload(() => {}); $('torKnopf').disabled = false; $('torText').textContent = 'Bitte geh zuerst ins Vollbild.'; $('torKnopf').textContent = 'Vollbild an'; show('tor'); last = performance.now(); requestAnimationFrame(loop);
}
if (location.hash === '#test') window.__spiel = { P, G, cars, phys: () => phys, tick, render, start, show, vm: () => vm, D, stats, cam: () => cam, key: gameKey, R: () => R, props, get ring() { return ring; }, ground, pending, Y, film, night: () => night, setTime, offen, stufe: () => stufe, setStufe, adapt };
(document.fonts && document.fonts.load ? Promise.race([document.fonts.load('700 20px "Barlow Condensed"'), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve()).catch(() => {}).then(() => setTimeout(init, 30));
