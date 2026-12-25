"""Ground, wall and facade tiles. Every tile is a height field with materials painted on top, so normals, occlusion and colour agree.
Output: tiles_c.webp (colour), tiles_n.webp (normal xy + roughness), tiles_m.webp (glass, tint, unused), 4 x 8 layers of 512 px.   usage: build_textures.py [layer names]"""
import sys, os, json, numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree
N, S = 512, 2; n = N * S
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'tex')
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
G = lambda a, s: gaussian_filter(a, s, mode='wrap') if np.isscalar(s) or len(s) == a.ndim else a
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(beta, seed, lo=0, ax=1., ay=1.):
    """tileable 1/f noise, zero mean, unit deviation; ax/ay stretch it"""
    r = np.random.default_rng(seed); f = np.fft.rfft2(r.standard_normal((n, n))); fy = np.fft.fftfreq(n)[:, None] * n * ay; fx = np.fft.rfftfreq(n)[None] * n * ax; k = np.hypot(fx, fy); k[0, 0] = 1
    a = k ** (-beta / 2); a[k < lo] = 0; a[0, 0] = 0; o = np.fft.irfft2(f * a, (n, n)).astype(np.float32); return o / o.std()
def worley(m, seed, k=2, jitter=1.):
    r = np.random.default_rng(seed); g = int(np.sqrt(m)); p = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2) + .5 + (r.random((g * g, 2)) - .5) * jitter) / g % 1
    y, x = np.mgrid[0:n, 0:n] / n; d, i = cKDTree(p, boxsize=1).query(np.stack([x.ravel(), y.ravel()], 1), k=k, workers=1); return d.reshape(n, n, k).astype(np.float32) * g, i.reshape(n, n, k)

class Tile:
    def __init__(s, w, h, col='808080', rough=.85):
        s.w, s.h = w, h; s.C = np.ones((n, n, 3), np.float32) * hexc(col); s.H = np.zeros((n, n), np.float32); s.R = np.full((n, n), rough, np.float32); s.M = np.zeros((n, n), np.float32); s.T = np.zeros((n, n), np.float32)
        s.x = (np.arange(n) + .5) / n * w; s.y = (n - np.arange(n) - .5) / n * h; s.X, s.Y = np.meshgrid(s.x, s.y); s.px = w / n; s.py = h / n
    def paint(s, a, col=None, rough=None, z=None, add=None, glass=None, tint=None):
        """a = coverage 0..1"""
        if col is not None: c = hexc(col) if isinstance(col, str) else np.asarray(col, np.float32); s.C += (c - s.C) * a[..., None]
        for F, v in ((s.R, rough), (s.H, z), (s.M, glass), (s.T, tint)):
            if v is not None: F += (v - F) * a
        if add is not None: s.H += add * a
        return a
    def rect(s, x0, y0, x1, y1, bevel=.012, r=0, wrap=True, **k):
        e = max(s.px, s.py) * .75; out = np.zeros((n, n), np.float32)
        for ox in ((0, -s.w, s.w) if wrap else (0,)):
            for oy in ((0, -s.h, s.h) if wrap else (0,)):
                a, b, c, d = x0 + ox, y0 + oy, x1 + ox, y1 + oy
                if c < -.1 or a > s.w + .1 or d < -.1 or b > s.h + .1: continue
                qx = np.abs(s.X - (a + c) / 2) - (c - a) / 2 + r; qy = np.abs(s.Y - (b + d) / 2) - (d - b) / 2 + r; D = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r; out = np.maximum(out, np.clip(.5 - D / (2 * e), 0, 1)); 
        bz = k.pop('z', None); ad = k.pop('add', None); s.paint(out, **k)
        if bz is not None: s.H += (bz - s.H) * out
        if ad is not None: s.H += ad * out
        return out
    def arch(s, x0, y0, x1, y1, **k):
        cx, r = (x0 + x1) / 2, (x1 - x0) / 2; D = np.where(s.Y > y1 - r, np.hypot(s.X - cx, s.Y - (y1 - r)) - r, np.maximum(np.abs(s.X - cx) - r, y0 - s.Y)); a = np.clip(.5 - D / (2 * s.px), 0, 1).astype(np.float32); s.paint(a, **k); return a
    def grain(s, amp, beta=1.2, seed=1, col=.05, a=None, **k):
        q = noise(beta, seed, **k); w = 1 if a is None else a; s.H += q * amp * w; s.C *= 1 + (q * col * w)[..., None]; return q
    def streaks(s, seed, amt=.16, a=None):
        """rain dirt running down"""
        q = np.clip(noise(1.6, seed, ax=.05, ay=1) * .6 + noise(1.5, seed + 1) * .5 - .2, 0, 2) * (1 if a is None else a); s.C *= 1 - amt * q[..., None] * np.array([.9, 1., 1.12]); s.R = np.clip(s.R + q * .05, 0, 1)
    def window(s, x0, y0, x1, y1, depth=.12, frame=.05, col='e8e6e0', cols=1, rows=1, sill=.0, bar=.035, split=None, fr=.02, sillc=None):
        s.rect(x0 - .012, y0 - .012, x1 + .012, y1 + .012, z=-depth, col=col, rough=.5, tint=0)
        s.rect(x0, y0, x1, y1, z=-depth + fr, col=col, rough=.5, tint=0); xs = np.linspace(x0 + frame, x1 - frame + bar, cols + 1); ys = np.array([y0 + frame, *( [y0 + (y1 - y0) * split + bar / 2] if split else np.linspace(y0 + frame, y1 - frame + bar, rows + 1)[1:-1]), y1 - frame + bar])
        for i in range(cols):
            for j in range(len(ys) - 1): s.rect(xs[i], ys[j], xs[i + 1] - bar, ys[j + 1] - bar, z=-depth - .012, col='1a2126', rough=.06, glass=1, tint=0)
        if sill: s.rect(x0 - .06, y0 - sill, x1 + .06, y0 + .005, z=.05, col=sillc or col, rough=.7, tint=0 if not sillc else 1); 
    def done(s, ao=1., nz=1.):
        H = s.H; gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * s.px); gy = (np.roll(H, 1, 0) - np.roll(H, -1, 0)) / (2 * s.py); gx = np.clip(gx * nz, -3, 3); gy = np.clip(gy * nz, -3, 3); l = 1 / np.sqrt(gx * gx + gy * gy + 1); nx, ny = -gx * l, -gy * l
        A = np.ones_like(H)
        for r, k in ((.04, .55), (.15, .5), (.5, .35)): b = gaussian_filter(H, (r / s.py, r / s.px), mode='wrap'); A *= 1 - np.clip((b - H) / r * k, 0, .55) * ao
        C = s.C * (A * (1 - s.M) + s.M)[..., None]; d = lambda a: np.asarray(a, np.float32).reshape(N, S, N, S, -1).mean((1, 3))
        q = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); return q(d(C)), q(np.concatenate([d(nx * .5 + .5), d(ny * .5 + .5), d(s.R)], -1)), q(np.concatenate([d(s.M), d(s.T), d(A)], -1))

