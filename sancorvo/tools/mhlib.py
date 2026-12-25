"""MakeHuman (CC0 assets) -> game characters.

Loads the hm08 base mesh, applies shape targets, fits clothes/hair/eyes, reduces the
163-bone rig to the game rig (all fingers kept) and writes a compact binary mesh.

MH   = data dir of github.com/makehumancommunity/makehuman (base mesh, targets, rig)
MD   = data dir of the makehuman-data package (clothes, hair, skins)
"""
import json, os, struct
import numpy as np

MH = os.environ.get('MH_DATA', '/home/user/makehumancommunity/makehuman/makehuman/data/')
MD = os.environ.get('MH_ASSETS', '/tmp/claude-0/s/698666756738/scratchpad/mhdata/x/usr/share/makehuman/data/')
DM = 0.1  # MakeHuman works in decimetres

# ---------------------------------------------------------------- game rig
# name, parent, MakeHuman head joint, tail joint, MakeHuman bones merged into it
SIDE = []
for s in 'LR':
    SIDE += [
        ('clav' + s, 'chest', f'clavicle.{s}____head', f'clavicle.{s}____tail', [f'clavicle.{s}', f'shoulder01.{s}']),
        ('arm' + s, 'clav' + s, f'upperarm01.{s}____head', f'lowerarm01.{s}____head', [f'upperarm01.{s}']),
        ('armT' + s, 'arm' + s, f'upperarm02.{s}____head', f'lowerarm01.{s}____head', [f'upperarm02.{s}']),
        ('fore' + s, 'arm' + s, f'lowerarm01.{s}____head', f'wrist.{s}____head', [f'lowerarm01.{s}']),
        ('foreT' + s, 'fore' + s, f'lowerarm02.{s}____head', f'wrist.{s}____head', [f'lowerarm02.{s}']),
        ('hand' + s, 'fore' + s, f'wrist.{s}____head', f'finger3-1.{s}____head',
         [f'wrist.{s}'] + [f'metacarpal{i}.{s}' for i in range(1, 5)]),
    ]
    for fi, fn in enumerate(['th', 'in', 'mi', 'ri', 'pi'], 1):
        for j in range(1, 4):
            SIDE.append((f'{fn}{j}{s}', 'hand' + s if j == 1 else f'{fn}{j-1}{s}',
                         f'finger{fi}-{j}.{s}____head', f'finger{fi}-{j}.{s}____tail', [f'finger{fi}-{j}.{s}']))
    SIDE += [
        ('thigh' + s, 'hips', f'upperleg01.{s}____head', f'lowerleg01.{s}____head',
         [f'upperleg01.{s}', f'upperleg02.{s}']),
        ('calf' + s, 'thigh' + s, f'lowerleg01.{s}____head', f'foot.{s}____head', [f'lowerleg01.{s}', f'lowerleg02.{s}']),
        ('foot' + s, 'calf' + s, f'foot.{s}____head', f'toe2-1.{s}____head', [f'foot.{s}']),
        ('toe' + s, 'foot' + s, f'toe2-1.{s}____head', f'toe2-3.{s}____tail',
         [f'toe{i}-{j}.{s}' for i in range(1, 6) for j in range(1, 4)]),
    ]
RIG = [
    ('hips', None, 'root____head', 'spine05____head', ['root', 'pelvis.L', 'pelvis.R']),
    ('spine1', 'hips', 'spine05____head', 'spine03____head', ['spine05', 'spine04']),
    ('spine2', 'spine1', 'spine03____head', 'spine02____head', ['spine03']),
    ('chest', 'spine2', 'spine02____head', 'neck01____head', ['spine02', 'spine01', 'breast.L', 'breast.R']),
    ('neck1', 'chest', 'neck01____head', 'neck02____head', ['neck01']),
    ('neck2', 'neck1', 'neck02____head', 'head____head', ['neck02', 'neck03']),
    ('head', 'neck2', 'head____head', 'head____tail', ['head']),
    ('eyeL', 'head', 'eye.L____head', 'eye.L____tail', ['eye.L']),
    ('eyeR', 'head', 'eye.R____head', 'eye.R____tail', ['eye.R']),
] + SIDE
RIG_INDEX = {b[0]: i for i, b in enumerate(RIG)}


# ---------------------------------------------------------------- loading
def _load_obj(path):
    V, T, F, FT, G = [], [], [], [], []
    g = ''
    for l in open(path):
        if l.startswith('v '):
            V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '):
            T.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '):
            g = l[2:].strip()
        elif l.startswith('f '):
            a = [t.split('/') for t in l.split()[1:]]
            v = [int(x[0]) - 1 for x in a]
            t = [int(x[1]) - 1 if len(x) > 1 and x[1] else 0 for x in a]
            if len(v) == 3: v.append(v[0]); t.append(t[0])
            F.append(v); FT.append(t); G.append(g)
    return np.array(V), np.array(T), np.array(F), np.array(FT), np.array(G)


