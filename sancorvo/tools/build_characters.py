"""Builds every human in the game. usage: python build_characters.py [name ...]"""
import sys, os
import bpy
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
sys.path.insert(0, os.path.dirname(__file__))
import mhlib as mh
from mhlib import Base, Proxy, RIG, RIG_INDEX, DM

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'char') + '/'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

E = 'expression/units/{r}/'
# Face shapes used for lip-sync and acting. (target, weight) lists; {s} is mirrored.
MORPHS = {
    'blinkL': [('eye-left-closure', 1)],
    'blinkR': [('eye-right-closure', 1)],
    'jaw': [('mouth-open', 1)],
    'smile': [('mouth-corner-puller', 1)],
    'frown': [('mouth-depression', 1)],
    'pucker': [('mouth-pursing', .8), ('mouth-protusion', .5)],
    'press': [('mouth-compression', 1)],
    'part': [('mouth-parling', 1)],
    'wide': [('mouth-retraction', 1)],
    'funnel': [('mouth-eversion', .7), ('mouth-protusion', .7)],
    'browDown': [('eyebrows-left-down', 1), ('eyebrows-right-down', 1)],
    'browInner': [('eyebrows-left-inner-up', 1), ('eyebrows-right-inner-up', 1)],
    'browUp': [('eyebrows-left-up', 1), ('eyebrows-right-up', 1)],
    'squint': [('eye-left-slit', 1), ('eye-right-slit', 1)],
    'eyeWide': [('eye-left-opened-up', 1), ('eye-right-opened-up', 1)],
    'sneer': [('nose-left-elevation', 1), ('nose-right-elevation', 1), ('mouth-upward-retraction', .5)],
    'scream': [('neck-platysma', 1), ('mouth-depression-retraction', .5)],
}
MORPH_NAMES = list(MORPHS)

Y, O = 'young', 'old'
CAST = {
    'milo': dict(gender=1, age=.53, race=dict(caucasian=.72, asian=.08, african=.2), muscle=.7, weight=.44, height=.62, prop=.82,
        detail={'head/head-rectangular': .3, 'chin/chin-width-incr': .3, 'chin/chin-prominent-incr': .3, 'nose/nose-hump-incr': .3,
                'nose/nose-point-width-decr': .25, 'cheek/l-cheek-bones-incr': .35, 'cheek/l-cheek-volume-decr': .3, 'eyebrows/eyebrows-trans-down': .35,
                'eyes/l-eye-height2-decr': .2, 'mouth/mouth-scale-horiz-incr': .2, 'mouth/mouth-upperlip-volume-decr': .15, 'asym/asym-nose-1-l': .25, 'asym/asym-brown-1-l': .3,
                'ears/l-ear-wing-decr': .4, 'head/head-fat-decr': .25},
        skin='young_lightskinned_male_diffuse2.png', tan=(.93, .86, .80), beard=.75, eye='brownlight', brow='eyebrow010', lash='eyelashes04', teeth='teeth_shape01',
        hair='short02', haircol=(.72, .64, .58), wear=['clothes/male_casualsuit05', 'clothes/shoes02'], hero=True),
    'zoe': dict(gender=0, age=.5, race=dict(caucasian=.5, asian=.2, african=.3), muscle=.55, weight=.42, height=.5, prop=.85,
        detail={'head/head-oval': .55, 'cheek/l-cheek-bones-incr': .35, 'mouth/mouth-lowerlip-volume-incr': .4, 'mouth/mouth-upperlip-volume-incr': .35,
                'nose/nose-point-width-decr': .35, 'nose/nose-scale-horiz-decr': .2, 'eyes/l-eye-scale-incr': .25, 'eyes/l-eye-corner2-up': .35, 'chin/chin-width-decr': .25,
                'chin/chin-prominent-incr': .15, 'ears/l-ear-wing-decr': .4, 'head/head-fat-decr': .2},
        skin='young_lightskinned_female_diffuse2.png', tan=(.86, .74, .64), eye='brown', brow='eyebrow002', line=.15, lash='eyelashes01', teeth='teeth_base', lips=(.62, .22, .22, .35),
        hair='ponytail01', haircol=(.36, .27, .24), wear=['clothes/female_casualsuit01', 'clothes/shoes06'], hero=True),
    'kane': dict(gender=1, age=.8, race=dict(caucasian=1.), muscle=.55, weight=.62, height=.66, prop=.6,
        detail={'head/head-square': .45, 'chin/chin-width-incr': .4, 'chin/chin-prominent-incr': .3, 'neck/neck-double-incr': .35, 'nose/nose-scale-vert-incr': .3, 'nose/nose-hump-incr': .4,
                'eyes/l-eye-bag-incr': .5, 'forehead/forehead-scale-vert-incr': .25, 'mouth/mouth-angles-down': .4, 'mouth/mouth-upperlip-volume-decr': .4, 'eyebrows/eyebrows-angle-down': .4,
                'eyebrows/eyebrows-trans-down': .3, 'cheek/l-cheek-inner-decr': .3, 'asym/asym-mouth-1-l': .3},
        skin='old_lightskinned_male_diffuse2.png', tan=(.93, .97, 1.02), sat=.68, eyegain=.62, beard=.25, eye='ice', brow='eyebrow001', browcol=(.55, .53, .5), lash='eyelashes04', teeth='teeth_shape03',
        hair='short04', haircol=(1.9, 1.9, 1.95), hairgray=True, wear=['clothes/male_elegantsuit01', 'clothes/shoes03'], hero=True),
    'cop': dict(gender=1, age=.6, race=dict(caucasian=.35, african=.65), muscle=.75, weight=.6, height=.66, prop=.75,
        detail={'head/head-square': .35, 'chin/chin-width-incr': .4, 'neck/neck-scale-horiz-incr': .3},
        skin='middleage_darkskinned_male_diffuse.png', tan=(1.25, 1.2, 1.18), beard=.2, eye='brown', brow='eyebrow001', lash='eyelashes04', teeth='teeth_base',
        hair='short04', haircol=(.5, .5, .5), wear=['clothes/male_casualsuit01', 'clothes/shoes03'], uniform=True),
    'goon': dict(gender=1, age=.58, race=dict(caucasian=.8, asian=.2), muscle=.85, weight=.62, height=.72, prop=.7,
        detail={'head/head-square': .5, 'chin/chin-width-incr': .6, 'neck/neck-scale-horiz-incr': .5, 'nose/nose-width2-incr': .4, 'eyebrows/eyebrows-trans-down': .5},
        skin='middleage_lightskinned_male_diffuse.png', tan=(.95, .86, .8), beard=.9, eye='grey', brow='eyebrow010', lash='eyelashes04', teeth='teeth_base',
        hair='short04', haircol=(.6, .5, .45), wear=['clothes/male_elegantsuit01', 'clothes/shoes03'], shades=True),
    'm1': dict(gender=1, age=.52, race=dict(african=1.), muscle=.6, weight=.45, height=.6, prop=.7, detail={'head/head-oval': .3},
        skin='young_darkskinned_male_diffuse.png', tan=(1.2, 1.12, 1.08), beard=.2, eye='brown', brow='eyebrow001', lash='eyelashes04', teeth='teeth_base',
        hair='afro01', haircol=(.6, .55, .5), wear=['clothes/male_casualsuit06', 'clothes/shoes05']),
    'm2': dict(gender=1, age=.62, race=dict(caucasian=.7, asian=.3), muscle=.45, weight=.72, height=.45, prop=.5, detail={'head/head-round': .5, 'neck/neck-double-incr': .4},
        skin='middleage_lightskinned_male_diffuse2.png', tan=(.98, .9, .84), beard=.5, eye='green', brow='eyebrow012', lash='eyelashes04', teeth='teeth_base',
        hair='short03', haircol=(.8, .62, .5), wear=['clothes/male_casualsuit04', 'clothes/shoes01']),
    'm3': dict(gender=1, age=.5, race=dict(asian=.9, caucasian=.1), muscle=.5, weight=.4, height=.5, prop=.75, detail={'head/head-triangular': .2},
        skin='young_lightskinned_male_diffuse3.png', tan=(.98, .92, .84), eye='brown', brow='eyebrow010', lash='eyelashes04', teeth='teeth_base',
        hair='short01', haircol=(.8, .8, .85), wear=['clothes/male_casualsuit03', 'clothes/shoes06']),
    'm4': dict(gender=1, age=.9, race=dict(caucasian=.9, african=.1), muscle=.4, weight=.55, height=.45, prop=.4, detail={'head/head-diamond': .3},
        skin='old_lightskinned_male_diffuse.png', tan=(.98, .92, .88), eye='blue', brow='eyebrow001', browcol=(.7, .7, .7), lash='eyelashes04', teeth='teeth_base',
        hair='short04', haircol=(2.2, 2.2, 2.2), hairgray=True, wear=['clothes/male_worksuit01', 'clothes/shoes04']),
    'f1': dict(gender=0, age=.5, race=dict(caucasian=1.), muscle=.5, weight=.4, height=.55, prop=.8, detail={'head/head-oval': .4, 'mouth/mouth-lowerlip-volume-incr': .3},
        skin='young_lightskinned_female_diffuse.png', tan=(.98, .92, .88), eye='blue', brow='eyebrow006', browcol=(1.4, 1.2, 1.), lash='eyelashes01', teeth='teeth_base', lips=(.7, .25, .28, .3),
        hair='bob02', haircol=(1.15, 1.0, .72), wear=['clothes/female_casualsuit02', 'clothes/shoes05']),
    'f2': dict(gender=0, age=.52, race=dict(african=.9, caucasian=.1), muscle=.55, weight=.5, height=.5, prop=.8, detail={'head/head-oval': .3},
        skin='young_darkskinned_female_diffuse.png', tan=(1.2, 1.1, 1.05), eye='brown', brow='eyebrow006', lash='eyelashes01', teeth='teeth_base', lips=(.5, .12, .16, .4),
        hair='braid01', haircol=(.8, .8, .8), wear=['clothes/female_sportsuit01', 'clothes/shoes05']),
    'f3': dict(gender=0, age=.65, race=dict(caucasian=.7, asian=.3), muscle=.45, weight=.55, height=.52, prop=.6, detail={'head/head-square': .2},
        skin='middleage_lightskinned_female_diffuse.png', tan=(.97, .9, .86), eye='green', brow='eyebrow006', lash='eyelashes01', teeth='teeth_base', lips=(.6, .1, .15, .45),
        hair='long01', haircol=(.8, .7, .6), wear=['clothes/female_elegantsuit01', 'clothes/shoes03']),
    'f4': dict(gender=0, age=.5, race=dict(asian=.9, caucasian=.1), muscle=.5, weight=.4, height=.42, prop=.8, detail={'head/head-round': .25},
        skin='young_lightskinned_female_diffuse3.png', tan=(.99, .94, .88), eye='brown', brow='eyebrow006', lash='eyelashes01', teeth='teeth_base', lips=(.7, .25, .3, .3),
        hair='bob01', haircol=(.8, .75, .8), wear=['clothes/female_casualsuit01', 'clothes/shoes06']),
}

