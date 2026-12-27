/* San Corvo light, the film scenes: ten pictures a second taken from the real game, with every word, sound and piece of music at its moment. No video, the console refuses those */
(function () {
  'use strict';
  const L = window.L, I = L.input, D = Math, min = D.min, max = D.max, F = L.film = { on: false }, ui = document.getElementById('ui');
  const el = (t, c, p) => { const e = document.createElement(t); if (c) e.className = c; if (p) p.appendChild(e); return e; }; let S = null;
  const NAMES = L.names = { milo: 'Milo', zoe: 'Zoe', kane: 'Kane', goon: 'Kanes Mann', cop: 'Polizei', cop2: 'Polizei', disp: 'Funk', walter: 'Walter' }, COL = L.colors = { milo: '#ffe08a', zoe: '#8fe0d8', kane: '#ff9a86', walter: '#c9d69a', goon: '#ffb39a', cop: '#a9c8ff', cop2: '#a9c8ff', disp: '#a9c8ff' };
  function words(who, text) { if (!S) return; S.sub.textContent = ''; if (!text) return; if (NAMES[who]) { const b = el('b', '', S.sub); b.textContent = NAMES[who]; b.style.color = COL[who]; } S.sub.appendChild(document.createTextNode(text)); }
  /** show a scene; resolves with true if it ran to its end, false if somebody skipped it */
  F.play = function (name, o) {
    o = o || {}; F.on = true; F.black(1, 0); return fetch(L.q('film/' + name + '/list.json')).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(q => new Promise(ok => {
      const box = el('div', 'film'); S = { q: q, name: name, t: 0, i: 0, ok: ok, box: box, pics: [], bin: [], load: 0, li: 0, si: 0, mi: 0, ci: 0, wait: 0, armed: 0, o: o }; S.view = el('canvas', 'view', box); S.view.width = q.w; S.view.height = D.round(q.w / q.a); S.x = S.view.getContext('2d', { alpha: false }) || S.view.getContext('2d'); S.w = el('div', 'white', box); el('i', 'bar top', box); el('i', 'bar low', box); S.sub = el('p', 'sub', box); S.cap = el('p', 'cap', box); S.hint = el('p', 'skip', box); S.b = el('div', 'dark', box); ui.appendChild(box); I.ui = true; I.clear(); F.size(); S.b.style.opacity = 1; F.black(0, 0); S.t0 = performance.now(); box.addEventListener('click', () => { if (!I.pad) tap(); }); box.addEventListener('touchend', e => { e.preventDefault(); if (L.snd) L.snd.boot(); tap(); });
      if (L.snd) { L.snd.hush(); L.snd.still(); L.snd.sub = (w, t, s) => { words(w, t); if (S) S.subT = t ? S.t + s + .15 : 0; }; L.snd.index().then(() => L.snd.ready(q.l.map(e => e[1]))).catch(() => { }); } more();
    })).catch(e => { F.on = false; I.ui = false; F.black(0, .4); L.err = 'Szene ' + name + ': ' + e; return false; });
  };
  /** the next pieces from the net, then the next pictures out of them */
  function more() {
    const s = S, q = s.q, n = q.n, last = D.ceil(q.p.length / n), at = s.i / n | 0; for (let k = at; k < min(last, at + 5) && s.load < 2; k++) if (!s.bin[k]) { const b = s.bin[k] = { u: null, n: 0 }; s.load++; const go = () => fetch(L.q('film/' + s.name + '/' + k + '.bin')).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => { b.u = a; s.load--; }, () => { if (b.n++ < 4 && S === s) setTimeout(go, 500 * b.n); else { b.bad = 1; s.load--; } }); go(); }
    for (let i = s.i; i < min(q.p.length, s.i + 7); i++) { if (s.pics[i]) continue; const k = i / n | 0, b = s.bin[k]; if (!b || !b.u) { if (b && b.bad) s.pics[i] = { ok: -1 }; break; } let o = 0; for (let j = k * n; j < i; j++) o += q.p[j][2]; const e = s.pics[i] = { im: new Image(), ok: 0 }; e.url = URL.createObjectURL(new Blob([new Uint8Array(b.u, o, q.p[i][2])], { type: 'image/jpeg' })); e.im.onload = () => { e.ok = 1; }; e.im.onerror = () => { e.ok = -1; }; e.im.src = e.url; }
  }
  const free = e => { if (e && e.url) { e.im.onload = e.im.onerror = null; URL.revokeObjectURL(e.url); e.im = null; } };
  function tap() { if (!S || performance.now() - S.t0 < 500) return; if (S.armed > 0 && S.armed < 2.75) { end(false); return; } if (S.armed > 0) return; S.armed = 3; S.hint.textContent = 'Nochmal drücken: überspringen'; } F.tap = tap;
  function end(ran) { const s = S; if (!s) return; S = null; F.on = false; if (L.snd) { L.snd.hush(1); L.snd.sub = null; } s.pics.forEach(free); s.bin.length = 0; F.black(1, 0); if (!s.o.stay) F.black(0, .6); if (s.box.parentNode) s.box.parentNode.removeChild(s.box); I.ui = false; I.clear(); if (F.after) F.after(s.name, ran); s.ok(ran); } F.stop = () => end(false);
  // a black sheet over everything, for the ways in and out
  let sheet = null, bT = 0, bV = 0, bTo = 0, bS = 0; F.black = function (to, t) { if (!sheet) { sheet = el('div', 'dark'); sheet.style.zIndex = 6; document.body.appendChild(sheet); } bTo = to; bS = t ? 1 / t : 1e3; bT = 1; if (!t) { bV = to; bT = 0; } paint(); }; function paint() { sheet.style.opacity = bV; sheet.style.display = bV > .003 ? 'block' : 'none'; }
  F.tick = function (dt) { if (!bT) return; const d = bTo - bV, s = bS * dt; bV = D.abs(d) <= s ? bTo : bV + (d > 0 ? s : -s); if (bV === bTo) bT = 0; paint(); };
  /** cover the window; the bars take a tenth above and below */
  F.size = function () { if (!S) return; const w = window.innerWidth, h = window.innerHeight, a = S.q.a, bar = h * (w / h > 1.95 ? .07 : .105), k = max(w / a, h - bar * 2); S.view.style.width = k * a + 'px'; S.view.style.height = k + 'px'; S.view.style.left = (w - k * a) / 2 + 'px'; S.view.style.top = (h - k) / 2 + 'px'; const b = S.box.querySelectorAll('.bar'); b[0].style.height = b[1].style.height = D.ceil(bar) + 'px'; };
  const last = (A, t, d, k) => { let v = d; for (let i = 0; i < A.length && A[i][0] <= t; i++) v = A[i][k]; return v; };
  F.frame = function (dt) {
    if (!S) return; const s = S, q = s.q; if (I.hit.ok || I.hit.act || I.hit.back || I.hit.pause) { tap(); if (!S) return; } if (s.armed > 0 && (s.armed -= dt) <= 0) s.hint.textContent = ''; more();
    // the clock waits for the picture, not the other way round
    let t = s.t + min(dt, .12), show = null; while (s.i < q.p.length && q.p[s.i][0] <= t) { const e = s.pics[s.i]; if (!e || !e.ok) { s.wait += dt; if (s.wait > 12 && e) e.ok = -1; if (s.wait > 25) { end(false); return; } t = s.t; break; } s.wait = 0; if (e.ok > 0) { if (show) free(show); show = e; } s.pics[s.i] = null; if (s.i % q.n === 0 && s.i) s.bin[s.i / q.n - 1] = { u: null }; s.i++; } if (show) { s.x.drawImage(show.im, 0, 0); free(show); } if (s.i === 0) return; if (s.wait > .001) return; s.t = t;
    const A = L.snd; if (A) { while (s.mi < q.m.length && q.m[s.mi][0] <= t) { const e = q.m[s.mi++]; A.music(e[1] || null, e[2] * .85, e[3]); } while (s.si < q.s.length && q.s[s.si][0] <= t) { const e = q.s[s.si++]; if (t - e[0] < .5) A.play(e[1].replace(/\d$/, ''), undefined, undefined, e[2], e[3]); } while (s.li < q.l.length && q.l[s.li][0] <= t) { const e = q.l[s.li++]; if (e[2]) A.voice(e[1], { phone: true }); else A.voice(e[1]); } if (s.subT && t > s.subT) { s.subT = 0; words('', ''); } }
    while (s.ci < q.c.length && q.c[s.ci][0] <= t) { const e = q.c[s.ci++]; s.cap.textContent = ''; el('b', '', s.cap).textContent = e[1]; el('span', '', s.cap).textContent = e[2]; s.capT = t + e[3]; } if (s.capT) { const u = min(1, max(0, (s.capT - t) / .6)); s.cap.style.opacity = u; if (!u) s.capT = 0; }
    // shaking, fading, flashing as in the scene itself
    const k = last(q.k, t, 0, 1), kt = t - last(q.k, t, -9, 0), a = kt < .25 ? k : k * max(0, 1 - (kt - .25) * 3); if (a > .02 || s.moved) { s.moved = a > .02; const r = () => ((D.random() - .5) * a * a * 2.6).toFixed(2); s.view.style.transform = 'translate(' + r() + '%,' + r() + '%) scale(1.03)'; }
    const f = max(last(q.f, t, 0, 1), t < .5 && !s.o.hard ? 1 - t / .5 : 0, t > q.d - .3 ? (t - q.d + .3) / .3 : 0); if (f !== s.fv) { s.fv = f; s.b.style.opacity = min(1, f).toFixed(3); } const w = last(q.x, t, 0, 1); if (w !== s.wv) { s.wv = w; s.w.style.opacity = min(.8, w).toFixed(3); }
    if (t >= q.d - .02) end(true);
  };
  F.time = () => S ? S.t : -1;
})();