class Base:
    _i = None

    def __init__(self):
        self.V, self.T, self.F, self.FT, self.G = _load_obj(MH + '3dobjs/base.obj')
        sk = json.load(open(MH + 'rigs/default.mhskel'))
        self.joints = sk['joints']
        w = json.load(open(MH + 'rigs/default_weights.mhw'))['weights']
        n = len(self.V)
        W = np.zeros((n, len(RIG)), np.float32)
        owner = {}
        for i, b in enumerate(RIG):
            for m in b[4]: owner[m] = i
        parents = {k: v['parent'] for k, v in sk['bones'].items()}
        for b, lst in w.items():
            o = b
            while o not in owner:
                o = parents[o]
                if o is None: break
            if o is None or not lst: continue
            idx = np.array([x[0] for x in lst]); val = np.array([x[1] for x in lst])
            np.add.at(W[:, owner[o]], idx, val)
        s = W.sum(1, keepdims=True)
        W = np.divide(W, s, out=np.zeros_like(W), where=s > 0)
        W[s[:, 0] == 0, 0] = 1
        self.W = W

    @classmethod
    def get(cls):
        if cls._i is None: cls._i = cls()
        return cls._i


_targets = {}


def target(name):
    """name relative to data/targets without extension -> (idx, delta)"""
    if name in _targets: return _targets[name]
    idx, d = [], []
    for l in open(MH + 'targets/' + name + '.target'):
        if l[0] == '#' or not l.strip(): continue
        a = l.split()
        idx.append(int(a[0])); d.append([float(a[1]), float(a[2]), float(a[3])])
    r = (np.array(idx, int), np.array(d, float).reshape(-1, 3))
    _targets[name] = r
    return r


def add_target(V, name, w):
    if abs(w) < 1e-4: return
    i, d = target(name)
    if len(i): V[i] += d * w


def _tri(x):  # min / average / max weights of a 0..1 slider
    hi = max(0., x * 2 - 1); lo = max(0., 1 - x * 2)
    return {'min': lo, 'average': 1 - hi - lo, 'max': hi}


def shape(spec):
    """Base mesh coordinates (dm) for a character spec."""
    V = Base.get().V.copy()
    g = spec['gender']; gw = {'male': g, 'female': 1 - g}
    a = spec.get('age', .5)
    aw = {'young': 1 - max(0, (a - .5) * 2), 'old': max(0, (a - .5) * 2)}
    mus, wei = _tri(spec.get('muscle', .5)), _tri(spec.get('weight', .5))
    h = spec.get('height', .5); hw = {'maxheight': max(0, h * 2 - 1), 'minheight': max(0, 1 - h * 2)}
    p = spec.get('prop', .7); pw = {'idealproportions': max(0, p * 2 - 1), 'uncommonproportions': max(0, 1 - p * 2)}
    for gn, gv in gw.items():
        for an, av in aw.items():
            if gv * av <= 0: continue
            for r, rv in spec['race'].items():
                add_target(V, f'macrodetails/{r}-{gn}-{an}', gv * av * rv)
            for mn, mv in mus.items():
                for wn, wv in wei.items():
                    k = gv * av * mv * wv
                    if k <= 0: continue
                    t = f'{gn}-{an}-{mn}muscle-{wn}weight'
                    add_target(V, 'macrodetails/universal-' + t, k)
                    for hn, hv in hw.items(): add_target(V, f'macrodetails/height/{t}-{hn}', k * hv)
                    for pn, pv in pw.items():
                        if pv > 0: add_target(V, f'macrodetails/proportions/{t}-{pn}', k * pv)
    for name, w in spec.get('detail', {}).items():
        if '/l-' in name:
            add_target(V, name, w); add_target(V, name.replace('/l-', '/r-'), w)
        else:
            add_target(V, name, w)
    return V


