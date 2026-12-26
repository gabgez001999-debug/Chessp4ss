"""Every sound effect, made from scratch: python build_sfx.py make <part> <parts> <dir>  |  python build_sfx.py pack <dir>
Loops are filtered in the frequency domain, so their ends meet without a click."""
import sys, os, subprocess, json, zlib, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
SR = 44100; TAU = 2 * np.pi; R = np.random.default_rng(1); S = {}; LOOPS = {}
def sfx(f=None, loop=False, vol=1., n=1):
    def d(f):
        for i in range(n): k = f.__name__ + (str(i + 1) if n > 1 else ''); S[k] = (f, i, loop, vol)
        return f
    return d(f) if f else d
T = lambda s: np.arange(int(s * SR)) / SR
wn = lambda s: R.standard_normal(int(s * SR))
def flt(x, lo=None, hi=None, o=2): x = sosfilt(butter(o, lo, 'high', fs=SR, output='sos'), x) if lo else x; return sosfilt(butter(o, min(hi, 21000), 'low', fs=SR, output='sos'), x) if hi else x
def ex(s, d, a=.001): t = T(s); return np.minimum(t / a, 1) * np.exp(-t / d)
def mix(L, *P):
    o = np.zeros(int(L * SR))
    for t, x in P: i = int(t * SR); m = min(len(x), len(o) - i); o[i:i + m] += x[:m] if m > 0 else 0
    return o
def modal(s, fs, ds, am, jit=.0): t = T(s); return sum(a * np.sin(TAU * f * (1 + jit * R.standard_normal() * .5) * t + R.random() * 6) * np.exp(-t / d) for f, d, a in zip(fs, ds, am))
def sweep(s, f0, f1, tau): t = T(s); f = f1 + (f0 - f1) * np.exp(-t / tau); return np.sin(TAU * np.cumsum(f) / SR)
sat = lambda x, k=2.: np.tanh(x * k) / np.tanh(k)
def room(x, d=.35, wet=.25, lo=200, hi=5000, pre=.0): n = int(d * 3 * SR); ir = R.standard_normal(n) * np.exp(-np.arange(n) / SR / d * 2.3); ir = flt(ir, lo, hi); ir /= np.sqrt((ir ** 2).sum()); w = fftconvolve(x, ir); o = np.zeros(max(len(w) + int(pre * SR), len(x))); o[:len(x)] += x; o[int(pre * SR):int(pre * SR) + len(w)] += w * wet; return o
def street(x, k=.35):   # slap from house fronts
    o = np.zeros(len(x) + int(.9 * SR)); o[:len(x)] = x
    for d, g, h in ((.085, .5, 3800), (.16, .36, 2600), (.27, .26, 1900), (.42, .17, 1300), (.6, .10, 900)): y = flt(x, None, h, 1) * g * k; i = int(d * SR); o[i:i + len(y)] += y[:len(o) - i]
    return room(o, .8, k * .8, 120, 3200)
def cyc(n, shape):      # periodic noise with a given magnitude curve
    f = np.fft.rfftfreq(n, 1 / SR); F = (R.standard_normal(len(f)) + 1j * R.standard_normal(len(f))) * shape(np.maximum(f, 1)); F[0] = 0; x = np.fft.irfft(F, n); return x / (np.sqrt((x ** 2).mean()) + 1e-9)
