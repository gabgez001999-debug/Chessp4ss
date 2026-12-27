/* San Corvo light: turns the 4-bit sound files into numbers. Runs beside the page as a worker, or inside it where there are no workers */
(function (self) {
  'use strict';
  var STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767], MOVE = [-1, -1, -1, -1, 2, 4, 6, 8], G = new Int32Array(89 * 16), N = new Int32Array(89 * 16);
  for (var i = 0; i < 89; i++) for (var q = 0; q < 16; q++) { var s = STEP[i], d = s >> 3; if (q & 1) d += s >> 2; if (q & 2) d += s >> 1; if (q & 4) d += s; G[i * 16 + q] = q & 8 ? -d : d; N[i * 16 + q] = Math.max(0, Math.min(88, i + MOVE[q & 7])) * 16; }
  /** u: blocks of 1024 bytes (first value, step, 0, nibbles); n: number of values wanted; out/from: go on where the last call stopped */
  self.ADPCM = function (u, n, out, from, blocks) {
    out = out || new Float32Array(n); var b = from || 0, o = b * 2041, L = u.length, K = 1 / 32768, stop = blocks ? b + blocks : 1e9; for (; b < stop && b * 1024 < L; b++) {
      var a = b * 1024, e = Math.min(a + 1024, L), p = (u[a] | u[a + 1] << 8) << 16 >> 16, x = Math.min(88, u[a + 2]) * 16; if (o < n) out[o++] = p * K; for (a += 4; a < e && o < n; a++) { var v = u[a], k = x + (v & 15); p += G[k]; if (p > 32767) p = 32767; else if (p < -32768) p = -32768; x = N[k]; out[o++] = p * K; if (o >= n) break; k = x + (v >> 4); p += G[k]; if (p > 32767) p = 32767; else if (p < -32768) p = -32768; x = N[k]; out[o++] = p * K; }
    } return out;
  };
  if (typeof window === 'undefined' && self.postMessage) self.onmessage = function (e) { var q = e.data, o = self.ADPCM(new Uint8Array(q.b), q.n); self.postMessage({ i: q.i, o: o }, [o.buffer]); };
})(self);
