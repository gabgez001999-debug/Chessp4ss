"""Procedural cars: python build_cars.py [name ...]   (+z = forward, +x = left, metres)

A body is one smooth ring (side walls and bumpers) closed by a deck (bonnet, boot) and a second ring (glasshouse) closed by the roof.
Scalar fields then cut it into sheet-metal panels with real gaps, windows, lamps and wheel arches.
"""
import sys, os
import bpy
import numpy as np
from scipy.ndimage import gaussian_filter1d
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshkit import *
from meshkit import _nrm
import mhlib as mh

OUT = os.path.dirname(os.path.abspath(__file__)) + '/../assets/car/'; os.makedirs(OUT, exist_ok=True)
PAINT, PAINT2, TRIM, CHROME, RUBBER, CABIN, SEAT, HEAD, TAIL, TURN, REV, PRED, PBLUE, PLATE, UNDER, GRILLE, SCREEN, RIM, DISC, SIGN, DECAL, REFL, STEEL, LINER = range(24)
GLASS, LENS = 100, 101
BODY, DFL, DFR, DRL, DRR, HOOD, TRUNK, WHEEL = range(8)

SEDAN = dict(L=4.80, W=1.86, H=1.45, fa=1.50, ra=-1.34, r=.335, tw=.225, nf=5.2, nr=5.6,
    shoulder=[(-2.4, .945), (-1.9, .955), (-1.3, .945), (-.3, .905), (.6, .87), (1.2, .83), (1.7, .775), (2.1, .715), (2.4, .665)],
    deck=[(-2.4, .985), (-2.2, 1.025), (-1.8, 1.045), (-1.2, 1.04), (0, 1.0), (.95, .985), (1.3, .945), (1.8, .875), (2.15, .795), (2.4, .70)],
    bottom=[(-2.4, .30), (-2.0, .235), (-1.0, .19), (1.0, .19), (1.95, .20), (2.4, .235)], width=[(-2.4, .955), (-1.5, 1), (-.4, .985), (.7, .982), (1.5, .995), (2.4, .94)],
    side=[(0, .885), (.06, .935), (.16, .962), (.30, .970), (.50, .985), (.66, 1.0), (.735, 1.0), (.775, .982), (.9, .968), (1, .935)],
    nose=[(0, -.10), (.08, -.045), (.2, -.01), (.38, .0), (.52, -.012), (.66, -.03), (.82, -.06), (1, -.13)], tail=[(0, -.09), (.12, -.03), (.32, 0), (.5, -.005), (.62, -.03), (.8, -.045), (.93, -.02), (1, -.03)],
    gh=dict(zf0=1.03, zr0=-1.88, zf1=.26, zr1=-1.02, wb=.795, wt=.565, n=5.5, yt=1.392, crown=.055, bulge=.022),
    win=[[(.70, .945), (.10, 1.338), (-.185, 1.352), (-.185, .945)], [(-.265, .945), (-.265, 1.352), (-.72, 1.343), (-1.10, 1.225), (-1.42, 1.02), (-1.36, .962), (-1.0, .952)]],
    ws=[(-.71, .99), (-.505, 1.352), (.505, 1.352), (.71, .99)], rw=[(-.66, 1.075), (-.50, 1.335), (.50, 1.335), (.66, 1.075)],
    doors=[[(.96, .285), (.985, .60), (.965, .86), (.80, .955), (.17, 1.372), (-.225, 1.385), (-.225, .275), (.90, .275)], [(-.225, .275), (-.225, 1.385), (-.75, 1.374), (-1.17, 1.25), (-1.46, 1.045), (-1.40, .955), (-1.16, .87), (-.965, .66), (-.905, .42), (-.905, .275)]],
    hood=[(-.70, 2.17), (-.755, 1.65), (-.765, 1.02), (-.55, 1.085), (0, 1.11), (.55, 1.085), (.765, 1.02), (.755, 1.65), (.70, 2.17), (.35, 2.265), (0, 2.285), (-.35, 2.265)],
    trunk=[(-.66, -1.86), (-.70, -2.24), (-.68, -2.6), (.68, -2.6), (.70, -2.24), (.66, -1.86), (0, -1.92)], trunk_y=.70,
    head=[[(.44, .615), (.47, .695), (.70, .735), (.93, .735), (.93, .665), (.76, .625), (.60, .595)]], tail_l=[[(.30, .80), (.30, .905), (.62, .925), (.93, .925), (.93, .835), (.74, .775), (.52, .765)]],
    grille=[[(-.355, .54), (-.40, .655), (-.34, .70), (.34, .70), (.40, .655), (.355, .54)]], intake=[[(-.72, .30), (-.66, .40), (-.40, .425), (.40, .425), (.66, .40), (.72, .30), (.40, .275), (-.40, .275)]],
    diff=[(-.55, .30), (-.50, .40), (.50, .40), (.55, .30), (.30, .285), (-.30, .285)], seats=(.06, -.76), hp=.105, dash=.72, spokes=10, rim=.76)

GT = dict(L=4.52, W=1.95, H=1.255, fa=1.36, ra=-1.30, r=.345, tw=.275, nf=4.2, nr=4.6,
    shoulder=[(-2.26, .885), (-1.9, .915), (-1.3, .905), (-.6, .850), (.2, .812), (.8, .800), (1.36, .785), (1.8, .705), (2.26, .575)],
    deck=[(-2.26, .945), (-2.12, .955), (-1.95, .935), (-1.2, .93), (0, .90), (.72, .892), (1.1, .855), (1.6, .765), (2.0, .665), (2.26, .585)],
    bottom=[(-2.26, .30), (-1.9, .205), (-.9, .145), (.9, .145), (1.85, .15), (2.26, .165)], width=[(-2.26, .95), (-1.35, 1.0), (-.35, .945), (.45, .94), (1.35, .985), (2.26, .93)],
    side=[(0, .86), (.05, .925), (.13, .955), (.28, .948), (.48, .968), (.66, 1.0), (.75, 1.0), (.82, .982), (.92, .958), (1, .915)],
    nose=[(0, -.06), (.05, .0), (.14, .02), (.3, .0), (.5, -.02), (.7, -.045), (.86, -.085), (1, -.16)], tail=[(0, -.16), (.15, -.07), (.33, -.02), (.5, -.03), (.68, -.07), (.82, -.045), (.93, .01), (1, .0)],
    gh=dict(zf0=.80, zr0=-2.02, zf1=-.06, zr1=-.74, wb=.785, wt=.515, n=4.6, yt=1.203, crown=.052, bulge=.026),
    win=[[(.43, .872), (-.17, 1.150), (-.62, 1.150), (-1.02, 1.03), (-1.30, .925), (-1.10, .888), (-.4, .868)]],
    ws=[(-.70, .905), (-.455, 1.168), (.455, 1.168), (.70, .905)], rw=[(-.52, .985), (-.42, 1.155), (.42, 1.155), (.52, .985)],
    doors=[[(.72, .235), (.76, .50), (.70, .80), (.53, .875), (-.11, 1.186), (-.55, 1.190), (-.60, 1.0), (-.66, .84), (-.70, .60), (-.60, .235)]],
    hood=[(-.60, 2.02), (-.70, 1.6), (-.735, 1.0), (-.70, .82), (-.50, .885), (0, .905), (.50, .885), (.70, .82), (.735, 1.0), (.70, 1.6), (.60, 2.02), (.3, 2.10), (0, 2.12), (-.3, 2.10)],
    trunk=None,
    head=[[(.50, .535), (.535, .585), (.72, .655), (.90, .700), (.95, .690), (.92, .635), (.78, .565), (.64, .53)]], tail_l=[[(.06, .775), (.06, .800), (.60, .812), (.96, .838), (.96, .775), (.80, .752), (.45, .765)]],
    grille=[[(-.50, .30), (-.585, .42), (-.40, .475), (.40, .475), (.585, .42), (.50, .30), (.30, .265), (-.30, .265)]], intake=[[(.66, .235), (.62, .37), (.72, .44), (.86, .43), (.86, .26)], [(-.66, .235), (-.86, .26), (-.86, .43), (-.72, .44), (-.62, .37)]],
    diff=[(-.70, .30), (-.62, .46), (.62, .46), (.70, .30), (.35, .27), (-.35, .27)], seats=(-.225,), hp=.015, dash=.42, spokes=5, rim=.80, spoiler=True, sport=True, side_vent=True)