def cfilt(x, shape): f = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(np.fft.rfft(x) * shape(np.maximum(f, 1)), len(x))
pk = lambda f0, q: lambda f: 1 / np.sqrt(1 + (q * (f / f0 - f0 / f)) ** 2)
lp = lambda c, o=2: lambda f: 1 / np.sqrt(1 + (f / c) ** (2 * o))
hpf = lambda c, o=2: lambda f: 1 / np.sqrt(1 + (c / f) ** (2 * o))
def slow(n, k, a=0., b=1.):     # periodic slow random curve
    F = np.zeros(n // 2 + 1, complex); F[1:k + 1] = R.standard_normal(k) + 1j * R.standard_normal(k); x = np.fft.irfft(F, n); x = (x - x.min()) / (np.ptp(x) + 1e-9); return a + (b - a) * x

# ---------------------------------------------------------------- engines
ENG = dict(v8=(8, [1, .62, 1.05, .98, .58, 1.0, .66, .60], [72, 118, 210, 420], (1000, 2900, 5600), .55, .20), v10=(10, [1, .92, 1.03, .95, 1, .9, 1.05, .94, 1, .97], [150, 420, 900, 2100], (1500, 4600, 8200), .30, .32), v6=(6, [1, .86, 1.0, .9, 1.04, .84], [90, 190, 430, 900], (950, 2900, 5800), .40, .24), i4=(4, [1, .9, 1.02, .92], [110, 260, 620, 1300], (950, 3000, 6000), .35, .28), diesel=(4, [1, .82, 1.05, .8], [60, 105, 240, 700], (820, 1900, 3600), .75, .42))
def engine(kind, k):
    n, am, res, rp, burst, buzz = ENG[kind]; rpm = rp[k]; cyc_t = 120 / rpm; K = max(6, int(round(1.7 / cyc_t))); N = int(round(K * cyc_t * SR)); x = np.zeros(N); per = N / K / n; amp = np.array(am)
    for c in range(K):
        for j in range(n):
            t0 = (c * n + j) * per + R.standard_normal() * per * .012; i0 = int(t0); L = int(min(per * 2.2, SR * .018)); q = np.arange(L) / SR; w = min(.0016 + .5 / rpm, per / SR * .20); p = (q / w) * np.exp(1 - q / w) * np.cos(q * TAU * 38) ; p = p + R.standard_normal(L) * np.exp(-q / (.0022 if kind != 'diesel' else .0010)) * burst * (.34 - .07 * k if kind != 'diesel' else .8); idx = (i0 + np.arange(L)) % N; x[idx] += p * amp[j] * (1 + R.standard_normal() * .05)
    f0 = rpm / 60; y = sum(cfilt(x, pk(r, 1.5 + .5 * i)) * g for i, (r, g) in enumerate(zip(res, (1.25, 1., .8, .5)))) + cfilt(x, lp(6500, 1)) * buzz; y /= np.sqrt((y ** 2).mean()); air = cyc(N, lambda f: pk(700 + rpm * .12, .8)(f)) * (.07 + .10 * k); t = np.arange(N) / SR; rot = np.round(np.array([1, 2, 3.5, 6]) * f0 * N / SR) * SR / N; wh = sum(np.sin(TAU * f * t + i) * a for i, (f, a) in enumerate(zip(rot * (5 if kind == 'v10' else 3), (.05, .04, .03, .02)))) * (1 + k); y = np.tanh((y + air * .6 + wh) * (.95 + .25 * k)); return cfilt(y, lambda f: hpf(48, 1)(f) * lp(3000 + 500 * k, 1)(f) * (1 + .9 * pk(650, .6)(f))), 0
for kd in ENG:
    for k in range(3): S[f'eng_{kd}_{k}'] = ((lambda a, b: lambda i: engine(a, b)[0])(kd, k), 0, True, .8)

# ---------------------------------------------------------------- cars
@sfx(loop=True, vol=.7)
def skid(i): N = int(2.2 * SR); f = slow(N, 9, .94, 1.06); t = np.cumsum(f) / SR; y = 0; \
    n1 = cyc(N, pk(1050, 7)) * .9 + cyc(N, pk(1580, 9)) * .6 + cyc(N, pk(740, 6)) * .5 + cyc(N, pk(2350, 8)) * .28; y = n1 * slow(N, 24, .55, 1.) + cyc(N, pk(300, 1)) * .35; return np.tanh(y * .8)
@sfx(loop=True, vol=.6)
def gravel(i): N = int(2.2 * SR); g = np.zeros(N); k = R.integers(0, N, 2600); g[k] = R.standard_normal(2600) * R.random(2600) ** 3 * 6; return np.tanh(cfilt(g, lambda f: pk(2300, .6)(f)) * 2.4 + cyc(N, pk(260, .8)) * .45)
@sfx(loop=True, vol=.55)
def road(i): N = int(2.6 * SR); return cyc(N, lambda f: lp(420, 1)(f) * hpf(45)(f) + .12 * pk(900, .8)(f)) * slow(N, 12, .8, 1.)
@sfx(loop=True, vol=.55)
def wind(i): N = int(4 * SR); return cyc(N, lambda f: pk(420, .55)(f) * lp(2400, 1)(f)) * slow(N, 9, .55, 1.)
@sfx(loop=True, vol=.7)
def scrape(i): N = int(1.8 * SR); y = cyc(N, lambda f: pk(1900, 2)(f) + pk(3300, 4)(f) * .8 + pk(820, 3)(f) * .9 + .1) * slow(N, 60, .25, 1.) ** 1.4; return np.tanh(y * 1.5)
def crunch(p, big): # p seconds of folding sheet metal
    o = np.zeros(int((p + .9) * SR)); k = int(26 + big * 34)
    for _ in range(k): t = R.random() ** 1.9 * p; f = R.uniform(170, 900, 5) * (1.6 - big * .5); x = modal(.22, np.r_[f, f * 2.3, f * 3.9], R.uniform(.010, .06, 15), R.random(15) * .5) * R.random(); i = int(t * SR); o[i:i + len(x)] += x[:len(o) - i]
    n = R.standard_normal(len(o)) * np.exp(-np.arange(len(o)) / SR / (p * .55)); return o * .55 + flt(sat(flt(n, 180, 3600), 3), 120, 5200) * .75
@sfx(n=2, vol=.8)
def crash_s(i): x = crunch(.10, .1); return room(mix(.9, (0, x), (0, sweep(.3, 170, 70, .04) * ex(.3, .06))), .18, .2)
@sfx(n=2, vol=.95)
def crash_m(i): x = crunch(.22, .5); return street(mix(1.3, (0, x * 1.1), (0, sat(sweep(.5, 140, 46, .06) * ex(.5, .13), 2) * 1.2), (.05, glassy(.8, 26) * .5)), .22)
@sfx(n=2, vol=1.)
def crash_b(i): x = crunch(.42, 1); return street(mix(2.2, (0, x * 1.25), (0, sat(sweep(.8, 120, 32, .09) * ex(.8, .22), 3) * 1.6), (.04, glassy(1.4, 80) * .7), (.12, crunch(.35, .6) * .6), (.7, tinkle(1.2, 14) * .3)), .3)
def glassy(s, k):
    o = np.zeros(int(s * SR))
    for _ in range(k): t = R.random() ** 2.2 * s * .7; f = R.uniform(2100, 9000, 3); x = modal(.16, f, R.uniform(.006, .035, 3), R.random(3)) * R.random() ** 1.5; i = int(t * SR); o[i:i + len(x)] += x[:len(o) - i]
    return o * .6 + flt(wn(s), 3500, 12000) * ex(s, .05) * .5
def tinkle(s, k):
    o = np.zeros(int(s * SR))
    for _ in range(k): f = R.uniform(1500, 6500); x = modal(.25, [f, f * 2.7], [.04, .02], [1, .4]) * R.random(); i = int(R.random() * s * .7 * SR); o[i:i + len(x)] += x[:len(o) - i]
    return o
@sfx(n=2, vol=.75)
def glass(i): return room(glassy(1.3, 70) + np.pad(tinkle(1.0, 22), (0, int(.3 * SR))) * .4, .2, .2, 800, 9000)
@sfx(n=2, vol=.7)
def metal(i): f = np.array([310, 742, 1190, 1830, 2650, 3900]) * R.uniform(.85, 1.2); return room(mix(1.1, (0, modal(1., f, [.22, .16, .12, .09, .06, .04], [1, .9, .7, .5, .4, .25], .03)), (.28, modal(.6, f * 1.03, [.1] * 6, [.5] * 6)), (.42, modal(.5, f * .98, [.07] * 6, [.3] * 6)), (0, flt(wn(.05), 900, 7000) * ex(.05, .008))), .25, .2)
@sfx(vol=.6)
def door_open(i): c = lambda f: modal(.08, [f, f * 1.9, f * 3.1], [.010, .008, .005], [1, .6, .4]) + flt(wn(.08), 1500, 7000) * ex(.08, .004) * .5; return mix(.5, (0, c(620)), (.055, c(880) * .8), (.08, flt(wn(.3), 300, 1400) * ex(.3, .1, .08) * .12), (.09, modal(.3, [96, 171], [.07, .05], [.6, .3])))
@sfx(vol=.85)
def door_close(i): return mix(.6, (0, modal(.4, [74, 121, 188, 260], [.07, .06, .045, .03], [1.2, .9, .6, .4])), (0, flt(wn(.12), 120, 1500) * ex(.12, .022) * 1.0), (.012, modal(.1, [540, 1130, 2100], [.014, .01, .006], [.5, .4, .3])), (.05, modal(.2, [330, 610], [.03, .02], [.15, .12])))
@sfx(vol=.8)
def ignition(i): t = T(1.1); st = np.sign(np.sin(TAU * 11.5 * t)) * .5 + .5; cr = flt(wn(1.1), 200, 2600) * (.35 + .65 * st) * np.minimum(t * 20, 1) * (t < .72); wh = np.sin(TAU * np.cumsum(620 + 90 * np.sin(TAU * 11.5 * t)) / SR) * .18 * (t < .72); rev = sat(flt(wn(.6), 40, 420) * ex(.6, .28, .06), 3); return mix(1.5, (0, cr * .5 + wh), (.66, rev * 1.1), (.66, sweep(.6, 95, 48, .2) * ex(.6, .25, .05)))
@sfx(vol=.5)
def shift(i): return mix(.2, (0, modal(.12, [240, 520, 1300], [.018, .012, .006], [1, .6, .4])), (.045, modal(.1, [330, 700], [.012, .008], [.6, .4])))
@sfx(vol=.8)
def tyre_pop(i): return room(mix(.9, (0, flt(wn(.1), 200, 6000) * ex(.1, .008) * 1.6), (0, sweep(.2, 220, 60, .02) * ex(.2, .04)), (.02, flt(wn(.8), 1800, 9000) * ex(.8, .28) * .35)), .3, .3)
def horn(fs, s=1.4): N = int(s * SR); t = np.arange(N) / SR; y = 0; \
    y = sum(sum(np.sin(TAU * np.round(f * h * s) / s * t + h) / h ** .8 for h in range(1, 13)) for f in fs); return cfilt(np.tanh(y * .5), lambda f: pk(1500, .5)(f) + .25 * lp(900)(f))
@sfx(loop=True, vol=.6)
def horn_a(i): return horn((415, 518))
@sfx(loop=True, vol=.6)
def horn_b(i): return horn((349, 440))
@sfx(loop=True, vol=.7)
def horn_c(i): return horn((196, 247, 294))
def siren(per, lo, hi, s): N = int(s * SR); t = np.arange(N) / SR; u = (t % per) / per; f = lo + (hi - lo) * np.where(u < .42, np.sin(u / .42 * np.pi / 2), np.cos((u - .42) / .58 * np.pi / 2) ** 1.2); ph = np.cumsum(f) / SR; ph *= np.round(ph[-1]) / ph[-1]; y = np.tanh(3 * np.sin(TAU * ph)) + .3 * np.sin(TAU * 2 * ph); y = cfilt(y, lambda f: pk(1150, .9)(f) + .35 * pk(2500, 1.4)(f)); return y
@sfx(loop=True, vol=.6)
def siren_wail(i): return siren(4.4, 560, 1420, 4.4)
@sfx(loop=True, vol=.6)
def siren_yelp(i): return siren(.33, 620, 1480, 3.3)

# ---------------------------------------------------------------- explosions and guns
@sfx(n=2, vol=1.)
def boom(i):
    s = 4.2; t = T(s); lowf = sat(sweep(s, 105 - i * 14, 24, .22) * ex(s, .55, .002), 2.5) * 1.5; br = np.cumsum(wn(s)); br = flt(br, 28, 900); br /= np.abs(br).max(); body = sat(br * ex(s, .75, .002) * 5, 2); crack = flt(wn(.12), 300, 9000) * ex(.12, .014) * 1.8; deb = np.zeros(int(s * SR))
    for _ in range(90): a = .25 + R.random() ** .7 * 2.6; f = R.uniform(150, 1900); x = (modal(.12, [f, f * 2.1], [.02, .012], [1, .5]) + flt(wn(.12), 500, 5000) * ex(.12, .01) * .6) * R.random() ** 2 * .35 * np.exp(-a * .6); j = int(a * SR); deb[j:j + len(x)] += x[:len(deb) - j]
    return street(mix(s, (0, lowf), (0, body * 1.2), (0, crack), (0, deb), (.03, flt(wn(2.5), 60, 480) * ex(2.5, .9, .05) * .7)), .5)
@sfx(vol=.8)
def boom_far(i): s = 4.; br = np.cumsum(wn(s)); br = flt(br, 24, 210); br /= np.abs(br).max(); return room(sat(br * ex(s, 1.1, .08) * 3, 1.5) + sweep(s, 60, 26, .3) * ex(s, .7, .03), 1.2, .5, 30, 400)
def shot(thump, dec, hi, rough): t = .5; return mix(t, (0, flt(wn(.03), 1200, 14000) * ex(.03, .0025, .0002) * 2.4), (0, sat(flt(wn(t), 160, hi) * ex(t, dec, .0004) * 3, rough)), (0, sat(sweep(t, thump, 48, .018) * ex(t, .05, .0005) * 2, 2) * 1.1), (.0012, flt(wn(.2), 500, 3000) * ex(.2, .02) * .9))
@sfx(n=3, vol=.95)
def shot_p(i): return street(shot(230 + i * 12, .045, 5200, 2.2), .42)
@sfx(n=2, vol=.95)
def shot_r(i): return street(shot(180, .065, 6800, 3.) * 1.1, .55)
@sfx(vol=.5)
def shot_far(i): x = shot(150, .07, 1500, 1.6); return room(flt(x, 60, 1300), 1.3, .8, 80, 1400)
def click(f, d=.008): return modal(.06, [f, f * 1.7, f * 2.9], [d, d * .7, d * .4], [1, .7, .5]) + flt(wn(.06), 2500, 10000) * ex(.06, .003) * .7
@sfx(vol=.6)
def reload(i): return mix(1.25, (0, click(900)), (.06, flt(wn(.18), 900, 5000) * ex(.18, .05, .03) * .25), (.45, click(520, .02) * 1.2), (.49, modal(.15, [210, 420], [.03, .02], [.7, .4])), (.86, click(1100)), (.90, flt(wn(.1), 1500, 7000) * ex(.1, .03, .02) * .35), (.98, click(760, .014) * 1.3))
@sfx(vol=.5)
def dry(i): return mix(.12, (0, click(1500)), (.03, click(1100) * .5))
@sfx(n=2, vol=.35)
def casing(i): f = 3900 + i * 500; b = lambda g: modal(.18, [f, f * 1.52, f * 2.3], [.05, .035, .02], [1, .7, .5]) * g; return mix(.8, (0, b(1)), (.15, b(.6)), (.25, b(.4)), (.32, b(.25)), (.37, b(.15)))
@sfx(n=2, vol=.7)
def hit_metal(i): return room(mix(.5, (0, modal(.45, np.array([820, 1540, 2630, 4100]) * R.uniform(.8, 1.25), [.07, .05, .04, .02], [1, .8, .6, .4])), (0, flt(wn(.04), 1500, 9000) * ex(.04, .005) * 1.4)), .15, .15)
@sfx(n=2, vol=.65)
def hit_stone(i): return mix(.45, (0, flt(wn(.12), 400, 6500) * ex(.12, .014) * 1.7), (.02, flt(wn(.4), 1800, 8000) * ex(.4, .06) * .35), (0, modal(.1, [340, 610], [.012, .008], [.7, .4])))
@sfx(n=2, vol=.55)
def ricochet(i): t = T(.7); f = (3300 - i * 700) * np.exp(-t * 1.5) + 500; return room((np.sin(TAU * np.cumsum(f * (1 + .012 * np.sin(TAU * 62 * t))) / SR) * ex(.7, .2, .004) + flt(wn(.7), 2500, 8000) * ex(.7, .02) * .7) * .8, .5, .35)
@sfx(n=2, vol=.5)
def whiz(i): t = T(.32); f = 1900 * np.exp(-t * 3.2) + 400; e = np.exp(-((t - .09) / .05) ** 2); return (flt(wn(.32), 900, 6000) * e * .9 + np.sin(TAU * np.cumsum(f) / SR) * e * .25)
# ---------------------------------------------------------------- bodies
@sfx(n=3, vol=.95)
def punch(i): return mix(.35, (0, sat(sweep(.3, 190 - i * 18, 58, .022) * ex(.3, .05) * 2, 2)), (0, flt(wn(.09), 250, 2600) * ex(.09, .013) * 1.5), (.004, flt(wn(.05), 1600, 6500) * ex(.05, .006) * .8), (.012, modal(.1, [410, 760], [.012, .009], [.35, .25])))
@sfx(n=2, vol=.55)
def swing(i): t = T(.3); e = np.exp(-((t - .12) / .055) ** 2); x = wn(.3); return (flt(x, 350, 1400) * e + flt(x, 1400, 3600) * e ** 2 * .7)
@sfx(n=3, vol=.85)
def fall(i): return mix(.6, (0, sat(sweep(.35, 120, 42, .03) * ex(.35, .06) * 1.8, 2)), (0, flt(wn(.25), 90, 1300) * ex(.25, .04) * 1.2), (.09 + i * .02, flt(wn(.25), 120, 1800) * ex(.25, .035) * .7), (.13, sweep(.2, 95, 45, .03) * ex(.2, .04) * .6))
@sfx(vol=.8)
def runover(i): return mix(.7, (0, sat(sweep(.4, 130, 40, .035) * ex(.4, .09) * 2, 2.5) * 1.2), (0, flt(wn(.2), 160, 2400) * ex(.2, .022) * 1.5), (.03, modal(.3, [230, 390, 640], [.05, .04, .02], [.6, .4, .3])), (.16, crunch(.06, .1)[:int(.3 * SR)] * .4))
def step(hz, d, noise, lo, hi, tail=.0): return mix(.32, (0, modal(.15, np.array(hz) * R.uniform(.92, 1.1), [d] * len(hz), np.linspace(1, .4, len(hz)))), (0, flt(wn(.06), lo, hi) * ex(.06, .007) * noise), (.055 + R.random() * .02, flt(wn(.16), lo, hi) * ex(.16, .035, .02) * tail))
@sfx(n=4, vol=.42)
def st_stone(i): return step([145, 310, 720], .012, 1.0, 700, 5200, .22)
@sfx(n=3, vol=.45)
def st_wood(i): return step([98, 182, 334, 520], .035, .6, 300, 2400, .10)
@sfx(n=3, vol=.40)
def st_sand(i): return mix(.36, (0, flt(wn(.3), 500, 4200) * ex(.3, .06, .03) * (.6 + .4 * R.random(int(.3 * SR)))), (0, sweep(.1, 110, 60, .02) * ex(.1, .025) * .5))
@sfx(n=3, vol=.40)
def st_grass(i): g = np.zeros(int(.3 * SR)); k = (R.random(90) ** 1.4 * .22 * SR).astype(int); g[k] = R.standard_normal(90) * R.random(90); return flt(g, 1800, 9000) * 3 + mix(.3, (0, sweep(.1, 110, 60, .02) * ex(.1, .025) * .5))
@sfx(n=2, vol=.45)
def st_metal(i): return step([205, 432, 911, 1630], .06, .7, 900, 6000, .05)
def bubble(f, d): t = T(d); return np.sin(TAU * np.cumsum(f * (1 + t / d * .9)) / SR) * np.exp(-t / d * 4) * np.minimum(t * 700, 1)
def wet(s, k, lo, hi):
    o = np.zeros(int(s * SR))
    for _ in range(k): x = bubble(R.uniform(lo, hi), R.uniform(.02, .07)) * R.random() ** 1.6; i = int(R.random() ** 1.3 * (s - .08) * SR); o[i:i + len(x)] += x
    return o
@sfx(n=2, vol=.45)
def st_water(i): return mix(.5, (0, flt(wn(.3), 500, 5500) * ex(.3, .05, .012)), (.02, wet(.45, 22, 500, 2200) * .6))
@sfx(n=2, vol=.7)
def splash_s(i): return mix(1., (0, flt(wn(.6), 400, 7000) * ex(.6, .10, .006)), (.05, wet(.9, 70, 350, 2600) * .7), (0, sweep(.2, 160, 60, .03) * ex(.2, .05)))
@sfx(n=2, vol=1.)
def splash_b(i): return room(mix(2.8, (0, sat(sweep(.9, 110, 34, .08) * ex(.9, .2) * 1.6, 2)), (0, flt(wn(2.6), 180, 7500) * ex(2.6, .42, .012) * 1.4), (.18, flt(wn(2.2), 900, 9000) * ex(2.2, .55, .25) * .8), (.1, wet(2.6, 220, 200, 2200) * .8)), .4, .2)
@sfx(n=2, vol=.45)
def swim(i): return mix(.9, (0, flt(wn(.8), 300, 3800) * ex(.8, .16, .10)), (.12, wet(.7, 40, 400, 1800) * .7))
@sfx(loop=True, vol=.6)
def under(i): N = int(6 * SR); y = cyc(N, lambda f: lp(150, 1)(f) * hpf(26)(f)) * slow(N, 7, .7, 1.); o = np.zeros(N); \
    [o.__setitem__(slice(j, j + len(x)), o[j:j + len(x)] + x) for j, x in [(int(R.random() * (N - 6000)), bubble(R.uniform(120, 620), R.uniform(.04, .12)) * R.random() * .8) for _ in range(46)]]; return y * .9 + cfilt(o, lp(900)) * .9
@sfx(loop=True, vol=.55)
def surf(i): N = int(12 * SR); t = np.arange(N) / N; e = sum(np.exp(-((((t - c + .5) % 1) - .5) / w) ** 2) * g for c, w, g in ((.18, .07, 1), (.24, .12, .6), (.55, .06, .7), (.62, .13, .5), (.86, .08, .85), (.93, .1, .4))); return cyc(N, lambda f: lp(1100, 1)(f) * hpf(60)(f)) * (.25 + e * .8) * .8 + cyc(N, lambda f: hpf(1500)(f) * lp(6500, 1)(f)) * e ** 1.6 * .35
@sfx(loop=True, vol=.5)
def rain(i): N = int(4 * SR); g = np.zeros(N); k = R.integers(0, N, 9000); g[k] = R.standard_normal(9000) * R.random(9000) ** 4 * 14; return cyc(N, lambda f: hpf(900)(f) * lp(9000, 1)(f)) * .6 + cfilt(g, lambda f: pk(3600, .5)(f)) * .9 + cyc(N, lp(260, 1)) * .25
@sfx(n=2, vol=1.)
def thunder(i):
    s = 6.; o = np.zeros(int(s * SR)); b = np.cumsum(wn(s)); b = flt(b, 24, 300); b /= np.abs(b).max()
    for _ in range(9): a = R.random() ** 1.5 * 3.2; e = np.zeros_like(o); j = int(a * SR); q = ex(s - a - .01, R.uniform(.3, .9), .04); e[j:j + len(q)] = q; o += b * e * R.uniform(.5, 1.2)
    return sat(o * 1.6, 1.6) + np.pad(flt(wn(.35), 600, 6000) * ex(.35, .05) * (1 - i) * 1.1, (0, len(o) - int(.35 * SR)))
@sfx(loop=True, vol=.6)
def fire(i): N = int(5 * SR); g = np.zeros(N); k = R.integers(0, N, 420); g[k] = R.standard_normal(420) * R.random(420) ** 2 * 22; return cyc(N, lambda f: lp(260, 1)(f) * hpf(35)(f)) * slow(N, 30, .5, 1.) + cfilt(g, lambda f: pk(2100, .7)(f)) * 1.3 + cyc(N, pk(900, .7)) * slow(N, 40, .05, .35)
# ---------------------------------------------------------------- the place
@sfx(loop=True, vol=.4)
def city(i): N = int(14 * SR); t = np.arange(N) / N; e = sum(np.exp(-((((t - c + .5) % 1) - .5) / .05) ** 2) * g for c, g in ((.1, 1), (.33, .6), (.52, .9), (.78, .7))); h = np.zeros(N); x = horn((392, 494), .5)[:int(.35 * SR)] * .05; h[int(4.1 * SR):int(4.1 * SR) + len(x)] += x; return cyc(N, lambda f: lp(170, 1)(f) * hpf(38)(f)) * .75 + cyc(N, lambda f: pk(520, .5)(f)) * (.10 + e * .22) + cfilt(h, lp(900))
@sfx(loop=True, vol=.35)
def crickets(i): N = int(4 * SR); t = np.arange(N) / SR; y = 0; \
    y = sum(np.sin(TAU * f * t) * (np.clip(np.sin(TAU * p * t + q), 0, 1) ** 3) * (np.clip(np.sin(TAU * r * t + q * 2), 0, 1) > .3) * a for f, p, r, q, a in ((4250, 28, 1.25, 0, .5), (4600, 31, .75, 1.3, .35), (3900, 25, 1.5, 2.6, .3))); return y + cyc(N, pk(2600, .5)) * .06
@sfx(n=3, vol=.4)
def gull(i):
    o = []
    for k in range((3, 5, 2)[i]): d = (.34, .20, .55)[i]; t = T(d); u = t / d; f = (1450 + i * 120) * (1 + .62 * np.sin(np.pi * np.minimum(u * 1.25, 1)) - .25 * u); ph = TAU * np.cumsum(f) / SR; y = (np.sin(ph) + .7 * np.sin(2 * ph) + .45 * np.sin(3 * ph) + .2 * np.sin(4 * ph)) * (1 - .35 * np.sin(TAU * 74 * t) ** 2) * np.sin(np.pi * u) ** .6 * (1 - k * .13); o += [y, np.zeros(int((.10, .06, .2)[i] * SR))]
    return room(flt(np.concatenate(o), 700, 7000), .8, .4)
@sfx(vol=.5)
def shiphorn(i): t = T(3.4); y = sum(np.sin(TAU * 87 * h * t + h) / h ** .7 for h in range(1, 15)) + sum(np.sin(TAU * 109.6 * h * t) / h ** .8 for h in range(1, 12)) * .7; return room(flt(np.tanh(y * .5), 60, 900) * np.minimum(t * 5, 1) * np.minimum((3.4 - t) * 4, 1), 1.6, .5, 60, 900)
# ---------------------------------------------------------------- interface and film
tone = lambda f, s, d, a=.004, h=(1, .3, .1): sum(np.sin(TAU * f * (k + 1) * T(s)) * g for k, g in enumerate(h)) * ex(s, d, a)
@sfx(vol=.35)
def ui(i): return tone(1180, .09, .02) + flt(wn(.09), 3000, 9000) * ex(.09, .004) * .3
@sfx(vol=.4)
def ui_ok(i): return mix(.4, (0, tone(784, .2, .05)), (.07, tone(1175, .3, .08)))
@sfx(vol=.4)
def cash(i): return room(mix(.8, (0, click(2200) * .8), (.05, tone(2093, .6, .16, .002, (1, .5, .4, .2))), (.10, tone(2637, .6, .2, .002, (1, .5, .4, .2)) * .9)), .2, .2)
@sfx(vol=.45)
def pickup(i): return mix(.7, *[(k * .055, tone(f, .4, .10) * .8) for k, f in enumerate((659, 831, 988, 1319))])
@sfx(vol=.5)
def star(i): return room(mix(.8, (0, tone(440, .5, .10, .002, (1, .8, .5, .4))), (.09, tone(330, .6, .15, .002, (1, .8, .5, .4)))), .3, .3)
@sfx(vol=.5)
def ring(i): return mix(1.4, *[(k * .13 + g, tone(f, .3, .09, .002, (1, .15, .3)) * .8) for g in (0, .62) for k, f in enumerate((1047, 1319, 1568, 1319))])
@sfx(vol=.6)
def buzz(i): t = T(.55); return flt(np.sign(np.sin(TAU * 148 * t)), 90, 700) * np.minimum(t * 60, 1) * np.minimum((.55 - t) * 40, 1) * .6 + modal(.55, [610, 940], [.03, .02], [.1, .1])
@sfx(vol=.9)
def heart(i): b = lambda g: sat(sweep(.28, 78, 40, .04) * ex(.28, .07, .006) * 2, 1.5) * g; return mix(.8, (0, b(1)), (.22, b(.75)))
@sfx(vol=.9)
def slow_in(i): t = T(1.6); f = 420 * np.exp(-t * 2.4) + 38; return room(np.sin(TAU * np.cumsum(f) / SR) * np.minimum(t * 30, 1) * np.exp(-t * 1.2) + flt(wn(1.6), 100, 900) * np.exp(-t * 3) * .5, .9, .5, 40, 1500)
@sfx(vol=.8)
def slow_out(i): t = T(.7); f = 60 + 700 * (t / .7) ** 3; return np.sin(TAU * np.cumsum(f) / SR) * (t / .7) ** 1.5 * np.minimum((.7 - t) * 30, 1) * .7 + flt(wn(.7), 400, 5000) * (t / .7) ** 3 * np.minimum((.7 - t) * 30, 1)
@sfx(vol=1.)
def title(i): s = 5.; t = T(s); y = sat(sweep(s, 92, 33, .35) * ex(s, 1.3, .002) * 2.2, 2.2) + sum(np.sin(TAU * f * t + k) * np.exp(-t / 1.5) * .10 for k, f in enumerate((55, 82.4, 110, 164.8, 220.5, 329, 440.8))) + flt(wn(s), 60, 2400) * ex(s, .22, .001) * .9; return room(y, 2.2, .55, 40, 3500)
@sfx(vol=.7)
def riser(i): t = T(3.); u = t / 3; return (flt(wn(3.), 300, 1500) * u ** 2 * .5 + flt(wn(3.), 1500, 9000) * u ** 4 * .8 + np.sin(TAU * np.cumsum(90 * 2 ** (u * 2.6)) / SR) * u ** 2 * .4 + np.sin(TAU * np.cumsum(91.5 * 2 ** (u * 2.6)) / SR) * u ** 2 * .4) * np.minimum((3 - t) * 60, 1)
@sfx(vol=.6)
def static(i): t = T(.5); return flt(wn(.5), 700, 6000) * (.5 + .5 * np.sin(TAU * 13 * t) * np.sin(TAU * 7.3 * t)) * np.minimum(t * 50, 1) * np.minimum((.5 - t) * 12, 1) * .6
@sfx(vol=.5)
def beep(i): return tone(988, .12, .06, .003, (1, .2))
@sfx(vol=.6)
def squelch(i): return mix(.22, (0, flt(wn(.12), 900, 3600) * ex(.12, .05) * .6), (.10, np.sign(np.sin(TAU * 1450 * T(.05))) * .16))
@sfx(vol=.7)
def cloth(i): t = T(.35); return flt(wn(.35), 600, 5000) * np.exp(-((t - .1) / .07) ** 2) * .7
@sfx(vol=.6)
def slide(i): L = .95; t = T(L); e = np.minimum(t / .09, 1) * np.minimum((L - t) / .16, 1); k = 1 + .18 * np.minimum(t / .25, 1) * np.minimum((L - t) / .25, 1); hum = sum(np.sin(TAU * np.cumsum(f * k) / SR) * a for f, a in ((118, .5), (236, .28), (354, .16), (708, .06))); return room(mix(1.2, (0, (hum * .5 + flt(wn(L), 250, 2400) * .22 * (.8 + .2 * np.sin(TAU * 21 * t))) * e), (.90, modal(.22, [92, 183, 410], [.045, .03, .014], [.6, .35, .16]))), .25, .15)
@sfx(vol=.55)
def chime(i): h = (1, .30, .10, .18, .05); return room(mix(2.0, (0, tone(659.3, 1.3, .34, .002, h)), (.44, tone(523.3, 1.5, .48, .002, h) * 1.05)), .5, .22)

ONLY = tuple(filter(None, os.environ.get('ONLY', '').split(',')))
def norm(x, vol): x = np.asarray(x, float); x = x - x.mean(); p = np.abs(x).max() + 1e-9; return (x / p * .92 * min(1, vol)).astype(np.float32)
def make(part, parts, wd):
    import soundfile as sf
    global R; os.makedirs(wd, exist_ok=True)
    for k in [k for k in S if not ONLY or k.startswith(ONLY)][part::parts]:
        f, i, loop, vol = S[k]; R = np.random.default_rng(zlib.crc32(k.encode())); x = norm(f(i), vol); n = len(x)
        if loop: m = int(.12 * SR); x = np.concatenate([x[-m:], x, x[:m]])      # margin so that the codec sees the seam, loop points sit inside
        else: q = min(len(x), 500); x[-q:] *= np.linspace(1, 0, q)
        sf.write(f'{wd}/{k}.wav', x, SR); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{wd}/{k}.wav', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '80k' if k.startswith(('eng', 'boom', 'shot', 'crash', 'title')) else '64k', f'{wd}/{k}.mp3'], check=True); json.dump(dict(d=len(x) / SR, loop=[.12, .12 + n / SR] if loop else 0, rms=float(np.sqrt((x ** 2).mean()))), open(f'{wd}/{k}.json', 'w'))
def pack(wd):
    from mhlib import Pack
    pk = Pack(); pk.h['s'] = {}
    for k in S: q = json.load(open(f'{wd}/{k}.json')); pk.h['s'][k] = dict(d=round(q['d'], 4), a=pk.arr(np.frombuffer(open(f'{wd}/{k}.mp3', 'rb').read(), np.uint8)), **({'l': [round(v, 5) for v in q['loop']]} if q['loop'] else {}))
    pk.h['eng'] = {k: list(v[3]) for k, v in ENG.items()}; out = os.path.dirname(os.path.abspath(__file__)) + '/../assets/snd/'; os.makedirs(out, exist_ok=True); pk.write(out + 'sfx.bin'); print(len(S), 'sounds', os.path.getsize(out + 'sfx.bin') // 1024, 'KB')
if __name__ == '__main__': make(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]) if sys.argv[1] == 'make' else pack(sys.argv[2])
