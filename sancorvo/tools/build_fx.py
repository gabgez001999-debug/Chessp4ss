"""Smoke and fire flipbooks from a small 3D gas simulation:  python build_fx.py boom|fire|puff out.npy   then   python build_fx.py pack out.webp boom.npy fire.npy puff.npy
Every frame holds: R = how much light reaches the smoke from above, G = heat, B = light from the side, A = coverage."""
import sys, numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
rng = np.random.default_rng(7)

class Gas:
    def __init__(s, n, ny=None):
        s.n = n; s.ny = ny or n; S = (n, s.ny, n); s.S = S; s.v = np.zeros((3,) + S, np.float32); s.d = np.zeros(S, np.float32); s.t = np.zeros(S, np.float32)
        k = [np.fft.fftfreq(S[0]), np.fft.fftfreq(S[1]), np.fft.rfftfreq(S[2])]; s.K = np.stack(np.meshgrid(*k, indexing='ij')).astype(np.float32); s.K2 = (s.K ** 2).sum(0); s.K2[0, 0, 0] = 1; s.g = np.stack(np.meshgrid(*[np.arange(q, dtype=np.float32) for q in S], indexing='ij'))
    def project(s): F = np.fft.rfftn(s.v, axes=(1, 2, 3)); div = (F * s.K).sum(0) / s.K2; F -= s.K * div; s.v = np.fft.irfftn(F, s=s.S, axes=(1, 2, 3)).astype(np.float32)
    def adv(s, q, dt, p=None): return map_coordinates(q, p, order=1, mode='constant', cval=0)
    def step(s, dt, buoy=1., vort=.35, cool=.02, fade=.005, damp=.0):
        p = s.g - s.v * dt; s.v = np.stack([s.adv(c, dt, p) for c in s.v]); s.d = s.adv(s.d, dt, p) * (1 - fade); s.t = np.maximum(s.adv(s.t, dt, p) - cool * (.25 + s.t ** 2 * .8), 0)
        w = np.stack(np.gradient(s.v[2], axis=1)) - np.gradient(s.v[1], axis=2), np.gradient(s.v[0], axis=2) - np.gradient(s.v[2], axis=0), np.gradient(s.v[1], axis=0) - np.gradient(s.v[0], axis=1); w = np.stack(w); m = np.sqrt((w ** 2).sum(0)) + 1e-5; N = np.stack(np.gradient(m)); N /= np.sqrt((N ** 2).sum(0)) + 1e-5; s.v += vort * dt * np.cross(N, w, axis=0)
        s.v[1] += dt * (s.t * buoy - s.d * .02 * buoy); s.v *= 1 - damp * dt; s.project()

def shoot(g, dens=1.0, heat=1.0, out=128):
    """march front to back along z; light from straight above and from the left"""
    up = 2 if g.n < 100 else 1; d = zoom(g.d, up, order=1) * dens / up; t = zoom(g.t, up, order=1); top = np.exp(-np.cumsum(d[:, ::-1], 1)[:, ::-1] * .55); side = np.exp(-np.cumsum(d, 0) * .55); T = np.exp(-np.cumsum(d, 2)); T0 = np.concatenate([np.ones_like(T[..., :1]), T[..., :-1]], 2); a = (T0 - T); A = 1 - T[..., -1]; e = np.maximum(A, 1e-4)
    L = (a * top).sum(2) / e; S = (a * side).sum(2) / e; H = (T0 * (1 - np.exp(-t * heat / up * .55)) * t).sum(2) / up; A = np.maximum(A, 1 - np.exp(-H * 1.4)); im = np.stack([L, 1 - np.exp(-H * .55), S, A], -1); im = im[:, ::-1].transpose(1, 0, 2)
    k = out / im.shape[1]; im = zoom(im, (k, k, 1), order=1) if abs(k - 1) > .01 else im; return np.clip(im, 0, 1)
noise = lambda S, sc, a: gaussian_filter(rng.standard_normal(S), sc).astype(np.float32) * a * sc ** 1.5

CROP = dict(boom=(.13, .13, .80), fire=(.0, .0, 1.), puff=(.24, .235, .54))
def cut(im, k, out=128):      # window (left, top, size) of the picture, at full resolution
    x, y, s = CROP[k]; n = im.shape[0]; s = min(s, 1 - max(x, y)); a, b, c = int(x * n), int(y * n), int(s * n); q = im[b:b + c, a:a + c]; return np.clip(zoom(q, (out / q.shape[0], out / q.shape[1], 1), order=1), 0, 1)