SUV = dict(SEDAN, L=4.78, W=1.96, H=1.78, fa=1.46, ra=-1.38, r=.385, tw=.255, nf=6., nr=6.4,
    shoulder=[(-2.39, 1.12), (-1.9, 1.13), (-1.2, 1.115), (-.3, 1.085), (.6, 1.06), (1.2, 1.03), (1.7, .985), (2.1, .93), (2.39, .86)],
    deck=[(-2.39, 1.14), (-2.1, 1.15), (-1.2, 1.15), (0, 1.14), (.98, 1.145), (1.4, 1.12), (1.9, 1.06), (2.2, .985), (2.39, .89)],
    bottom=[(-2.39, .36), (-1.9, .29), (-1, .26), (1, .26), (1.9, .27), (2.39, .32)], width=[(-2.39, .96), (-1.4, 1), (-.3, .985), (.7, .985), (1.5, 1), (2.39, .95)],
    nose=[(0, -.16), (.08, -.07), (.2, -.015), (.4, .0), (.62, -.005), (.8, -.03), (.92, -.06), (1, -.12)], tail=[(0, -.12), (.12, -.03), (.3, .0), (.5, -.01), (.62, -.035), (.85, -.05), (1, -.06)],
    gh=dict(zf0=1.08, zr0=-2.33, zf1=.36, zr1=-2.02, wb=.845, wt=.655, n=7., yt=1.715, crown=.05, bulge=.02),
    win=[[(.80, 1.155), (.26, 1.645), (-.19, 1.662), (-.19, 1.135)], [(-.27, 1.135), (-.27, 1.662), (-1.10, 1.650), (-1.10, 1.150)], [(-1.19, 1.150), (-1.19, 1.648), (-1.86, 1.61), (-2.0, 1.32), (-1.95, 1.17)]],
    ws=[(-.76, 1.165), (-.585, 1.665), (.585, 1.665), (.76, 1.165)], rw=[(-.68, 1.21), (-.57, 1.62), (.57, 1.62), (.68, 1.21)],
    doors=[[(.98, .36), (1.0, .80), (.98, 1.06), (.87, 1.15), (.31, 1.685), (-.23, 1.70), (-.23, .35), (.92, .35)], [(-.23, .35), (-.23, 1.70), (-1.15, 1.69), (-1.17, 1.13), (-1.12, .98), (-.97, .80), (-.915, .55), (-.915, .35)]],
    hood=[(-.76, 2.12), (-.80, 1.65), (-.80, 1.06), (-.55, 1.125), (0, 1.15), (.55, 1.125), (.80, 1.06), (.80, 1.65), (.76, 2.12), (.35, 2.21), (0, 2.225), (-.35, 2.21)],
    trunk=[(-.80, -2.12), (-.82, -2.3), (-.80, -2.7), (.80, -2.7), (.82, -2.3), (.80, -2.12)], trunk_y=.58, hatch=True,
    head=[[(.52, .80), (.52, .895), (.78, .93), (.97, .93), (.97, .84), (.80, .80)]], tail_l=[[(.60, .92), (.60, 1.06), (.80, 1.085), (.99, 1.085), (.99, .93), (.82, .90)]],
    grille=[[(-.44, .64), (-.47, .88), (-.40, .92), (.40, .92), (.47, .88), (.44, .64), (.36, .60), (-.36, .60)]], intake=[[(-.74, .40), (-.70, .50), (-.40, .535), (.40, .535), (.70, .50), (.74, .40), (.40, .365), (-.40, .365)]],
    diff=[(-.60, .37), (-.55, .49), (.55, .49), (.60, .37), (.3, .35), (-.3, .35)], seats=(.15, -.80), hp=.20, dash=.74, spokes=6, rim=.72, clad=True)

VAN = dict(SUV, L=5.45, W=2.02, H=2.30, fa=1.86, ra=-1.62, r=.355, tw=.225, nf=6., nr=9.,
    shoulder=[(-2.72, 1.22), (-1, 1.21), (.6, 1.19), (1.4, 1.14), (2.0, 1.06), (2.45, .98), (2.72, .88)], deck=[(-2.72, 1.24), (0, 1.24), (1.62, 1.22), (2.0, 1.16), (2.4, 1.05), (2.72, .92)],
    bottom=[(-2.72, .36), (-2.2, .29), (0, .27), (1.4, .27), (2.3, .27), (2.72, .32)], width=[(-2.72, .985), (0, 1), (1.6, 1), (2.72, .95)],
    gh=dict(zf0=1.86, zr0=-2.70, zf1=1.02, zr1=-2.66, wb=.875, wt=.79, n=7., yt=2.20, crown=.07, bulge=.02),
    win=[[(1.52, 1.29), (1.02, 1.88), (.42, 1.90), (.42, 1.25)]], ws=[(-.82, 1.27), (-.70, 2.02), (.70, 2.02), (.82, 1.27)], rw=[(-.60, 1.42), (-.58, 1.86), (-.07, 1.86), (-.07, 1.42)], rw2=True,
    doors=[[(1.42, .37), (1.46, .80), (1.52, 1.16), (1.60, 1.27), (1.08, 1.96), (.36, 1.98), (.36, .37)], [(.30, .37), (.30, 1.98), (-1.02, 1.98), (-1.02, .37)]],
    hood=[(-.76, 2.45), (-.82, 2.1), (-.82, 1.80), (-.5, 1.90), (0, 1.93), (.5, 1.90), (.82, 1.80), (.82, 2.1), (.76, 2.45), (.35, 2.53), (0, 2.55), (-.35, 2.53)], trunk=None, hatch=False,
    head=[[(.55, .78), (.55, .93), (.80, 1.0), (.99, 1.0), (.99, .82), (.82, .78)]], tail_l=[[(.88, .86), (.88, 1.30), (1.02, 1.30), (1.02, .86)]],
    grille=[[(-.50, .72), (-.48, .88), (.48, .88), (.50, .72)]], intake=[[(-.72, .42), (-.68, .56), (.68, .56), (.72, .42)]], diff=None, seats=(.72,), hp=.20, dash=1.32, spokes=8, rim=.66, clad=True)

PIKO = dict(SEDAN, L=3.86, W=1.72, H=1.49, fa=1.20, ra=-1.26, r=.305, tw=.195, nf=4.6, nr=5.2,
    shoulder=[(-1.93, .97), (-1.4, .965), (-.6, .935), (.3, .90), (.9, .855), (1.4, .78), (1.93, .66)], deck=[(-1.93, 1.0), (-1.4, 1.02), (0, 1.0), (.82, .985), (1.1, .935), (1.5, .845), (1.93, .70)],
    bottom=[(-1.93, .30), (-1.5, .23), (0, .19), (1.45, .20), (1.93, .24)], width=[(-1.93, .95), (-1.2, 1), (0, .985), (1.2, .995), (1.93, .92)],
    gh=dict(zf0=.95, zr0=-1.88, zf1=.22, zr1=-1.52, wb=.735, wt=.545, n=5.5, yt=1.435, crown=.05, bulge=.022),
    win=[[(.62, .985), (.12, 1.375), (-.20, 1.390), (-.20, .97)], [(-.28, .97), (-.28, 1.390), (-1.02, 1.365), (-1.36, 1.17), (-1.38, 1.03), (-1.1, .985)]],
    ws=[(-.66, 1.0), (-.48, 1.392), (.48, 1.392), (.66, 1.0)], rw=[(-.58, 1.06), (-.49, 1.355), (.49, 1.355), (.58, 1.06)],
    doors=[[(.80, .285), (.82, .60), (.80, .88), (.70, .98), (.18, 1.412), (-.24, 1.424), (-.24, .275), (.75, .275)], [(-.24, .275), (-.24, 1.424), (-1.05, 1.405), (-1.12, 1.05), (-1.06, .86), (-.90, .66), (-.84, .42), (-.84, .275)]],
    hood=[(-.60, 1.70), (-.67, 1.3), (-.69, .92), (-.5, .985), (0, 1.0), (.5, .985), (.69, .92), (.67, 1.3), (.60, 1.70), (.3, 1.78), (0, 1.80), (-.3, 1.78)],
    trunk=[(-.62, -1.72), (-.66, -1.9), (-.64, -2.2), (.64, -2.2), (.66, -1.9), (.62, -1.72)], trunk_y=.58, hatch=True,
    head=[[(.44, .635), (.47, .74), (.66, .80), (.86, .80), (.86, .70), (.70, .64)]], tail_l=[[(.52, .82), (.54, .98), (.70, 1.0), (.86, 1.0), (.86, .84), (.70, .80)]],
    grille=[[(-.34, .56), (-.36, .62), (.36, .62), (.34, .56)]], intake=[[(-.60, .30), (-.54, .44), (.54, .44), (.60, .30), (.3, .27), (-.3, .27)]], diff=[(-.45, .30), (-.42, .38), (.42, .38), (.45, .30)], hp=.12, seats=(.04, -.68), dash=.64, spokes=7, rim=.72)