L = {}
def tile(f): L[f.__name__] = f; return f
# ------------------------------------------------------------- ground
@tile
def asphalt():
    t = Tile(5, 5, '4a4b4e', .88); d, _ = worley(200 ** 2, 1); s = 1 - ss(.1, .75, d[..., 0]); r = np.random.default_rng(2); _, i = worley(200 ** 2, 1, 1); v = r.random(200 ** 2 + 1)[i[..., 0]]
    t.H += s * .0035; t.C *= (.80 + .34 * v * s + .10 * s)[..., None]; q = noise(2.2, 3); t.C *= (1 + q * .055)[..., None]; t.R += q * .02 - s * .06; d2, _ = worley(5, 9); w = noise(1.7, 5) * .02; c = 1 - ss(.0, .012, np.abs(d2[..., 1] - d2[..., 0] + w * 2)); c *= ss(.1, .7, noise(2.4, 6)); t.C *= (1 - c * .55)[..., None]; t.H -= c * .006
    p = t.rect(1.3, 2.1, 2.5, 3.9, z=None, r=.05); t.C *= (1 - p * .22)[..., None]; return t.done(.6)
@tile
def sidewalk():
    t = Tile(3, 3, 'a9a59d', .86); r = np.random.default_rng(3); t.grain(.0009, .6, 1, .035); t.grain(.0012, 2.2, 4, .045)
    for i in range(2):
        for j in range(2): a = t.rect(i * 1.5 + .006, j * 1.5 + .006, i * 1.5 + 1.494, j * 1.5 + 1.494, r=.012, add=.008); t.C *= (1 + a * (r.random() - .5) * .10)[..., None]
    t.C *= (1 - (1 - ss(0, .006, t.H + .001)) * .35)[..., None]
    for _ in range(26): x, y, q = r.random() * 3, r.random() * 3, .012 + r.random() * .02; a = ss(q, q * .6, np.hypot((t.X - x + 1.5) % 3 - 1.5, (t.Y - y + 1.5) % 3 - 1.5)); t.C *= (1 - a * .32)[..., None]
    t.streaks(8, .05); return t.done(.8)
