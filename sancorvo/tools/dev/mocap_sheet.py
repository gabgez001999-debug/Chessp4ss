"""mocap_sheet.py out.png clip[:t0:t1] ... : stick figures over time (side view follows the walking direction)"""
import sys; sys.path.insert(0, __file__.rsplit('/', 2)[0])
from PIL import Image, ImageDraw
import numpy as np
from mocap import Bvh
D = '/tmp/claude-0/s/698666756738/scratchpad/bvh/'; out = sys.argv[1]; cl = sys.argv[2:]; N = 14; w, h = 120, 150; S = Image.new('RGB', (w * N + 110, h * len(cl)), (24, 26, 30)); d = ImageDraw.Draw(S)
for r, c in enumerate(cl):
    a = c.split(':'); b = Bvh(D + a[0] + '.bvh'); hip = b.P[0, 0, 1] or 1; t0 = int(float(a[1]) * b.fps) + 1 if len(a) > 1 else 1; t1 = min(int(float(a[2]) * b.fps) + 1, b.T - 1) if len(a) > 2 else b.T - 1
    s = 62 / (b.P[1:, 0, 1].max() + 1e-6); dp = b.P[t1, 0] - b.P[t0, 0]; L = b.P[:, b.idx['LeftUpLeg']] - b.P[:, b.idx['RightUpLeg']]; yaw = np.arctan2(-L[:, 2], L[:, 0])
    d.text((3, r * h + 4), f"{c}\n{(b.T - 1) / b.fps:.1f}s\n[{(t0 - 1) / b.fps:.1f}-{(t1 - 1) / b.fps:.1f}]\ndist {np.hypot(dp[0], dp[2]) / s * 0 + np.hypot(dp[0], dp[2]) * s / 65:.2f}m", fill=(230, 230, 120))
    for i in range(N):
        t = t0 + (t1 - t0) * i // (N - 1); q = b.P[t] - [b.P[t, 0, 0], 0, b.P[t, 0, 2]]; y = yaw[t0] * 1 + np.radians(50); x = q[:, 0] * np.cos(y) - q[:, 2] * np.sin(y); X = 110 + i * w + w / 2 + x * s; Y = r * h + h - 12 - q[:, 1] * s
        d.line((110 + i * w, r * h + h - 12, 110 + (i + 1) * w, r * h + h - 12), fill=(60, 60, 60)); d.text((112 + i * w, r * h + 2), f'{(t - 1) / b.fps:.1f}', fill=(120, 120, 120))
        for j, p in enumerate(b.par):
            if p >= 0: n = b.names[j]; d.line((X[p], Y[p], X[j], Y[j]), fill=(90, 200, 255) if 'Left' in n or n[0] == 'L' and n[1].isupper() else (255, 140, 90) if 'Right' in n or n[0] == 'R' and n[1].isupper() else (230, 230, 230), width=3 if 'Head' not in n else 7)
S.save(out)
