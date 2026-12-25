"""BVH reader (CMU database, cgspeed conversion: frame 0 is a T-pose) and quaternion helpers."""
import numpy as np


def euler_mats(ang, order):
    """ang (T,n,3) degrees, order like 'ZYX' -> (T,n,3,3)"""
    a = np.radians(ang); R = np.broadcast_to(np.eye(3), a.shape[:2] + (3, 3)).copy()
    for k, ax in enumerate(order):
        c, s = np.cos(a[..., k]), np.sin(a[..., k]); M = np.zeros(a.shape[:2] + (3, 3)); i = 'XYZ'.index(ax); j, l = (i + 1) % 3, (i + 2) % 3
        M[..., i, i] = 1; M[..., j, j] = c; M[..., l, l] = c; M[..., j, l] = -s; M[..., l, j] = s; R = R @ M
    return R


class Bvh:
    def __init__(self, path, step=4):
        names, par, off, chans, st = [], [], [], [], []; lines = open(path).read().split('\n'); i = 0; end = False
        while not lines[i].startswith('MOTION'):
            t = lines[i].split(); i += 1
            if not t: continue
            if t[0] in ('ROOT', 'JOINT'): names.append(t[1]); par.append(st[-1] if st else -1); off.append(None); chans.append(None); cur = len(names) - 1
            elif t[0] == 'End': end = True
            elif t[0] == '{': st.append(-2 if end else len(names) - 1)
            elif t[0] == '}':
                if st.pop() == -2: end = False
            elif t[0] == 'OFFSET' and not end: off[-1] = [float(x) for x in t[1:4]]
            elif t[0] == 'CHANNELS': chans[-1] = t[2:]
        n = int(lines[i + 1].split()[-1]); self.dt = float(lines[i + 2].split()[-1]); D = np.array([l.split() for l in lines[i + 3:i + 3 + n]], np.float32)
        D = np.concatenate([D[:1], D[1::step]]); self.fps = 1 / self.dt / step; self.names = names; self.par = par; J = len(names); self.idx = {k: a for a, k in enumerate(names)}
        off = np.array(off, float); ang = np.zeros((len(D), J, 3)); root = None; c = 0
        for j, ch in enumerate(chans):
            if len(ch) == 6: root = D[:, c:c + 3]; c += 3; ch = ch[3:]
            ang[:, j] = D[:, c:c + 3]; c += 3; order = ''.join(x[0] for x in ch)
        L = euler_mats(ang, order); self.W = np.zeros_like(L); self.P = np.zeros((len(D), J, 3))
        for j in range(J):
            p = par[j]
            if p < 0: self.W[:, j] = L[:, j]; self.P[:, j] = root + off[j]
            else: self.W[:, j] = self.W[:, p] @ L[:, j]; self.P[:, j] = self.P[:, p] + (self.W[:, p] @ off[j])
        self.D = self.W @ np.swapaxes(self.W[:1], -1, -2)       # world rotation relative to the T-pose
        self.T = len(D)


def mat2quat(R):
    m = R; t = m[..., 0, 0] + m[..., 1, 1] + m[..., 2, 2]
    q = np.stack([m[..., 2, 1] - m[..., 1, 2], m[..., 0, 2] - m[..., 2, 0], m[..., 1, 0] - m[..., 0, 1], 1 + t], -1)
    a = np.stack([1 + m[..., 0, 0] - m[..., 1, 1] - m[..., 2, 2], m[..., 0, 1] + m[..., 1, 0], m[..., 0, 2] + m[..., 2, 0], m[..., 2, 1] - m[..., 1, 2]], -1)
    b = np.stack([m[..., 0, 1] + m[..., 1, 0], 1 - m[..., 0, 0] + m[..., 1, 1] - m[..., 2, 2], m[..., 1, 2] + m[..., 2, 1], m[..., 0, 2] - m[..., 2, 0]], -1)
    c = np.stack([m[..., 0, 2] + m[..., 2, 0], m[..., 1, 2] + m[..., 2, 1], 1 - m[..., 0, 0] - m[..., 1, 1] + m[..., 2, 2], m[..., 1, 0] - m[..., 0, 1]], -1)
    s = np.stack([q, a, b, c], -2); k = np.argmax(np.linalg.norm(s, axis=-1), -1); q = np.take_along_axis(s, k[..., None, None], -2)[..., 0, :]
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def from_to(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)
