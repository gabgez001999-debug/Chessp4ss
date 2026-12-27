"""film scenes for the light version: python3 tools/lite/film.py <raw dir with <scene>/list.json and NNN.jpg> <lite/film> [scene ...]
N.bin: twenty pictures (JPEG) one behind the other. list.json: d length, a width/height, w width, p [[t, shot, bytes]], l lines [[t, id, phone]], s sounds [[t, name, level, pitch]], m music [[t, name, level, fade]], c captions, k shaking, f black, x white"""
import json, os, sys, shutil, struct
SRC, OUT = sys.argv[1:3]; PER = 20; tot = files = 0
def size(p):
    b = open(p, 'rb').read(); i = 2
    while True:
        while b[i] == 0xff: i += 1
        k = b[i]; n = struct.unpack('>H', b[i + 1:i + 3])[0]
        if k in (0xc0, 0xc1, 0xc2): h, w = struct.unpack('>HH', b[i + 4:i + 8]); return w, h
        i += n + 1
for c in sys.argv[3:] or sorted(d for d in os.listdir(SRC) if os.path.exists(f'{SRC}/{d}/list.json')):
    o = json.load(open(f'{SRC}/{c}/list.json')); P = o['pics']; d = f'{OUT}/{c}'; shutil.rmtree(d, ignore_errors=True); os.makedirs(d); w, h = size(f'{SRC}/{c}/000.jpg'); n = 0; p = []
    for a in range(0, len(P), PER):
        with open(f'{d}/{a // PER}.bin', 'wb') as f:
            for i in range(a, min(len(P), a + PER)): b = open(f'{SRC}/{c}/{i:03d}.jpg', 'rb').read(); assert size(f'{SRC}/{c}/{i:03d}.jpg') == (w, h); f.write(b); n += len(b); p.append([round(P[i][0], 2), P[i][1], len(b)])
        files += 1
    # quiet steps of people one hears in the game are too many here: keep what is loud enough
    S = [s for s in o['snd'] if s[2] >= (.1 if s[1].startswith('st_') else .06)]
    q = dict(d=o['end'], a=round(w / h, 4), w=w, n=PER, p=p, l=o['lines'], s=S, m=o['music'], c=o['caps'], k=o['shake'], f=o['fade'], x=o['flash']); json.dump(q, open(d + '/list.json', 'w'), ensure_ascii=False, separators=(',', ':')); tot += n; print(c, len(P), 'pictures', n >> 10, 'KB', round(o['end'], 1), 's', round(n / o['end'] / 1024), 'KB/s')
print('all', tot >> 20, 'MB in', files, 'files')