def edge(im): h, w = im.shape[:2]; y, x = np.mgrid[0:h, 0:w]; m = np.clip(np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / 7., 0, 1); im = im.copy(); im[..., 3] *= m; return im

def boom():
    n = 72; g = Gas(n); X, Y, Z = g.g; c = np.array([n / 2, n * .30, n / 2]); r = np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2); nz = noise(g.S, 3.2, 1.) + noise(g.S, 1.6, .7); core = np.clip(1.25 - r / 9. + nz * .55, 0, 1.6); g.d = core * .55; g.t = core * 2.3; blast = np.exp(-(r / 13.) ** 2) * 4.2 * (1 + nz * .55); g.v = np.stack([(X - c[0]), (Y - c[1]) * 1.05, (Z - c[2])]) / (r + 1) * blast; F = []
    for i in range(64):     # no projection of the blast itself for the first frames: gas really expands
        for _ in range(2 if i > 10 else 1):
            keep = g.v.copy(); g.step(.9, buoy=.085, vort=.42, cool=.012 if i < 6 else .030, fade=.004 if i < 34 else .030, damp=.035)
            if i < 9: k = .92 ** (i + 1) * .75; g.v = g.v * (1 - k) + k * np.stack([map_coordinates(q, g.g - keep * .5, order=1) for q in keep]) * .90; g.d += np.clip(g.t - .5, 0, 1) * .10
        F.append(edge(cut(shoot(g, .55 * (1 if i < 40 else 1 - (i - 40) / 26), 1.0, 192), 'boom')))
    return np.array(F)
def fire():
    n = 56; g = Gas(n); X, Y, Z = g.g; F = []; r = np.hypot(X - n / 2, Z - n / 2); src = np.clip(1.2 - r / 9.5, 0, 1) * (np.abs(Y - 6) < 3.5)
    for i in range(110):
        q = np.roll(noise((n, n, n), 3., 1.), i, 1) if i % 3 == 0 else q; g.t = np.maximum(g.t, src * (1.9 + q * 1.2)); g.d = np.maximum(g.d, src * .16); g.v[0] += src * q * .5; g.v[2] += src * np.roll(q, 9, 0) * .5; g.step(1., buoy=.16, vort=.45, cool=.055, fade=.09, damp=.05)
        if i >= 46: F.append(edge(cut(shoot(g, .30, 1.25, 224), 'fire')))
    F = np.array(F); k = 32; a = F[:k].copy(); w = np.linspace(0, 1, 10)[:, None, None, None]; a[:10] = F[k:k + 10] * (1 - w) + F[:10] * w; return a     # loops
def puff():
    n = 64; g = Gas(n); X, Y, Z = g.g; r = np.sqrt((X - n / 2) ** 2 + (Y - n * .5) ** 2 + (Z - n / 2) ** 2); nz = noise(g.S, 3.4, 1.) + noise(g.S, 1.7, .8); g.d = np.clip(1.15 - r / 11. + nz * .6, 0, 1.2) * .8; g.v = np.stack([(X - n / 2), (Y - n / 2), (Z - n / 2)]) / (r + 2) * np.exp(-(r / 15.) ** 2) * 1.5 * (1 + nz); g.t = g.d * .0; F = []
    for i in range(32):
        for _ in range(2): keep = g.v.copy(); g.step(.8, buoy=.0, vort=.34, cool=1., fade=.010, damp=.05); g.v = g.v * .55 + keep * .45 * .97
        F.append(edge(cut(shoot(g, .55, 0., 256), 'puff')))
    return np.array(F)
if __name__ == '__main__':
    if sys.argv[1] != 'pack': np.save(sys.argv[2], (globals()[sys.argv[1]]() * 255 + .5).astype(np.uint8))
    else:
        from PIL import Image
        sheet = np.zeros((2048, 1024, 3), np.uint8); y = 0
        for f in sys.argv[3:]:
            F = np.load(f).astype(np.float32)
            for i, im in enumerate(F):
                r, c = divmod(i, 8); L = im[..., 0] * .72 + im[..., 2] * .28; q = lambda v, b: np.round(v / b) * b; sheet[y + r * 128:y + r * 128 + 128, c * 128:c * 128 + 128] = np.clip(np.stack([np.where(im[..., 3] > 1, q(L, 8), 0), q(im[..., 1], 4), q(im[..., 3], 4)], -1), 0, 255)
            y += (len(F) + 7) // 8 * 128
        Image.fromarray(sheet).save(sys.argv[2], lossless=True, quality=100, method=6); print(sheet.shape, y)