PICKUP = dict(SUV, L=5.40, W=1.99, H=1.84, fa=1.76, ra=-1.60, r=.39, tw=.265, nf=6., nr=9.,
    shoulder=[(-2.7, 1.17), (-1, 1.16), (.2, 1.13), (1.3, 1.09), (2.0, 1.03), (2.4, .96), (2.7, .88)], deck=[(-2.7, 1.17), (-1, 1.165), (.2, 1.16), (1.28, 1.18), (1.7, 1.15), (2.2, 1.07), (2.5, 1.0), (2.7, .91)],
    bottom=[(-2.7, .44), (-2.2, .36), (0, .33), (1.3, .33), (2.2, .32), (2.7, .36)], width=[(-2.7, .985), (0, .99), (1.7, 1), (2.7, .95)],
    gh=dict(zf0=1.36, zr0=-.72, zf1=.66, zr1=-.60, wb=.86, wt=.685, n=7.5, yt=1.79, crown=.045, bulge=.02),
    win=[[(1.08, 1.22), (.56, 1.715), (.24, 1.73), (.24, 1.205)], [(.16, 1.205), (.16, 1.73), (-.50, 1.72), (-.56, 1.205)]], ws=[(-.78, 1.215), (-.61, 1.735), (.61, 1.735), (.78, 1.215)], rw=[(-.64, 1.25), (-.57, 1.67), (.57, 1.67), (.64, 1.25)],
    doors=[[(1.24, .43), (1.26, .85), (1.24, 1.10), (1.14, 1.20), (.60, 1.755), (.20, 1.77), (.20, .42), (1.18, .42)], [(.20, .42), (.20, 1.77), (-.55, 1.76), (-.61, 1.17), (-.62, .42)]],
    hood=[(-.80, 2.42), (-.84, 1.95), (-.84, 1.34), (-.55, 1.40), (0, 1.425), (.55, 1.40), (.84, 1.34), (.84, 1.95), (.80, 2.42), (.35, 2.51), (0, 2.525), (-.35, 2.51)], trunk=None, hatch=False, bed=(-.78, -2.55, .82, .66),
    head=[[(.56, .82), (.56, .95), (.80, .98), (.98, .98), (.98, .86), (.80, .82)]], tail_l=[[(.84, .78), (.84, 1.13), (1.0, 1.13), (1.0, .78)]], grille=[[(-.52, .66), (-.54, .93), (.54, .93), (.52, .66)]], intake=[[(-.72, .44), (-.68, .55), (.68, .55), (.72, .44)]], diff=None, seats=(.42, -.38), hp=.20, dash=1.02, spokes=6, rim=.66, clad=True)

CARS = {'sedan': SEDAN, 'gt': GT, 'suv': SUV, 'van': VAN, 'piko': PIKO, 'pickup': PICKUP, 'police': dict(SEDAN, police=True), 'taxi': dict(SEDAN, taxi=True)}
GAP = .0042


def plan(nf, nr, a, b, n):
    """half superellipse (0,-b) -> (a,0) -> (0,b), evenly spaced: returns unit X, Z"""
    t = np.linspace(0, np.pi, 4001); k = np.where(t < np.pi / 2, nr, nf); X = np.abs(np.sin(t)) ** (2 / k); Z = -np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / k); s = np.r_[0, np.cumsum(np.hypot(np.diff(X * a), np.diff(Z * b)))]; u = np.linspace(0, s[-1], n)
    X, Z = np.interp(u, s, X), np.interp(u, s, Z); X[0] = X[-1] = 0; return X, Z