TALL = dict(milo=1.83, zoe=1.70, kane=1.86, cop=1.85, goon=1.92, m1=1.82, m2=1.75, m3=1.74, m4=1.73, f1=1.71, f2=1.74, f3=1.69, f4=1.63)
HEAD_UV = (.632, .165, 1., .868)   # island of head + neck in image space (x0,y0,x1,y1)


# ---------------------------------------------------------------- textures
def img(path): return Image.open(path)


def arr(im): return np.asarray(im.convert('RGB'), np.float32) / 255


def toimg(a): return Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255 + .5))


def blur(a, r):
    return gaussian_filter(np.float32(a), r if a.ndim == 2 else (r, r, 0), truncate=3)


def fbm(w, h, base=4, oct=5, seed=0, gain=.5):
    r = np.random.default_rng(seed); o = np.zeros((h, w), np.float32); amp = 1.; tot = 0
    for i in range(oct):
        n = max(2, base * 2 ** i)
        g = r.random((max(2, int(n * h / w)), n), np.float32)
        o += amp * np.asarray(Image.fromarray(g).resize((w, h), Image.BICUBIC)); tot += amp; amp *= gain
    return o / tot


def height_to_normal(h, k):
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1); gy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    n = np.stack([-gx * k, gy * k, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * .5 + .5


def ell(X, Y, cx, cy, rx, ry, soft=.35):
    d = np.sqrt(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2)
    return np.clip((1 + soft - d) / soft, 0, 1)


def skin_texture(s):
    """Full 2048 skin map in MakeHuman UV space with tan, stubble, lips, blemishes."""
    a = arr(img(mh.MD + 'skins/textures/' + s['skin']).resize((2048, 2048), Image.LANCZOS))
    a[1530:, 1990:] = a[1500, 1980]          # small stamp in the corner
    m = a.mean((0, 1))
    a = np.clip(a * np.array(s.get('tan', (1, 1, 1)), np.float32), 0, 1)
    if 'sat' in s: l = a.mean(-1, keepdims=True); a = np.clip(l + (a - l) * s['sat'], 0, 1)
    yy, xx = np.mgrid[0:2048, 0:2048].astype(np.float32) / 2048
    # broad colour variation keeps the skin from looking like plastic
    v = fbm(2048, 2048, 10, 4, 3) - .5
    a *= (1 + v[..., None] * np.array([.10, .16, .16], np.float32))
    # face axis: v = .516 is the centre line, chin at x ~ .955, nose tip ~ .875
    nose = ell(xx, yy, .872, .516, .016, .024, .9); cheek = ell(xx, yy, .888, .455, .035, .03, 1.2) + ell(xx, yy, .888, .577, .035, .03, 1.2)
    ears = ell(xx, yy, .845, .372, .03, .03, .8) + ell(xx, yy, .845, .657, .03, .03, .8)
    red = np.clip(nose * .5 + cheek * .55 + ears * .5, 0, 1)[..., None]
    a = a * (1 - red * np.array([.0, .13, .12], np.float32))
    if 'lips' in s:
        r, g, bl, k = s['lips']
        lp = ell(xx, yy, .908, .516, .0115, .031, .35)[..., None] * k
        lum = a.mean(-1, keepdims=True)
        a = a * (1 - lp) + np.array([r, g, bl], np.float32) * (lum / .55) * lp
    return np.clip(a, 0, 1)


def head_maps(full, s, size=(1024, 2048)):
    x0, y0, x1, y1 = [int(v * 2048) for v in HEAD_UV]
    im = toimg(full[y0:y1, x0:x1]).resize(size, Image.LANCZOS)
    a = arr(im); w, h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xx = (xx / w) * (HEAD_UV[2] - HEAD_UV[0]) + HEAD_UV[0]; yy = (yy / h) * (HEAD_UV[3] - HEAD_UV[1]) + HEAD_UV[1]
    r = np.random.default_rng(3)
    lum = a.mean(-1); crease = lum - blur(lum, 5); mid = lum - blur(lum, 22)
    # fine pores, stronger on nose and cheeks, none on the lips
    n0 = r.random((h, w), np.float32)
    cells = blur(n0, .75); cells = (cells - cells.mean()) / cells.std()
    pores = np.clip(-cells - .9, 0, 2.5) / 2.5
    lips = ell(xx, yy, .908, .516, .013, .034, .5)
    zone = np.clip(ell(xx, yy, .872, .516, .03, .05, 1.) + ell(xx, yy, .888, .455, .04, .035, 1.) + ell(xx, yy, .888, .577, .04, .035, 1.), .35, 1) * (1 - lips)
    a = a * (1 - (pores * zone)[..., None] * .10) + crease[..., None] * .30
    # freckles / tiny spots, irregular
    spots = blur(r.random((h, w), np.float32), 2.2); spots = np.clip((spots - spots.mean()) / spots.std() - 2.3, 0, 1)
    a = a * (1 - (spots * (1 - lips))[..., None] * np.array([.10, .18, .2], np.float32))
    b = s.get('beard', 0); hairs = 0
    if b:
        g = r.random((h, w), np.float32)
        st = gaussian_filter(g, (.42, 1.0)); st = (st - st.mean()) / st.std()       # short strokes pointing to the chin (+x)
        hairs = np.clip(st - .75, 0, 1.2) / 1.2
        jaw = np.clip(ell(xx, yy, .942, .516, .054, .150, .75), 0, 1) * np.clip((xx - .888) / .035, 0, 1)
        jaw = np.maximum(jaw, ell(xx, yy, .8935, .516, .010, .040, .8) * .9)        # moustache
        mk = jaw * (1 - ell(xx, yy, .908, .516, .0125, .034, .45)) * np.clip(.35 + 1.3 * fbm(w, h, 14, 4, 8), 0, 1.15)
        shade = np.array([.36, .30, .28], np.float32); col = np.array([.10, .075, .06], np.float32)
        k = (np.clip(mk * b * .42, 0, 1))[..., None]; a = a * (1 - k) + a * shade / .62 * k
        k = (np.clip(mk * b * hairs * 1.25, 0, .92))[..., None]; a = a * (1 - k) + col * k
        hairs = hairs * mk * b
    if s.get('gender', 1) > .5:                                                       # shaved sides fade under the hair
        pass
    H = crease * 2.0 + mid * 1.0 - pores * zone * .055 + hairs * .05
    n = height_to_normal(H, 2.0)
    rough = np.clip(.50 - mid * 1.2 + pores * .12 - lips * .12 + fbm(w, h, 60, 3, 5) * .1 - .05, .22, .9)
    return toimg(a), toimg(np.dstack([n[..., 0], n[..., 1], rough]))


HAND_UV = (.355, .79, .775, 1.)


def inside(uv, tri, r):
    c = uv[tri]; return (c[..., 0] > r[0]).all(1) & (c[..., 1] > r[1]).all(1) & (c[..., 0] < r[2] + 1e-4).all(1) & (c[..., 1] < r[3] + 1e-4).all(1)


def hand_maps(full, size=(1024, 512)):
    x0, y0, x1, y1 = [int(v * 2048) for v in HAND_UV]
    a = arr(toimg(full[y0:y1, x0:x1]).resize(size, Image.LANCZOS)); w, h = size
    nail = np.asarray(img('/home/user/makehumancommunity/mpfb2/src/mpfb/data/textures/mpfb_fingernails.jpg').convert('L').resize((2048, 2048), Image.LANCZOS))[y0:y1, x0:x1]
    nail = np.asarray(Image.fromarray(nail).resize(size, Image.LANCZOS), np.float32) / 255
    r = np.random.default_rng(9); lum = a.mean(-1)
    crease = lum - blur(lum, 2.5); mid = lum - blur(lum, 12)
    n0 = r.random((h, w), np.float32); c = blur(n0, .7); c = (c - c.mean()) / c.std(); wr = gaussian_filter(n0, (3.0, .6)); wr = (wr - wr.mean()) / wr.std()
    a = a + crease[..., None] * .55 + mid[..., None] * .25 - (np.clip(-c - .8, 0, 2) * .012 * (1 - nail))[..., None]
    a = a * (1 - nail[..., None] * .5) + (a * np.array([1.04, .95, .93], np.float32) + .05) * nail[..., None] * .5
    H = crease * 2.4 + mid * 1.4 + (c * .010 + wr * .010) * (1 - nail) + blur(nail, 1.2) * .22
    n = height_to_normal(H, 2.0); rough = np.clip(.52 - mid * .8 - nail * .27, .2, .9)
    return toimg(a), toimg(np.dstack([n[..., 0], n[..., 1], rough]))


def recolor(a, mask, col, keep=1.0):
    lum = a.mean(-1, keepdims=True); lum = lum / max(float(lum[mask > .5].mean()) if (mask > .5).any() else 1, 1e-3)
    t = np.clip(np.array(col, np.float32) * (lum ** keep), 0, 1)
    m = mask[..., None]
    return a * (1 - m) + t * m


# which part of a clothing texture is top (r) / trousers (g); used for tinting
ZONES = {
    'male_casualsuit01': lambda x, y: (((x < .34) & (y > .31)) | ((x > .70) & (y > .20)), (x > .34) & (x < .72)),
    'male_casualsuit02': lambda x, y: ((y < .415) | (x > .775), y >= .415),
    'male_casualsuit04': lambda x, y: ((y < .415) | (x > .775), y >= .415),
    'male_casualsuit06': lambda x, y: (y < .42, y >= .42),
    'male_casualsuit03': lambda x, y: (np.zeros_like(x, bool), (y < .59) & (((x > .05) & (x < .445)) | ((x > .45) & (x < .83))) & ~((x < .13) & (y > .22))),
    'male_worksuit01': lambda x, y: ((y > .22) & ~((x > .3) & (x < .7) & (y < .34)) & ~((x > .38) & (x < .56) & (y > .78)), (x > .3) & (x < .7) & (y < .34)),
    'male_elegantsuit01': lambda x, y: (~((x > .305) & (x < .385) & (y < .47)) & ~((x > .34) & (x < .492) & (y < .19)) & ~((x > .86) & (y > .2) & (y < .47)), np.zeros_like(x, bool)),
    'female_casualsuit01': lambda x, y: ((y < .43) | ((x > .72) & (y > .55)), y >= .43),
    'female_casualsuit02': lambda x, y: ((y < .43) & ~((x > .74) & (y > .39)) | ((x > .72) & (y > .55)), y >= .43),
    'female_sportsuit01': lambda x, y: ((y < .43) | ((x > .72) & (y > .55)), y >= .43),
    'female_elegantsuit01': lambda x, y: (np.zeros_like(x, bool), (y < .56) & (x < .785)),
}
def whole(base, f, N=1024):
    """The zones above are drawn by hand; here every sewn piece takes the zone most of it lies in, so no colour ends in the middle of a sleeve."""
    M = []
    def g(x, y):
        if not M:
            yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N; top, leg = f(xx, yy); leg = leg & ~top; z = np.load(f'{mh.MD}clothes/{base}/{base}.npz', allow_pickle=True); T, F = z['texco'], z['fuvs'].astype(int); p = np.arange(len(T))
            def root(i):
                while p[i] != i: p[i] = p[p[i]]; i = p[i]
                return i
            for q in F:
                for k in q[1:]: p[root(k)] = root(q[0])
            r = np.array([root(i) for i in F[:, 0]]); im = Image.new('I', (N, N), 0); d = ImageDraw.Draw(im); ids = np.unique(r)
            for n, i in enumerate(ids):
                for u in T[F[r == i]]: d.polygon([(a * N, (1 - b) * N) for a, b in u], fill=n + 1)
            L = np.asarray(im).copy()
            for _ in range(4):                                                                # a margin for the filtered edge
                for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)): m = np.roll(L, s, ax); L = np.where((L == 0) & (m > 0), m, L)
            top, leg = top.copy(), leg.copy()
            for n in range(1, len(ids) + 1): m = L == n; top[m] = top[m].mean() > .5 if m.any() else False; leg[m] = (leg[m].mean() > .5 if m.any() else False) & ~top[m]
            M.extend([top, leg])
        i, j = np.clip((y * N).astype(int), 0, N - 1), np.clip((x * N).astype(int), 0, N - 1); return M[0][i, j], M[1][i, j]
    return g


