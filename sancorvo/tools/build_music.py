"""Music written as notes: python build_music.py <track> <dir>   |   python build_music.py pack <dir>
Synth voices are computed here, acoustic ones come from the FluidR3 GM sound font (MIT) through fluidsynth."""
import sys, os, struct, subprocess, zlib, json, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); SR = 44100; TAU = 2 * np.pi; SF = '/usr/share/sounds/sf2/FluidR3_GM.sf2'; R = np.random.default_rng(5); WD = '.'
flt = lambda x, lo=None, hi=None, o=2: (lambda y: sosfilt(butter(o, min(hi, 21000), 'low', fs=SR, output='sos'), y, axis=0) if hi else y)(sosfilt(butter(o, lo, 'high', fs=SR, output='sos'), x, axis=0) if lo else x)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
def st(x, pan=0.): x = np.asarray(x); return x if x.ndim == 2 else np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414
class Mix:
    def __init__(s, bpm, bars, tail=0): s.b = 60 / bpm; s.bars = bars; s.n = int((bars * 4 * s.b + tail) * SR); s.o = np.zeros((s.n, 2)); s.L = int(bars * 4 * s.b * SR)
    def put(s, beat, x, g=1., pan=0., bus=None): i = int(round(beat * s.b * SR)); x = st(x, pan) * g; t = s.o if bus is None else bus; m = min(len(x), s.n - i); t[i:i + m] += x[:m] if m > 0 else 0
    def bus(s): return np.zeros((s.n, 2))
def saw(f, n, ph=0.): # band-limited enough: polyBLEP
    f = np.broadcast_to(f, n); dt = f / SR; p = (np.cumsum(dt) + ph) % 1; y = 2 * p - 1; a = p < dt; b = p > 1 - dt; t = p[a] / dt[a]; y[a] -= 2 * t - t * t - 1; t = (p[b] - 1) / dt[b]; y[b] -= t * t + 2 * t + 1; return y
sqr = lambda f, n, w=.5, ph=0.: saw(f, n, ph) - saw(f, n, (ph + w) % 1)
def adsr(n, a, d, s, r): t = np.arange(n) / SR; T = n / SR; e = np.minimum(t / max(a, 1e-4), 1) * (s + (1 - s) * np.exp(-np.maximum(t - a, 0) / d)); return e * np.clip((T - t) / max(r, 1e-3), 0, 1)
def fsweep(x, env, lo, hi, k=6, o=2): # moving low-pass by blending fixed ones
    c = np.geomspace(lo, hi, k); u = np.clip(env, 0, 1) * (k - 1); y = np.zeros_like(x)
    for i in range(k): w = np.clip(1 - np.abs(u - i), 0, 1); y += flt(x, None, c[i], o) * w
    return y
def verb(x, d=2., wet=.25, lo=250, hi=6000, pre=.02):
    n = int(d * SR); ir = R.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR / d * 5)[:, None]; ir = flt(ir, lo, hi, 1); ir /= np.sqrt((ir ** 2).sum(0)); w = np.stack([fftconvolve(x[:, i], ir[:, i])[:len(x)] for i in (0, 1)], 1); p = int(pre * SR); y = x.copy(); y[p:] += w[:len(x) - p] * wet; return y
def delay(x, t, fb=.4, wet=.3, hi=4500):
    d = int(t * SR); y = x.copy(); w = x * wet
    for k in range(6): w = flt(w[:, ::-1], 200, hi, 1) * (fb if k else 1); i = d * (k + 1); y[i:] += w[:len(x) - i] if i < len(x) else 0
    return y