@tile
def concrete():
    t = Tile(4, 4, 'a3a19b', .84); t.grain(.0008, .5, 2, .03); q = t.grain(.002, 2.1, 5, .055); d, _ = worley(70 ** 2, 4); a = (1 - ss(.0, .16, d[..., 0])) * ss(.3, 1.2, noise(2, 7)); t.H -= a * .004; t.C *= (1 - a * .4)[..., None]
    for y in (0, 2): t.rect(0, y - .006, 4, y + .006, add=-.008)
    t.rect(-.006, 0, .006, 4, add=-.008); t.streaks(3, .10); return t.done()
@tile
def sand():
    t = Tile(4, 4, 'd9c39a', .95); q = noise(2.4, 1); w = np.sin((t.Y + noise(2.6, 4) * .09) * 2 * np.pi / 4 * 26) * .5 + .5; m = ss(-.6, 1.2, q); t.H += w * .012 * m + q * .012 + noise(.6, 2) * .0004; t.C *= (1 + noise(.2, 3) * .022 + q * .025 + (w * m - .3) * .05)[..., None]
    d, _ = worley(26 ** 2, 8); a = (1 - ss(.02, .11, d[..., 0])) * (noise(1, 9) > .9); t.H += a * .004; t.C += (hexc('f0e6d2') - t.C) * a[..., None] * .7; return t.done(.8)
@tile
def grass():
    t = Tile(3, 3, '55702f', .92); h = np.zeros((n, n), np.float32); r = np.random.default_rng(4)
    for k in range(7): a = r.standard_normal((n, n)).astype(np.float32); an = (k - 3) * .28; f = np.fft.rfft2(a); fy = np.fft.fftfreq(n)[:, None] * n; fx = np.fft.rfftfreq(n)[None] * n; u = fx * np.cos(an) + fy * np.sin(an); v = -fx * np.sin(an) + fy * np.cos(an); a = np.fft.irfft2(f * np.exp(-(u / 170) ** 2 - (v / 26) ** 2), (n, n)); h = np.maximum(h, a / a.std() + r.random() * .3)
    h = (h - h.min()) / (h.max() - h.min()); q = noise(2, 6); t.H += h * .05; k = h[..., None]; t.C = hexc('2f4319') * (1 - k) + hexc('8fa04c') * k; t.C += (hexc('a89a58') - t.C) * (ss(.4, 1.8, q) * .45)[..., None]; t.C *= (1 + q * .06)[..., None]; return t.done(.7, .5)
@tile
def rock():
    t = Tile(9, 9, '8d7558', .93); a = noise(2.8, 1); d, _ = worley(49, 5); y = t.Y + a * .22; s = np.sin(y * 2 * np.pi / 9 * 7) * .5 + .5; r = -np.abs(noise(2.9, 2)); H = r * .22 + d[..., 0] * .22 + s * .10 + noise(2.4, 4) * .05; t.H += H + noise(1.5, 3) * .007; k = ss(-.35, .35, H - H.mean())[..., None]; t.C = hexc('6d5a46') * (1 - k) + hexc('b09a78') * k; t.C *= (1 + a * .05 + noise(1.3, 7) * .05)[..., None]; return t.done(.8, .8)
@tile
def planks():
    t = Tile(3, 3, '9a8469', .82); r = np.random.default_rng(5); g = noise(1.7, 2, ax=1, ay=.06); m = 20
    for j in range(m):
        y = j * 3 / m; o = r.random() * 3; a = t.rect(0, y + .006, 3, y + 3 / m - .006, z=.02 + r.random() * .004, wrap=False); c = .82 + r.random() * .34; t.C *= (1 - a + a * c * np.array([1, 1, 1]).max())[..., None]; t.C += (np.array([.03, 0, -.03]) * (r.random() - .5))[None, None] * a[..., None]
        for x in (o % 3, (o + 1.5) % 3): t.rect(x - .004, y, x + .004, y + 3 / m, z=.004); [t.paint(ss(.007, .004, np.hypot((t.X - x - q + 1.5) % 3 - 1.5, t.Y - y - 3 / m * f)), '3c342c', .5, add=-.003) for q in (-.03, .03) for f in (.3, .7)]
    t.H += g * .0012; t.C *= (1 + g * .10 + noise(.5, 6, ay=.1) * .05)[..., None]; e = t.H < .012; t.C *= np.where(e, .35, 1.)[..., None]; return t.done(.8)