class Car:
    def __init__(self, name, s):
        self.name, self.s = name, s; self.parts = []; self.hinge = {}; W, L = s['W'] / 2, s['L'] / 2; self.sh, self.dk, self.bt, self.wd = [curve(s[k], .10) for k in ('shoulder', 'deck', 'bottom', 'width')]; self.shell()

    def add(self, m, mat=None, part=None):
        if m is None or not len(m.F): return
        m = m.copy(); m.mat = m.mat if mat is None else mat; m.part = m.part if part is None else part; self.parts.append(m)

    # ------------------------------------------------ surfaces
    def shell(self):
        s = self.s; W, L = s['W'] / 2, s['L'] / 2; nt, nh, nk = 126, 24, 13; X, Z = plan(s['nf'], s['nr'], W, L, nt); h = np.linspace(0, 1, nh) ** .92; pr = lambda k: curve(s[k], .012); side, nose, tail = pr('side')(h), pr('nose')(h), pr('tail')(h)
        z0 = Z * L; x = np.maximum(X, 0)[:, None] * W * self.wd(z0)[:, None] * side[None]; e = np.abs(Z)[:, None] ** 6; z = z0[:, None] + e * np.where(Z[:, None] > 0, nose[None], -tail[None]); yb, ys = self.bt(z0)[:, None], self.sh(z0)[:, None]; y = yb + (ys - yb) * h[None]
        for ax in (s['fa'], s['ra']): d = np.hypot(z - ax, y - s['r']); x += .020 * np.exp(-((d - s['r'] - .07) / .085) ** 2) * (X[:, None] > .9)          # wheel arch flare
        ring = np.stack([x, y, z], -1); xs, zs = ring[:, -1, 0], ring[:, -1, 2]; m = (np.arange(nt) > 6) & (np.arange(nt) < nt - 6); o = np.argsort(zs); self.xs = lambda q: np.interp(q, zs[o], xs[o]); self.top = lambda px, pz: self.sh(pz) + (self.dk(pz) - self.sh(pz)) * np.clip(self.xs(pz) / .55, 0, 1) ** 1.5 * (1 - np.clip(px / np.maximum(self.xs(pz), 1e-3), 0, 1) ** 2.6)
        u = 1 - (1 - np.linspace(0, 1, nk + 1)[1:]) ** 1.25; cx = xs[:, None] * (1 - u); cz = np.repeat(zs[:, None], nk, 1); cap = np.stack([cx, self.top(cx, cz), cz], -1); G = np.concatenate([ring, cap], 1); G2 = gaussian_filter1d(G, 1.15, axis=1, mode='nearest'); w = np.exp(-((np.arange(nh + nk) - nh + .5) / 2.6) ** 2)[None, :, None]; w[:, 0] = 0; G = G * (1 - w) + G2 * w; G[0, :, 0] = G[-1, :, 0] = 0; G[:, -1, 0] = 0
        self.body = grid(G, flip=True); self.ringG = ring; g = s['gh']; X, Z = plan(g['n'], g['n'], g['wb'], (g['zf0'] - g['zr0']) / 2, 118); nh2 = 15; h = np.linspace(-.06, 1, nh2)[None]; zb = (g['zf0'] + g['zr0']) / 2 + Z * (g['zf0'] - g['zr0']) / 2; zt = (g['zf1'] + g['zr1']) / 2 + Z * (g['zf1'] - g['zr1']) / 2; xb, xt = X * np.minimum(g['wb'], self.xs(zb) - .035), X * g['wt']; yb = self.top(xb, zb); yt = self.roof(xt, zt)
        lx, ly, lz = [a[:, None] + (b - a)[:, None] * h for a, b in ((xb, xt), (yb, yt), (zb, zt))]; bl = g['bulge'] * 4 * h * (1 - h); lx = lx + bl * X[:, None] ** 3; lz = lz + bl * 1.2 * np.sign(Z)[:, None] * np.abs(Z)[:, None] ** 3; ring2 = np.stack([lx, ly, lz], -1); nk = 11; u = 1 - (1 - np.linspace(0, 1, nk + 1)[1:]) ** 1.2; cx = xt[:, None] * (1 - u); cz = np.repeat(zt[:, None], nk, 1)
        cy = self.roof(cx, cz); cap = np.stack([cx, cy, cz], -1); G = np.concatenate([ring2, cap], 1); G2 = gaussian_filter1d(G, 1.2, axis=1, mode='nearest'); w = np.exp(-((np.arange(nh2 + nk) - nh2 + .5) / 2.4) ** 2)[None, :, None]; w[:, 0] = 0; G = G * (1 - w) + G2 * w; G[0, :, 0] = G[-1, :, 0] = 0; G[:, -1, 0] = 0; self.house = grid(G, flip=True); self.base = np.stack([xb, zb], 1)

    def roof(self, x, z): g = self.s['gh']; m = (g['zf1'] + g['zr1']) / 2; h = (g['zf1'] - g['zr1']) / 2; return g['yt'] + g['crown'] * (1 - (x / g['wt']) ** 2) - g.get('droop', .034) * np.abs((z - m) / h) ** 2.5

    # ------------------------------------------------ cutting
    def panel(self, src, f, part, mat=PAINT, depth=.016, seam=True):
        """take the region f<0 out of src as its own sheet with a gap around it"""
        a, _ = split(src, lambda P: f(P) + GAP / 2); _, b = split(src, lambda P: f(P) - GAP / 2); mid = lambda P: P[:, 0] < 1e-4
        self.add(a, mat, part); self.add(skirt(a, depth, mid, mat), part=part); self.add(skirt(b, depth, lambda P: mid(P) | (np.abs(f(P)) > GAP), mat), part=b.part)
        if seam: t, _ = split(src, lambda P: f(P) - .016); _, t = split(t, lambda P: f(P) + .016); self.add(offset(t, -.0155), LINER, BODY)
        return b

    def build(self):
        s, B, H = self.s, self.body, self.house; W = s['W'] / 2; mid = lambda P: P[:, 0] < 1e-4; front, rear = lambda P: .55 * s['L'] / 2 - P[:, 2], lambda P: P[:, 2] + .55 * s['L'] / 2; self.liner = []
        # wheel arches
        for ax in (s['fa'], s['ra']):
            R = s['r'] + .052; f = lambda P: np.maximum(np.hypot(P[:, 2] - ax, P[:, 1] - s['r'] - .012) - R, .3 - P[:, 0]); _, B = split(B, f, .014); e = lambda P: np.abs(f(P)) > .002
            self.add(skirt(B, .030, e, TRIM if s.get('clad') else PAINT, dir=(-1, 0, 0)))
            if s.get('clad'): t, _ = split(B, lambda P: f(P) - .055); self.add(offset(t, .006), TRIM); self.add(skirt(offset(t, .006), .010, lambda P: mid(P)), TRIM)
            g = np.linspace(-.42, np.pi + .42, 26); xo = np.array([min(self.side_x(ax + c * R, max(.30, s['r'] + v * R)), W) - .03 for c, v in zip(np.cos(g), np.sin(g))]); xi = [np.full(26, W * .50), xo]; Q = np.stack([np.stack([x, s['r'] + .012 + np.sin(g) * (R + .012), ax + np.cos(g) * (R + .012)], -1) for x in xi], 1); self.add(grid(Q), LINER); c = np.array([W * .50, s['r'], ax]); fan = np.stack([np.repeat(c[None], 26, 0), Q[:, 0]], 1); self.add(grid(fan), LINER)
        # opening under the glasshouse
        zb = self.base; o = np.argsort(zb[:, 1]); xh = lambda z: np.interp(z, zb[o, 1], zb[o, 0], left=0, right=0); hole = lambda P: np.where((P[:, 2] < s['gh']['zf0']) & (P[:, 2] > s['gh']['zr0']), P[:, 0] - xh(P[:, 2]) + .018, .3) + np.where(P[:, 1] < self.top(P[:, 0], P[:, 2]) - .06, 1, 0); _, B = split(B, hole, .03)
        if s.get('bed'): self.bed(s['bed']); bz1, bz0, bx, by = s['bed']; bZ, bX = self.bedline(s['bed']); f = lambda P: np.maximum.reduce([P[:, 0] - np.interp(-P[:, 2], -bZ, bX), P[:, 2] - bz1, bz0 - P[:, 2], 1.0 - P[:, 1]]); _, B = split(B, f, .02); self.add(skirt(B, .045, lambda P: np.abs(f(P)) > .002, PAINT, dir=(0, -1, 0)))
        # lamps, grille, intakes
        for q in s['head']: B = self.lamp(B, lambda P, p=poly(q, (0, 1), .012): np.maximum(np.maximum(p(P), front(P)), (s['L'] / 2 - s.get('hz', .50) - P[:, 2]) + (P[:, 1] - q[0][1]) * -1.2), True, q)
        for q in s['tail_l']: B = self.lamp(B, lambda P, p=poly(q, (0, 1), .010): np.maximum(np.maximum(p(P), rear(P)), P[:, 2] + s['L'] / 2 - s.get('tz', .34) - (P[:, 1] - q[0][1]) * .5), False, q)
        for q in s['grille'] + s['intake'] + ([s['diff']] if s.get('diff') else []):
            back = q is s.get('diff'); f = lambda P, p=poly(q, (0, 1), .018): np.maximum(p(P), rear(P) if back else front(P)); a, B = split(B, f, .012)
            if not len(a.F): continue
            self.add(offset(a, -.045), UNDER if back else GRILLE); self.add(skirt(B, .046, lambda P: np.abs(f(P)) > .002, TRIM))
            if not back and q in s['grille']: r, _ = split(B, lambda P: f(P) - .011, .008); self.add(offset(r, .003), CHROME if not s.get('sport') else TRIM); self.add(skirt(offset(r, .003), .006, mid), CHROME if not s.get('sport') else TRIM)
        # bonnet and boot lid
        f = lambda P, p=poly(s['hood'], (0, 2), .02): np.maximum(p(P), self.top(P[:, 0], P[:, 2]) - .055 - P[:, 1]); B = self.panel(B, f, HOOD); self.hinge[HOOD] = (0, float(self.dk(s['gh']['zf0'] + .02)) - .02, s['gh']['zf0'] + .06, 'x', -1)
        if s.get('trunk'):
            f = lambda P, p=poly(s['trunk'], (0, 2), .02): np.maximum(p(P), s['trunk_y'] - P[:, 1]); src = B
            if s.get('hatch'): H = self.panel(H, lambda P: np.maximum(np.maximum(P[:, 0] - np.interp(P[:, 1], [.9, s['gh']['yt'] + .03], [abs(s['trunk'][0][0]) + .005, s['gh']['wt'] - .035]), P[:, 2] - s['gh']['zr1'] + .12 * 0 - .02), P[:, 1] - 9), TRUNK) if False else H
            B = self.panel(B, f, TRUNK); z = max(p[1] for p in s['trunk']); self.hinge[TRUNK] = (0, float(self.dk(z)) - .01, z, 'x', 1)
        # doors (lower panel + window frame), then the glass
        for i, d in enumerate(s['doors']):
            f = lambda P, p=poly(d, (2, 1), .035): np.maximum(p(P), .42 - P[:, 0]); part = DFL if i == 0 else DRL; B = self.panel(B, f, part); keep = []; H = self.panel(H, f, part); up = self.parts.pop(-3) if False else None
            z = max(p[0] for p in d); self.hinge[part] = (self.side_x(z, .6) - .03, 0, z - .015, 'y', -1); self.hinge[part + 1] = (-self.hinge[part][0], 0, z - .015, 'y', 1)
        wins = [poly(w, (2, 1), .022) for w in s['win']]; new = []; gl = []
        def cut(m):
            for w in wins:
                f = lambda P: np.maximum(w(P), .30 - P[:, 0]); a, m2 = split(m, f, .014)
                if len(a.F): gl.append(offset(a, -.007, mat=GLASS)); r, _ = split(m2, lambda P: f(P) - .013, .008); new.append(offset(r, .0025, mat=TRIM if not s.get('chrome') else CHROME)); new.append(skirt(m2, .022, lambda P: np.abs(f(P)) > .002, LINER)); m = m2
            return m
        self.parts = [cut(m) if m.mat == PAINT and m.P[:, 1].max() > min(p[1] for w in s['win'] for p in w) and m.part in (BODY, DFL, DRL) and len(m.F) > 300 else m for m in self.parts]; H = cut(H)
        zc = (s['gh']['zf1'] + s['gh']['zr1']) / 2
        for w, sg in ((s['ws'], 1), (s['rw'], -1)):
            for q in [w]:
                f = lambda P, p=poly(q, (0, 1), .035): np.maximum(p(P), (zc - P[:, 2]) * sg) if not (s.get('rw2') and sg < 0) else np.maximum(poly([(abs(a), b) for a, b in w], (0, 1), .035)(P), P[:, 2] - zc); a, H2 = split(H, f, .02)
                if len(a.F): gl.append(offset(a, -.006, mat=GLASS)); r, _ = split(H2, lambda P: f(P) - .020, .012); new.append(offset(r, .0015, mat=TRIM)); new.append(skirt(H2, .022, lambda P: np.abs(f(P)) > .002, LINER)); H = H2
        for m in new + gl: self.add(m)
        self.add(B); self.add(H); self.Bf, self.Hf = B, H; self.add(self.inner(H)); self.under(); self.details(); self.interior()
        for m in list(self.parts):          # the other half
            p = m.part; self.parts.append(mirror(m, {DFL: DFR, DRL: DRR}.get(p, p)))
        self.single(); return self

    def side_x(self, z, y): G = self.ringG; i = np.argmin(np.abs(G[20:-20, 10, 2] - z)) + 20; return float(np.interp(y, G[i, :, 1], G[i, :, 0]))

    def inner(self, H): r = flip(offset(H, -.028)); r.mat = CABIN; return r

    def lamp(self, B, f, head, q):
        a, B = split(B, f, .010)
        if not len(a.F): return B
        d = .05 if head else .022; self.add(skirt(B, d + .006, lambda P: np.abs(f(P)) > .002, TRIM)); self.add(offset(a, -.0035), LENS); mid = lambda P: P[:, 0] < 1e-4
        if head:
            self.add(offset(a, -d), REFL); band, _ = split(a, lambda P: f(P) + .010, .006); _, band = split(band, lambda P: f(P) + .021, .006); top = np.interp; ys = np.array([p[1] for p in q]); up, _ = split(band, lambda P: P[:, 1] - (ys.min() + ys.max()) / 2 - (P[:, 0] - .7) * .22, .01); self.add(offset(up, -.014), HEAD); self.add(skirt(offset(up, -.014), .012, mid), REFL); xs = np.array([p[0] for p in q]); xc, yc = xs.mean(), ys.mean()
            for k in (-1, 1):
                cx, cy = xc + k * .068 - .02, yc + k * .012 + .004; c, _ = split(a, lambda P: np.hypot(P[:, 0] - cx, P[:, 1] - cy) - .031, .01)
                if len(c.F): z = float(c.P[:, 2].mean()) - .040; n = 20; self.add(lathe([(-.004, .001), (.004, .018), (.000, .0245), (.010, .027), (.012, .031), (-.01, .033)], n, 2, (cx, cy, z)), CHROME); self.add(lathe([(.012, .0005), (.010, .012), (.003, .0225)], n, 2, (cx, cy, z)), HEAD)
        else:
            self.add(offset(a, -d), REFL); lit, _ = split(a, lambda P: f(P) + .007, .006); self.add(offset(lit, -.010), TAIL); xs = [p[0] for p in q]
        return B

    def under(self):
        r = self.ringG[:, 0]; k = np.linspace(0, 1, 5)[None, :, None]; c = r * [0, 1, 1]; G = r[:, None] * (1 - k) + c[:, None] * k; G[..., 1] -= .012 * k[..., 0]; m = grid(G); self.add(flip(m) if m.N[:, 1].mean() > 0 else m, UNDER)

    def bed(self, b):
        z1, z0, bx, y = b; Z, X = self.bedline(b); top = lambda x, z: self.top(np.asarray(x), np.asarray(z)) - .012; O = np.ones(len(Z)); n = len(Z)
        flo = grid(np.stack([np.stack([X * k, O * y, Z], -1) for k in np.linspace(0, 1, 5)], 1)); side = grid(np.stack([np.stack([X + .004, y + (top(X, Z) - y) * k, Z], -1) for k in np.linspace(0, 1, 4)], 1)); xe = np.linspace(0, X[-1], 9); xf = np.linspace(0, X[0], 9)
        back = grid(np.stack([np.stack([xe, y + (top(xe, xe * 0 + z0) - y) * k, xe * 0 + z0 - .004], -1) for k in np.linspace(0, 1, 4)], 1)); head = grid(np.stack([np.stack([xf, xf * 0 + y + (1.14 - y) * k, xf * 0 + z1], -1) for k in (0, 1)], 1))
        for m, a, sg in ((flo, 1, 1), (side, 0, -1), (back, 2, 1), (head, 2, -1)): self.add(m if m.N[:, a].mean() * sg > 0 else flip(m), UNDER)
        for i in range(7): x = i * .115 + .06; zr = float(np.interp(-(x + .03), -X[::-1], Z[::-1])) if x + .03 > X[-1] else z0; self.add(box((x, y + .017, (zr + z1) / 2), (.022, .008, (z1 - zr) / 2 - .004)), UNDER)

    def bedline(self, b):
        """inner outline of the bed seen from above: stays a hand's width of steel inside the body everywhere"""
        z1, z0, bx, y = b; Z = np.linspace(z1, z0, 34); R = self.ringG
        def out(z):                                 # half width of the outer skin at z, the narrowest over all heights of the bed wall
            w = 9
            for j in range(R.shape[1]):
                a = R[:, j]; m = R.shape[0] // 2
                if not y - .08 < a[m, 1] < 1.2: continue
                q = a[:, 2] - z; i = np.nonzero(q[:-1] * q[1:] <= 0)[0]; w = min(w, max([a[k, 0] + (a[k + 1, 0] - a[k, 0]) * q[k] / (q[k] - q[k + 1] + 1e-9) for k in i], default=0))
            return w
        X = np.minimum(bx, np.array([min(out(z), out(z - .035)) for z in Z]) - .05); X = np.minimum.accumulate(X); print('bed', X.round(3)); return Z, np.maximum(X, .3)

    def details(self):
        s = self.s; z0 = s['doors'][0][3][0]; zm = min(s['win'][0][0][0] - .02, z0); ym = min(p[1] for p in s['win'][0]) + .02
        # mirror: housing, glass, arm
        x = self.side_x(zm, ym - .06) + .09; h = refine_uniform(box((0, 0, 0), (1, 1, 1)), 2); q = _nrm(h.P) * .45 + np.sign(h.P) * np.abs(h.P) ** 1.0 * .55; q = q * [.095, .062, .052]; q[:, 2] *= np.where(q[:, 2] > 0, 1.2, .75); q[:, 0] += .0; m = smooth_normals(Mesh(q + [x, ym + .055, zm - .015], h.F), 80); self.add(m, PAINT if not s.get('clad') else TRIM, DFL)
        self.add(box((x, ym + .055, zm - .0575), (.078, .046, .002)), CHROME, DFL); self.add(tube([(x - .13, ym - .02, zm + .01), (x - .09, ym + .005, zm + .01), (x - .03, ym + .03, zm + .005)], [.016, .014, .012], 8), TRIM, DFL)
        for i, d in enumerate(s['doors']):          # handles follow the door surface
            if s.get('hatch') is False and i == 1 and self.name == 'van': za = max(p[0] for p in d) - .18
            else: za = min(p[0] for p in d if p[1] < 1.0) + (.17 if i == 0 else .30)
            yh = float(self.sh(za)) - .115; p = [(self.side_x(za + k * .085, yh) + b, yh + k * .003, za + k * .085) for k, b in ((-1, -.006), (-.86, .018), (0, .026), (.86, .018), (1, -.006))]; t = tube(p, [.008, .011, .0115, .011, .008], 8); t.P[:, 1] = yh + (t.P[:, 1] - yh) * .95; self.add(t, PAINT if not s.get('clad') else TRIM, DFL if i == 0 else DRL)
        if self.name == 'van':                      # back doors: the split, and a latch panel across it
            T = np.concatenate([m.P[m.F] for m in (self.Bf, self.Hf)]); T = T[T[:, :, 2].min(1) < -2.3]; bc = np.array([(i / 9, j / 9, (9 - i - j) / 9) for i in range(10) for j in range(10 - i)]); A = np.einsum('qk,nkc->nqc', bc, T).reshape(-1, 3); zs = lambda y: float(np.interp(y, Yq, Zq)); Yq = np.linspace(.46, 2.06, 34); Zq = [A[(np.abs(A[:, 1] - y) < .07) & (A[:, 0] > .0) & (A[:, 0] < .40)][:, 2] for y in Yq]; ok = np.array([len(q) > 0 for q in Zq]); Zq = gaussian_filter1d(np.interp(Yq, Yq[ok], [q.min() for q in Zq if len(q)]), 1.0, mode='nearest'); print('rear', ok.astype(int), Zq.round(2))
            sheet = lambda x1, ya, yb, o, n=14: grid(np.stack([np.stack([np.full(n, x), np.linspace(ya, yb, n), [zs(y) - o * (1 - (x / x1) ** 8 * .8) for y in np.linspace(ya, yb, n)]], -1) for x in np.linspace(0, x1, 9)], 1)); put = lambda m, c: self.add(m if m.N[:, 2].mean() < 0 else flip(m), c)
            put(sheet(.150, .985, 1.375, .020), TRIM); [put(sheet(.0045, a, c, .004), LINER) for a, c in ((.50, .985), (1.375, 2.04))]; yh = 1.24; zh = zs(yh) - .022; self.add(tube([(.0, yh, zh - .030), (.075, yh, zh - .030), (.092, yh, zh - .012), (.094, yh, zh + .006)], [.011, .011, .010, .009], 8), CHROME)
        r = s['tw']; self.wheels(); ex = s['L'] / 2
        if s.get('diff'):
            for k in ((.38, .47) if s.get('sport') else (.44,)): y = .335 if s.get('sport') else .275; self.add(lathe([(.10, .030), (.0, .038), (-.005, .041), (-.008, .037), (.0, .033), (.12, .028)], 20, 2, (k, y, -ex + .055)), CHROME); self.add(lathe([(.05, .001), (.05, .033)], 16, 2, (k, y, -ex + .055)), LINER)
        if s.get('spoiler'):
            t = np.linspace(0, 1, 14); xx = t * .74; zz = -ex + .10 + (xx / .74) ** 3 * .10; prof = [(-.055, .004), (-.02, .040), (.03, .046), (.052, .030), (.035, .018), (.0, .012), (-.055, .004)]; G = np.array([[(x, float(self.top(x, z + dz)) + dy - .006 - .02 * (x / .74) ** 6, z - dz) for dz, dy in prof] for x, z in zip(xx, zz)]); m = smooth_normals(grid(G), 60); self.add(m if m.N[:, 1].mean() > -1 else m, PAINT)
        if s.get('side_vent'):
            for k in range(3): z = .905 - k * .038; self.add(box((self.side_x(z, .52) + .001, .52, z), (.004, .055 - k * .006, .012)), TRIM)
        if self.name == 'suv':
            z = np.linspace(.2, -1.85, 24); x = np.interp(z, [-1.9, .3], [.59, .60]); self.add(tube(np.stack([x, self.roof(x, z) + .030 - .035 * np.abs(np.linspace(-1, 1, 24)) ** 8, z], 1), .013, 8), CHROME)

    def wheels(self):
        s = self.s; R, w, rr = s['r'], s['tw'], s['r'] * s['rim']; hw = w / 2; self.wheel = []; A = lambda m, mat: self.wheel.append(m.set(mat=mat, part=WHEEL)); n = 56
        tyre = [(-hw * .86, rr - .006), (-hw * .98, rr + (R - rr) * .30), (-hw, rr + (R - rr) * .58), (-hw * .93, R - .018), (-hw * .80, R - .004), (-hw * .55, R), (-hw * .54, R - .008), (-hw * .50, R - .008), (-hw * .49, R), (-hw * .02, R + .001), (-hw * .015, R - .008), (hw * .015, R - .008), (hw * .02, R + .001), (hw * .49, R), (hw * .50, R - .008), (hw * .54, R - .008), (hw * .55, R), (hw * .80, R - .004), (hw * .93, R - .018), (hw, rr + (R - rr) * .58), (hw * .98, rr + (R - rr) * .30), (hw * .86, rr - .006)]
        t = lathe(tyre[::-1], n); t = smooth_normals(t, 40); A(t, RUBBER)
        A(smooth_normals(lathe([(-hw * .8, rr - .004), (-hw * .7, rr - .03), (hw * .45, rr - .034), (hw * .72, rr - .018), (hw * .86, rr - .012), (hw * .90, rr + .002), (hw * .84, rr + .003)], n), 40), RIM); A(lathe([(-.03, .001), (-.03, rr * .80), (-.005, rr * .80), (-.005, .05)][::-1], 32, 0, (.01, 0, 0)), DISC); A(box((.0, rr * .52, rr * .45), (.045, .075, .05), mat=TRIM), PRED if s.get('sport') else STEEL)
        k = s['spokes']; hub = hw * .60; sm = []
        for i in range(k):
            a0 = 2 * np.pi * i / k; pair = (-.085, .085) if k <= 7 else (0,)
            for da in pair:
                q = np.linspace(0, 1, 7); rad = .045 + q * (rr - .062); off = hub + .012 - .030 * (1 - q) ** 2 + .012 * q ** 3; wd = (.017 + .010 * (1 - q) + .006 * q ** 4) * (1.15 if k <= 7 else 1.0); th = .016; ang = a0 + da * (1 + q * (1.25 if k <= 7 else 0)); G = []
                for r_, o_, w_, g_ in zip(rad, off, wd, ang): e, t_ = np.array([0, np.cos(g_), np.sin(g_)]), np.array([0, -np.sin(g_), np.cos(g_)]); c = e * r_ + np.array([o_, 0, 0]); X = np.array([1., 0, 0]); G.append([c - t_ * w_ - X * th, c - t_ * w_ * .9 - X * .004, c - t_ * w_ * .62, c + t_ * w_ * .62, c + t_ * w_ * .9 - X * .004, c + t_ * w_ - X * th])
                m = grid(np.array(G)); m = flip(m) if m.N[:, 0].mean() < 0 else m; sm.append(smooth_normals(m, 30))
        A(join(sm), RIM); A(smooth_normals(lathe([(hub - .03, .062), (hub - .006, .060), (hub + .004, .050), (hub + .006, .030), (hub + .010, .028), (hub + .011, .001)], 28), 40), RIM)
        for i in range(5): g = 2 * np.pi * (i + .5) / 5; A(lathe([(hub + .0, .008), (hub + .008, .0075), (hub + .009, .001)], 8, 0, (0, np.cos(g) * .044, np.sin(g) * .044)), STEEL)
        for m in self.wheel:          # outward winding
            c = m.P[m.F].mean(1); n_ = np.cross(m.P[m.F[:, 1]] - m.P[m.F[:, 0]], m.P[m.F[:, 2]] - m.P[m.F[:, 0]])
            if (n_ * m.N[m.F].mean(1)).sum() < 0: m.F = m.F[:, ::-1]

    def interior(self):
        self.bars = []; s = self.s; W = s['W'] / 2; fl = float(self.bt(0)) + .06; g = s['gh']; zf, zr = max(g['zf0'] - .05, s['dash'] + .29), (g['zr0'] + .15 if not s.get('sport') else -1.0); belt = min(p[1] for p in s['win'][0]); xi = W - .16
        self.add(box((xi / 2, fl, (zf + zr) / 2), (xi / 2, .02, (zf - zr) / 2)), CABIN); self.add(box((.0, fl + .13, (zf + zr) / 2 + .1), (.11, .13, (zf - zr) / 2 - .3), .03), CABIN)
        for i, d in enumerate(s['doors']):          # door cards move with the doors
            z = [p[0] for p in d if p[1] < belt + .05]; a, b = min(z) + .05, max(z) - .05; part = DFL if i == 0 else DRL; q = np.linspace(a, b, 8); G = np.array([[(self.side_x(c, .55) - .075 - (.05 if .45 < y < .62 else 0) * 1.0, y, c) for y in (fl + .06, .44, .47, .60, .63, min(belt, float(self.sh(c))) - .035)] + [(float(self.xs(c)) - .055, min(belt, float(self.sh(c))) - .022, c)] for c in q]); m = grid(G); self.add(smooth_normals(m if m.N[:, 0].mean() < 0 else flip(m), 45), CABIN, part)
            if i < len(s['seats']):                 # the pull bar a hand closes the door with
                zb = s['seats'][i] + (.36 if i == 0 else .26); y0, y1 = max(.65, belt - .27), belt - .055; xc = self.side_x(zb, .55) - .075; xb = xc - .043; self.bars.append((xb, y0, y1, zb)); self.add(tube([(xc + .006, y0 - .010, zb), (xb + .006, y0 - .004, zb), (xb, y0 + .012, zb), (xb, (y0 + y1) / 2, zb), (xb, y1 - .012, zb), (xb + .006, y1 + .004, zb), (xc + .006, y1 + .010, zb)], [.013, .0115, .011, .011, .011, .0115, .013], 10), TRIM, part)
        dz, dy = s['dash'], belt - .02; cl = min(dy - .262, fl + .50); prof = [(dz + .30, dy + .015), (dz + .12, dy + .035), (dz + .0, dy + .022), (dz - .035, dy - .02), (dz - .02, dy - .11), (dz + .03, dy - .19), (dz + .045, cl + .03), (dz + .10, cl), (dz + .37, cl - .01), (dz + .42, fl + .22), (dz + .285, fl + .01)]; xx = np.linspace(0, xi, 9); G = np.array([[(x, y - .03 * (x / xi) ** 4 * (i < 6), z) for i, (z, y) in enumerate(prof)] for x in xx]); m = grid(G); self.add(smooth_normals(m if m.N[m.P[:, 1] > dy, 1].mean() > 0 else flip(m), 40), CABIN)   # under the panel: room for shins, then the board the shoes rest on
        zb = (min(s['seats']) - .46); zz = np.linspace(zb, g['zr0'] + .02, 7) if zb > g['zr0'] + .1 else None      # parcel shelf and bulkhead hide the boot
        if zz is not None and not s.get('bed'): G = np.array([[(x * (self.side_x(max(z, -s['L'] / 2 + .3), belt - .05) - .05), belt - .05 + .05 * (i / 6), z) for x in np.linspace(0, 1, 5)] for i, z in enumerate(zz)]); m = grid(G); self.add(m if m.N[:, 1].mean() > 0 else flip(m), CABIN)
        xb = np.linspace(0, self.side_x(max(zb, -s['L'] / 2 + .4), .6) - .05, 4); G = np.array([[(x, y, zb) for y in (fl, belt - .05)] for x in xb]); m = grid(G); self.add(m, CABIN)
        zz = np.linspace(s['dash'] + .28, g['zf0'] - .01, 4); o = np.argsort(self.base[:, 1]); xh = lambda z: float(np.interp(z, self.base[o, 1], self.base[o, 0])) - .03; G = np.array([[(x * xh(z), float(self.top(x * xh(z), z)) - .035, z) for x in np.linspace(0, 1, 9)] for z in zz]); m = grid(G); self.add(m if m.N[:, 1].mean() > 0 else flip(m), LINER)
        self.seat_rows = []
        for i, z in enumerate(s['seats']):
            y = fl + s.get('hp', .20); x = W * .42; self.seat(x, y, z, s.get('sport')); self.seat_rows.append((x, y + .115, z))
        self.wheel_pos = (W * .42, dy - .030, dz - .175); self.wheel_tilt = .42

    def seat(self, x, y, z, sport):
        def cushion(L, W, prof, bol, R, t):
            a = np.linspace(0, 1, 11); b = np.linspace(-1, 1, 11); G = np.array([[(v * W * (1 - .06 * abs(2 * u - 1) ** 3), np.interp(u, *prof) + bol * abs(v) ** 3 - (.055 if abs(v) == 1 else 0) - (.045 if u in (0, 1) else 0), u * L) for u in a] for v in b]); m = grid(G); m = m if m.N[:, 1].mean() > 0 else flip(m); return xform(m, R, t)
        b = .045 if sport else .025; self.add(cushion(.50, .255, ([0, .5, 1], [.10, .075, .115]), b, None, (x, y, z - .20)), SEAT); self.add(box((x, y - .02, z + .05), (.235, .075, .235), .03), CABIN)
        R = rot(0, -np.pi / 2 - .30); m = cushion(.60, .25, ([0, .35, 1], [.07, .10, .07]), b * 1.5, R, (x, y + .07, z - .20)); m = m if m.N[:, 2].mean() > 0 else flip(m); self.add(m, SEAT); c = np.array([x, y + .39, z - .335]); q = xform(box((0, 0, 0), (.235, .30, .035), .03), rot(0, -.30), c); self.add(q, CABIN); self.add(xform(box((0, 0, 0), (.115, .085, .042), .035), rot(0, -.24), (x, y + .745, z - .425)), SEAT); self.add(tube([(x + .05, y + .6, z - .40), (x + .05, y + .72, z - .425)], .006, 6), CHROME)

    def single(self):
        """things that exist once, not mirrored"""
        s = self.s; W = s['W'] / 2; ex = s['L'] / 2; p = lambda z, y, back: 1
        for sg, y in ((1, s['grille'][0][0][1] - .045 if not s.get('sport') else .365), (-1, s['tail_l'][0][0][1] - .07 if not s.get('sport') else .60)):
            G = self.ringG; i = -1 if sg > 0 else 0; z = float(np.interp(y, G[i, :, 1], G[i, :, 2])); m = box((0, y, z + sg * (.009 if not (s.get('sport') and sg > 0) else .012)), (.17 if sg > 0 else .19, .052, .005)); m.uv = np.full((len(m.P), 2), -1.); f = np.abs(m.N[:, 2] - sg) < .01; m.uv[f] = np.stack([(m.P[f, 0] * sg) / (.34 if sg > 0 else .38) + .5, (m.P[f, 1] - y) / .104 + .5], 1); m.part = TRUNK if sg < 0 and s.get('trunk') and y > s['trunk_y'] else BODY; self.parts.append(m.set(mat=PLATE))
        # steering wheel is its own part so it can turn and be gripped
        self.sw = []; R = .180 if not s.get('sport') else .172; g = np.linspace(0, 2 * np.pi, 41)[:-1]; self.sw.append(tube(np.stack([np.sin(g) * R, np.cos(g) * R, 0 * g], 1), .0155, 12, True).set(mat=CABIN)); self.sw.append(box((0, -.01, .012), (.062, .05, .022), .018).set(mat=CABIN))
        for a in (-1.35, 1.35, np.pi): e = np.array([np.sin(a), np.cos(a), 0]); self.sw.append(tube([e * .05 + [0, -.01, .012], e * .11 + [0, -.004, .008], e * (R - .004)], [.017, .012, .011], 8).set(mat=STEEL if s.get('sport') else CABIN))
        x, y, z = self.wheel_pos; self.parts.append(xform(box((0, 0, 0), (.17, .055, .03), .02), rot(0, .25), (x, y + .075, z + .20)).set(mat=CABIN)); m = xform(box((0, 0, 0), (.145, .042, .002)), rot(0, .25), (x, y + .078, z + .165)); m.uv = np.full((len(m.P), 2), -1.); self.parts.append(m.set(mat=SCREEN)); m = xform(box((0, 0, 0), (.115, .065, .006), .004), rot(0, .2), (0, y + .06, z + .16)); self.parts.append(m.set(mat=SCREEN)); fl = float(self.bt(0)) + .06; self.parts.append(tube([(0, fl + .24, z - .10), (0, fl + .34, z - .115)], [.011, .009], 8).set(mat=CHROME)); k = refine_uniform(box((0, 0, 0), (1, 1, 1)), 2); self.parts.append(Mesh(_nrm(k.P) * [.023, .026, .023] + [0, fl + .36, z - .118], k.F, _nrm(k.P), CABIN)); self.shifter = (0, fl + .36, z - .118)
        # seat belts anchors, wipers
        for x0 in (.12, -.42): a = np.array([x0, float(self.top(abs(x0), s['gh']['zf0'] + .02)) + .012, s['gh']['zf0'] + .015]); b = a + np.array([.52, .045, -.02]); b[1] = float(self.top(min(abs(b[0]), .6), s['gh']['zf0'] - .03)) + .045; self.parts.append(tube([a, (a + b) / 2 + [0, .008, 0], b], [.008, .006, .005], 6).set(mat=TRIM))
        if s.get('police') or s.get('taxi'):
            yr = s['gh']['yt'] + s['gh']['crown']; z = -.16
            if s.get('police'):
                self.parts.append(box((0, yr + .030, z), (.58, .012, .11), .01).set(mat=TRIM))
                for sg in (1, -1):
                    for k in range(3): self.parts.append(box((sg * (.13 + k * .175), yr + .078, z), (.082, .036, .085), .02).set(mat=PRED if sg > 0 else PBLUE))
                self.parts.append(box((0, yr + .075, z), (.045, .032, .08), .015).set(mat=CHROME))
                for x in (-.30, .30): self.parts.append(tube([(x, .32, ex + .02), (x, .50, ex + .085), (x, .70, ex + .06), (x, .78, ex - .02)], .017, 8).set(mat=TRIM))
                for y in (.44, .62): self.parts.append(tube([(-.42, y, ex + .035), (-.30, y, ex + .085), (.30, y, ex + .085), (.42, y, ex + .035)], .015, 8).set(mat=TRIM))
            else: self.parts.append(box((0, yr + .075, z), (.22, .062, .07), .03).set(mat=SIGN)); self.parts.append(box((0, yr + .015, z), (.20, .012, .06)).set(mat=TRIM))