def duck(n, beats, b, amt=.75, rel=.24): g = np.ones(n); L = int(rel * SR); e = 1 - amt * np.exp(-np.arange(L) / SR / (rel * .38)); [g.__setitem__(slice(i, min(i + L, n)), np.minimum(g[i:min(i + L, n)], e[:max(0, min(L, n - i))])) for i in (int(q * b * SR) for q in beats) if i < n]; return g[:, None]
sat = lambda x, k=1.5: np.tanh(x * k) / np.tanh(k)
# ---- drums
def kick(f0=150, f1=46, d=.22, clickk=.5): n = int(.5 * SR); t = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-t / .028); return sat(np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / d) * 1.4, 1.6) + flt(R.standard_normal(n), 2000) * np.exp(-t / .003) * clickk * .3
def snare(tone=190, d=.13, bright=7000, gate=0.): n = int(.6 * SR); t = np.arange(n) / SR; x = (np.sin(TAU * tone * t) * np.exp(-t / .05) + np.sin(TAU * tone * 1.6 * t) * np.exp(-t / .03) * .5) * .7 + flt(R.standard_normal(n), 900, bright) * np.exp(-t / d) * .55; return x if not gate else st(x) + flt(R.standard_normal((n, 2)), 400, 6000) * (np.exp(-t / .5) * (t < gate))[:, None] * .28
def hat(d=.03, lo=7500): n = int(max(.08, d * 6) * SR); t = np.arange(n) / SR; x = flt(R.standard_normal(n), lo); m = sum(np.sign(np.sin(TAU * f * t + i)) for i, f in enumerate((3170, 4210, 5430, 6790))) * .12; return flt(x * .7 + m, 6000) * np.exp(-t / d) * .5
def clap(): n = int(.35 * SR); t = np.arange(n) / SR; e = sum(np.exp(-np.maximum(t - a, 0) / .008) * (t >= a) for a in (0, .011, .023)) + np.exp(-np.maximum(t - .03, 0) / .08) * (t > .03); return flt(R.standard_normal(n), 900, 5200) * e * .5
def crashc(d=1.6): n = int(d * 2.5 * SR); t = np.arange(n) / SR; return flt(R.standard_normal((n, 2)), 3200, 14000) * np.exp(-t / d * 1.8)[:, None] * .4
def taiko(f=62): n = int(1.2 * SR); t = np.arange(n) / SR; return sat(np.sin(TAU * np.cumsum(f * (1 + 1.1 * np.exp(-t / .03))) / SR) * np.exp(-t / .3) * 1.6 + flt(R.standard_normal(n), 100, 900) * np.exp(-t / .05) * .8, 1.8)
def riser(s): n = int(s * SR); u = np.arange(n) / n; x = R.standard_normal((n, 2)); return fsweep(x, np.repeat(u[:, None], 2, 1), 300, 11000) * (u ** 2)[:, None] * .5
# ---- sound font
def midi(m, prog, notes, bank=0, g=1., ch=0, ex=127):
    """notes: (beat, length, pitch, velocity)"""
    ev = []; q = 480; tempo = int(m.b * 1e6)
    for b, d, p, v in notes: ev += [(int(b * q), 1, 0x90 | ch, int(p), int(np.clip(v, 1, 127))), (int((b + d) * q), 0, 0x80 | ch, int(p), 0)]
    ev.sort(); vl = lambda n: bytes([n & 127]) if n < 128 else vl(n >> 7)[:-1] + bytes([vl(n >> 7)[-1] | 128, n & 127]) if False else (lambda s: bytes([(c | 128) if i < len(s) - 1 else c for i, c in enumerate(s)]))([(n >> (7 * k)) & 127 for k in range(max(1, (n.bit_length() + 6) // 7) - 1, -1, -1)])
    t = b'\0\xff\x51\x03' + tempo.to_bytes(3, 'big') + bytes([0, 0xC0 | ch, prog]) + bytes([0, 0xB0 | ch, 91, 0]) + bytes([0, 0xB0 | ch, 93, 0]); last = 0
    for a, _, s, p, v in ev: t += vl(a - last) + bytes([s, p, v]); last = a
    t += vl(q * 4) + b'\xff\x2f\0'; f = f'{WD}/t{os.getpid()}'; open(f + '.mid', 'wb').write(b'MThd' + struct.pack('>IHHH', 6, 0, 1, q) + b'MTrk' + struct.pack('>I', len(t)) + t); subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-g', '.6', '-r', str(SR), '-O', 's16', '-T', 'wav', '-F', f + '.wav', SF, f + '.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    from scipy.io import wavfile
    x = wavfile.read(f + '.wav')[1].astype(float) / 32768; o = np.zeros((m.n, 2)); k = min(len(x), m.n); o[:k] = x[:k]; os.remove(f + '.mid'); os.remove(f + '.wav'); return o * g
rep = lambda pat, bars, step=4: [(b + k * step, *r) for k in bars for b, *r in pat]
def master(x, peak=.92, drive=1.35, lufs=.17): x = flt(x, 28); r = np.sqrt((x ** 2).mean()) + 1e-9; x = np.tanh(x / r * lufs * drive) / np.tanh(drive * .9); return x / np.abs(x).max() * peak
def supersaw(f, n, k=5, det=.12): return sum(st(saw(f * 2 ** (d / 12), n, R.random()), p) for d, p in zip(np.linspace(-det, det, k), np.linspace(-.8, .8, k))) / k
def loopfold(m): x = m.o; y = x[:m.L].copy(); t = x[m.L:]; y[:len(t)] += t; return y      # let the tail ring into the start

def corvo():
    m = Mix(104, 32, 2.); b = m.b; Am, F, G, C, E = (57, 60, 64), (57, 60, 65), (59, 62, 67), (55, 60, 64), (56, 59, 64); CH = [Am, Am, F, G, Am, C, F, E]; RT = [45, 45, 41, 43, 45, 48, 41, 40]; drums = list(range(4, 20)) + list(range(24, 32)); ks = [q for k in drums for q in (k * 4, k * 4 + 2, *([k * 4 + 3.5] if k % 4 == 3 else []))]
    dk = duck(m.n, ks, b, .72); K, S1, H, Ho = kick(), snare(180, .16, 8000, .20), hat(.022), hat(.11); d = m.bus()
    for q in ks: m.put(q, K, .95, 0, d)
    for k in drums: [m.put(k * 4 + q, S1, .62, 0, d) for q in (1, 3)]
    for k in range(2, 32): [m.put(k * 4 + q * .5, H if q % 2 == 0 else Ho if q == 7 else H, (.20 if q % 2 else .30) * (1 if k in drums else .5), .25, d) for q in range(8)]
    for k in (4, 12, 24): m.put(k * 4, crashc(), .5, 0, d)
    for i, p in enumerate((57, 57, 53, 53, 50, 50, 45, 45)): m.put(11 * 4 + 2 + i * .25, taiko(hz(p - 12)), .34, -.6 + i * .17, d); m.put(23 * 4 + 2 + i * .25, taiko(hz(p - 12)), .34, .6 - i * .17, d)
    bs = m.bus(); PT = [0, 0, 12, 0, 0, 12, 0, 7]
    for k in drums:
        for i, p in enumerate(PT): n = int(b * .5 * SR * .92); f = hz(RT[k % 8] - 12 + p); x = saw(f, n) * .6 + sqr(f, n, .5) * .3 + np.sin(TAU * f * .5 * np.arange(n) / SR) * .5; e = adsr(n, .003, .12, .45, .02); m.put(k * 4 + i * .5, fsweep(x, e * .75, 160, 2600) * e, .52, 0, bs)
    pd = m.bus()
    for k in range(32): n = int(4 * b * SR * 1.06); e = adsr(n, .25, 1, .85, .25); sw = np.linspace(.2, .75, n) if k in (2, 3, 20, 21, 22, 23) else np.full(n, .55); [m.put(k * 4, fsweep(supersaw(hz(p), n), np.repeat((sw * e)[:, None], 2, 1), 260, 5200, 5) * e[:, None], .20, 0, pd) for p in CH[k % 8] + (CH[k % 8][0] - 12,)]
    ar = m.bus()
    for k in range(32):
        c = CH[k % 8]; s = [c[0], c[1], c[2], c[0] + 12, c[1] + 12, c[2], c[0] + 12, c[1]] * 2
        for i, p in enumerate(s): n = int(.24 * SR); f = hz(p + 12); x = sqr(f, n, .32) * .6 + saw(f * 1.004, n) * .4; e = adsr(n, .002, .055, .0, .02); m.put(k * 4 + i * .25, fsweep(x, e, 500, 7000, 4) * e, (.20 if i % 4 else .28) * (1 if k > 1 else .6), .45 * (-1) ** i, ar)
    ar = delay(ar, b * .75, .45, .45); ld = m.bus(); ME = [(0, 1.5, 76), (1.5, .5, 74), (2, 1, 72), (3, 1, 69), (4, 1.5, 72), (5.5, .5, 71), (6, 2, 69), (8, 1, 69), (9, 1, 72), (10, 1.5, 77), (11.5, .5, 76), (12, 3, 74), (15, 1, 71), (16, 1.5, 76), (17.5, .5, 74), (18, 1, 72), (19, 1, 76), (20, 2, 79), (22, 2, 76), (24, 1.5, 81), (25.5, .5, 79), (26, 1, 77), (27, 1, 76), (28, 2, 76), (30, 2, 80)]
    for k0, oc, g in ((12, 0, .30), (20, -12, .20), (24, 0, .30), (24, 12, .10)):
        for q, d_, p in ME:
            if k0 == 20 and q >= 16: continue
            n = int(d_ * b * SR * .97); t = np.arange(n) / SR; f = hz(p + oc) * 2 ** (.18 / 12 * np.sin(TAU * 5.4 * t) * np.clip(t * 2.5 - .4, 0, 1)) * 2 ** (-1.2 / 12 * np.exp(-t / .02)); x = saw(f, n) * .5 + saw(f * 1.006, n, .3) * .5 + sqr(f * .5, n) * .22; e = adsr(n, .012, .4, .7, .05); m.put(k0 * 4 + q, fsweep(x, e, 700, 5200, 4) * e, g, 0, ld)
    m.put(10 * 4, riser(2 * 4 * b), .20, 0, pd); m.put(22 * 4, riser(2 * 4 * b), .26, 0, pd); m.o = d * 1.0 + (bs * 1.05 + verb(pd * 1.15, 2.6, .5)) * dk + verb(ar, 2.2, .35) * (.55 + .45 * dk) + verb(delay(ld, b * .75, .4, .35), 2.2, .35); return loopfold(m)

def funk():
    m = Mix(108, 32, 2.); b = m.b; sw = lambda q: q + (.035 if int(round(q * 4)) % 2 else 0); H = lambda a: np.clip(a + R.integers(-7, 8), 20, 127); d = m.bus()
    BA = [[(0, .4, 28), (.75, .2, 28), (1.25, .2, 31), (1.75, .2, 33), (2.5, .2, 35), (3, .2, 38), (3.5, .4, 40)], [(0, .4, 33), (.75, .2, 33), (1.25, .2, 37), (1.75, .2, 40), (2.25, .2, 45), (2.75, .2, 43), (3, .2, 42), (3.25, .2, 40), (3.5, .2, 38), (3.75, .2, 35)]]; BB = [[(0, .7, 36), (1, .2, 36), (1.5, .3, 43), (2, .7, 38), (3, .2, 38), (3.5, .3, 45)], [(0, .7, 40), (1, .2, 40), (1.5, .3, 47), (2.25, .2, 45), (2.75, .2, 43), (3.25, .2, 42), (3.5, .2, 40)]]; secB = list(range(16, 24)); nb = [(k * 4 + sw(q), l, p, H(112 if q == 0 else 96)) for k in range(32) if k not in (24, 25) for q, l, p in (BB if k in secB else BA)[k % 2]]
    bass = midi(m, 36, nb, g=1.5); bass = sat(flt(bass, 38, 5200) * 2.2, 1.4) * .5; Em, A7 = (64, 67, 71, 74), (61, 64, 67, 69); C_, D_ = (60, 64, 67, 71), (62, 66, 69, 72)
    cl = [(k * 4 + sw(q), .11, p, H(v)) for k in range(4, 32) if k not in secB for q, v in ((.25, 60), (.5, 96), (1.25, 90), (1.5, 58), (2, 98), (2.75, 88), (3.25, 62), (3.5, 94)) for p in (Em if k % 2 == 0 else A7)]; clav = flt(midi(m, 7, cl, g=.9), 300, 6500); gt = [(k * 4 + sw(q), .08, p, H(70 if q % 1 else 88)) for k in range(8, 32) for q in np.arange(0, 4, .25) if R.random() < .8 for p in ((59, 64) if k % 2 == 0 else (57, 61))]; gtr = midi(m, 28, gt, g=.5); wah = .5 + .5 * np.sin(TAU * np.arange(m.n) / SR / (b * 2)); gtr = fsweep(gtr, np.repeat(wah[:, None], 2, 1), 500, 4200, 5)
    br = []
    for k in (7, 11, 15, 27, 31): br += [(k * 4 + q, l, p, 112) for q, l, c in ((2.5, .2, (64, 67, 71, 76)), (3, .2, (64, 67, 71, 76)), (3.5, .45, (66, 69, 73, 78))) for p in c]
    for k in secB: br += [(k * 4, 1.6, p, 84) for p in (C_ if k % 2 == 0 else Em)] + [(k * 4 + 2, 1.4, p, 88) for p in (D_ if k % 2 == 0 else Em)]
    brass = verb(midi(m, 61, br, g=.62), 1.2, .25); org = midi(m, 16, [(k * 4, 3.9, p, 70) for k in range(12, 32) for p in (Em if k % 2 == 0 else A7) if k not in secB], g=.28); ld = [(k0 * 4 + q, l, p, H(100)) for k0 in (12, 28) for q, l, p in ((0, .45, 76), (.5, .2, 79), (.75, .7, 81), (1.75, .2, 79), (2, .45, 76), (2.5, .2, 74), (2.75, 1, 76), (4.5, .2, 71), (4.75, .4, 74), (5.25, .2, 76), (5.5, .9, 73), (6.75, .2, 71), (7, .8, 69), (8, .45, 76), (8.5, .2, 79), (8.75, .7, 83), (9.75, .2, 81), (10, .45, 79), (10.5, .2, 81), (10.75, 1.1, 76), (12.25, .2, 74), (12.5, .2, 76), (12.75, .4, 79), (13.25, .2, 76), (13.5, 1.6, 73))]; sax = verb(midi(m, 65, ld, g=.9), 1.4, .3)
    K, S1, H1, Ho = kick(140, 52, .13, .9), snare(205, .10, 9000), hat(.018, 8200), hat(.13, 7000); g = snare(210, .04, 6000)
    for k in range(32):
        if k in (24, 25): [m.put(k * 4 + q, clap(), .5, 0, d) for q in (1, 3)]; [m.put(k * 4 + sw(q * .25), H1, .16, .3, d) for q in range(16)]; continue
        for q in (0, .75, 2.5) if k % 2 == 0 else (0, 1.75, 2.5, 2.75): m.put(k * 4 + sw(q), K, .85, 0, d)
        for q in (1, 3): m.put(k * 4 + q, S1, .72, 0, d); m.put(k * 4 + q, clap(), .16, .1, d)
        for q in (.75, 1.75, 2.25, 3.75): m.put(k * 4 + sw(q) + .01, g, .13, 0, d)
        for q in range(16): m.put(k * 4 + sw(q * .25), Ho if q == 14 and k % 2 else H1, (.30 if q % 4 == 2 else .22 if q % 2 == 0 else .13), .3, d)
        if k % 8 == 0 and k: m.put(k * 4, crashc(1.1), .4, 0, d)
        if k % 8 == 7: [m.put(k * 4 + 3 + i * .25, S1, .35 + i * .1, 0, d) for i in range(4)]
    m.o = verb(d, .6, .12, 400, 7000) + bass * 1.25 + clav * .85 + gtr * .8 + brass * 1.0 + org + delay(sax, b * .75, .3, .25) * .95; return loopfold(m)

def kiez():
    m = Mix(84, 28, 2.5); b = m.b; sw = lambda q: q + (.07 if int(round(q * 4)) % 2 else 0); CH = [(50, 57, 60, 64, 65), (46, 53, 57, 62, 65), (43, 50, 58, 62, 69), (45, 49, 55, 61, 65)]; d = m.bus(); ep = [(k * 4 + q + i * .012, l, p, 74 - i * 3 + R.integers(-5, 6)) for k in range(28) for q, l in ((0, 1.6), (1.75, .6), (2.5, 1.3)) for i, p in enumerate(CH[k % 4])]; E = midi(m, 4, ep, g=.95); t = np.arange(m.n) / SR; tr = np.sin(TAU * 4.6 * t); E = E * np.stack([1 + .22 * tr, 1 - .22 * tr], 1); E = flt(E, 120, 3600); bs = m.bus(); RT = [26, 22, 31, 33]
    for k in range(4, 28):
        if k in (16, 17): continue
        for q, l, o in ((0, 1.3, 0), (1.75, .6, 0), (2.5, 1.2, 0), (3.75, .25, 7)): n = int(l * b * SR); tt = np.arange(n) / SR; f = hz(RT[k % 4] + 12 + o) * (1 + .5 * np.exp(-tt / .012)); m.put(k * 4 + sw(q), sat(np.sin(TAU * np.cumsum(f) / SR) * adsr(n, .004, .9, .5, .06) * 1.5, 1.8), .62, 0, bs)
    K, S1, H1, Ho = kick(120, 48, .20, .7), snare(172, .15, 6200), hat(.02, 8500), hat(.16, 7500)
    for k in range(2, 28):
        if k in (16, 17): continue
        for q in ((0, 1.75, 2.5) if k % 2 == 0 else (0, .75, 2.5, 3.25)): m.put(k * 4 + sw(q), K, .95, 0, d)
        for q in (1, 3): m.put(k * 4 + q + .012, S1, .66, 0, d); m.put(k * 4 + q, clap(), .25, .1, d)
        for q in range(8): m.put(k * 4 + sw(q * .5), H1, .26 if q % 2 == 0 else .18, .2, d)
        if k % 4 == 3: [m.put(k * 4 + 3 + i / 6, H1, .14 + i * .03, .2, d) for i in range(6)]
        if k % 4 == 1: m.put(k * 4 + 3.5, Ho, .2, .2, d)
    ME = [(0, .5, 77), (.5, .5, 76), (1, 1, 74), (2.5, .5, 69), (3, 1, 72), (4, 1.5, 74), (6, .5, 72), (6.5, .5, 70), (7, 1, 69), (8.5, .5, 70), (9, .5, 72), (9.5, .5, 74), (10, 1.5, 77), (12, 1, 76), (13, 1, 73), (14, 1.6, 69)]; vb = verb(delay(midi(m, 11, [(k0 * 4 + sw(q), l, p, 88) for k0 in (8, 12, 20, 24) for q, l, p in ME], g=.9), b * .75, .4, .4, 3000), 1.8, .35); ns = midi(m, 48, [(k * 4, 3.95, p + 12, 58) for k in range(12, 28) for p in CH[k % 4][2:]], g=.42); cr = np.zeros((m.n, 2)); q = R.integers(0, m.n, 900); cr[q] = (R.standard_normal((900, 2)) * R.random((900, 1)) ** 4) * .7; cr = flt(cr, 900, 7000) + flt(R.standard_normal((m.n, 2)), 1500, 6000) * .0035
    m.o = d + bs * 1.05 + E * 1.15 + vb * .75 + verb(flt(ns, 200, 3200), 2., .35) + cr * .5; return loopfold(m)

THEME = [(0, 1.5, 69), (1.5, .5, 65), (2, 1, 64), (3, 1, 62), (4, 1.5, 69), (5.5, .5, 65), (6, 2, 67), (8, 1.5, 70), (9.5, .5, 69), (10, 1, 67), (11, 1, 65), (12, 2, 64), (14, 2, 61)]
def tension():      # the first minute: sea, fingers on the wheel, something is about to happen
    m = Mix(76, 17, 4.); b = m.b; n = m.n; t = np.arange(n) / SR; u = t / t[-1]; dr = sum(np.sin(TAU * hz(p) * t * (1 + k * .0007) + k) * g for k, (p, g) in enumerate(((26, .6), (38, .35), (38.05, .3), (45, .16), (50, .08)))) * np.minimum(t / 4, 1) * (.55 + .45 * u); dr = st(dr) + flt(R.standard_normal((n, 2)), 80, 420) * (.05 + .09 * u[:, None]); pn = verb(midi(m, 0, [(4 + q * 1.0, l + 1.5, p, 62 + (q > 8) * 8) for q, l, p in THEME] + [(20 + q, l + 1.5, p, 74) for q, l, p in THEME] + [(20 + q, l + 1.5, p - 12, 60) for q, l, p in THEME], g=1.1), 3.6, .8, 200, 5000, .03)
    st1 = midi(m, 44, [(28 + k * 4, 4.05, p, v) for k, v in zip(range(10), range(40, 112, 7)) for p in ((50, 57, 62), (50, 58, 62), (50, 55, 62), (49, 55, 61))[k % 4]], g=.8); lo = midi(m, 43, [(36 + k * 2, 1.9, 38 if k % 4 < 3 else 37, 80 + k * 2) for k in range(16)], g=1.); d = m.bus()
    for k in range(20, 68): m.put(k, sat(kick(90, 38, .2, .1), 1.2), .36 + .010 * (k - 20), 0, d); m.put(k + .28, sat(kick(80, 36, .16, .05), 1.2), .22 + .007 * (k - 20), 0, d)
    for k in range(28 * 4, 68 * 4): m.put(k * .25, hat(.012, 9000), .05 + .10 * (k - 112) / 160 + (.05 if k % 4 == 0 else 0), .4 * (-1) ** k, d)
    m.put(56, riser(12 * b), .55, 0, d); m.o = dr * .55 + pn * .8 + verb(st1 * np.clip((t - 20) / 26, 0, 1)[:, None] * 1.1, 2.6, .4) + lo * .8 + d * .95; f = int(68 * b * SR); m.o[f:] *= np.exp(-np.arange(n - f) / SR / .9)[:, None]; return m.o
def chase(bpm=144, heavy=0):
    m = Mix(bpm, 32, 2.); b = m.b; ks = []; d = m.bus(); RT = [38] * 4 + [34, 34, 36, 36] + [38] * 4 + [31, 31, 33, 33]; CH = [(62, 65, 69)] * 4 + [(62, 65, 70)] * 2 + [(60, 64, 67)] * 2 + [(62, 65, 69)] * 4 + [(62, 67, 70)] * 2 + [(61, 64, 69)] * 2; bs = m.bus()
    for k in range(32):
        r = RT[k % 16]
        for i in range(16): n = int(b * .25 * SR * .95); a = 1 if i in (0, 3, 6, 10, 12, 14) else .55; f = hz(r + (12 if i in (3, 11) else 0)); x = saw(f, n) + sqr(f * .5, n) * .6; e = adsr(n, .002, .07, .3, .01); m.put(k * 4 + i * .25, sat(fsweep(x, e * a, 180, 3800, 4) * e * 1.6, 2.2), .33 * a + .05, 0, bs)
    K, S1, H1, Ho, TK = kick(165, 50, .15, 1.), snare(200, .13, 8500), hat(.016, 8500), hat(.10), taiko(66)
    for k in range(32):
        full = k >= 4 and k not in (16, 17); 
        if full:
            q0 = (0, 1.5, 2.5) if k % 2 == 0 else (0, .75, 2.25, 2.75); ks += [k * 4 + q for q in q0]; [m.put(k * 4 + q, K, .9, 0, d) for q in q0]; [m.put(k * 4 + q, S1, .7, 0, d) for q in (1, 3)]; [m.put(k * 4 + q, S1, .16, 0, d) for q in (1.75, 2.25, 3.5)]; [m.put(k * 4 + q * .25, H1, .26 if q % 2 == 0 else .14, .3, d) for q in range(16)]
        for q in ((0, .75, 1.5, 3) if k % 4 != 3 else (0, .5, 1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75)): m.put(k * 4 + q, TK, .42 if full else .6, -.2, d)
        if k % 8 == 0: m.put(k * 4, crashc(1.4), .5, 0, d)
    dk = duck(m.n, ks, b, .45, .16); ss = [(k * 4 + i * .5, .28, p, 92 if i % 4 == 0 else 74) for k in range(4, 32) for i in range(8) for p in ((CH[k % 16][0], CH[k % 16][2]) if i % 2 == 0 else (CH[k % 16][1],))]; S = midi(m, 48, ss, g=.95); br = [(k * 4 + q, l, p, 118) for k in range(0, 32, 2) for q, l in ((0, .5), (1.5, .4)) for p in (RT[k % 16], RT[k % 16] + 7, RT[k % 16] + 12)]; B = midi(m, 61, br, g=.75); hr = midi(m, 60, [(k0 * 4 + q * 1., l, p, 112) for k0 in (8, 24) for q, l, p in THEME] + [(k0 * 4 + q * 1., l, p - 12, 100) for k0 in (8, 24) for q, l, p in THEME], g=1.25)
    m.put(15 * 4, riser(3 * 4 * b), .35, 0, d); 
    if heavy: ch = midi(m, 52, [(k * 4, 3.9, p, 96) for k in range(0, 32) for p in (CH[k % 16][0], CH[k % 16][1], CH[k % 16][2])], g=.85); gtx = midi(m, 30, [(k * 4 + q, l, p, 110) for k in range(4, 32) for q, l in ((0, .7), (.75, .2), (1, .2), (1.5, .9), (2.5, .2), (2.75, .2), (3, .9)) for p in (RT[k % 16], RT[k % 16] + 7)], g=.55); extra = verb(ch, 2.8, .5) * .8 + flt(gtx, 90, 5200) * .75
    else: extra = 0
    m.o = d + bs * dk * 1.05 + verb(S, 1.4, .3) * .8 + verb(B, 1.6, .3) * .7 + verb(hr, 2.2, .4) * .8 + extra; return loopfold(m)
def show(): return chase(126, 1)
def title():
    m = Mix(92, 14, 5.); b = m.b; CH = [(62, 65, 69), (58, 62, 65), (57, 60, 65), (60, 64, 67)]; RT = [38, 34, 41, 36]; d = m.bus(); ks = [q for k in range(12) for q in (k * 4, k * 4 + 2.5)]; dk = duck(m.n, ks, b, .55); [m.put(q, kick(150, 42, .3), 1., 0, d) for q in ks]; [m.put(k * 4 + q, snare(170, .2, 7500, .30), .8, 0, d) for k in range(12) for q in (1, 3)]; [m.put(k * 4 + q * .5, hat(.03), .2, .3, d) for k in range(12) for q in range(8)]; [m.put(k * 4, crashc(2.4), .7, 0, d) for k in (0, 4, 8, 12)]; bs, pd, ld = m.bus(), m.bus(), m.bus()
    for k in range(13):
        c = CH[k % 4] if k < 12 else (62, 66, 69); r = RT[k % 4] if k < 12 else 38; L = 4 if k < 12 else 8; n = int(L * b * SR); e = adsr(n, .02, 1.5, .8, .3 if k < 12 else 3); [m.put(k * 4, fsweep(supersaw(hz(p + o), n, 7, .16), np.repeat((e * .8)[:, None], 2, 1), 300, 8000, 5) * e[:, None], .19, 0, pd) for p in c for o in (0, 12)]
        for i in range(8 if k < 12 else 1): n = int((.5 if k < 12 else 7) * b * SR * .95); f = hz(r + (12 if i % 4 == 3 else 0)); x = saw(f, n) + np.sin(TAU * f * .5 * np.arange(n) / SR); e = adsr(n, .003, .2, .6, .03 if k < 12 else 3); m.put(k * 4 + i * .5, fsweep(x, e * .7, 150, 2400, 4) * e, .36, 0, bs)
    for q, l, p in [(q, l, p) for q, l, p in THEME] + [(16 + q, l, p + 12 if q > 7 else p) for q, l, p in THEME] + [(32, 1.5, 81), (33.5, .5, 77), (34, 1, 76), (35, 1, 74), (36, 1.5, 81), (37.5, .5, 77), (38, 2, 79), (40, 1.5, 82), (41.5, .5, 81), (42, 1, 79), (43, 1, 77), (44, 2, 76), (46, 2, 79), (48, 7, 78)]:
        n = int(l * b * SR * .98); t = np.arange(n) / SR; f = hz(p) * 2 ** (.2 / 12 * np.sin(TAU * 5.2 * t) * np.clip(t * 2 - .5, 0, 1)); x = saw(f, n) + saw(f * 1.007, n, .4) + sqr(f * .5, n) * .3; e = adsr(n, .01, .5, .75, .06 if l < 6 else 3); m.put(q, fsweep(x, e, 800, 6500, 4) * e, .20, 0, ld)
    m.o = d + bs * dk + verb(pd, 3., .5) * dk + verb(delay(ld, b * .75, .4, .35), 2.6, .4) + verb(midi(m, 60, [(q, l, p - 12, 100) for q, l, p in THEME], g=1.), 2.4, .4) * .6; return m.o
def under():
    m = Mix(60, 8, 5.); pd = m.bus()
    for k, c in enumerate(((50, 57, 64, 69), (46, 58, 65, 72), (43, 55, 62, 69), (45, 57, 62, 67))): n = int(11.5 * SR); e = adsr(n, 3.2, 9, .9, 4.0); [m.put(k * 8, fsweep(supersaw(hz(p), n, 5, .10), np.repeat((e * (.35 + .25 * np.sin(TAU * np.arange(n) / SR * .13 + i)))[:, None], 2, 1), 150, 1500, 4) * e[:, None], .3, 0, pd) for i, p in enumerate(c)]
    bl = m.bus(); [m.put(q, (lambda n, f: np.sin(TAU * f * np.arange(n) / SR + 2.2 * np.sin(TAU * f * 2 * np.arange(n) / SR) * np.exp(-np.arange(n) / SR / .3)) * np.exp(-np.arange(n) / SR / .8))(int(2.6 * SR), hz(p)), .14, pa, bl) for q, p, pa in ((1, 81, -.5), (4.5, 76, .5), (7, 74, 0), (9.5, 77, -.4), (13, 84, .6), (17, 79, -.6), (20.5, 74, .3), (22, 81, 0), (25, 72, -.3), (28.5, 79, .5))]; m.o = verb(pd + delay(bl, .75, .5, .5, 2500), 5., .9, 120, 2600); return loopfold(m)
def sneak():
    m = Mix(108, 16, 2.); b = m.b; d = m.bus(); bs = m.bus()
    for k in range(16):
        r = [38, 38, 34, 33][k // 2 % 4]
        for q, p, a in ((0, 0, 1), (.75, 0, .7), (1.5, 0, .8), (2, 12, .5), (2.5, 0, .9), (3.25, 3, .7), (3.5, 5, .7)): n = int(.32 * b * SR); f = hz(r + p); x = saw(f, n) + sqr(f, n, .3) * .5; e = adsr(n, .003, .10, .2, .02); m.put(k * 4 + q, fsweep(x, e * a, 140, 1500, 4) * e, .5, 0, bs)
        m.put(k * 4, kick(110, 44, .22, .3), .8, 0, d); m.put(k * 4 + 2.5, kick(110, 44, .2, .3), .55, 0, d); [m.put(k * 4 + q * .25, hat(.012, 9000), .13 if q % 4 else .22, .4 * (-1) ** q, d) for q in range(16)]; [m.put(k * 4 + q, clap(), .2, .2, d) for q in (1, 3) if k > 3]
    s = midi(m, 45, [(k * 4 + q, .3, p, 84) for k in range(4, 16) for q, p in ((0, 62), (.75, 65), (1.5, 69), (2.25, 68), (3, 65))], g=.8); m.o = d + bs + verb(s, 1.8, .4) * .8; return loopfold(m)
def win():
    m = Mix(120, 3, 2.5); d = m.bus(); br = [(q, l, p, 115) for q, l, c in ((0, .4, (58, 62, 65, 70)), (.75, .2, (58, 62, 65, 70)), (1, .8, (60, 64, 67, 72)), (2, 3.6, (62, 66, 69, 74, 78))) for p in c]; [m.put(q, kick(150, 48, .25), .9, 0, d) for q in (0, .75, 1, 2)]; m.put(2, crashc(2.2), .8, 0, d); [m.put(1.5 + i * .125, snare(200, .1), .3 + i * .12, 0, d) for i in range(4)]; n = int(4 * m.b * SR); e = adsr(n, .01, 1.2, .6, 1.); pd = m.bus(); [m.put(2, supersaw(hz(p), n) * e[:, None], .16, 0, pd) for p in (50, 62, 66, 69, 74)]; m.o = d + verb(midi(m, 61, br, g=1.1), 2., .35) + verb(pd, 2., .4); return m.o
def fail():
    m = Mix(70, 1, 3.2); d = m.bus(); m.put(0, taiko(48), 1.1, 0, d); m.put(1, taiko(44), .9, 0, d); x = midi(m, 57, [(0, .9, p, 105) for p in (38, 45, 50, 53)] + [(1, 3.2, p, 110) for p in (37, 44, 49, 52)], g=1.2); s = midi(m, 48, [(1, 3.2, p, 90) for p in (61, 64, 67)], g=.8); m.o = d + verb(x + s, 2.6, .5, 120, 3500); return m.o
TRACKS = dict(corvo=corvo, funk=funk, kiez=kiez, tension=tension, chase=chase, show=show, title=title, under=under, sneak=sneak, win=win, fail=fail); LOOP = ('corvo', 'funk', 'kiez', 'chase', 'show', 'under', 'sneak')
if __name__ == '__main__':
    WD = sys.argv[2]; os.makedirs(WD, exist_ok=True); out = os.path.dirname(os.path.abspath(__file__)) + '/../assets/snd/'
    if sys.argv[1] != 'pack':
        k = sys.argv[1]; R = np.random.default_rng(zlib.crc32(k.encode())); x = master(TRACKS[k]()); n = len(x); from scipy.io import wavfile; l = 0
        if k in LOOP: q = int(.12 * SR); x = np.concatenate([x[-q:], x, x[:q]]); l = [.12, .12 + n / SR]
        wavfile.write(f'{WD}/{k}.wav', SR, (x * 32767).astype(np.int16)); os.makedirs(out, exist_ok=True); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{WD}/{k}.wav', '-codec:a', 'libmp3lame', '-b:a', '112k', '-joint_stereo', '1', f'{out}m_{k}.mp3'], check=True); json.dump(dict(d=round(len(x) / SR, 4), l=l), open(f'{WD}/{k}.json', 'w')); print(k, round(n / SR, 1), 's rms %.3f' % np.sqrt((x ** 2).mean()), os.path.getsize(f'{out}m_{k}.mp3') // 1024, 'KB')
    else: json.dump({k: json.load(open(f'{WD}/{k}.json')) for k in TRACKS}, open(out + 'music.json', 'w')); print('ok')