ZONES = {k: whole(k, f) for k, f in ZONES.items()}
LOGOS = {'male_casualsuit02': [(.559, .167, .068, .068)], 'male_casualsuit04': [(.557, .167, .068, .068)], 'male_casualsuit06': [(.245, .14, .055, .03), (.533, .163, .095, .045), (.742, .165, .012, .02)],
         'female_casualsuit01': [(.79, .233, .085, .085)], 'female_casualsuit02': [(.79, .233, .085, .085)]}


def posmap(q, n):
    """Object-space position of every texel of a mesh part: lets us print on cloth by 3D position."""
    P = np.full((n, n, 3), np.nan, np.float32); uv = q['uv'] * n - .5; pos = q['pos']
    for t in q['tri']:
        a, b, c = uv[t]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1; x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, n), min(y1, n)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if x1 <= x0 or y1 <= y0 or abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        m = (v > -.02) & (w > -.02) & (v + w < 1.02)
        P[Y[m], X[m]] = (pos[t[0]] + v[m][:, None] * (pos[t[1]] - pos[t[0]]) + w[m][:, None] * (pos[t[2]] - pos[t[0]]))
    return P


def decal(a, P, m, cx, cy, width, col, back=False, op=1.):
    """Print mask image `m` onto the cloth, `width` metres wide, centred at body position (cx, cy)."""
    mk = np.asarray(m, np.float32) / 255; h, w = mk.shape; s = w / width
    x = P[..., 0] * (-1 if back else 1); u = (x - cx) * s + w / 2; v = (cy - P[..., 1]) * s + h / 2
    ok = np.isfinite(u) & (u >= 0) & (u < w - 1) & (v >= 0) & (v < h - 1) & ((P[..., 2] < -.01) if back else (P[..., 2] > .02)) & (np.abs(P[..., 0]) < .19)
    k = np.zeros(a.shape[:2], np.float32); iu, iv = u[ok].astype(int), v[ok].astype(int); fu, fv = u[ok] - iu, v[ok] - iv
    k[ok] = (mk[iv, iu] * (1 - fu) + mk[iv, iu + 1] * fu) * (1 - fv) + (mk[iv + 1, iu] * (1 - fu) + mk[iv + 1, iu + 1] * fu) * fv
    k = k[..., None] * op; l = a.mean(-1, keepdims=True); l = l / max(float(l[ok].mean()) if ok.any() else 1, .02)
    return a * (1 - k) + np.array(col, np.float32) * np.clip(.6 + .4 * l, 0, 1.3) * k


