/* San Corvo light, the picture. No WebGL, no WebAssembly: plain canvas, put together from pictures the big game has drawn beforehand.
   The camera is always level (looking down only shifts the horizon), so walls are upright strips and the ground is a stack of rows. */
(function () {
  'use strict';
  const L = window.L = window.L || {}, V = L.view = {}, D = Math, floor = D.floor, max = D.max, min = D.min, sin = D.sin, cos = D.cos, round = D.round, ceil = D.ceil, TAU = D.PI * 2;
  const mk = V.mk = (w, h) => { const c = document.createElement('canvas'); c.width = max(1, w | 0); c.height = max(1, h | 0); return c; };
  /** keep an unpacked copy, so that nothing has to be decoded in the middle of a frame */
  const keep = V.keep = (im, w, h, op) => { const c = mk(w || im.naturalWidth || im.width, h || im.naturalHeight || im.height), x = op ? c.getContext('2d', { alpha: false }) : c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); return c; };
  let cv, ctx, W = 854, H = 480, f = 610, HY = 144, TH = .72;
  const cam = V.cam = { x: 0, z: 0, yaw: 0, h: 2.5, hy: .3, zoom: 1 }, Q = V.q = { smooth: 1, near: 1, tol: 1.6, row: 2, far: 300, grain: 1, min: 2, fine: 3 }, stat = V.stat = { draws: 0, slices: 0, rows: 0 };
  /* unpacking a picture takes a while: one per frame */
  const todo = []; V.later = f => { todo.push(f); }; V.work = () => { const f = todo.shift(); if (f) f(); return todo.length; };
  // ------------------------------------------------------------------ the ground
  const ZD = [3.4, 9, 18, 38, 84, 460], zones = [];
  V.lens = function () { f = V.f = W / 2 / .70 * cam.zoom; TH = W / 2 / f; };
  V.size = function (w, h) { W = V.W = w; H = V.H = h; cv.width = w; cv.height = h; V.lens(); };
  V.init = function (canvas) { cv = V.cv = canvas; ctx = V.ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d'); for (let i = 0; i < 5; i++) { const c = mk(8, 8), x = c.getContext('2d', { alpha: false }); zones.push({ c: c, x: x, i: i, d1: ZD[i + 1], d0: ZD[i], n: 0, w: 0, on: false }); } };
  // pictures of the town from above: T0 fine (40 m), T1 coarse (160 m), and one of everything
  const T0 = 40, T1 = 160, tiles = V.tiles = { have: new Map(), have1: new Map(), t0: new Map(), t1: new Map(), all: null, busy: 0, url: null, box: null, max0: 26, max1: 14 }, key = (i, j) => (i + 64) * 256 + j + 64;
  V.tileInit = function (list0, list1, all, box, url) { tiles.url = url; tiles.all = all; tiles.box = box; for (const s of list0) tiles.have.set(key(s[0], s[1]), 1); for (const s of list1) tiles.have1.set(key(s[0], s[1]), 1); };
  function fetchTile(m, k, src) { const o = { c: null, at: V.frame }; m.set(k, o); tiles.busy++; const im = new Image(); im.onload = () => { V.later(() => { tiles.busy--; o.c = keep(im, 0, 0, true); }); }; im.onerror = () => { tiles.busy--; setTimeout(() => m.delete(k), 4000); }; im.src = src; }
  /** loads what is near and lies ahead, drops what is far behind */
  V.stream = function (x, z, vx, vz) {
    if (tiles.busy > 3) return; const ax = x + vx * 1.8, az = z + vz * 1.8, want = [], R = 50; for (let i = floor((min(x, ax) - R) / T0); i <= floor((max(x, ax) + R) / T0); i++) for (let j = floor((min(z, az) - R) / T0); j <= floor((max(z, az) + R) / T0); j++) { const k = key(i, j), o = tiles.t0.get(k); if (o) { o.at = V.frame; continue; } if (!tiles.have.has(k)) continue; const cx = (i + .5) * T0, cz = (j + .5) * T0; want.push([D.hypot(cx - x, cz - z) + D.hypot(cx - ax, cz - az) * .6, 0, i, j]); }
    for (let i = floor((x - 250) / T1); i <= floor((x + 250) / T1); i++) for (let j = floor((z - 250) / T1); j <= floor((z + 250) / T1); j++) { const k = key(i, j), o = tiles.t1.get(k); if (o) { o.at = V.frame; continue; } if (!tiles.have1.has(k)) continue; want.push([D.hypot((i + .5) * T1 - x, (j + .5) * T1 - z) * .5, 1, i, j]); }
    want.sort((a, b) => a[0] - b[0]); for (let n = 0; n < want.length && tiles.busy < 4; n++) { const q = want[n], k = key(q[2], q[3]); fetchTile(q[1] ? tiles.t1 : tiles.t0, k, tiles.url(q[1], q[2], q[3])); }
    for (const m of [tiles.t0, tiles.t1]) if (m.size > (m === tiles.t0 ? tiles.max0 : tiles.max1)) { let old = null, a = V.frame - 40; m.forEach((o, k) => { if (o.c && o.at < a) { a = o.at; old = k; } }); if (old !== null) m.delete(old); }
  };
  /** everything needed to stand here is there */
  V.ready = (x, z) => { for (let i = floor((x - 24) / T0); i <= floor((x + 24) / T0); i++) for (let j = floor((z - 24) / T0); j <= floor((z + 24) / T0); j++) { const k = key(i, j), o = tiles.t0.get(k); if (tiles.have.has(k) && !(o && o.c)) return false; } return true; };
  const decals = []; let nDecal = 0;
  /** something flat on the ground: shadow, skid mark, foam. yaw turns its length (l) into the direction (sin, cos) */
  V.decal = function (img, x, z, yaw, w, l, a) { let o = decals[nDecal]; if (!o) o = decals[nDecal] = {}; nDecal++; o.i = img; o.x = x; o.z = z; o.s = sin(yaw); o.c = cos(yaw); o.w = w; o.l = l; o.a = a; o.r = (w + l) * .5; };
  V.sea = null;   // moving light on the water: {img, on(gi, gj), size, dx, dz, a}
  function ground() {
    const s = cs, c = cc, h = cam.h, fh = f * h, dmin = fh / (H - HY), cx = cam.x, cz = cam.z, med = Q.smooth > 1;
    for (let i = 4; i >= 0; i--) {
      const z = zones[i], d1 = z.d1, d0 = z.d0; z.on = d1 > dmin; if (!z.on) continue; const q = i === 0 ? .6 : i === 1 ? .8 : 1, zw = ceil(W * q), n = max(8, ceil(fh * (1 / d0 - 1 / d1) * (i > 2 ? 1.5 : i ? 1.0 : .6))); if (z.w !== zw || z.n < n * .92 || z.n > n * 1.35) { z.w = zw; z.n = ceil(n * 1.1); z.c.width = zw; z.c.height = z.n; } { const q = Q.smooth > 0 || Q.near && i < 2; z.x.imageSmoothingEnabled = q; if (q) z.x.imageSmoothingQuality = med || i < 2 ? 'medium' : 'low'; }
      const N = z.n, x = z.x, sx = f / d1 * (zw / W), sy = N / (d1 - d0), near = max(d0, dmin * .97), hw = d1 * TH, hn = near * TH; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = i > 3 ? '#1d5676' : '#4d5a60'; x.fillRect(0, 0, zw, N); const a = -sx * c, b = -sy * s, e = sx * s, d = -sy * c; x.setTransform(a, b, e, d, zw / 2, sy * d1);
      // what the zone covers: corners in the world
      const x1 = cx + d1 * s - hw * c, z1 = cz + d1 * c + hw * s, x2 = cx + d1 * s + hw * c, z2 = cz + d1 * c - hw * s, x3 = cx + near * s - hn * c, z3 = cz + near * c + hn * s, x4 = cx + near * s + hn * c, z4 = cz + near * c - hn * s, lx = min(x1, x2, x3, x4), hx = max(x1, x2, x3, x4), lz = min(z1, z2, z3, z4), hz = max(z1, z2, z3, z4), fine = i < Q.fine, T = fine ? T0 : T1, map = fine ? tiles.t0 : tiles.t1, R = T * .7072, B = tiles.box;
      if (i === 4 && tiles.all) { if (z1 < -480 || z2 < -480) { x.fillStyle = '#7c7e55'; x.fillRect(-2500 - cx, -2500 - cz, 5000, 2030); } x.drawImage(tiles.all, B[0] - cx, B[1] - cz, B[2], B[3]); }
      const eps = .5 / sx;   // a hair of overlap, so that no seam shows
      if (i < 4 || !tiles.all) for (let gi = floor(lx / T); gi * T < hx; gi++) for (let gj = floor(lz / T); gj * T < hz; gj++) {
        const mx = (gi + .5) * T - cx, mz = (gj + .5) * T - cz, zc = mx * s + mz * c, xc = mz * s - mx * c; if (zc + R < near || zc - R > d1 || (xc < 0 ? -xc : xc) - R > (zc + R) * TH + 1) continue; const o = map.get(key(gi, gj)), X = gi * T - cx, Z = gj * T - cz;
        if (o && o.c) { o.at = V.frame; x.drawImage(o.c, X, Z, T + eps, T + eps); continue; }
        if (fine) { const I = floor(gi / 4), J = floor(gj / 4), p = tiles.t1.get(key(I, J)); if (p && p.c) { const u = p.c.width / 4; x.drawImage(p.c, (gi - I * 4) * u, (gj - J * 4) * u, u, u, X, Z, T + eps, T + eps); continue; } }
        if (tiles.all) { const k = tiles.all.width / B[2], su = (gi * T - B[0]) * k, sv = (gj * T - B[1]) * k; if (su >= 0 && sv >= 0 && su + T * k <= tiles.all.width && sv + T * k <= tiles.all.height) x.drawImage(tiles.all, su, sv, T * k, T * k, X, Z, T + eps, T + eps); }
      }
      if (i < 2 && V.grain && Q.grain) { const g = 16; x.globalAlpha = i ? .55 : .9; for (let gi = floor(lx / g); gi * g < hx; gi++) for (let gj = floor(lz / g); gj * g < hz; gj++) { const mx = (gi + .5) * g - cx, mz = (gj + .5) * g - cz, zc = mx * s + mz * c, xc = mz * s - mx * c; if (zc + 11.4 < near || zc - 11.4 > d1 || (xc < 0 ? -xc : xc) - 11.4 > (zc + 11.4) * TH) continue; x.drawImage(V.grain, X0(gi, g, cx), X0(gj, g, cz), g, g); } x.globalAlpha = 1; }
      const S = V.sea; if (S && i < 4 && hz > S.z0) { const g = S.size; x.globalAlpha = S.a * (i > 2 ? .6 : 1); for (let gi = floor(lx / g); gi * g < hx; gi++) for (let gj = floor(max(lz, S.z0) / g); gj * g < hz; gj++) { const mx = (gi + .5) * g - cx, mz = (gj + .5) * g - cz, r = g * .71, zc = mx * s + mz * c, xc = mz * s - mx * c; if (zc + r < near || zc - r > d1 || (xc < 0 ? -xc : xc) - r > (zc + r) * TH || !S.on(gi, gj)) continue; const n1 = S.img.width / 2; x.drawImage(S.img, S.u * n1, S.v * n1, n1, n1, gi * g - cx, gj * g - cz, g + eps, g + eps); } x.globalAlpha = 1; }
      if (i < 4) for (let m = 0; m < nDecal; m++) { const o = decals[m], ox = o.x - cx, oz = o.z - cz, zc = ox * s + oz * c; if (zc + o.r < near || zc - o.r > d1) continue; const xc = oz * s - ox * c; if ((xc < 0 ? -xc : xc) - o.r > (zc + o.r) * TH) continue; const S = o.s, C = o.c; /* its own axes: across = (cos, -sin), along = (sin, cos) */ x.setTransform(a * C - e * S, b * C - d * S, a * S + e * C, b * S + d * C, zw / 2 + a * ox + e * oz, sy * d1 + b * ox + d * oz); x.globalAlpha = o.a; x.drawImage(o.i, -o.w / 2, -o.l / 2, o.w, o.l); }
      x.globalAlpha = 1;
      // and the zone goes to the screen, row by row
      let y = i === 4 ? HY : floor(HY + fh / d1); const ye = min(H, floor(HY + fh / d0)), kq = Q.row + (i === 0 ? 2 : i === 1 ? 1 : 0), m = zw / W; if (y < HY) y = HY;
      for (let k; y < ye; y += k) { k = min(kq, ye - y); let dd = fh / (y + k * .5 - HY); if (dd > d1 * .999) dd = d1 * .999; const sw = zw * dd / d1, sh = min(k * dd * dd / fh * sy, N), t = (d1 - dd) * sy - sh / 2; ctx.drawImage(z.c, (zw - sw) / 2, t < 0 ? 0 : t + sh > N ? N - sh : t, sw, sh, 0, y, W, k); stat.rows++; }
      void m;
    }
  }
  const X0 = (gi, g, c) => gi * g - c;
  // ------------------------------------------------------------------ draw list: strips of wall and cut-out figures, far to near
  const CAP = 4096, K = new Uint32Array(CAP), SI = new Array(CAP).fill(null), SX = new Float32Array(CAP), SY = new Float32Array(CAP), SW = new Float32Array(CAP), SH = new Float32Array(CAP), DX = new Float32Array(CAP), DY = new Float32Array(CAP), DW = new Float32Array(CAP), DH = new Float32Array(CAP), AL = new Float32Array(CAP), FL = new Uint8Array(CAP), ROT = new Float32Array(CAP); let n = 0, cs = 0, cc = 1;
  /* closeness (1 / distance) as a whole number in front, the place in the list behind: sorting plain numbers needs no function */
  const kz = m => ((m > 3.99 ? 3.99 : m) * 262143 | 0) * 4096;
  // ------------------------------------------------------------------ houses. Four sides each, running round from the front left corner
  let N = 0, BX, BZ, BR, BH, PX, PZ, QX, QZ, NX, NZ, NO, HT, LO, HIW, UPS, PRF, near = [], nx = 1e9, nz = 1e9, nearLow = []; let FX0 = [], FX1 = [], FI0 = [], FI1 = [], FS = [];
  /** list: {x, z, w, d, ry, h, lo: [[canvas, x, y, w, h, metres] or null, ...], up: the same or null, prof: [height or [share, height, ...], ...]} */
  V.houses = function (B) {
    N = B.length; const F = k => new Float32Array(k); V.B = B; BX = F(N); BZ = F(N); BR = F(N); BH = F(N); PX = F(N * 4); PZ = F(N * 4); QX = F(N * 4); QZ = F(N * 4); NX = F(N * 4); NZ = F(N * 4); NO = F(N * 4); HT = F(N * 4); LO = new Array(N * 4); UPS = new Array(N * 4); PRF = new Array(N * 4); HIW = new Array(N).fill(null); FX0 = F(N * 4); FX1 = F(N * 4); FI0 = F(N * 4); FI1 = F(N * 4); FS = new Int32Array(N * 4).fill(-1);
    B.forEach((b, i) => { const c = cos(b.ry), s = sin(b.ry), a = b.w / 2, e = b.d / 2, C = [[-a, e], [a, e], [a, -e], [-a, -e]].map(p => [b.x + p[0] * c + p[1] * s, b.z - p[0] * s + p[1] * c]); BX[i] = b.x; BZ[i] = b.z; BR[i] = D.hypot(a, e); let top = 0; for (let k = 0; k < 4; k++) { const j = i * 4 + k, p = C[k], q = C[(k + 1) % 4], l = D.hypot(q[0] - p[0], q[1] - p[1]) || 1, r = b.prof[k]; PX[j] = p[0]; PZ[j] = p[1]; QX[j] = q[0]; QZ[j] = q[1]; NX[j] = -(q[1] - p[1]) / l; NZ[j] = (q[0] - p[0]) / l; NO[j] = NX[j] * p[0] + NZ[j] * p[1]; LO[j] = b.lo[k]; UPS[j] = b.up ? b.up[k] : null; let t = 0; if (Array.isArray(r)) { for (let m = 1; m < r.length; m += 2) t = max(t, r[m]); PRF[j] = new Float32Array(r); } else { t = r || 0; PRF[j] = null; } HT[j] = b.lo[k] ? t : 0; top = max(top, t); } BH[i] = top || b.h; });
  };
  V.hi = (i, o) => { HIW[i] = o; }; V.hasHi = i => HIW[i]; V.near = () => near;
  // low things seen from above as well: garden walls, hedges, railings
  let LX, LZ, LC, LS, LW, LD, LH, LM, LR, LN = 0, lowImg = null;
  V.lows = function (A, img) { lowImg = img; LN = A.length; const F = () => new Float32Array(LN); LX = F(); LZ = F(); LC = F(); LS = F(); LW = F(); LD = F(); LH = F(); LR = F(); LM = new Uint8Array(LN); A.forEach((a, i) => { LX[i] = a[0]; LZ[i] = a[1]; LW[i] = a[2] / 2; LD[i] = a[3] / 2; LC[i] = cos(a[4]); LS[i] = sin(a[4]); LH[i] = a[5]; LM[i] = a[6]; LR[i] = D.hypot(a[2], a[3]) / 2; }); };
  function pick() { const cx = cam.x, cz = cam.z, A = []; nx = cx; nz = cz; for (let i = 0; i < N; i++) { const d = D.hypot(BX[i] - cx, BZ[i] - cz) - BR[i]; if (d < Q.far || BH[i] > 34 && d < 900) A.push([d, i]); } A.sort((a, b) => a[0] - b[0]); near = A.map(q => q[1]); V.nearList = A; nearLow = []; for (let i = 0; i < LN; i++) if (D.hypot(LX[i] - cx, LZ[i] - cz) - LR[i] < 78) nearLow.push(i); }
  V.repick = () => { nx = 1e9; };
  const cI = new Float32Array(260), cT = new Float32Array(260), CW = 16;
  function put(im, sx, sy, sw, sh, x, y0, y1, w, m, al) { // one strip, cut to the screen: the picture's rows sy..sy+sh go to y0..y1
    if (y1 <= y0 || y1 <= 0 || y0 >= H || n > CAP - 8) return; if (y0 < 0) { const v = sh / (y1 - y0); sy -= y0 * v; sh += y0 * v; y0 = 0; } if (y1 > H) { sh -= (y1 - H) * sh / (y1 - y0); y1 = H; }
    K[n] = kz(m) + n; SI[n] = im; SX[n] = sx; SY[n] = sy; SW[n] = sw < .5 ? .5 : sw; SH[n] = sh < .5 ? .5 : sh; DX[n] = x; DY[n] = y0; DW[n] = w; DH[n] = y1 - y0; AL[n] = al; FL[n] = 0; n++;
  }
  function walls() {
    if (D.abs(cam.x - nx) + D.abs(cam.z - nz) > 7) pick(); const s = cs, c = cc, cx = cam.x, cz = cam.z, h = cam.h, hB = h * f, W2 = W / 2, tol = Q.tol, frame = V.frame, nc = ceil(W / CW); for (let i = 0; i < nc; i++) { cI[i] = 0; cT[i] = 1e9; }
    for (let q = 0; q < near.length; q++) {
      const i = near[q], dx = BX[i] - cx, dz = BZ[i] - cz, zc = dx * s + dz * c, r = BR[i]; if (zc < -r) continue; const xc = dz * s - dx * c; if ((xc < 0 ? -xc : xc) - r * 1.3 > (zc + r) * TH) continue; const hi = HIW[i];
      for (let j = i * 4, e = j + 4; j < e; j++) {
        const ht = HT[j]; if (ht === 0 || cx * NX[j] + cz * NZ[j] - NO[j] < .02) continue; const x0 = PX[j] - cx, z0 = PZ[j] - cz, x1 = QX[j] - cx, z1 = QZ[j] - cz; let a0 = z0 * s - x0 * c, b0 = x0 * s + z0 * c, a1 = z1 * s - x1 * c, b1 = x1 * s + z1 * c, t0 = 0, t1 = 1;
        if (b0 < .3) { if (b1 < .3) continue; t0 = (.3 - b0) / (b1 - b0); a0 += (a1 - a0) * t0; b0 = .3; } else if (b1 < .3) { t1 = (.3 - b0) / (b1 - b0); a1 = a0 + (a1 - a0) * t1; b1 = .3; }
        const i0 = 1 / b0, i1 = 1 / b1, X0 = W2 + f * a0 * i0, X1 = W2 + f * a1 * i1; if (X1 <= 0 || X0 >= W || X1 - X0 < .4) continue; const iw = 1 / (X1 - X0), di = (i1 - i0) * iw, U0 = t0 * i0, dU = (t1 * i1 - U0) * iw, xs = X0 < 0 ? 0 : round(X0), xe = X1 > W ? W : round(X1); if (xe <= xs) continue; FS[j] = frame; FX0[j] = X0; FX1[j] = X1; FI0[j] = i0; FI1[j] = i1;
        const hT = (ht - h) * f, ad = di < 0 ? -di : di, top = hT < 0 ? -hT : hT, slope = ad * (top > hB ? top : hB); let st = slope > 0 ? floor(tol / slope) : 96; if (st < Q.min) st = Q.min; else if (st > 96) st = 96; const pf = PRF[j], up = UPS[j], lo = LO[j];
        // which columns of this wall can be seen at all
        let run = -1; const c0 = xs / CW | 0, c1 = (xe - 1) / CW | 0; for (let k = c0; k <= c1 + 1; k++) {
          let see = false; if (k <= c1) { const m0 = i0 + di * (max(xs, k * CW) - X0), m1 = i0 + di * (min(xe, k * CW + CW) - X0), im = m0 > m1 ? m0 : m1; see = !(im < cI[k] && HY - hT * im >= cT[k] - 1); }
          if (see) { if (run < 0) run = k; continue; } if (run < 0) continue; let x = max(xs, run * CW); const end = min(xe, k * CW); run = -1; const S = hi && hi[j & 3] && (i0 > .017 || i1 > .017) ? hi[j & 3] : lo, im = S[0], sw = S[3] - .02, pm = S[4] / S[5]; let ri = 0, ub = -1;
          while (x < end) {
            const ia = i0 + di * (x - X0), ua0 = (U0 + dU * (x - X0)) / ia, ua = ub >= 0 ? ub : ua0 < 0 ? 0 : ua0; let xb = x + st; if (xb > end - 1) xb = end; let H1 = ht;
            if (pf) { while (ri < pf.length - 2 && pf[ri] <= ua + 1e-4) ri += 2; H1 = pf[ri + 1]; const ue = pf[ri]; if (ue < .9999) { const v = ue * di - dU; if (v !== 0) { const xr = X0 + (U0 - ue * i0) / v; if (xr < xb && xr > X0) { xb = round(xr); if (xb <= x) xb = x + 1; } } } }
            const ib = i0 + di * (xb - X0), m = (ia + ib) * .5; ub = (U0 + dU * (xb - X0)) / ib; if (ub > 1) ub = 1; const du = (ub - ua) * sw, sx = S[1] + ua * sw, yb = round(HY + hB * m), al = m > .0125 ? 1 : m > .008 ? .9 : m > .005 ? .78 : .62;
            if (up) { const y2 = round(HY - (20 - h) * f * m), yt = round(HY - (H1 - h) * f * m); put(im, sx, S[2], du, S[4], x, y2, yb, xb - x, m, al); const p2 = up[4] / up[5], hh = (H1 - 20) * p2; put(up[0], up[1] + ua * up[3], up[2] + up[4] - hh, (ub - ua) * up[3], hh, x, yt, y2, xb - x, m, al); }
            else { const hh = H1 * pm; put(im, sx, S[2] + S[4] - hh, du, hh, x, round(HY - (H1 - h) * f * m), yb, xb - x, m, al); }
            x = xb; } }
        // remember what stands in the way of everything further back
        for (let k = ceil(xs / CW); (k + 1) * CW <= xe || k * CW < xe && xe >= W; k++) { const m0 = i0 + di * (k * CW - X0), m1 = i0 + di * (k * CW + CW - X0), lo_ = m0 < m1 ? m0 : m1; let t = HY - hT * lo_; if (pf) { let g = 99; for (let q = 1; q < pf.length; q += 2) if (pf[q] < g) g = pf[q]; t = HY - (g - h) * f * lo_; } if (t < cT[k] || cI[k] === 0) { cT[k] = t; cI[k] = lo_; } }
      }
    }
    stat.slices = n;
  }
  /* rows of the picture of low things: [front y, height, metres; top y, height] */
  const LT = [[44, 35, 1.1, 147, 16], [1, 40, 1.25, 130, 16], [88, 40, 1.25, -1, 0]];
  /** closeness of low thing i in screen column x: where the eye meets it. Leaves the far side in outM, the place along the face in outU */
  let outM = 0, outU = 0; function meet(i, x) {
    const q = (x - W / 2) / f, dx = cs - q * cc, dz = cc + q * cs, C = LC[i], S = LS[i], ex = cam.x - LX[i], ez = cam.z - LZ[i], ox = ex * C - ez * S, oz = ex * S + ez * C, lx = dx * C - dz * S || 1e-9, lz = dx * S + dz * C || 1e-9, w = LW[i], d = LD[i], ix = 1 / lx, iz = 1 / lz; let ax = (-w - ox) * ix, bx = (w - ox) * ix, az = (-d - oz) * iz, bz = (d - oz) * iz, t; if (ax > bx) { t = ax; ax = bx; bx = t; } if (az > bz) { t = az; az = bz; bz = t; }
    const a = ax > az ? ax : az, b = bx < bz ? bx : bz; if (a >= b || b < .3) return 0; outU = ax > az ? oz + lz * a + d : ox + lx * a + w; outM = 1 / b; return a < .3 ? 1 / .3 : 1 / a;
  }
  function lows() {
    const s = cs, c = cc, cx = cam.x, cz = cam.z, h = cam.h, W2 = W / 2;
    for (let q = 0; q < nearLow.length; q++) {
      const i = nearLow[q], dx = LX[i] - cx, dz = LZ[i] - cz, zc = dx * s + dz * c, r = LR[i]; if (zc < -r || zc - r > 70) continue; const xc = dz * s - dx * c; if ((xc < 0 ? -xc : xc) - r * 1.3 > (zc + r) * TH) continue; let x0 = 1e9, x1 = -1e9; const w = LW[i], d = LD[i], C = LC[i], S = LS[i];
      for (let k = 0; k < 4; k++) { const lx = k & 1 ? w : -w, lz = k & 2 ? d : -d, wx = dx + lx * C + lz * S, wz = dz - lx * S + lz * C, zz = wx * s + wz * c, xx = wz * s - wx * c; if (zz < .3) { if (xx < 0) x0 = 0; else x1 = W; continue; } const X = W2 + f * xx / zz; if (X < x0) x0 = X; if (X > x1) x1 = X; }
      x0 = x0 < 0 ? 0 : floor(x0); x1 = x1 > W ? W : ceil(x1); if (x1 <= x0) continue; const T = LT[LM[i]], ht = LH[i], kk = T[1] / T[2], hp = min(T[1], ht * kk), st = x1 - x0 > 160 ? 8 : x1 - x0 > 60 ? 6 : 4, len = 636 / 32, rail = LM[i] === 2;
      for (let x = x0; x < x1; x += st) {
        const m = meet(i, x + st * .5); if (m === 0) continue; const k = (x / CW) | 0; if (m < cI[k] && HY + (h - ht) * f * m >= cT[k]) continue; const u = outU, back = outM, ww = min(st, x1 - x), sw = max(.6, st / (f * m) * 32), yb = round(HY + h * f * m), yt = round(HY + (h - ht) * f * m); if (rail) { slant(i, x, ww, u, m, ht, h, T, kk); continue; } let sx = (u % len) * 32; if (sx + sw > 640) sx = 640 - sw; if (sx < 0) sx = 0;
        put(lowImg, sx, T[0] + T[1] - hp, sw, hp, x, yt, yb, ww, m, 1); if (T[3] > 0 && ht < h) { const y2 = round(HY + (h - ht) * f * back); if (yt - y2 > .5) put(lowImg, sx, T[3], sw, T[4], x, y2, yt, ww, (m + back) * .5, 1); }
      }
    }
  }
  /* railings are all thin lines: the strip is sheared, so that they run on without steps */
  function slant(i, x, w, u, m, ht, h, T, kk) { const m0 = meet(i, x), m1 = meet(i, x + w), a = m0 || m, b = m1 || m, y0 = HY + (h - ht) * f * a, y1 = HY + (h - ht) * f * b, len = 636 / 32, sw = max(.6, w / (f * m) * 32); let sx = (u % len) * 32 - sw / 2; if (sx + sw > 640) sx = 640 - sw; if (sx < 0) sx = 0; if (n > CAP - 8) return; K[n] = kz(m) + n; SI[n] = lowImg; SX[n] = sx; SY[n] = T[0]; SW[n] = sw; SH[n] = T[1]; DX[n] = x; DY[n] = y0; DW[n] = w + .6; DH[n] = ht * f * m; AL[n] = 1; FL[n] = 8; ROT[n] = (y1 - y0) / w; n++; }
  V.lowAt = meet;
  /** nothing of it can be seen: hidden behind houses, left to right x0..x1, top y, closeness iz */
  const hid = (x0, x1, y, iz) => { let a = x0 / CW | 0, b = x1 / CW | 0; if (a < 0) a = 0; const m = ceil(W / CW) - 1; if (b > m) b = m; for (let k = a; k <= b; k++) if (!(iz < cI[k] && y >= cT[k])) return false; return b >= a; };
  /** where a point of the world is on the screen: V.px, V.py, V.iz; false if behind */
  V.project = function (x, z, y) { const dx = x - cam.x, dz = z - cam.z, zc = dx * cs + dz * cc; if (zc < .3) return false; V.iz = 1 / zc; V.px = W / 2 + f * (dz * cs - dx * cc) / zc; V.py = HY + (cam.h - (y || 0)) * f / zc; return true; };
  V.sink = 0;
  /** a cut-out picture standing on the ground. sh: {c, k, r}, i: which one, y: lifted, size, alpha, near: closeness to sort by (0: its own), flip. Leaves its columns in V.x0, V.x1. Returns its place in the list or -1 */
  V.sprite = function (sh, i, x, z, y, size, alpha, near_, flip) {
    const dx = x - cam.x, dz = z - cam.z, zc = dx * cs + dz * cc; if (zc < .55 || n > CAP - 8) return -1; const iz = 1 / zc, r = sh.r, q = i * 6, sc = size / sh.k, g = f * iz * sc, xm = W / 2 + f * (dz * cs - dx * cc) * iz, w = r[q + 2] * g; let hh = r[q + 3]; const ox = r[q + 4], X = xm - (flip ? r[q + 2] - ox : ox) * g, Y = HY + (cam.h - y) * f * iz - r[q + 5] * g; if (V.sink > 0) { const cut = r[q + 5] - V.sink / sc; if (cut < 2) return -1; if (hh > cut) hh = cut; } const h_ = hh * g; if (X > W || X + w < 0 || Y > H || Y + h_ < 0 || w < .6) return -1; const z_ = near_ || iz; if (hid(X, X + w, Y, z_)) return -1;
    V.x0 = X; V.x1 = X + w; V.y0 = Y; K[n] = kz(z_) + n; SI[n] = sh.c; SX[n] = r[q]; SY[n] = r[q + 1]; SW[n] = r[q + 2]; SH[n] = hh; DX[n] = X; DY[n] = Y; DW[n] = w; DH[n] = h_; AL[n] = alpha * (iz > .0125 ? 1 : iz > .008 ? .92 : .82); FL[n] = flip ? 1 : 0; return n++;
  };
  /** sort it as if it were this close */
  V.move = (i, m) => { K[i] = kz(m) + i; }; V.close = i => floor(K[i] / 4096) / 262143;
  /** any picture in the world: centred on x, y, z, w x h metres, optionally turned (radians) or added as light */
  V.puff = function (img, sx, sy, sw, sh, x, z, y, w, h_, a, rot, add, near_) { const dx = x - cam.x, dz = z - cam.z, zc = dx * cs + dz * cc; if (zc < .6 || n > CAP - 8) return -1; const iz = 1 / zc, g = f * iz, X = W / 2 + g * (dz * cs - dx * cc) - w * g / 2, Y = HY + (cam.h - y) * g - h_ * g / 2; if (X > W || X + w * g < 0 || Y > H || Y + h_ * g < 0 || hid(X, X + w * g, Y, iz)) return -1; K[n] = kz(near_ || iz * 1.004) + n; SI[n] = img; SX[n] = sx; SY[n] = sy; SW[n] = sw; SH[n] = sh; DX[n] = X; DY[n] = Y; DW[n] = w * g; DH[n] = h_ * g; AL[n] = a > 1 ? 1 : a; FL[n] = (add ? 2 : 0) | (rot ? 4 : 0); ROT[n] = rot || 0; return n++; };
  /** the same, but already on the screen: middle X, Y and size in points */
  V.dot = function (img, sx, sy, sw, sh, X, Y, w, h_, a, near_, add) { if (n > CAP - 8 || X + w < 0 || X - w > W) return -1; K[n] = kz(near_) + n; SI[n] = img; SX[n] = sx; SY[n] = sy; SW[n] = sw; SH[n] = sh; DX[n] = X - w / 2; DY[n] = Y - h_ / 2; DW[n] = w; DH[n] = h_; AL[n] = a; FL[n] = add ? 2 : 0; ROT[n] = 0; return n++; };
  /** closeness of the walls of house i between two screen columns: leaves the least in V.lo, the most in V.hi_, false if they are not on screen there */
  V.wallAt = function (i, a, b) { let lo = 9, hi = 0; for (let j = i * 4, e = j + 4; j < e; j++) { if (FS[j] !== V.frame || FX1[j] <= a || FX0[j] >= b) continue; const x0 = max(a, FX0[j]), x1 = min(b, FX1[j]), d = (FI1[j] - FI0[j]) / (FX1[j] - FX0[j]), m0 = FI0[j] + d * (x0 - FX0[j]), m1 = FI0[j] + d * (x1 - FX0[j]); lo = min(lo, m0, m1); hi = max(hi, m0, m1); } V.lo = lo; V.hi_ = hi; return hi > 0; };
  function flush() {
    const S = K.subarray(0, n), med = Q.smooth === 1; S.sort(); let al = 1, sm = 0; ctx.globalAlpha = 1; if (med) ctx.imageSmoothingQuality = 'low';
    for (let i = 0; i < n; i++) {
      const j = S[i] & 4095, a = AL[j], F = FL[j]; if (a !== al) ctx.globalAlpha = al = a; if (med) { const q = DH[j] > SH[j] * 1.7 ? 1 : 0; if (q !== sm) { sm = q; ctx.imageSmoothingQuality = q ? 'medium' : 'low'; } }
      if (F === 0) { ctx.drawImage(SI[j], SX[j], SY[j], SW[j], SH[j], DX[j], DY[j], DW[j], DH[j]); continue; }
      if (F === 8) { const k = ROT[j]; ctx.setTransform(1, k, 0, 1, 0, -k * DX[j]); ctx.drawImage(SI[j], SX[j], SY[j], SW[j], SH[j], DX[j], DY[j], DW[j], DH[j]); ctx.setTransform(1, 0, 0, 1, 0, 0); continue; }
      if (F & 2) ctx.globalCompositeOperation = 'lighter'; if (F & 5) { const mx = DX[j] + DW[j] / 2, my = DY[j] + DH[j] / 2; if (F & 1) ctx.setTransform(-1, 0, 0, 1, mx * 2, 0); else { const q = ROT[j], c = cos(q), s = sin(q); ctx.setTransform(c, s, -s, c, mx - c * mx + s * my, my - s * mx - c * my); } ctx.drawImage(SI[j], SX[j], SY[j], SW[j], SH[j], DX[j], DY[j], DW[j], DH[j]); ctx.setTransform(1, 0, 0, 1, 0, 0); } else ctx.drawImage(SI[j], SX[j], SY[j], SW[j], SH[j], DX[j], DY[j], DW[j], DH[j]); if (F & 2) ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1; stat.draws = n;
  }
  // ------------------------------------------------------------------ one picture
  V.frame = 0; V.sky = null;
  /** f0 lays things on the ground (V.decal), f1 puts figures into the list (V.sprite, V.puff) */
  V.render = function (f0, f1) {
    V.frame++; stat.rows = 0; HY = V.HY = round(cam.hy * H); cs = sin(cam.yaw); cc = cos(cam.yaw); n = 0; nDecal = 0; const S = V.sky; ctx.imageSmoothingEnabled = Q.smooth > 0; if (Q.smooth > 0) ctx.imageSmoothingQuality = Q.smooth > 1 ? 'medium' : 'low';
    if (f0) f0(); if (S && HY > 0) { const pw = S.turn, a = ((1 - cam.yaw / TAU) % 1 + 1) % 1 * pw, half = D.atan(TH) / TAU * pw; let l = a - half; if (l < 0) l += pw; const sh = min(S.y0, HY / f * S.k), dh = sh / S.k * f; const u = half * 2, r = pw - l; if (r >= u) ctx.drawImage(S.c, l, S.y0 - sh, u, sh + 1, 0, HY - dh, W, dh + 1); else { const q = ceil(W * r / u); ctx.drawImage(S.c, 0, S.y0 - sh, (W - q) * u / W, sh + 1, q, HY - dh, W - q, dh + 1); ctx.drawImage(S.c, l, S.y0 - sh, r, sh + 1, 0, HY - dh, q, dh + 1); } if (HY - dh > .5) { ctx.fillStyle = S.up; ctx.fillRect(0, 0, W, HY - dh + 1); } }
    if (V.behind) V.behind(ctx); ground(); walls(); if (lowImg) lows(); if (f1) f1(); flush();
  };
})();
