"""CMU motion capture -> clips for the game rig.  usage: build_anims.py bvh-dir

Rotations are transferred as world-space deltas from the T-pose, so bone rolls never matter; root height is scaled by leg length.
Loops are found automatically (best matching pose + velocity), closed by spreading the remaining error, and start at a left heel strike.
"""
import base64, sys, os, json, struct, zlib
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mocap import Bvh, mat2quat, from_to
import mhlib as mh

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + '/../assets/anim/'; os.makedirs(OUT, exist_ok=True)
MAP = [('hips', 'Hips', None), ('spine1', 'LowerBack', None), ('spine2', 'Spine', None), ('chest', 'Spine1', None), ('neck1', 'Neck', None), ('neck2', 'Neck1', None), ('head', 'Head', None)]
for s, S in (('L', 'Left'), ('R', 'Right')):
    MAP += [('clav' + s, S + 'Shoulder', None), ('arm' + s, S + 'Arm', S + 'ForeArm'), ('fore' + s, S + 'ForeArm', S + 'Hand'), ('hand' + s, S + 'Hand', S + 'ForeArm>'), ('thigh' + s, S + 'UpLeg', S + 'Leg'), ('calf' + s, S + 'Leg', S + 'Foot'), ('foot' + s, S + 'Foot', None), ('toe' + s, S + 'ToeBase', None)]
BONES = [m[0] for m in MAP]

# name: (clip, t0, t1, options)  loop=(min,max) seconds of one cycle
CLIPS = {
    'idle': ('137_28', .1, 5.2, dict(loop=(3.6, 5))),
    'idle2': ('40_10', 1., 14., dict(loop=(7, 12.5))),
    'idle3': ('40_10', 24., 38., dict(loop=(8, 13))),
    'walk': ('35_01', 0, 3, dict(loop=(.9, 1.4), move=1)),
    'walk_f': ('113_25', 1.2, 4.2, dict(loop=(.85, 1.35), move=1)),
    'walk_b': ('137_29', 1.6, 8., dict(loop=(.9, 1.5), move=1)),
    'jog': ('35_17', 0, 1.4, dict(loop=(.6, .85), move=1)),
    'run': ('127_06', .5, 1.5, dict(loop=(.45, .75), move=1)),
    'limp': ('139_19', 5.2, 8.3, dict(loop=(.9, 1.8), move=1)),
    'jump': ('127_25', .42, 1.32, dict(move=1)),
    'jump_up': ('16_01', .62, 1.9, {}),
    'ledge': ('82_02', 9.6, 12.2, {}),
    'roll': ('127_23', .28, 2.15, dict(move=1)),
    'vault': ('141_07', .45, 1.95, dict(move=1)),
    'guard': ('143_23', 5.95, 6.8, dict(loop=(.5, .8))),
    'jab': ('143_23', .18, .95, {}),
    'cross': ('143_23', 2.62, 3.5, {}),
    'hook': ('143_23', 3.85, 4.62, {}),
    'kick': ('143_24', 4.55, 5.85, {}),
    'getup_f': ('139_16', 1.35, 4.1, dict(face='end')),
    'getup_b': ('140_08', 1.2, 5.6, dict(face='end')),
    'swim': ('125_06', 18, 31, dict(loop=(2.2, 7.), move=0, prone=1)),
    'dive': ('125_01', 12, 33, dict(loop=(2.2, 6.), move=0, prone=1)),
    'talk': ('18_08', 7.5, 17.2, dict(loop=(6, 9.5))),
    'talk2': ('19_08', .8, 13, dict(loop=(8, 12))),
    'argue': ('19_10', .4, 7., dict(loop=(3, 6))),
    'phone': ('80_25', 3., 8., dict(loop=(3, 4.8))),
    'dance': ('141_12', .9, 4.4, dict(loop=(1.2, 3.4))),
    'wave': ('141_16', 0, 2.3, {}),
    'shrug': ('141_21', .2, 1.8, {}),
    'sit': ('143_18', 1.75, 2.6, dict(loop=(.4, .8))),
    'sit_down': ('143_18', .5, 1.9, {}),
    'pickup': ('137_27', 5.2, 6.9, {}),
    'lift': ('115_08', .45, 2.05, {}),
    'cower': ('139_09', 2.2, 3.5, dict(loop=(.5, 1.2))),
}


def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([ax * bw + aw * bx + ay * bz - az * by, ay * bw + aw * by + az * bx - ax * bz, az * bw + aw * bz + ax * by - ay * bx, aw * bw - ax * bx - ay * by - az * bz], -1)


