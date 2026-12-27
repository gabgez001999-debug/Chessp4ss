"""Sounds, voices and music of the light version as plain 4-bit ADPCM (22 kHz, mono), so that the page needs no decoder of the browser. python3 tools/lite/snd.py <out dir>
   snd.json: fx {name: [[offset, bytes, samples, loop from, loop to], ...]}, v {id: [samples, who, text, how]}, m {name: [samples, loop from, loop to]}"""
import json, zlib, base64, struct, sys, os, re, subprocess, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = HERE + '/../../assets/'; OUT = sys.argv[1]; RATE = 22050; BLOCK = 1024
os.makedirs(OUT + '/v', exist_ok=True)
def pack(p):
    b = zlib.decompress(base64.b64decode(json.load(open(p))), -15); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); return h, (lambda a: b[8 + n + a[0]:8 + n + a[0] + a[1]])
def adpcm(mp3, t=None, fade=0, gain=1.0):
    """blocks of 1024 bytes: predictor (2), index (1), 0, then 1020 bytes of nibbles; returns (bytes, samples)"""
    af = ['aresample=22050:resampler=soxr'] + ([f'volume={gain}'] if gain != 1 else []) + ([f'afade=t=out:st={max(0, t - fade)}:d={fade}'] if t and fade else [])
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', *(['-t', str(t)] if t else []), '-af', ','.join(af), '-ac', '1', '-ar', str(RATE), '-c:a', 'adpcm_ima_wav', '-block_size', str(BLOCK), '-trellis', '6', '-f', 'wav', '-bitexact', 'pipe:1'], input=mp3, capture_output=True, check=True).stdout
    p, n, body = 12, 0, b''
    while p + 8 <= len(r):
        k, s = r[p:p + 4], struct.unpack('<I', r[p + 4:p + 8])[0]
        if k == b'fact': n = struct.unpack('<I', r[p + 8:p + 12])[0]
        if k == b'data': body = r[p + 8:] if s > len(r) else r[p + 8:p + 8 + s]; break
        p += 8 + s + (s & 1)
    m = len(body) // BLOCK * 2041 + max(0, len(body) % BLOCK - 4) * 2; return body, (min(n, m) if n else m)
# what the light version plays: name -> seconds kept (0: all), loops keep their loop points
CUT = dict(skid=0, gravel=None, road=0, wind=0, scrape=0, crash_s=1.3, crash_m=2.6, crash_b=3.2, glass=1.3, metal=1.3, door_open=0, door_close=0, ignition=0, shift=0, tyre_pop=None, horn_a=.8, horn_b=.8, horn_c=.8, siren_wail=0, siren_yelp=0, boom=4.6, boom_far=5, shot_p=1.7, shot_r=1.3, shot_far=1.6, reload=0, dry=0, casing=None, hit_metal=.7, hit_stone=0, ricochet=1.1, whiz=0, punch=0, swing=0, fall=0, runover=0, st_stone=0, st_wood=0, st_sand=0, st_grass=0, st_metal=None, st_water=0, splash_s=0, splash_b=2.8, swim=0, under=0, surf=0, rain=None, thunder=5, fire=0, city=0, crickets=None, gull=0, shiphorn=6, ui=0, ui_ok=0, cash=1.1, pickup=0, star=1.4, ring=None, buzz=0, heart=0, slow_in=3, slow_out=0, title=9, riser=0, static=None, beep=0, squelch=0, cloth=0, slide=1.4, chime=2.4, eng_v8=0, eng_i4=0, eng_diesel=0, eng_v6=None, eng_v10=None)
def main():
    ix = dict(rate=RATE, fx={}, v={}, m={}); h, get = pack(SRC + 'snd/sfx.z.json'); jobs = []; blob = b''
    with cf.ThreadPoolExecutor(4) as ex:
        for k, q in h['s'].items():
            base = k if k in CUT else re.sub(r'_?\d+$', '', k)
            if base not in CUT: print('?', k); continue
            t = CUT[base]
            if t is None: continue
            full = q['d']; cut = t if t and t < full and 'l' not in q else (t if t and base.startswith('horn') else None); jobs.append((k, base, q, cut, ex.submit(adpcm, get(q['a']), cut, .25 if cut else 0)))
        sec = 0
        for k, base, q, cut, f in jobs:
            b, n = f.result(); L = [round(v * RATE) for v in q['l']] if 'l' in q and not cut else [0, 0]
            if L[1] > n: L[1] = n
            ix['fx'].setdefault(base, []).append([len(blob), len(b), n, *L]); blob += b; sec += n / RATE
        open(OUT + '/fx.bin', 'wb').write(blob); print('effects', len(jobs), round(sec), 's', len(blob) >> 10, 'KB'); tot = 0; L = []
        for g in ('intro', 'm1', 'm2', 'm3', 'barks', 'jobs', 'shop', 'phone', 'radio'):
            h, get = pack(SRC + 'voice/' + g + '.z.json')
            for id, l in h['lines'].items():
                if g == 'phone' and not re.match(r'pz_|dc_|pk_|ps_', id) or g == 'phone' and id.endswith('_f'): continue
                L.append((id, l, ex.submit(adpcm, get(l['a']))))
        for id, l, f in L: b, n = f.result(); open(f'{OUT}/v/{id}.bin', 'wb').write(b); tot += len(b); ix['v'][id] = [n, l['who'], l['t'], l['h']]
        print('voices', len(L), tot >> 10, 'KB'); mu = json.load(open(SRC + 'snd/music.json')); tot = 0; M = [(k, q, ex.submit(adpcm, open(SRC + 'snd/m_' + k + '.mp3', 'rb').read())) for k, q in mu.items()]
        for k, q, f in M: b, n = f.result(); open(f'{OUT}/m_{k}.bin', 'wb').write(b); tot += len(b); ix['m'][k] = [n, *([round(v * RATE) for v in q['l']] if q['l'] else [0, 0])]
        print('music', len(M), tot >> 10, 'KB')
    json.dump(ix, open(OUT + '/snd.json', 'w'), ensure_ascii=False, separators=(',', ':'))
main()