# ---------------------------------------------------------------- proxies
class Proxy:
    def __init__(self, folder, name=None):
        name = name or os.path.basename(folder)
        self.dir = MD + folder + '/'
        z = np.load(f'{self.dir}{name}.npz', allow_pickle=True)
        self.F = z['fvert'].astype(int); self.FT = z['fuvs'].astype(int); self.T = z['texco'].astype(float)
        n = len(z['coord'])
        self.ref = np.zeros((n, 3), int); self.w = np.zeros((n, 3)); self.off = np.zeros((n, 3))
        self.scale = [None] * 3
        self.delete = []
        i = 0; mode = None
        for l in open(f'{self.dir}{name}.mhclo', errors='ignore'):
            a = l.split()
            if not a or a[0] == '#' or a[0].startswith('#'): continue
            if a[0] in ('x_scale', 'y_scale', 'z_scale'):
                self.scale['xyz'.index(a[0][0])] = (int(a[1]), int(a[2]), float(a[3])); continue
            if a[0] == 'verts': mode = 'v'; continue
            if a[0] == 'delete_verts': mode = 'd'; continue
            if a[0] == 'weights': mode = 'w'; continue
            if not (a[0][0].isdigit() or a[0][0] == '-'):
                if mode == 'v' and i >= n: mode = None
                continue
            if mode == 'v' and i < n:
                if len(a) == 1:
                    self.ref[i] = [int(a[0]), 0, 1]; self.w[i] = [1, 0, 0]
                else:
                    self.ref[i] = [int(x) for x in a[:3]]; self.w[i] = [float(x) for x in a[3:6]]
                    if len(a) >= 9: self.off[i] = [float(x) for x in a[6:9]]
                i += 1
            elif mode == 'd':
                toks = l.replace('-', ' - ').split()
                k = 0
                while k < len(toks):
                    if k + 2 < len(toks) and toks[k + 1] == '-':
                        self.delete += list(range(int(toks[k]), int(toks[k + 2]) + 1)); k += 3
                    else:
                        self.delete.append(int(toks[k])); k += 1
        assert i == n, (folder, i, n)

    def fit(self, V):
        s = np.ones(3)
        for k in range(3):
            if self.scale[k]:
                a, b, d = self.scale[k]; s[k] = abs(V[a, k] - V[b, k]) / d
        return (V[self.ref] * self.w[:, :, None]).sum(1) + self.off * s

    def weights(self, W):
        w = np.clip(self.w, 0, None); w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
        return (W[self.ref] * w[:, :, None]).sum(1)


# ---------------------------------------------------------------- mesh helpers
def vertex_normals(V, F):
    a, b, c, d = (V[F[:, k]] for k in range(4))
    n = np.cross(c - a, d - b)
    tri = F[:, 3] == F[:, 0]
    if tri.any(): n[tri] = np.cross(b[tri] - a[tri], c[tri] - a[tri])
    N = np.zeros_like(V)
    for k in range(4):
        sel = np.ones(len(F), bool) if k < 3 else ~tri
        np.add.at(N, F[sel, k], n[sel])
    l = np.linalg.norm(N, axis=1, keepdims=True)
    return N / np.maximum(l, 1e-12)


def triangulate(F, FT):
    tri = F[:, 3] == F[:, 0]
    q = ~tri
    v = np.concatenate([F[:, [0, 1, 2]], F[q][:, [0, 2, 3]]]); t = np.concatenate([FT[:, [0, 1, 2]], FT[q][:, [0, 2, 3]]])
    return v, t


def unweld(F, FT):
    """Split vertices on UV seams. Returns source vertex, source uv, triangles."""
    v, t = triangulate(F, FT)
    key = v.astype(np.int64) * 1000003 + t
    u, inv = np.unique(key.ravel(), return_inverse=True)
    return u // 1000003, u % 1000003, inv.reshape(-1, 3)


def top4(W):
    idx = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    q = np.floor(w * 255 + .5).astype(int)
    q[:, 0] += 255 - q.sum(1)
    idx = np.where(q == 0, 0, idx)
    return idx.astype(np.uint8), np.clip(q, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- binary writer
class Pack:
    """Little chunk format: json header + aligned arrays. See src/core/assets.js."""

    def __init__(self):
        self.h = {}; self.b = bytearray()

    def arr(self, a):
        a = np.ascontiguousarray(a)
        while len(self.b) % 4: self.b.append(0)
        o = len(self.b); self.b += a.tobytes()
        return [o, a.size, {'uint8': 'u8', 'int8': 'i8', 'uint16': 'u16', 'int16': 'i16', 'uint32': 'u32', 'float32': 'f32'}[a.dtype.name]]

    def write(self, path):
        j = json.dumps(self.h, separators=(',', ':')).encode()
        while (len(j) + 8) % 4: j += b' '
        with open(path, 'wb') as f:
            f.write(b'SCPK' + struct.pack('<I', len(j)) + j + bytes(self.b))
        return len(j) + 8 + len(self.b)


def quant_pos(P):
    lo, hi = P.min(0), P.max(0); s = np.maximum((hi - lo) / 65535, 1e-9)
    return np.round((P - lo) / s).astype(np.uint16), lo.tolist(), s.tolist()


def quant_nrm(N):
    return np.clip(np.round(N * 127), -127, 127).astype(np.int8)