# ------------------------------------------------ export
def occlusion(ms, H):
    """baked ambient occlusion per vertex; the ground counts as well"""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    opaque = [m for m in ms if m.mat < 100 and m.mat not in (LENS,)]; j = join(opaque); t = BVHTree.FromPolygons([tuple(p) for p in j.P], [tuple(int(i) for i in f) for f in j.F]); r = np.random.default_rng(1); k = 28; u, v = r.random(k), r.random(k); ph = 2 * np.pi * u; ct = np.sqrt(1 - v); st = np.sqrt(v); D = np.stack([np.cos(ph) * st, np.sin(ph) * st, ct], 1); out = []
    for m in ms:
        ao = np.ones(len(m.P)); key = np.round(np.c_[m.P * 120, m.N * 3]).astype(int); _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); val = np.ones(len(idx))
        for q, i in enumerate(idx):
            n = m.N[i]; a = np.array([1., 0, 0]) if abs(n[0]) < .8 else np.array([0, 1., 0]); x = _nrm(np.cross(a, n)); y = np.cross(n, x); p = Vector(m.P[i] + n * .004); s = 0
            for d in D:
                w = x * d[0] + y * d[1] + n * d[2]; h = t.ray_cast(p, Vector(w), 1.2)
                if h[0] is not None: s += min(1, h[3] / 1.2) ** .6 * .6
                elif w[1] < 0 and p.y / -w[1] < 1.6: s += .30 + .35 * min(1, p.y / -w[1] / 1.6)
                else: s += 1
            val[q] = s / k
        out.append(val[inv.ravel()])
    return out