def emblem(kind, n=512):
    """Own shirt prints: palm in front of a sun, a wave, a skull-free biker wing."""
    im = Image.new('L', (n, n), 0); d = ImageDraw.Draw(im); c = n / 2
    if kind == 'palm':
        d.ellipse((n * .1, n * .1, n * .9, n * .9), fill=255)
        for i in range(5): y = n * (.60 + i * .062); d.rectangle((0, y, n, y + n * (.008 + i * .006)), fill=0)
        pts = [(c + np.sin(t * 1.3) * n * .10 - n * .04, n * (.93 - t * .60)) for t in np.linspace(0, 1, 24)]; d.line(pts, fill=0, width=int(n * .035), joint='curve'); tx, ty = pts[-1]
        for g in np.radians([-160, -125, -95, -60, -25, 10, 190]):
            q = [(tx + np.cos(g) * r * n * .30, ty + np.sin(g) * r * n * .30 + r * r * n * .16) for r in np.linspace(0, 1, 12)]
            for i in range(11): d.line((q[i], q[i + 1]), fill=0, width=int(n * .05 * (1 - i / 12) + 3))
    elif kind == 'wave':
        d.ellipse((n * .08, n * .08, n * .92, n * .92), outline=255, width=int(n * .035))
        for i in range(4):
            q = [(x, n * (.40 + i * .11) + np.sin(x / n * 14 + i * 1.7) * n * .035) for x in np.linspace(n * .16, n * .84, 60)]; d.line(q, fill=255, width=int(n * .035))
    elif kind == 'shield':
        d.polygon([(c, n * .04), (n * .88, n * .16), (n * .82, n * .62), (c, n * .97), (n * .18, n * .62), (n * .12, n * .16)], fill=255); d.ellipse((n * .3, n * .26, n * .7, n * .66), fill=90)
    return im


def cloth_maps(folder, s, name, part=None):
    base = os.path.basename(folder); d = mh.MD + folder + '/'
    a = arr(img(f'{d}{base}_diffuse.png')); n = f'{d}{base}_normal.png'; ao = f'{d}{base}_ao.png'; H, W = a.shape[:2]
    nn = arr(img(n).convert("RGB").resize((W, H), Image.LANCZOS)) if os.path.exists(n) else None
    for cx, cy, rx, ry in LOGOS.get(base, []):          # stock emblem -> plain fabric taken from right next to it
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); m = np.clip((1 - np.hypot((xx / W - cx) / rx, (yy / H - cy) / ry)) / .15, 0, 1)[..., None]
        off = (0, int(ry * 2.05 * H)) if 'female' not in base else (int(-rx * 2.1 * W), 0); a = a * (1 - m) + np.roll(a, (-off[1], -off[0]), (0, 1)) * m
        if nn is not None: nn = nn * (1 - m) + np.roll(nn, (-off[1], -off[0]), (0, 1)) * m
    if os.path.exists(ao): a = a * (.35 + .65 * arr(img(ao).resize((W, H)))[..., :1])
    if nn is None: l = a.mean(-1); nn = height_to_normal((l - blur(l, 5)) * 1.5, 1.6)
    if base in ZONES and s.get('neutral', not s.get('hero')) or name == 'zoe' and base in ZONES:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); top, leg = ZONES[base](xx / W, yy / H); leg = leg & ~top; l = a.mean(-1)
        z = top & (l > .012)
        if name == 'zoe': a[z] = np.clip(l[z] / l[z].mean(), .3, 2)[:, None] * np.array([.075, .078, .088], np.float32) + (a[z] - l[z][:, None]).clip(0, 1) * .35
        elif z.any(): a[z] = np.clip(l[z] / np.median(l[z]) * .62, 0, 1)[:, None]
        if base in ('female_sportsuit01', 'male_worksuit01', 'female_elegantsuit01') and leg.any(): z = leg & (l > .012); a[z] = np.clip(l[z] / np.median(l[z]) * .62, 0, 1)[:, None]
    if part is not None and name in PRINTS:
        P = posmap(part, 1024); P[..., 1] -= part['neck']
        for f in PRINTS[name]: a1 = f(arr(toimg(a).resize((1024, 1024), Image.LANCZOS)) if a.shape[0] != 1024 else a, P); a = a1
    return a, nn


def text_mask(txt, size, font=None, bold=True):
    from PIL import ImageFont
    f = ImageFont.truetype(font or '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', size)
    b = f.getbbox(txt); im = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8), 0)
    ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), txt, 255, font=f)
    return im


def paste_mask(a, m, cx, cy, rot, col, op=1.):
    """alpha-paint a mask image centred at uv (cx,cy), rotated by deg"""
    H, W = a.shape[:2]
    m = m.rotate(rot, expand=True, resample=Image.BICUBIC)
    k = np.asarray(m, np.float32) / 255 * op
    x0 = int(cx * W - m.width / 2); y0 = int(cy * H - m.height / 2)
    sub = a[y0:y0 + m.height, x0:x0 + m.width]
    k = k[:sub.shape[0], :sub.shape[1], None]
    shade = sub.mean(-1, keepdims=True); shade = shade / max(shade.mean(), 1e-3)
    a[y0:y0 + m.height, x0:x0 + m.width] = sub * (1 - k) + np.array(col, np.float32) * np.clip(.7 + .3 * shade, 0, 1.4) * k