@tile
def pavers():
    t = Tile(2.4, 2.4, '8f8a83', .84); r = np.random.default_rng(6); w, h = .2, .1; cols = [hexc(c) for c in ('b7a48e', 'a78f78', 'c2b5a2', '9c7a64', 'ab9a88')]
    for j in range(24):
        for i in range(12): x = i * w + (j % 2) * w / 2; a = t.rect(x + .003, j * h + .003, x + w - .003, j * h + h - .003, r=.006, z=.01 + r.random() * .002); t.C += (cols[r.integers(5)] * (.92 + r.random() * .16) - t.C) * a[..., None]
    t.grain(.0007, .7, 3, .05); t.C *= (1 + noise(2.2, 8) * .05)[..., None]; return t.done(.9)
@tile
def roof():
    t = Tile(5, 5, '77736d', .93); d, i = worley(150 ** 2, 1); s = 1 - ss(.1, .7, d[..., 0]); v = np.random.default_rng(1).random(150 ** 2 + 1)[i[..., 0]]; t.H += s * .006; t.C *= (.72 + s * .18 + v * .26)[..., None]; q = noise(2.4, 2); t.C *= (1 + q * .09)[..., None]
    for x in (0, 2.5): t.rect(x - .05, 0, x + .05, 5, col='5b5854', add=.006)
    t.rect(1.2, .8, 2., 1.7, col='504e4b', r=.05); return t.done(.7)
@tile
def plaster():
    t = Tile(4, 4, 'e6e3dc', .9); t.T[:] = 1; t.grain(.0016, .9, 1, .012); t.grain(.0015, 2, 4, .02); t.streaks(5, .07); return t.done()
@tile
def corrugated():
    t = Tile(2.4, 2.4, 'b9bdbf', .5); t.T[:] = 1; t.H += np.sin(t.X * 2 * np.pi / 2.4 * 24) * .011; q = noise(1.8, 2, ax=.12, ay=1); a = ss(1.2, 2.3, q); t.paint(a, '8a5a3a', .85, tint=.2); t.rect(0, -.006, 2.4, .006, add=-.004); t.streaks(4, .10); t.C *= (1 + noise(2, 9) * .03)[..., None]; return t.done(.8)