def slerp(a, b, t):
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); d = np.clip(np.abs(d), 0, 1); th = np.arccos(d); s = np.sin(th); t = np.asarray(t)
    with np.errstate(all='ignore'): r = np.where(s < 1e-4, a * (1 - t) + b * t, (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / s)
    return r / np.linalg.norm(r, axis=-1, keepdims=True)


class Target:
    """rest skeleton of one character pack"""
    def __init__(self, name='milo'):
        d = zlib.decompress(base64.b64decode(json.load(open(HERE + f'/../assets/char/{name}.z.json'))), -15); n = struct.unpack('<I', d[4:8])[0]; h = json.loads(d[8:8 + n]); self.b = h['bones']; self.i = {b['n']: k for k, b in enumerate(self.b)}
        self.h = np.array([b['h'] for b in self.b]); self.t = np.array([b['t'] for b in self.b])

    def d(self, n): k = self.i[n]; return self.t[k] - self.h[k]


T = Target()


def yaw_of(D):   # heading of a world delta rotation
    f = D @ np.array([0, 0, 1.]); return np.arctan2(f[..., 0], f[..., 2])


def roty(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def fk(W, root):
    """world rotations (T,B,3,3) of the mapped bones -> joint positions of the target skeleton"""
    P = {}; par = {b['n']: (T.b[b['p']]['n'] if b['p'] >= 0 else None) for b in T.b}
    for n in BONES:
        p = par[n]
        P[n] = root if p is None else P[p] + W[:, BONES.index(p)] @ (T.h[T.i[n]] - T.h[T.i[p]])
        if n[:3] == 'toe': P['tip' + n[3:]] = P[n] + W[:, BONES.index(n)] @ T.d(n)
        if n[:4] == 'foot': P['heel' + n[4:]] = P[n] + W[:, BONES.index(n)] @ np.array([0, -T.h[T.i[n]][1], -.045])
    return P


def bake(name, src, t0, t1, o):
    b = Bvh(sys.argv[1] + '/' + src + '.bvh'); a = int(round(t0 * b.fps)) + 1; e = min(int(round(t1 * b.fps)) + 1, b.T - 1); I = b.idx; W = np.zeros((e - a + 1, len(BONES), 3, 3)); rest = b.P[0]
    for k, (n, j, to) in enumerate(MAP):
        A = np.eye(3)
        if to and to.endswith('>'): A = Af                                    # hand keeps the alignment of its forearm
        elif to: A = from_to(T.d(n), rest[I[to]] - rest[I[j]]); Af = A
        W[:, k] = b.D[a:e + 1, I[j]] @ A
    leg = lambda P, u, m, l: np.linalg.norm(P[I[u]] - P[I[m]]) + np.linalg.norm(P[I[m]] - P[I[l]])
    Lb = leg(rest, 'LeftUpLeg', 'LeftLeg', 'LeftFoot'); Lt = np.linalg.norm(T.h[T.i['thighL']] - T.h[T.i['calfL']]) + np.linalg.norm(T.h[T.i['calfL']] - T.h[T.i['footL']]); k = Lt / Lb
    root = b.P[a:e + 1, 0] * k; n = len(root)
    # facing
    if o.get('move') and 'loop' in o: d = root[-1] - root[0]; y = np.arctan2(d[0], d[2])
    elif o.get('prone'): v = (b.P[a:e + 1, I['Neck']] - b.P[a:e + 1, 0]).mean(0); y = np.arctan2(v[0], v[2])
    elif o.get('move'): d = root[-1] - root[0]; y = np.arctan2(d[0], d[2])
    else: q = yaw_of(b.D[a:e + 1, 0]); q = q[-1] if o.get('face') == 'end' else q[:max(3, n // 6)]; y = np.arctan2(np.sin(q).mean(), np.cos(q).mean())
    R = roty(-y); W = R @ W; root = (R @ root.T).T; root[:, [0, 2]] -= root[-1 if o.get('face') == 'end' else 0][[0, 2]]
    P = fk(W, root); low = np.stack([P[x + s][:, 1] for x in ('toe', 'tip', 'heel') for s in 'LR'], 1).min(1)
    if not o.get('prone'): root[:, 1] -= np.percentile(low, 12); P = fk(W, root)
    speed = 0
    if 'loop' in o:
        vec = np.concatenate([P[x] - root * [1, 0, 1] for x in BONES + ['tipL', 'tipR']], 1); vel = np.gradient(vec, axis=0) * 3; F = np.concatenate([vec, vel], 1); lo, hi = [int(x * b.fps) for x in o['loop']]; best = (1e9, 0, 1)
        for i in range(0, n - lo):
            j = np.arange(i + lo, min(i + hi, n - 1) + 1)
            if len(j): c = np.linalg.norm(F[j] - F[i], axis=1); m = c.argmin(); best = min(best, (c[m], i, j[m]))
        err, i, j = best; L = j - i; u = (np.arange(L) / L)[:, None]
        if o.get('move'): speed = np.hypot(*(root[j] - root[i])[[0, 2]]) / L * b.fps
        r = root[i:j] - (root[j] - root[i]) * u; r[:, 1] = root[i:j, 1] - (root[j, 1] - root[i, 1]) * u[:, 0]; r[:, [0, 2]] -= r[:, [0, 2]].mean(0); q = mat2quat(W[i:j]); q0, q1 = mat2quat(W[i]), mat2quat(W[j]); conj = lambda z: z * [-1, -1, -1, 1]
        fix = qmul(q0, conj(q1)); fix = np.where(fix[:, 3:] < 0, -fix, fix); q = qmul(slerp(np.broadcast_to([0, 0, 0, 1.], (L,) + fix.shape), np.broadcast_to(fix, (L,) + fix.shape), u[:, :, None]), q); root = r
        x, yy, z, w = np.moveaxis(q, -1, 0); W = np.stack([1 - 2 * (yy * yy + z * z), 2 * (x * yy - z * w), 2 * (x * z + yy * w), 2 * (x * yy + z * w), 1 - 2 * (x * x + z * z), 2 * (yy * z - x * w), 2 * (x * z - yy * w), 2 * (yy * z + x * w), 1 - 2 * (x * x + yy * yy)], -1).reshape(q.shape[:-1] + (3, 3)); P = fk(W, root); n = L
    else: err = 0
    # foot contacts: a strike is where the lowest point of the foot arrives at the ground
    st = {}
    for s in 'LR':
        h = np.stack([P[x + s][:, 1] for x in ('toe', 'tip', 'heel')], 1).min(1); g = h < np.percentile(h, 5) + .03; st[s] = [int(f) for f in range(n) if g[f] and not g[f - 1] and (f or 'loop' in o)]; gap = .35 if 'loop' in o and o.get('move') else .2; st[s] = [f for i, f in enumerate(st[s]) if not i or f - st[s][i - 1] > gap * b.fps]
    if o.get('move') and 'loop' in o and st['L']:
        k0 = min(st['L'], key=lambda f: P['footL'][f, 2] * -1); W = np.roll(W, -k0, 0); root = np.roll(root, -k0, 0); st = {s: sorted(int((f - k0) % n) for f in v) for s, v in st.items()}
    # local rotations
    par = {bb['n']: (T.b[bb['p']]['n'] if bb['p'] >= 0 else None) for bb in T.b}; Lq = np.zeros((n, len(BONES), 4))
    for k, nm in enumerate(BONES): p = par[nm]; M = W[:, k] if p is None else np.swapaxes(W[:, BONES.index(p)], -1, -2) @ W[:, k]; Lq[:, k] = mat2quat(M)
    for f in range(1, n): s = np.sign((Lq[f] * Lq[f - 1]).sum(-1, keepdims=True)); Lq[f] *= np.where(s == 0, 1, s)
    print(f'{name:9s} {src} {n / b.fps:5.2f}s speed {speed:4.2f} loop-err {err:.3f} root y {root[:, 1].min():.2f}..{root[:, 1].max():.2f} steps {st}')
    return dict(q=Lq, r=root, n=int(n), fps=b.fps, loop=int('loop' in o), prone=int(bool(o.get('prone'))), speed=round(float(speed), 4), steps=[[round(f / n, 3) for f in st[s]] for s in 'LR'])


if __name__ == '__main__':
    pk = mh.Pack(); pk.h['bones'] = BONES; pk.h['hip'] = round(float(T.h[0][1]), 4); pk.h['clips'] = {}
    for name, (src, t0, t1, o) in CLIPS.items():
        c = bake(name, src, t0, t1, o); q = np.round(c['q'] * 32767).astype(np.int32); r = np.round(c['r'] * 8192).astype(np.int32)
        a = np.concatenate([q.reshape(c['n'], -1), r], 1); d = np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.int32)); d = ((d + 32768) % 65536 - 32768).astype(np.int16)      # delta coded, one channel after the other
        pk.h['clips'][name] = dict(n=c['n'], fps=round(c['fps'], 3), loop=c['loop'], prone=c['prone'], speed=c['speed'], steps=c['steps'], d=pk.arr(d.T.copy()))
    pk.write(OUT + 'clips.bin')