T_ = lambda txt, sz=120: text_mask(txt, sz)
PRINTS = {   # printed by body position (metres)
    'zoe': [lambda a, P: decal(a, P, emblem('palm'), 0, -.185, .17, (.86, .42, .30))],
    'm1': [lambda a, P: decal(a, P, T_('VENTO'), 0, -.19, .20, (.12, .14, .2)), lambda a, P: decal(a, P, emblem('wave'), 0, -.20, .24, (.10, .35, .5), True)],
    'm2': [lambda a, P: decal(a, P, emblem('palm'), 0, -.19, .24, (.95, .75, .35))],
    'f1': [lambda a, P: decal(a, P, emblem('wave'), 0, -.20, .16, (.95, .95, .9))],
    'f2': [lambda a, P: decal(a, P, T_('38'), 0, -.20, .15, (.95, .95, .95)), lambda a, P: decal(a, P, T_('38'), 0, -.17, .19, (.95, .95, .95), True)],
    'f4': [lambda a, P: decal(a, P, T_('CORVO'), 0, -.19, .19, (.95, .85, .4))],
    'cop': [lambda a, P: decal(a, P, T_('POLICE'), 0, -.16, .30, (.93, .93, .9), True), lambda a, P: decal(a, P, T_('SCPD', 90), -.085, -.175, .075, (.9, .9, .85)), lambda a, P: decal(a, P, emblem('shield'), .09, -.175, .062, (.95, .78, .30))],
}


def hairline(H, D, ear, ang):
    """Turns the front of the hair about the ear axis towards the brows: 0 at the crown, `ang` at the hairline. Distance to the skin stays."""
    from scipy.spatial import cKDTree
    P, N = D['pos'], D['nrm']; T = cKDTree(P); p = H['pos'].copy(); q0 = T.query(p)[1]; d0 = ((p - P[q0]) * N[q0]).sum(1)
    y, z = p[:, 1] - ear[1], p[:, 2] - ear[2]; f = np.arctan2(z, y); k = np.clip(f / .95, 0, 1); k = k * k * (3 - 2 * k) * ang * np.clip((y + .01) / .05, 0, 1); c, s = np.cos(k), np.sin(k)
    p[:, 1] = ear[1] + y * c - z * s; p[:, 2] = ear[2] + z * c + y * s
    m = k > 1e-4
    for _ in range(3):
        dd, ii = T.query(p[m], k=4); w = 1 / (dd + 1e-4); w /= w.sum(1, keepdims=True); n = (N[ii] * w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True); e = (((p[m][:, None] - P[ii]) * N[ii]).sum(2) * w).sum(1); p[m] += n * (np.minimum(d0[m], .03) - e)[:, None] * .8
    print('hairline moved %d points, up to %.1f mm' % (m.sum(), np.linalg.norm(p - H['pos'], axis=1).max() * 1000)); H['pos'] = p


def iris(im, s):
    """MakeHuman's brown eye is brick red: a warm brown with some gold suits better."""
    if s['eye'] != 'brown': return im
    a = np.asarray(im, np.float32) / 255; r, g, b = a[..., 0], a[..., 1], a[..., 2]; red = np.clip((r - b - .10) / .12, 0, 1) * np.clip((.75 - g) / .2, 0, 1); L = r * .62 + g * .5; c = np.dstack([L * 1.02, L * .66, L * .38]); return Image.fromarray(np.uint8(np.clip(a * (1 - red[..., None]) + c * red[..., None], 0, 1) * 255 + .5))


def hair_map(s):
    d = mh.MD + 'hair/' + s['hair'] + '/'
    f = f"{d}{s['hair']}_diffuse.png"
    if not os.path.exists(f): f = next(d + x for x in sorted(os.listdir(d)) if x.endswith('.png') and 'normal' not in x and 'spec' not in x and 'bump' not in x)
    im = img(f).convert('RGBA')
    a = np.asarray(im, np.float32) / 255
    rgb, al = a[..., :3], a[..., 3]
    if s.get('hairgray'): rgb = np.repeat(rgb.mean(-1, keepdims=True), 3, -1)
    rgb = np.clip(rgb * np.array(s.get('haircol', (1, 1, 1)), np.float32), 0, 1)
    # bleed colour under transparent texels so mip levels do not fringe
    k = al[..., None]
    p, q = rgb * k, k.copy()
    for r in (2, 6, 20, 60):
        bp, bq = blur(p, r), blur(q[..., 0], r)[..., None]
        fill = bp / np.maximum(bq, 1e-3); e = (q < .05)
        rgb = np.where(e & (bq > 1e-3), fill, rgb)
    return Image.fromarray(np.uint8(np.dstack([np.clip(rgb, 0, 1), al]) * 255 + .5), 'RGBA')


# ---------------------------------------------------------------- geometry
def prim(P, N, T, src, uvsrc, tri, W, deltas=None, flags=None):
    pos = P[src] * DM; nrm = N[src]; uv = T[uvsrc].copy(); uv[:, 1] = 1 - uv[:, 1]
    j, w = mh.top4(W[src])
    r = dict(pos=pos, nrm=nrm, uv=uv, j=j, w=w, tri=tri, src=src)
    if deltas: r['morph'] = {k: (d[0][src] * DM, d[1][src]) for k, d in deltas.items()}
    return r