@tile
def rooftiles():
    t = Tile(2.4, 2.4, 'b5623f', .82); r = np.random.default_rng(7); u = (t.X / .2) % 1; v = (t.Y / .3) % 1; i = (t.X // .2).astype(int) % 12; j = (t.Y // .3).astype(int) % 8; q = r.random((12, 8))[i, j]; t.H += np.sqrt(np.clip(1 - (u * 2 - 1) ** 2, 0, 1)) * .055 + (1 - v) * .045; t.C *= (.74 + q * .42)[..., None]; t.C *= (1 - .45 * ss(.06, 0, v) - .35 * ss(.10, 0, np.minimum(u, 1 - u)))[..., None]; t.grain(.0008, 1.2, 3, .05); return t.done(.8, .8)
@tile
def metal():
    t = Tile(2, 2, 'd5d6d6', .42); t.T[:] = 1; q = noise(2.2, 1); t.R += q * .05; t.C *= (1 + noise(.8, 2) * .012 + q * .02)[..., None]; s = np.clip(noise(1., 5, ay=.03) - 2.2, 0, 1); t.R += s * .3; t.C *= (1 - s * .15)[..., None]; return t.done(.5)
@tile
def scrub():
    t = Tile(12, 12, 'a5925f', .95); a = noise(1.9, 1); b = noise(2.4, 2); t.C *= (1 + noise(.8, 3) * .06 + a * .05)[..., None]; k = ss(-.6, 1.4, b)[..., None]; t.C += (hexc('8c8a4e') - t.C) * k * .5; s = np.zeros((n, n), np.float32); w = noise(1.8, 11) * .10
    for m, sd, z in ((11, 5, .42), (17, 6, .30), (25, 7, .2)): d, i = worley(m * m, sd); v = np.random.default_rng(sd).random(m * m + 1)[i[..., 0]]; q = np.clip(1 - (d[..., 0] + w) / (.18 + v * .30), 0, 1) * (v > .55) * ss(-1.2, .6, b); s = np.maximum(s, np.sqrt(q) * z)
    s *= 1 + noise(1.2, 8) * .22; t.H += s + a * .02; c = ss(.03, .20, s)[..., None]; g = noise(1., 9)[..., None]; t.C += (hexc('55603a') * (1 + g * .20) * (.72 + s[..., None] * 1.1) - t.C) * c * .92; return t.done(.8, .6)
@tile
def brick():
    t = Tile(2, 1.95, 'b9b2a6', .93); r = np.random.default_rng(8); w, h = .25, .075; c = [hexc(q) for q in ('9a4f38', 'a85a40', '87422f', 'b2684a', '93503d')]
    for j in range(26):
        for i in range(8): x = i * w + (j % 2) * w / 2; a = t.rect(x + .005, j * h + .005, x + w - .005, j * h + h - .005, r=.003, z=.009 + r.random() * .003, rough=.86); t.C += (c[r.integers(5)] * (.85 + r.random() * .3) - t.C) * a[..., None]
    t.grain(.0007, 1., 2, .05); t.streaks(4, .07); return t.done()
@tile
def fabric():
    t = Tile(1.2, 1.2, 'ececec', .9); t.T[:] = 1; k = 2 * np.pi / 1.2; t.H += np.sin(t.X * k * 90) * np.sin(t.Y * k * 90) * .0007; t.paint((((t.X / .3) % 1) < .5).astype(np.float32), 'f4f1ea', tint=0); t.C *= (1 + noise(2, 2) * .03)[..., None]; return t.done(.5)
# ------------------------------------------------------------- facades (floor by floor, y = 0 is the lower edge of a storey)
def wall(t, seed, tint=1, amp=.0016): t.T[:] = tint; t.grain(amp, 1., seed, .012); t.grain(.001, 2.1, seed + 1, .02)
@tile
def f_curtain():
    t = Tile(6, 7.2, 'c9ced2', .35)
    for j in range(2):
        y = j * 3.6; t.rect(0, y, 6, y + .95, col='6e7f8c', rough=.12, z=-.01, tint=1)
        for i in range(4): x = i * 1.5; t.rect(x + .03, y + .98, x + 1.47, y + 3.57, z=-.05, col='1a2126', rough=.05, glass=1)
        t.rect(0, y + .93, 6, y + .99, z=.05, col='dfe3e6', rough=.3)
    for i in range(4): t.rect(i * 1.5 - .035, 0, i * 1.5 + .035, 7.2, z=.10, col='dfe3e6', rough=.3)
    return t.done(.7)
@tile
def f_ribbon():
    t = Tile(7.2, 7.0, 'd8d2c6', .86); wall(t, 3)
    for j in range(2):
        y = j * 3.5; t.rect(0, y + 1.05, 7.2, y + 2.95, z=-.22, col='3c3f42', rough=.5, tint=0)
        for i in range(6): x = i * 1.2; t.rect(x + .04, y + 1.10, x + 1.16, y + 2.90, z=-.26, col='1a2126', rough=.06, glass=1)
        t.rect(0, y + .97, 7.2, y + 1.06, z=.06, tint=1); t.rect(0, y - .01, 7.2, y + .01, add=-.02)
    for i in range(2): t.rect(i * 3.6 - .22, 0, i * 3.6 + .22, 7, z=.09, col='d8d2c6', rough=.86, tint=1, glass=0)
    t.streaks(6, .12, 1 - t.M); return t.done()
@tile
def f_stone():
    t = Tile(7.2, 7.6, 'cfc4ae', .87); wall(t, 7)
    for j in range(16): t.rect(0, j * .475 - .012, 7.2, j * .475 + .012, add=-.022)
    for j in range(2):
        y = j * 3.8
        for i in range(3):
            x = i * 2.4 + .55; t.rect(x - .16, y + .55, x + 1.46, y + 3.32, z=.07, col='ddd4c0', tint=1); t.arch(x, y + .75, x + 1.3, y + 3.1, z=-.26, col='4a4038', rough=.6, tint=0); a = t.arch(x + .07, y + .82, x + 1.23, y + 3.03, z=-.28, col='1a2126', rough=.06, glass=1)
            for q in (x + .65,): t.rect(q - .03, y + .8, q + .03, y + 3.05, z=-.25, col='4a4038', glass=0, rough=.6)
            t.rect(x, y + 2.2, x + 1.3, y + 2.27, z=-.25, col='4a4038', glass=0, rough=.6); t.rect(x - .22, y + .55, x + 1.52, y + .75, z=.16, col='ddd4c0', tint=1); t.rect(x + .5, y + 3.05, x + .8, y + 3.40, z=.13, col='ddd4c0', tint=1, glass=0)
        t.rect(0, y - .10, 7.2, y + .12, z=.18, col='ddd4c0', tint=1)
    t.streaks(9, .16, 1 - t.M); return t.done()
@tile
def f_brick():
    t = Tile(6, 6.4, 'c0b8aa', .93); r = np.random.default_rng(8); hb, wb = 6.4 / 84, .25; j = np.floor(t.Y / hb).astype(int); ox = (j % 2) * wb / 2; i = np.floor((t.X + ox) / wb).astype(int) % 24; fx = ((t.X + ox) / wb % 1) * wb; fy = (t.Y / hb % 1) * hb; e = np.minimum(np.minimum(fx, wb - fx), np.minimum(fy, hb - fy)); a = ss(.002, .008, e).astype(np.float32); v = r.random((24, 85)); t.paint(a, 'b26a50', .86, z=.010, tint=1); t.C *= (1 + a * (v[i, j % 85] - .5) * .42)[..., None]; t.T[:] = 1; t.grain(.0008, 1, 4, .04)
    for q in range(2):
        y = q * 3.2
        for k in range(3): x = k * 2 + .5; t.rect(x - .10, y + 2.62, x + 1.10, y + 2.86, z=.03, col='cfc6b4', rough=.85, tint=0); t.window(x, y + .85, x + 1.0, y + 2.62, .14, .05, 'e9e6dc', 1, 2, .12, sillc='cfc6b4')
    t.streaks(5, .12, 1 - t.M); return t.done()
@tile
def f_deco():
    t = Tile(6.4, 6.6, 'efeae0', .88); wall(t, 11, amp=.001)
    for j in range(2):
        y = j * 3.3
        for q in range(3): t.rect(0, y + .30 + q * .16, 6.4, y + .38 + q * .16, z=.05, r=.03, tint=1)
        t.rect(0, y + 2.72, 6.4, y + 2.86, z=.42, col='f7f4ee', rough=.8, tint=.3)
        for i in range(2): x = i * 3.2 + .6; t.window(x, y + .95, x + 2.0, y + 2.55, .16, .06, 'f4f1ea', 3, 2)
        t.C *= (1 - .32 * ss(.55, 0, y + 2.72 - t.Y) * (t.Y < y + 2.72) * (t.Y > y + 1.6) * (1 - t.M))[..., None]
    for i in range(2): t.rect(i * 3.2 - .10, 0, i * 3.2 + .10, 6.6, z=.10, r=.05, tint=.5, col='f7f4ee')
    t.streaks(12, .08, 1 - t.M); return t.done(.8)
@tile
def f_balcony():
    t = Tile(7.2, 6.4, 'ddd8ce', .86); wall(t, 21)
    for j in range(2):
        y = j * 3.2
        for i in range(2):
            x = i * 3.6 + .3; t.rect(x, y + .12, x + 3.0, y + 2.85, z=-.9, col='c4beb2', tint=1); t.C *= (1 - .55 * t.rect(x, y + .12, x + 3, y + 2.85) * (.55 + .45 * ss(y + 1.2, y + 2.8, t.Y)))[..., None]; t.window(x + .3, y + .18, x + 2.7, y + 2.5, .95, .05, '3b3d40', 3, 1)
            t.rect(x - .04, y + .10, x + 3.04, y + 1.12, z=.02, col='9fb4b8', rough=.10, tint=0, glass=.35); t.rect(x - .06, y + 1.10, x + 3.06, y + 1.17, z=.07, col='46484a', rough=.4, glass=0, tint=0)
            for q in range(4): t.rect(x + q - .02, y + .1, x + q + .02, y + 1.12, z=.06, col='46484a', rough=.4, glass=0, tint=0)
        t.rect(0, y - .1, 7.2, y + .11, z=.10, col='eae6dd', tint=.6)
    t.streaks(22, .10, 1 - (t.M > .2)); return t.done(.7)
@tile
def f_hotel():
    t = Tile(8, 6.4, 'eee6d8', .88); wall(t, 31)
    for j in range(2):
        y = j * 3.2
        for i in range(2):
            x = i * 4; t.window(x + .5, y + .15, x + 2.3, y + 2.45, .2, .05, 'f2efe8', 2, 1); t.window(x + 2.85, y + 1.0, x + 3.55, y + 2.45, .16, .05, 'f2efe8', 1, 2, .07); t.rect(x + .32, y + .05, x + 2.48, y + .17, z=.35, col='f2efe8', tint=.4)
            for q in range(15): t.rect(x + .36 + q * .15 - .011, y + .16, x + .36 + q * .15 + .011, y + 1.05, z=.33, col='2c2e30', rough=.45, glass=0, tint=0)
            t.rect(x + .32, y + 1.03, x + 2.48, y + 1.08, z=.36, col='2c2e30', rough=.45, glass=0, tint=0)
    t.streaks(32, .10, 1 - t.M); return t.done(.8)
@tile
def f_ware():
    t = Tile(9.6, 6, 'b4babd', .55); t.T[:] = 1; t.H += np.sin(t.X * 2 * np.pi / 9.6 * 48) * .014
    for i in range(2): t.window(i * 4.8 + .9, 4.2, i * 4.8 + 3.9, 5.3, .06, .05, '53585b', 4, 1)
    for i in range(4): t.rect(i * 2.4 - .05, 0, i * 2.4 + .05, 6, z=.03, col='a9afb2', tint=1, glass=0)
    a = ss(.7, 1.9, noise(1.9, 3, ax=.10, ay=1) - .4) * (1 - t.M); t.paint(a, '85573a', .88, tint=.15); t.rect(0, 0, 9.6, .35, z=.03, col='8a8780', rough=.9, tint=0); t.streaks(5, .16, 1 - t.M); return t.done(.8)
@tile
def f_fins():
    t = Tile(6, 8, '2b3036', .3)
    for j in range(2): y = j * 4; t.rect(0, y + .5, 6, y + 4, z=-.12, col='141a20', rough=.05, glass=1); t.rect(0, y, 6, y + .52, z=-.08, col='22282e', rough=.18, tint=.4)
    for i in range(6): t.rect(i - .06, 0, i + .06, 8, z=.22, col='b9a27a' if i % 3 == 0 else '3f454b', rough=.32, glass=0, tint=0)
    return t.done(.6)
@tile
def f_villa():
    t = Tile(8, 6.4, 'f1e6d2', .92); wall(t, 41, amp=.003)
    for j in range(2):
        y = j * 3.2
        for i in range(2):
            x = i * 4 + 1.35; t.window(x, y + .85, x + 1.3, y + 2.35, .18, .05, '6b4a32', 2, 2, .10, sillc='f1e6d2')
            for q, sx in ((x - .66, 1), (x + 1.34, 1)):
                t.rect(q, y + .80, q + .62, y + 2.40, z=.04, col='4f6f68', rough=.6, tint=0)
                for k in range(16): t.rect(q + .06, y + .90 + k * .09, q + .56, y + .95 + k * .09, z=.062, col='587a72', rough=.6)
    t.streaks(42, .08, 1 - t.M); return t.done(.9)
def shop(t, y1, frame, cols, door, sign, seed):
    pass
@tile
def f_shopA():
    t = Tile(8, 4.2, 'd9d4ca', .7); wall(t, 51); t.rect(0, 3.05, 8, 3.95, z=.10, col='ececec', rough=.5, tint=1); t.rect(0, 3.0, 8, 3.07, z=.14, col='2c2e30', rough=.4, tint=0); t.rect(0, 3.93, 8, 4.03, z=.17, col='e2ded6', tint=0)
    t.rect(.2, .1, 7.8, 2.98, z=-.12, col='26282a', rough=.4, tint=0)
    for a, b in ((.28, 1.9), (1.98, 3.38), (4.62, 6.02), (6.1, 7.72)): t.rect(a, .52, b, 2.90, z=-.15, col='1a2126', rough=.05, glass=1); t.rect(a, .14, b, .46, z=-.10, col='3a3d40', rough=.5)
    for a, b in ((3.46, 3.98), (4.02, 4.54)): t.rect(a, .12, b, 2.35, z=-.16, col='1a2126', rough=.05, glass=1)
    t.rect(3.46, 2.42, 4.54, 2.90, z=-.15, col='1a2126', rough=.05, glass=1); [t.rect(q - .015, .85, q + .015, 1.45, z=-.06, col='c9cccf', rough=.2, glass=0) for q in (3.92, 4.08)]; t.streaks(52, .06, 1 - t.M); return t.done(.8)
@tile
def f_shopB():
    t = Tile(8, 4.2, 'a86a52', .85); wall(t, 61, amp=.002)
    for x in (0, 4): t.rect(x - .35, 0, x + .35, 3.2, z=.12, col='8d8478', rough=.8, tint=0); t.rect(x - .42, 0, x + .42, .3, z=.16, col='7b7368', tint=0)
    t.rect(0, 3.2, 8, 4.0, z=.15, col='ededed', rough=.55, tint=1); t.rect(0, 3.97, 8, 4.1, z=.24, col='8d8478', tint=0); t.window(.5, .75, 3.5, 3.05, .16, .07, '3d3029', 3, 1, split=.72)
    t.rect(4.5, .05, 7.5, 3.05, z=-.12, col='8f9496', rough=.45, tint=0); t.H += np.where((t.X > 4.5) & (t.X < 7.5) & (t.Y < 3.05), np.abs(np.sin(t.Y * np.pi / .1)) * .02, 0); t.rect(4.5, .05, 7.5, .17, z=-.07, col='6a6f72', rough=.45); t.streaks(62, .16, 1 - t.M); return t.done(.9)
@tile
def f_lobby():
    t = Tile(9, 6, '8f8a83', .4); wall(t, 71, amp=.0004); t.C *= (1 + noise(2.4, 72, ax=.6) * .05)[..., None]
    for i in range(3): x = i * 3; t.rect(x + .35, .06, x + 2.65, 5.1, z=-.45, col='1a2126', rough=.05, glass=1); [t.rect(x + q - .025, .05, x + q + .025, 5.1, z=-.36, col='3a3e42', rough=.35, glass=0, tint=0) for q in (.35, 1.5, 2.65)]; t.rect(x + .35, 2.6, x + 2.65, 2.68, z=-.36, col='3a3e42', rough=.35, glass=0, tint=0)
    t.rect(0, 5.35, 9, 5.9, z=.2, col='7d7871', rough=.35, tint=1); return t.done(.8)
@tile
def f_panel():
    t = Tile(6.4, 5.8, 'c9c5bb', .9); wall(t, 81, amp=.002)
    for j in range(2):
        y = j * 2.9; t.rect(0, y - .012, 6.4, y + .012, z=-.02)
        for i in range(2): x = i * 3.2; t.rect(x - .012, 0, x + .012, 5.8, z=-.02); t.window(x + .75, y + .85, x + 2.45, y + 2.25, .10, .06, 'dcdad3', 2, 1, .05); t.rect(x + .85, y + .25, x + 1.6, y + .72, z=.28, col='d4d3cd', rough=.6, tint=0) if (i + j) % 2 else None
    t.streaks(82, .24, 1 - t.M); return t.done()
@tile
def f_blank():
    t = Tile(8, 8, 'cbc5b9', .9); wall(t, 91, amp=.002); t.rect(2.1, 0, 2.22, 8, z=.10, col='8c8a86', rough=.5, tint=0); t.rect(2.4, 0, 2.47, 8, z=.07, col='8c8a86', rough=.5, tint=0)
    for y in (1, 3.7, 6.4): t.rect(2.02, y, 2.55, y + .06, z=.13, col='6e6c69', tint=0)
    for x, y in ((5.2, 2.4), (5.2, 6.2)): t.rect(x, y, x + .7, y + .5, z=.05, col='7e7c78', tint=0); [t.rect(x + .04, y + .05 + q * .075, x + .66, y + .09 + q * .075, z=.02, col='4a4946') for q in range(6)]
    t.rect(0, -.012, 8, .012, add=-.02); t.rect(0, 3.988, 8, 4.012, add=-.02); t.streaks(92, .26); return t.done()
# spare layers: cliff-side concrete with weathering, container steel, hazard paint
@tile
def container():
    t = Tile(2.4, 2.4, 'cfcfcf', .5); t.T[:] = 1; w = 2 * np.abs(((t.X / .3) % 1) - .5); t.H += ss(.25, .6, w) * .036; a = ss(1.0, 2.0, noise(1.7, 3, ax=.2, ay=1) - .3); t.paint(a, '7c4a2e', .9, tint=.1); t.streaks(4, .14); return t.done(.8)

ORDER = list(L); 
def run(k):
    c, nr, m = L[k](); return k, c, nr, m
if __name__ == '__main__':
    pick = sys.argv[1:] or ORDER; R = {}
    with Pool(4) as p:
        for k, c, nr, m in p.imap_unordered(run, pick): R[k] = (c, nr, m)
    os.makedirs(OUT, exist_ok=True)
    if len(pick) < len(ORDER):
        for q, f in enumerate(('c', 'n', 'm')):
            I = np.asarray(Image.open(f'{OUT}/tiles_{f}.webp').convert('RGB')).copy()
            for k in pick: i = ORDER.index(k); I[(i // 4) * N:(i // 4 + 1) * N, (i % 4) * N:(i % 4 + 1) * N] = R[k][q]
            Image.fromarray(I).save(f'{OUT}/tiles_{f}.webp', quality=(82, 86, 80)[q], method=5)
    else:
        for q, f in enumerate(('c', 'n', 'm')):
            I = np.zeros((8 * N, 4 * N, 3), np.uint8)
            for i, k in enumerate(ORDER): I[(i // 4) * N:(i // 4 + 1) * N, (i % 4) * N:(i % 4 + 1) * N] = R[k][q]
            Image.fromarray(I).save(f'{OUT}/tiles_{f}.webp', quality=(82, 86, 80)[q], method=5)
    print(len(ORDER), ' '.join(f'{i}:{k}' for i, k in enumerate(ORDER)))