def pack(pk, ms, ao, name):
    P = np.concatenate([m.P for m in ms]).astype(np.float32); N = np.concatenate([m.N for m in ms]).astype(np.float32); o = np.cumsum([0] + [len(m.P) for m in ms]); F = np.concatenate([m.F + a for m, a in zip(ms, o)]); uv = np.concatenate([m.uv if m.uv is not None else np.full((len(m.P), 2), -1.) for m in ms]).astype(np.float32); info = np.concatenate([np.tile([m.mat if m.mat < 100 else m.mat - 100, m.part, 0, 0], (len(m.P), 1)) for m in ms]).astype(np.uint8); info[:, 2] = np.clip(np.concatenate(ao) * 255, 0, 255)
    pk.h['raw'][name] = dict(pos=pk.arr(P), nrm=pk.arr(N), uv=pk.arr(uv), info=pk.arr(info), idx=pk.arr(F.astype(np.uint32)), n=len(P)); return len(F)


def main(name):
    c = Car(name, CARS[name]).build(); s = c.s; sw = c.sw; body = [m for m in c.parts if m.mat < 100 and len(m.F)]; glass = [m for m in c.parts if m.mat >= 100 and len(m.F)]; aoB = occlusion(body + glass, 0); pk = mh.Pack(); pk.h = dict(raw={}); lo = np.min([m.P.min(0) for m in body], 0); hi = np.max([m.P.max(0) for m in body], 0)
    pk.h.update(name=name, hp=s.get('hp', .20), dim=[s['W'], s['H'], s['L']], lo=lo.tolist(), hi=hi.tolist(), axle=[s['fa'], s['ra']], r=s['r'], tw=s['tw'], track=s['W'] / 2 - s['tw'] / 2 - .018, hinge={str(k): v for k, v in c.hinge.items()}, seats=c.seat_rows, wheel=c.wheel_pos, tilt=c.wheel_tilt, swr=.180 if not s.get('sport') else .172, shifter=c.shifter, belt=min(p[1] for p in s['win'][0]), doors=len(s['doors']), bars=c.bars, door_poly=s['doors'], glass=dict(ws=s['ws'], gh=s['gh']), head=s['head'][0], tail=s['tail_l'][0], shoulder=s['shoulder'], bed=s.get('bed'))
    n = [pack(pk, body, aoB[:len(body)], 'body'), pack(pk, glass, aoB[len(body):], 'glass'), pack(pk, c.wheel, occlusion(c.wheel, 0) if False else [np.clip(.35 + .65 * (np.abs(m.P[:, 0]) > s['tw'] * .3) + 0 * m.P[:, 1], 0, 1) for m in c.wheel], 'wheel'), pack(pk, sw, [np.ones(len(m.P)) for m in sw], 'steer')]
    pk.write(OUT + name + '.raw'); print(name, 'tris body/glass/wheel/steer', n)


if __name__ == '__main__':
    for n in sys.argv[1:] or CARS: main(n)