def thickness(V, N, F):
    """0..255, high where the body is thin (ears, nostrils, fingers): light shines through there."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    used = np.unique(F); o = np.zeros(len(V))
    t = BVHTree.FromPolygons([tuple(v) for v in V], [tuple(int(i) for i in (f if f[3] != f[0] else f[:3])) for f in F])
    for i in used:
        n = Vector(-N[i]); h = t.ray_cast(Vector(V[i]) + n * .004, n, .5)
        d = h[3] if h[0] is not None else .5
        o[i] = np.clip(1 - (d - .03) / .22, 0, 1)
    # one smoothing pass over the faces
    s = np.zeros(len(V)); c = np.zeros(len(V))
    fv = o[F].mean(1)
    for k in range(4): np.add.at(s, F[:, k], fv); np.add.at(c, F[:, k], 1)
    return np.uint8(np.where(c > 0, s / np.maximum(c, 1), 0) * 255)


def build(name):
    s = CAST[name]; B = Base.get()
    V = mh.shape(s)
    r = max(s['race'], key=s['race'].get); exp = E.format(r=r)
    proxies = [Proxy(c) for c in s['wear']]
    hair = Proxy('hair/' + s['hair']); eyes = Proxy('eyes/high-poly'); brow = Proxy('eyebrows/' + s['brow']); lash = Proxy('eyelashes/' + s['lash'])
    teeth = Proxy('teeth/' + s['teeth']); tongue = Proxy('tongue/tongue01')
    # morphs on the base mesh
    MV = {}
    for m, lst in MORPHS.items():
        Vm = V.copy()
        for t, w in lst: mh.add_target(Vm, exp + t, w)
        MV[m] = Vm
    hide = np.zeros(len(V), bool)
    for p in proxies: hide[p.delete] = True
    body = B.G == 'body'
    N = mh.vertex_normals(V, B.F[body])
    F, FT = B.F[body], B.FT[body]
    vis = ~hide[F].all(1)
    F, FT = F[vis], FT[vis]
    c = B.T[FT].mean(1); cx, cy = c[:, 0], 1 - c[:, 1]
    x0, y0, x1, y1 = HEAD_UV
    ishead = (cx > x0) & (cy > y0) & (cy < y1)
    # inner mouth, nostrils and eye sockets belong to the head as well
    zc = V[F].mean(1); headbox = V[F][:, :, 1].min(1) > V[B.joints['neck02____head']].mean(0)[1]
    ishead |= headbox
    thin = thickness(V, N, B.F[body])
    parts = {}
    dl = lambda Vm, Fa: (Vm - V, mh.vertex_normals(Vm, Fa) - N)
    MD_ = {m: dl(MV[m], B.F[body]) for m in MORPH_NAMES}
    for key, sel in (('head', ishead), ('skin', ~ishead)):
        if not sel.any(): continue
        src, us, tri = mh.unweld(F[sel], FT[sel])
        parts[key] = prim(V, N, B.T, src, us, tri, B.W, MD_ if key == 'head' else None)
        parts[key]['thin'] = thin[src]

    def add(key, p, morph=False, facesel=None):
        P = p.fit(V); Fp, Tp = p.F, p.FT
        Np = mh.vertex_normals(P, Fp)
        d = None
        if morph:
            d = {}
            for m in MORPH_NAMES:
                Q = p.fit(MV[m]); d[m] = (Q - P, mh.vertex_normals(Q, Fp) - Np)
        if facesel is not None: Fp, Tp = Fp[facesel], Tp[facesel]
        src, us, tri = mh.unweld(Fp, Tp)
        parts[key] = prim(P, Np, p.T, src, us, tri, p.weights(B.W), d)

    et = eyes.T[eyes.FT].mean(1); corn = (et[:, 0] > .85) & (et[:, 1] < .15)
    add('eye', eyes, facesel=~corn); add('cornea', eyes, facesel=corn)
    # eyeballs follow their own bone completely
    for k in ('eye', 'cornea'):
        q = parts[k]; left = q['pos'][:, 0] > 0
        q['j'][:] = 0; q['w'][:] = 0; q['w'][:, 0] = 255
        q['j'][:, 0] = np.where(left, RIG_INDEX['eyeL'], RIG_INDEX['eyeR'])
    add('brow', brow, True); add('lash', lash, True); add('teeth', teeth, True); add('tongue', tongue, True); add('hair', hair)
    for i, p in enumerate(proxies): add(f'wear{i}', p)
    J = {b[0]: V[B.joints[b[2]]].mean(0) * DM for b in RIG}
    T = {b[0]: V[B.joints[b[3]]].mean(0) * DM for b in RIG}
    ground = min(q['pos'][:, 1].min() for q in parts.values())
    for q in parts.values(): q['pos'][:, 1] -= ground
    for d in (J, T):
        for k in d: d[k] = d[k] - np.array([0, ground, 0])
    z = TALL[name] / parts['head']['pos'][:, 1].max()                       # exact body height
    for q in parts.values():
        q['pos'] = q['pos'] * z
        if 'morph' in q: q['morph'] = {m: (a * z, b) for m, (a, b) in q['morph'].items()}
    for d in (J, T):
        for k in d: d[k] = d[k] * z
    parts['wear0']['neck'] = J['neck1'][1]
    if s.get('line'): hairline(parts['hair'], parts['head'], J['head'] + np.array([0, .045, .005]), s['line'])
    return s, parts, J, T


def write(name, parts, J, T, uvfix, extra=None):
    pk = mh.Pack()
    pk.h['bones'] = [dict(n=b[0], p=-1 if b[1] is None else RIG_INDEX[b[1]], h=[round(float(x), 5) for x in J[b[0]]], t=[round(float(x), 5) for x in T[b[0]]]) for b in RIG]
    pk.h['morphs'] = MORPH_NAMES; pk.h['prims'] = {}
    tot = 0
    for k, q in parts.items():
        uv = uvfix(k, q['uv']) if uvfix else q['uv']
        P, lo, sc = mh.quant_pos(q['pos'])
        e = dict(pos=pk.arr(P), lo=lo, sc=sc, nrm=pk.arr(mh.quant_nrm(q['nrm'])), uv=pk.arr(uv.astype(np.float32)),
                 j=pk.arr(q['j']), w=pk.arr(q['w']), idx=pk.arr(q['tri'].astype(np.uint16 if len(P) < 65536 else np.uint32)), n=len(P))
        if 'morph' in q:
            dp = np.stack([q['morph'][m][0] for m in MORPH_NAMES]); dn = np.stack([q['morph'][m][1] for m in MORPH_NAMES])
            ms = max(float(np.abs(dp).max()) / 32767, 1e-9)
            e['mp'] = pk.arr(np.round(dp / ms).astype(np.int16)); e['ms'] = ms; e['mn'] = pk.arr(np.clip(np.round(dn * 63), -127, 127).astype(np.int8))
        for a in ('col', 'thin'):
            if a in q: e[a] = pk.arr(q[a])
        pk.h['prims'][k] = e; tot += len(q['tri'])
    if extra: pk.h.update(extra)
    n = pk.write(OUT + name + '.bin')
    print(f'{name}: {tot} tris, {n/1024:.0f} KB', {k: len(q["tri"]) for k, q in parts.items()})


def hero(name):
    s, parts, J, T = build(name)
    full = skin_texture(s)
    col, nr = head_maps(full, s)
    col.save(OUT + name + '_head.webp', quality=88, method=6); nr.save(OUT + name + '_headn.webp', quality=86, method=6)
    col, nr = hand_maps(full)
    col.save(OUT + name + '_hand.webp', quality=88, method=6); nr.save(OUT + name + '_handn.webp', quality=86, method=6)
    toimg(full).resize((1024, 1024), Image.LANCZOS).save(OUT + name + '_skin.webp', quality=86, method=6)
    for i, c in enumerate(s['wear']):
        a, n = cloth_maps(c, s, name, parts[f'wear{i}'] if i == 0 else None); size = 2048 if i == 0 else 512
        toimg(a).resize((size, size), Image.LANCZOS).save(OUT + f'{name}_wear{i}.webp', quality=84, method=6)
        toimg(n).resize((size // 2, size // 2), Image.LANCZOS).save(OUT + f'{name}_wear{i}n.webp', quality=84, method=6)
    hair_map(s).resize((1024, 1024), Image.LANCZOS).save(OUT + name + '_hair.webp', quality=86, method=6, exact=True)
    iris(img(mh.MD + f"eyes/materials/{s['eye']}_eye.png").convert('RGB').resize((512, 512), Image.LANCZOS), s).point(lambda v, g=s.get('eyegain', 1): int(v * (g + (1 - g) * v / 255))).save(OUT + name + '_eye.webp', quality=90, method=6)
    bd = np.asarray(img(mh.MD + f"eyebrows/{s['brow']}/{s['brow']}.png").convert('RGBA').resize((256, 256), Image.LANCZOS), np.float32) / 255
    bd = bd.copy(); bd[..., :3] = np.clip(bd[..., :3] * np.array(s.get('browcol', (1, 1, 1)), np.float32), 0, 1)
    Image.fromarray(np.uint8(bd * 255), 'RGBA').save(OUT + name + '_brow.webp', quality=88, exact=True)
    img(mh.MD + f"eyelashes/{s['lash']}/{s['lash']}.png").convert('RGBA').resize((256, 256), Image.LANCZOS).save(OUT + name + '_lash.webp', quality=88, exact=True)
    x0, y0, x1, y1 = HEAD_UV

    def fix(k, uv):
        if k not in ('head', 'hand'): return uv
        a0, b0, a1, b1 = HEAD_UV if k == 'head' else HAND_UV
        uv = uv.copy()
        uv[:, 0] = (uv[:, 0] - a0) / (a1 - a0); uv[:, 1] = (uv[:, 1] - b0) / (b1 - b0)
        return uv
    # triangles of the head that live outside the main island (mouth lining, sockets) go to the skin map
    q = parts['head']; uv = q['uv']; t = q['tri']
    c = uv[t].mean(1); out = (c[:, 0] < x0) | (c[:, 1] < y0) | (c[:, 1] > y1)
    if out.any():
        for key, sel in (('mouth', out), ('head', ~out)):
            u, inv = np.unique(t[sel], return_inverse=True)
            p = {k: (v[u] if k != 'morph' else None) for k, v in q.items() if k not in ('tri', 'morph')}
            p['morph'] = {m: (a[u], b[u]) for m, (a, b) in q['morph'].items()}; p['tri'] = inv.reshape(-1, 3)
            parts[key] = p
    q = parts['skin']; t = q['tri']; hnd = inside(q['uv'], t, HAND_UV)
    for key, sel in (('hand', hnd), ('skin', ~hnd)):
        u, inv = np.unique(t[sel], return_inverse=True)
        parts[key] = {k: v[u] for k, v in q.items() if k not in ('tri', 'neck')}; parts[key]['tri'] = inv.reshape(-1, 3)
    if not len(parts['skin']['tri']): del parts['skin']
    write(name, parts, J, T, fix, dict(hero=True, lash=.45 if s['gender'] > .5 else .9, hairLen=s.get('hairlen', .013)))


# ---------------------------------------------------------------- crowd: one mesh, one atlas, three LODs
AT = 1024
CELL = dict(wear0=(0, 0, 704, 704), head=(704, 0, 320, 640), hair=(704, 640, 320, 320), wear1=(0, 704, 320, 320), hand=(320, 704, 384, 192), skin=(320, 896, 384, 128), eye=(704, 960, 64, 64), brow=(768, 960, 64, 64))
PAL = {'mouth': (.22, .05, .05), 'navy': (.055, .07, .13), 'black': (.03, .03, .035), 'gold': (.85, .65, .22), 'leather': (.05, .042, .04), 'steel': (.35, .36, .38), 'lens': (.012, .012, .016), 'white': (.9, .9, .9)}


def pal_uv(k): i = list(PAL).index(k); return (832 + 24 * i + 12) / AT, 992 / AT


def solid(verts, tris, color, bone, smooth=True):
    """Extra rigid geometry (cap, glasses, belt) attached to one bone."""
    V = np.array(verts, float); F = np.array(tris, int); N = np.zeros_like(V); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if not smooth: V = V[F].reshape(-1, 3); F = np.arange(len(V)).reshape(-1, 3); N = np.repeat(n, 3, 0)
    else:
        for k in range(3): np.add.at(N, F[:, k], n)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); m = len(V); j = np.zeros((m, 4), np.uint8); w = np.zeros((m, 4), np.uint8); j[:, 0] = RIG_INDEX[bone]; w[:, 0] = 255
    return dict(pos=V, nrm=N, uv=np.tile(pal_uv(color), (m, 1)), j=j, w=w, tri=F, abs=True)


def rings(R, n=28, closed=True):
    """Skin elliptical rings (cx,cy,cz,rx,rz[,tilt]) into a tube."""
    V, F = [], []
    for cx, cy, cz, rx, rz in R:
        for i in range(n): g = 2 * np.pi * i / n; V.append((cx + np.sin(g) * rx, cy, cz + np.cos(g) * rz))
    for r in range(len(R) - 1):
        for i in range(n): a, b, c, d = r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i; F += [(a, b, c), (a, c, d)]
    if closed: V.append(R[-1][:3]); k = len(V) - 1; q = (len(R) - 1) * n; F += [(q + i, q + (i + 1) % n, k) for i in range(n)]
    return V, F


def extras(name, s, parts, J):
    hd = J['head']; out = []; H = np.concatenate([parts['head']['pos'], parts['hair']['pos']]); top = H[:, 1].max(); e = (J['eyeL'] + J['eyeR']) / 2
    if s.get('uniform'):
        band = H[(H[:, 1] > e[1] + .055) & (H[:, 1] < e[1] + .085)]; cx, cz = 0, (band[:, 2].min() + band[:, 2].max()) / 2; rx = band[:, 0].max() + .006; rz = (band[:, 2].max() - band[:, 2].min()) / 2 + .007; y = e[1] + .052
        R = [(cx, y, cz, rx, rz), (cx, y + .035, cz, rx + .002, rz + .002)]; out.append(solid(*rings(R, 32, False), 'black', 'head'))
        R = [(cx, y + .034, cz, rx + .003, rz + .003), (cx, y + .055, cz + .004, rx + .026, rz + .026), (cx, y + .070, cz + .006, rx + .034, rz + .034), (cx, y + .080, cz + .006, rx + .024, rz + .024), (cx, y + .086, cz + .004, rx * .55, rz * .55)]
        out.append(solid(*rings(R, 32), 'navy', 'head'))
        V, F = [], []                                                                     # visor
        for i in range(13):
            g = np.radians(-62 + i * 124 / 12); a = np.array([np.sin(g) * (rx + .001), y + .006, cz + np.cos(g) * (rz + .001)]); k = .058 * np.cos(np.radians(-80 + i * 160 / 12)) ** .6; b = a + np.array([np.sin(g) * k * .5, -.026 * k / .058, np.cos(g) * k]); V += [a, b, a + [0, -.004, 0], b + [0, -.004, 0]]
        for i in range(12): a = i * 4; F += [(a, a + 1, a + 5), (a, a + 5, a + 4), (a + 2, a + 6, a + 7), (a + 2, a + 7, a + 3), (a + 1, a + 3, a + 7), (a + 1, a + 7, a + 5)]
        out.append(solid(V, F, 'black', 'head')); bz = cz + rz + .028; V, F = [], []
        for i in range(10): g = 2 * np.pi * i / 10; r = .017 if i % 2 == 0 else .010; V.append((np.sin(g) * r, y + .057 + np.cos(g) * r, bz + .002))
        V.append((0, y + .057, bz + .007)); F = [(i, 10, (i + 1) % 10) for i in range(10)]; F = [(a, c, b) for a, b, c in F]; out.append(solid(V, F, 'gold', 'head'))
        w = parts['wear0']['pos']; hy = J['hips'][1] + .035; sl = w[np.abs(w[:, 1] - hy) < .03]; sl = sl[np.abs(sl[:, 0]) < .25]; cz = (sl[:, 2].min() + sl[:, 2].max()) / 2; rx, rz = sl[:, 0].max() + .009, (sl[:, 2].max() - sl[:, 2].min()) / 2 + .009   # belt
        R = [(0, hy - .024, cz, rx - .004, rz - .004), (0, hy - .022, cz, rx + .004, rz + .004), (0, hy + .022, cz, rx + .004, rz + .004), (0, hy + .024, cz, rx - .004, rz - .004)]; out.append(solid(*rings(R, 32, False), 'leather', 'hips'))
        def bx(c, h): c, h = np.array(c), np.array(h); V = [c + h * [a, b, d] for a in (-1, 1) for b in (-1, 1) for d in (-1, 1)]; F = [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)]; return V, F
        out.append(solid(*bx((-rx - .016, hy - .045, cz), (.016, .065, .030)), 'leather', 'hips', False)); out.append(solid(*bx((-rx - .017, hy + .030, cz - .012), (.012, .030, .020)), 'black', 'hips', False))
        out.append(solid(*bx((0, hy, cz + rz + .006), (.022, .018, .004)), 'steel', 'hips', False))
        for g in (.75, -.65, 2.4): out.append(solid(*bx((np.sin(g) * (rx + .012), hy - .004, cz + np.cos(g) * (rz + .012)), (.021, .030, .014)), 'leather', 'hips', False))
    if s.get('shades'):
        for sx in (1, -1):
            V, F = [], []; ex = J['eyeL'][0] * sx
            for i in range(7):
                for k in range(5): x = (i / 6 - .5) * .056; yv = (k / 4 - .5) * .040 * (1 - .25 * abs(i / 6 - .5)); V.append((ex + x, e[1] + .002 + yv, e[2] + .034 - ((ex + x) * 5.5) ** 2 * .12 - abs(yv) * .08))
            for i in range(6):
                for k in range(4): a = i * 5 + k; F += [(a, a + 5, a + 6), (a, a + 6, a + 1)]
            out.append(solid(V, F, 'lens', 'head'))
            a = np.array([ex + sx * .028, e[1] + .010, e[2] + .012]); b = np.array([sx * (np.abs(parts['head']['pos'][np.abs(parts['head']['pos'][:, 1] - e[1]) < .01][:, 0]).max() + .002), e[1] + .006, e[2] - .085]); u = np.array([0, .003, 0]); o = np.array([sx * .002, 0, 0])
            V = [a - u - o, a + u - o, b - u - o, b + u - o, a - u + o, a + u + o, b - u + o, b + u + o]; out.append(solid(V, [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (1, 5, 7), (1, 7, 3), (0, 2, 6), (0, 6, 4)], 'black', 'head', False))
        c = np.array([0, e[1] + .010, e[2] + .034]); V = [c + [a, b, d] for a in (-.007, .007) for b in (-.003, .003) for d in (-.002, .002)]; out.append(solid(V, [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (1, 5, 7), (1, 7, 3)], 'black', 'head', False))
    return out


def outside(pos, tri, kind):
    """The head part also holds strips of outer skin at the neck. Only the largest closed piece is really the inside of the mouth, the rest is skin like the body."""
    m = np.where(kind == 'mouth')[0]
    if not len(m): return kind
    _, at = np.unique(np.round(pos * 5000).astype(int), axis=0, return_inverse=True); at = at.ravel(); up = np.arange(at.max() + 1)
    def root(i):
        while up[i] != i: up[i] = up[up[i]]; i = up[i]
        return i
    T = at[tri[m]]
    for a, b, c in T: r = root(a); up[root(b)] = r; up[root(c)] = r
    r = np.array([root(a) for a in T[:, 0]]); u, n = np.unique(r, return_counts=True); kind = kind.copy(); kind[m[r != u[n.argmax()]]] = 'skin'; print('  mouth', n.max(), 'of', len(m), 'triangles'); return kind


def crowd(name):
    s, parts, J, T = build(name); full = skin_texture(s)
    A = np.zeros((AT, AT, 4), np.float32); A[..., 3] = 1; N = np.zeros((AT, AT, 3), np.float32); N[..., :2] = .5; N[..., 2] = 1
    def put(k, c, n=None):
        x, y, w, h = CELL[k]; c = c.resize((w, h), Image.LANCZOS); q = np.asarray(c.convert('RGBA'), np.float32) / 255; A[y:y + h, x:x + w] = q
        if n is not None: N[y:y + h, x:x + w] = arr(n.convert('RGB').resize((w, h), Image.LANCZOS))
    hc, hn = head_maps(full, s, (512, 1024)); hn = np.asarray(hn, np.float32) / 255; hn = np.dstack([hn[..., :2], np.ones(hn.shape[:2], np.float32)]); put('head', hc, toimg(hn))
    c, n = hand_maps(full, (768, 384)); put('hand', c); put('skin', toimg(full))
    zone = {}
    for i, c in enumerate(s['wear']):
        a, n = cloth_maps(c, s, name, parts['wear0'] if i == 0 else None); base = os.path.basename(c)
        if s.get('uniform') and i == 0:
            yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]].astype(np.float32); top, leg = ZONES[base](xx / a.shape[1], yy / a.shape[0]); l = a.mean(-1, keepdims=True); hot = (a.max(-1) > .75)[..., None]
            col = np.where(top[..., None], np.array([.10, .125, .21]), np.array([.05, .06, .095])); m = np.clip(l / np.median(l[top]), .25, 1.7) if top.any() else 1
            m = np.where(top[..., None], m, np.clip(l / np.median(l[leg]), .3, 1.7)); a = np.where((top | leg)[..., None] & ~hot, col * m, a).astype(np.float32); 
        put(f'wear{i}', toimg(a), toimg(n)); zone[f'wear{i}'] = ZONES.get(base)
    put('hair', hair_map(s)); put('eye', iris(img(mh.MD + f"eyes/materials/{s['eye']}_eye.png").convert('RGB'), s))
    bd = np.asarray(img(mh.MD + f"eyebrows/{s['brow']}/{s['brow']}.png").convert('RGBA'), np.float32) / 255; bd = bd.copy(); bd[..., :3] = np.clip(bd[..., :3] * np.array(s.get('browcol', (1, 1, 1)), np.float32) * .8, 0, 1); bd[..., 3] = np.clip(bd[..., 3] * 1.6, 0, 1); put('brow', Image.fromarray(np.uint8(bd * 255), 'RGBA'))
    for i, k in enumerate(PAL): A[960:1024, 832 + 24 * i:856 + 24 * i, :3] = PAL[k]
    A[704:960, 320:704, 3] = 1
    M = dict(pos=[], nrm=[], uv=[], j=[], w=[], region=[], tri=[]); o = 0
    use = [k for k in ('head', 'skin', 'eye', 'brow', 'hair', 'wear0', 'wear1') if k in parts]; items = [(k, parts[k]) for k in use] + [('x', q) for q in extras(name, s, parts, J)]
    for k, q in items:
        uv = q['uv'].copy(); tri = q['tri']; reg = np.zeros((len(uv), 4), np.uint8)
        if k == 'x': pass
        else:
            cell = np.array([k] * len(uv), object)
            if k in ('head', 'skin'):
                ih = inside(uv, tri, HEAD_UV); ha = inside(uv, tri, HAND_UV)
                kind = np.where(ih, 'head', np.where(ha, 'hand', 'skin' if k == 'skin' else 'mouth'))
                if k == 'head': kind = outside(q['pos'], tri, kind)
                nt, src, tag = [], [], []                                                     # split at island borders
                for kk in np.unique(kind): u, inv = np.unique(tri[kind == kk], return_inverse=True); nt.append(inv.reshape(-1, 3) + len(src)); src += list(u); tag += [kk] * len(u)
                src = np.array(src); q = {a: b[src] for a, b in q.items() if a in ('pos', 'nrm', 'j', 'w')}; uv = uv[src]; tri = np.concatenate(nt); cell = np.array(tag, object); reg = np.zeros((len(uv), 4), np.uint8); reg[:, 3] = 255
            z = zone.get(k)
            if z is not None: a, b = z(uv[:, 0].astype(np.float32), uv[:, 1].astype(np.float32)); reg[:, 0] = a * 255; reg[:, 1] = (b & ~a) * 255
            if k == 'hair': reg[:, 2] = 255
            for kk in np.unique(cell):
                m = cell == kk
                if kk == 'mouth': uv[m] = pal_uv('mouth'); continue
                if kk in ('head', 'hand'): a0, b0, a1, b1 = HEAD_UV if kk == 'head' else HAND_UV; uv[m] = (uv[m] - [a0, b0]) / [a1 - a0, b1 - b0]
                x, y, w, h = CELL[kk]; uv[m] = (np.array([x, y]) + np.clip(uv[m], .004, .996) * [w, h]) / AT
        for a in ('pos', 'nrm', 'j', 'w'): M[a].append(q[a])
        M['uv'].append(uv); M['region'].append(reg); M['tri'].append(tri + o); o += len(uv)
    M = {k: np.concatenate(v) for k, v in M.items()}; pk = mh.Pack()
    pk.h['bones'] = [dict(n=b[0], p=-1 if b[1] is None else RIG_INDEX[b[1]], h=[round(float(x), 5) for x in J[b[0]]], t=[round(float(x), 5) for x in T[b[0]]]) for b in RIG]; pk.h['morphs'] = []
    pk.h['raw'] = dict(pos=pk.arr(M['pos'].astype(np.float32)), nrm=pk.arr(M['nrm'].astype(np.float32)), uv=pk.arr(M['uv'].astype(np.float32)), j=pk.arr(M['j']), w=pk.arr(M['w']), region=pk.arr(M['region']), idx=pk.arr(M['tri'].astype(np.uint32)))
    pk.write(OUT + name + '.raw'); im = Image.fromarray(np.uint8(np.clip(A, 0, 1) * 255 + .5), 'RGBA'); im.save(OUT + name + '_atlas.webp', quality=84, method=6, exact=True, alpha_quality=90)
    toimg(N).resize((512, 512), Image.LANCZOS).save(OUT + name + '_atlasn.webp', quality=82, method=6); print(name, len(M['tri']), 'tris raw')


if __name__ == '__main__':
    names = sys.argv[1:] or list(CAST)
    for n in names:
        if CAST[n].get('hero'): hero(n)
        else: crowd(n)
