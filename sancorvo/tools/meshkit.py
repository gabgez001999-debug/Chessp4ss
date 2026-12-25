"""Tiny surface-modelling kit: smooth grids that get cut by scalar fields into panels, windows and lights."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d


def curve(pts, smooth=.0, lo=None, hi=None):
    p = np.array(sorted(pts), float); f = PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False); a, b = p[0, 0], p[-1, 0]
    x = np.linspace(a, b, 400); y = f(x)
    if smooth: y = gaussian_filter1d(y, smooth * 400 / (b - a), mode='nearest')
    return lambda t: np.interp(t, x, y)


class Mesh:
    def __init__(s, P, F, N=None, mat=0, part=0, uv=None):
        s.P = np.asarray(P, float).reshape(-1, 3); s.F = np.asarray(F, int).reshape(-1, 3); s.N = np.asarray(N, float).reshape(-1, 3) if N is not None else None; s.mat = mat; s.part = part; s.uv = uv
        if s.N is None: s.N = normals(s.P, s.F)

    def copy(s, **k): m = Mesh(s.P.copy(), s.F.copy(), s.N.copy(), s.mat, s.part, None if s.uv is None else s.uv.copy()); m.__dict__.update(k); return m

    def set(s, **k): s.__dict__.update(k); return s


def normals(P, F, w=None):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def smooth_normals(m, ang=35, tol=1e-4):
    """angle-weighted normals across coincident vertices, hard edges above `ang` degrees; splits vertices"""
    F = m.F; P = m.P[F].reshape(-1, 3); n = np.cross(m.P[F[:, 1]] - m.P[F[:, 0]], m.P[F[:, 2]] - m.P[F[:, 0]]); ar = np.linalg.norm(n, axis=1, keepdims=True); fn = n / np.maximum(ar, 1e-14); key = np.round(P / tol).astype(np.int64)
    _, g = np.unique(key, axis=0, return_inverse=True); g = g.ravel(); C = np.repeat(np.arange(len(F)), 3); o = np.argsort(g, kind='stable'); gs = g[o]; st = np.flatnonzero(np.r_[True, gs[1:] != gs[:-1]]); en = np.r_[st[1:], len(gs)]; N = np.zeros_like(P); c = np.cos(np.radians(ang))
    for a, b in zip(st, en):
        idx = o[a:b]; f = C[idx]; D = fn[f] @ fn[f].T; W = (D > c) * ar[f].T; N[idx] = W @ fn[f]
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); uv = m.uv[F].reshape(-1, 2) if m.uv is not None else None
    k2 = np.concatenate([key, np.round(N * 200).astype(np.int64)] + ([np.round(uv * 4096).astype(np.int64)] if uv is not None else []), 1); _, i, inv = np.unique(k2, axis=0, return_index=True, return_inverse=True)
    return Mesh(P[i], inv.reshape(-1, 3), N[i], m.mat, m.part, uv[i] if uv is not None else None)


def grid(G, wrap=False, flip=False, **k):
    """G (a,b,3) -> mesh with smooth normals"""
    a, b = G.shape[:2]; I = np.arange(a * b).reshape(a, b)
    if wrap: I = np.concatenate([I, I[:1]], 0)
    q = np.stack([I[:-1, :-1], I[1:, :-1], I[1:, 1:], I[:-1, 1:]], -1).reshape(-1, 4); F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    if flip: F = F[:, ::-1]
    P = G.reshape(-1, 3); ar = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1); return Mesh(P, F[ar > 1e-10], None, **k)


def join(ms):
    ms = [m for m in ms if m is not None and len(m.F)]
    if not ms: return Mesh(np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3)))
    o = np.cumsum([0] + [len(m.P) for m in ms]); return Mesh(np.concatenate([m.P for m in ms]), np.concatenate([m.F + a for m, a in zip(ms, o)]), np.concatenate([m.N for m in ms]), ms[0].mat, ms[0].part)


def clean(m):
    u, inv = np.unique(m.F, return_inverse=True); m.P = m.P[u]; m.N = m.N[u]; m.uv = m.uv[u] if m.uv is not None else None; m.F = inv.reshape(-1, 3); return m


def _nrm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


TOL = .0007


def refine(m, f, L):
    """halve triangle edges that are longer than L and lie close to the zero line of f"""
    for _ in range(5):
        F = m.F; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E.sort(1); u, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.ravel(); ln = np.linalg.norm(m.P[u[:, 0]] - m.P[u[:, 1]], axis=1); v = f(m.P); a, b = v[u[:, 0]], v[u[:, 1]]
        c = f((m.P[u[:, 0]] + m.P[u[:, 1]]) / 2); mark = (ln > L) & (np.minimum(np.minimum(np.abs(a), np.abs(b)), np.abs(c)) < ln * .8) & (np.abs(c - (a + b) / 2) > TOL)      # only where the cut line bends
        if not mark.any(): break
        new = np.full(len(u), -1); new[mark] = len(m.P) + np.arange(mark.sum()); q = u[mark]; m = Mesh(np.r_[m.P, (m.P[q[:, 0]] + m.P[q[:, 1]]) / 2], F, np.r_[m.N, _nrm(m.N[q[:, 0]] + m.N[q[:, 1]])], m.mat, m.part); n = len(F); e = new[inv].reshape(3, n).T; out = [F[(e < 0).all(1)]]; c = (e >= 0).sum(1)
        for r in range(3):
            i, j, k = r, (r + 1) % 3, (r + 2) % 3
            s = (c == 1) & (e[:, i] >= 0); A, B, C, x = F[s, i], F[s, j], F[s, k], e[s, i]; out += [np.c_[A, x, C], np.c_[x, B, C]]
            s = (c == 2) & (e[:, k] < 0); A, B, C, x, y = F[s, i], F[s, j], F[s, k], e[s, i], e[s, j]; out += [np.c_[x, B, y], np.c_[A, x, y], np.c_[A, y, C]]
        s = c == 3; A, B, C = F[s].T; x, y, z = e[s].T; out += [np.c_[A, x, z], np.c_[x, B, y], np.c_[z, y, C], np.c_[x, y, z]]; m.F = np.concatenate(out)
    return m


def split(m, f, L=.02):
    """cut along f = 0 -> (inside f<0, outside)"""
    if not len(m.F): return m, m.copy()
    m = refine(m, f, L) if L else m; v = f(m.P); v = np.where(np.abs(v) < 1e-6, 1e-6, v); F = m.F; s = v[F] < 0; c = s.sum(1); ins, out = [F[c == 3]], [F[c == 0]]; P, N = [m.P], [m.N]; cache = {}; nv = len(m.P); newp, newn = [], []

    def cut(a, b):
        nonlocal nv
        k = (a, b) if a < b else (b, a)
        if k not in cache: t = v[k[0]] / (v[k[0]] - v[k[1]]); newp.append(m.P[k[0]] * (1 - t) + m.P[k[1]] * t); newn.append(_nrm(m.N[k[0]] * (1 - t) + m.N[k[1]] * t)); cache[k] = nv; nv += 1
        return cache[k]
    A, B = [], []
    for t in np.flatnonzero((c == 1) | (c == 2)):
        one = c[t] == 1; k = int(np.flatnonzero(s[t] == one)[0]); a, b, d = F[t, k], F[t, (k + 1) % 3], F[t, (k + 2) % 3]; x, y = cut(a, b), cut(a, d); (A if one else B).append((a, x, y)); (B if one else A).extend([(x, b, d), (x, d, y)])
    if newp: P.append(np.array(newp)); N.append(np.array(newn))
    P, N = np.concatenate(P), np.concatenate(N); r = []
    for base, ex in ((ins, A), (out, B)): r.append(clean(Mesh(P, np.concatenate(base + ([np.array(ex, int)] if ex else [])), N, m.mat, m.part)))
    return r


def border(m, skip=None):
    """boundary edges in winding order; skip(P) -> True for vertices that do not count as border"""
    key = np.round(m.P * 1e5).astype(np.int64); _, w = np.unique(key, axis=0, return_inverse=True); w = w.ravel(); F = m.F; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); a, b = w[E[:, 0]], w[E[:, 1]]; big = int(w.max()) + 1; k = a * big + b; r = b * big + a; e = E[~np.isin(k, r) & (a != b)]
    if skip is not None: q = skip(m.P); e = e[~(q[e[:, 0]] & q[e[:, 1]])]
    return e


def skirt(m, depth, skip=None, mat=None, bend=.0, dir=None):
    """folded edge: turns every open border inwards, gives sheet metal its thickness"""
    e = border(m, skip)
    if not len(e): return None
    d = -m.N if dir is None else np.broadcast_to(np.asarray(dir, float), m.N.shape); a, b = m.P[e[:, 0]], m.P[e[:, 1]]; c, g = b + d[e[:, 1]] * depth, a + d[e[:, 0]] * depth; out = _nrm(np.cross(b - a, m.N[e[:, 0]]))
    P = np.stack([a, b, c, g], 1).reshape(-1, 3); N = np.repeat(out[:, None], 4, 1).reshape(-1, 3); i = np.arange(len(e))[:, None] * 4; F = np.concatenate([i + [0, 2, 1], i + [0, 3, 2]]); q = Mesh(P, F, N, m.mat if mat is None else mat, m.part)
    # average normals along the strip so round corners shade smoothly
    key = np.round(P * 2e4).astype(np.int64); _, w = np.unique(key, axis=0, return_inverse=True); w = w.ravel(); A = np.zeros((w.max() + 1, 3)); np.add.at(A, w, N); A = _nrm(A[w]); ok = (A * N).sum(1) > .55; q.N = np.where(ok[:, None], A, N); return q


def mirror(m, part=None): P, N = m.P * [-1, 1, 1], m.N * [-1, 1, 1]; return Mesh(P, m.F[:, ::-1], N, m.mat, m.part if part is None else part, m.uv)


def offset(m, d, **k): r = m.copy(**k); r.P = r.P + r.N * d; return r


def flip(m): return Mesh(m.P, m.F[:, ::-1], -m.N, m.mat, m.part, m.uv)


def poly(pts, ax=(2, 1), r=.0):
    """signed distance to a polygon in the projection on axes `ax`, corners rounded by r"""
    V = np.array(pts, float); W = np.roll(V, -1, 0)
    if r:   # shrink, then grow the distance
        V = _inset(V, r); W = np.roll(V, -1, 0)

    def f(P):
        p = P[:, list(ax)]; d = np.full(len(p), 1e9); s = np.ones(len(p))
        for a, b in zip(V, W):
            e = b - a; w = p - a; t = np.clip((w @ e) / (e @ e + 1e-12), 0, 1); q = w - t[:, None] * e; d = np.minimum(d, (q * q).sum(1)); c1 = p[:, 1] >= a[1]; c2 = p[:, 1] < b[1]; c3 = e[0] * w[:, 1] > e[1] * w[:, 0]; s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
        return s * np.sqrt(d) - r
    return f


def _inset(V, r):
    a = .5 * np.sum(V[:, 0] * np.roll(V[:, 1], -1) - np.roll(V[:, 0], -1) * V[:, 1]); sg = 1 if a > 0 else -1; n = len(V); L = []
    for i in range(n): e = _nrm(V[(i + 1) % n] - V[i]); L.append((V[i] + sg * np.array([-e[1], e[0]]) * r, e))
    out = []
    for i in range(n): (p, d), (q, e) = L[i - 1], L[i]; c = d[0] * e[1] - d[1] * e[0]; out.append(q if abs(c) < 1e-6 else p + d * ((q - p)[0] * e[1] - (q - p)[1] * e[0]) / c)
    return np.array(out)


def circle(c, r, ax=(2, 1)): return lambda P: np.hypot(P[:, ax[0]] - c[0], P[:, ax[1]] - c[1]) - r


def lathe(prof, n=48, axis=0, c=(0, 0, 0), **k):
    """revolve [(axial, radius)...] around an axis"""
    p = np.array(prof, float); t = np.linspace(0, 2 * np.pi, n, endpoint=False); G = np.zeros((n, len(p), 3)); u, v = [(1, 2), (2, 0), (0, 1)][axis]; G[..., axis] = p[None, :, 0]; G[..., u] = np.cos(t)[:, None] * p[None, :, 1]; G[..., v] = np.sin(t)[:, None] * p[None, :, 1]; return grid(G + np.array(c), wrap=True, **k)


def box(c, h, r=0, **k):
    c, h = np.array(c, float), np.array(h, float)
    if not r:
        P, F = [], []
        for a in range(3):
            for s in (1, -1): u, v = (a + 1) % 3, (a + 2) % 3; q = np.zeros((4, 3)); q[:, a] = s * h[a]; q[:, u] = np.array([-1, 1, 1, -1]) * h[u]; q[:, v] = np.array([-1, -1, 1, 1]) * h[v] * s; i = len(P) * 4; P.append(q); F += [(i, i + 1, i + 2), (i, i + 2, i + 3)]
        return Mesh(np.concatenate(P) + c, F, np.repeat(np.concatenate([[np.eye(3)[a] * s] for a in range(3) for s in (1, -1)]), 4, 0), **k)
    n = 3; a = np.linspace(0, np.pi / 2, n); P = []; F = []; r = min(r, h.min() * .98); I = {}      # rounded box from a cube-sphere
    m = box((0, 0, 0), (1, 1, 1)); S = refine_uniform(m, 2); q = S.P / np.linalg.norm(S.P, axis=1, keepdims=True); s = np.sign(np.round(S.P, 6)); inner = np.where(np.abs(S.P) > .74, np.sign(S.P), np.clip(S.P * 1.0, -1, 1)); d = _nrm(np.where(np.abs(S.P) > .999, S.P, S.P * .5) * np.where(np.abs(S.P) > .999, 1, np.where(np.abs(S.P) > .74, 1.3, 0))); return Mesh(c + inner * (h - r) + d * r, S.F, d, **k)


def refine_uniform(m, n):
    for _ in range(n): m = refine(m, lambda P: np.zeros(len(P)), 1e-9) if False else _sub(m)
    return m


def _sub(m):
    F = m.F; E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E.sort(1); u, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.ravel(); n = len(F); e = (len(m.P) + inv).reshape(3, n).T; A, B, C = F.T; x, y, z = e.T
    return Mesh(np.r_[m.P, (m.P[u[:, 0]] + m.P[u[:, 1]]) / 2], np.concatenate([np.c_[A, x, z], np.c_[x, B, y], np.c_[z, y, C], np.c_[x, y, z]]), np.r_[m.N, _nrm(m.N[u[:, 0]] + m.N[u[:, 1]])], m.mat, m.part)


def xform(m, R=None, t=(0, 0, 0)): P = m.P if R is None else m.P @ np.asarray(R).T; N = m.N if R is None else m.N @ np.asarray(R).T; return Mesh(P + np.array(t), m.F, N, m.mat, m.part, m.uv)


def rot(ax, a): c, s = np.cos(a), np.sin(a); R = np.eye(3); i, j = [(1, 2), (2, 0), (0, 1)][ax]; R[i, i] = c; R[j, j] = c; R[i, j] = -s; R[j, i] = s; return R


def tube(path, r, n=10, closed=False, **k):
    p = np.array(path, float); t = _nrm(np.gradient(p, axis=0)) if not closed else _nrm(np.roll(p, -1, 0) - np.roll(p, 1, 0)); up = np.array([0, 1, 0.]) if abs(t[:, 1]).mean() < .8 else np.array([1., 0, 0]); a = _nrm(np.cross(t, up)); b = np.cross(a, t); g = np.linspace(0, 2 * np.pi, n, endpoint=False); r = np.broadcast_to(r, (len(p),))[:, None, None]; G = p[:, None] + r * (np.cos(g)[None, :, None] * a[:, None] + np.sin(g)[None, :, None] * b[:, None]); G = np.concatenate([G, G[:, :1]], 1); return grid(G, wrap=closed, flip=False, **k)
