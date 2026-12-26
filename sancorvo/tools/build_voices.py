"""Speech: python build_voices.py make <part> <parts> <workdir>   then   python build_voices.py pack <workdir> [one part of the script]
Synthesises every line, gives shouts their edge, finds the mouth shapes with espeak-ng phoneme times mapped onto the real recording (DTW)."""
import sys, os, json, ctypes, subprocess, re, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voices import L, WHO
from scipy.signal import resample_poly, butter, sosfilt, stft
from scipy.fftpack import dct
MODEL = os.environ.get('TTS', '/tmp/claude-0/s/698666756738/scratchpad/tts/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/'); SR = 44100; FPS = 25
VIS = ['jaw', 'wide', 'pucker', 'funnel', 'press', 'part', 'smile', 'scream']
#           jaw  wide puck funn pres part
SHAPE = dict(a=(.72, .20, 0, 0, 0, .30), e=(.38, .48, 0, 0, 0, .35), i=(.20, .62, 0, 0, 0, .35), o=(.45, 0, .55, .25, 0, .15), u=(.24, 0, .80, .20, 0, .10), y=(.22, 0, .72, .30, 0, .15), x=(.34, .12, .05, .10, 0, .30), m=(.02, 0, 0, 0, .85, 0), f=(.10, .10, 0, .25, .25, .30), s=(.12, .40, 0, 0, 0, .55), S=(.18, 0, .35, .70, 0, .45), l=(.28, .20, 0, 0, 0, .40), k=(.26, .15, 0, 0, 0, .35), r=(.34, .10, .10, .10, 0, .30), _=(0, 0, 0, 0, 0, 0))
def viseme(p):
    p = p.replace('ˈ', '').replace('ˌ', '').replace('ː', '')
    for k, v in (('aɪ', 'a'), ('aʊ', 'a'), ('ɔø', 'o'), ('ɔɪ', 'o'), ('ts', 's'), ('tʃ', 'S'), ('pf', 'f')):
        if p.startswith(k): return v
    c = p[:1]; return {'a': 'a', 'ɑ': 'a', 'ɐ': 'x', 'ə': 'x', 'e': 'e', 'ɛ': 'e', 'ø': 'y', 'œ': 'y', 'y': 'y', 'ʏ': 'y', 'i': 'i', 'ɪ': 'i', 'o': 'o', 'ɔ': 'o', 'u': 'u', 'ʊ': 'u', 'm': 'm', 'b': 'm', 'p': 'm', 'f': 'f', 'v': 'f', 's': 's', 'z': 's', 'ʃ': 'S', 'ʒ': 'S', 'ç': 's', 't': 'l', 'd': 'l', 'n': 'l', 'l': 'l', 'k': 'k', 'ɡ': 'k', 'g': 'k', 'ŋ': 'k', 'x': 'k', 'h': 'x', 'r': 'r', 'ʁ': 'r', 'ɾ': 'r', 'j': 'i', 'ʔ': '_'}.get(c, '_')

class Ev(ctypes.Structure): _fields_ = [('type', ctypes.c_int), ('uid', ctypes.c_uint), ('pos', ctypes.c_int), ('len', ctypes.c_int), ('audio', ctypes.c_int), ('sample', ctypes.c_int), ('user', ctypes.c_void_p), ('id', ctypes.c_char * 8)]
class Espeak:
    def __init__(s, voice):
        s.e = ctypes.CDLL('libespeak-ng.so.1'); s.rate = s.e.espeak_Initialize(2, 0, None, 3); s.a = []; s.p = []; CB = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(Ev))
        def cb(w, n, ev):
            if n > 0: s.a.append(np.ctypeslib.as_array(w, (n,)).copy())
            i = 0
            while ev[i].type != 0:
                if ev[i].type == 7: s.p.append((ev[i].audio / 1000., ev[i].id.decode('utf8', 'ignore')))
                i += 1
            return 0
        s.cb = CB(cb); s.e.espeak_SetSynthCallback(s.cb); s.e.espeak_SetVoiceByName(voice.encode()); s.e.espeak_SetParameter(1, 165, 0)
    def say(s, t): s.a = []; s.p = []; b = t.encode('utf8'); s.e.espeak_Synth(b, len(b) + 1, 0, 1, 0, 1, None, None); s.e.espeak_Synchronize(); return (np.concatenate(s.a).astype(np.float32) / 32768 if s.a else np.zeros(100)), list(s.p)

def mfcc(x, sr, hop=.01):
    x = resample_poly(x, 16000, sr) if sr != 16000 else x; n = 512; h = int(16000 * hop); _, _, Z = stft(x, 16000, nperseg=400, noverlap=400 - h, nfft=n); P = np.abs(Z) ** 2 + 1e-9; m = lambda f: 2595 * np.log10(1 + f / 700); f = np.linspace(0, 8000, n // 2 + 1); c = np.linspace(m(80), m(7600), 28); W = np.maximum(0, 1 - np.abs(m(f)[None] - c[1:-1, None]) / (c[1] - c[0])); q = dct(np.log(W @ P + 1e-7), axis=0, norm='ortho')[1:14]; q = (q - q.mean(1, keepdims=True)) / (q.std(1, keepdims=True) + 1e-5); e = np.log((W @ P).sum(0) + 1e-7); return np.vstack([q, (e - e.mean()) / (e.std() + 1e-5) * 2])
def align(A, B):        # dynamic time warping, returns for every frame of A the frame of B
    D = ((A[:, :, None] - B[:, None, :]) ** 2).sum(0) ** .5; n, m = D.shape; C = np.full((n + 1, m + 1), 1e9); C[0, 0] = 0; T = np.zeros((n, m), np.int8)
    for i in range(n):
        for j in range(max(0, int(i * m / n - m * .28 - 12)), min(m, int(i * m / n + m * .28 + 12))):
            o = (C[i, j], C[i, j + 1] + .35, C[i + 1, j] + .35); k = int(np.argmin(o)); C[i + 1, j + 1] = D[i, j] + o[k]; T[i, j] = k
    i, j = n - 1, m - 1; R = np.zeros(n)
    while i >= 0 and j >= 0:
        R[i] = j; k = T[i, j]
        if k == 0: i -= 1; j -= 1
        elif k == 1: i -= 1
        else: j -= 1
    return R
def lips(x, es, text, how):
    a, ph = es.say(text); dur = len(x) / SR; n = int(dur * FPS) + 3; out = np.zeros((n, 6), np.float32); env = np.sqrt(np.convolve(x ** 2, np.ones(882) / 882, 'same')); loud = np.quantile(env, .92) + 1e-6
    if len(ph) > 1 and len(a) > 4000:
        A, B = mfcc(a, es.rate), mfcc(x, SR); R = align(A, B); t = [min(dur, R[min(len(R) - 1, int(p[0] * 100))] / 100) for p in ph]
        for (t0, p), t1 in zip(zip(t, [p[1] for p in ph]), t[1:] + [dur]):
            s = np.array(SHAPE[viseme(p)]); f0, f1 = t0 * FPS, max(t1 * FPS, t0 * FPS + .9)
            for f in range(max(0, int(f0 - 2)), min(n, int(f1 + 3))): c = (f0 + f1) / 2 - .35; w = np.exp(-(max(abs(f - c) - (f1 - f0) * .28, 0) / 1.15) ** 2); out[f] = np.maximum(out[f], s * w) if s[4] < .5 else np.where(np.arange(6) == 4, np.maximum(out[f], s * w), out[f] * (1 - w * .9))
    for f in range(n): i = int(f / FPS * SR); g = np.clip(env[min(i, len(env) - 1)] / loud, 0, 1.15) if i < len(env) else 0; out[f, 0] *= .30 + .85 * g ** .6; out[f] *= np.clip(g * 6, .0, 1); out[f, 0] *= 1.35 if 's' in how else 1
    return np.clip(out, 0, 1)

def words(s): return re.sub(r'[^a-zäöüß0-9 ]', '', s.lower().replace('faaahr', 'fahr').replace('aaaah', 'ah').replace('aaah', 'ah').replace('aah', 'ah')).split()
def wer(a, b):      # letters, so that 'geht es' and 'gehts' stay close
    a, b = ''.join(a), ''.join(b); D = np.arange(len(b) + 1)
    for i, x in enumerate(a, 1):
        q = D.copy(); q[0] = i
        for j, y in enumerate(b, 1): q[j] = min(D[j] + 1, q[j - 1] + 1, D[j - 1] + (x != y))
        D = q
    return D[-1] / max(1, len(a))
NUM = {'400000': 'vierhunderttausend', '400.000': 'vierhunderttausend', '28': 'achtundzwanzig', '88': 'achtundachtzig'}
def make(part, parts, wd):
    import sherpa_onnx, soundfile as sf
    A = os.environ.get('ASR'); asr = A and sherpa_onnx.OfflineRecognizer.from_transducer(encoder=A + 'encoder.int8.onnx', decoder=A + 'decoder.int8.onnx', joiner=A + 'joiner.int8.onnx', tokens=A + 'tokens.txt', model_type='nemo_transducer', num_threads=1)
    def heard(x, text):
        s = asr.create_stream(); y = resample_poly(np.concatenate([np.zeros(13000), x / (np.abs(x).max() + 1e-6) * .7, np.zeros(17000)]), 160, 441).astype(np.float32); s.accept_waveform(16000, y); asr.decode_stream(s); r = s.result.text
        for k, v in NUM.items(): r = r.replace(k, v)
        return wer(words(text), words(r)), r
    d = MODEL; tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(supertonic=sherpa_onnx.OfflineTtsSupertonicModelConfig(duration_predictor=d + 'duration_predictor.int8.onnx', text_encoder=d + 'text_encoder.int8.onnx', vector_estimator=d + 'vector_estimator.int8.onnx', vocoder=d + 'vocoder.int8.onnx', tts_json=d + 'tts.json', unicode_indexer=d + 'unicode_indexer.bin', voice_style=d + 'voice.bin'), num_threads=1, provider='cpu'))); es = Espeak('de'); os.makedirs(wd, exist_ok=True)
    todo = [(g, *q) for g in L for q in L[g]][part::parts]
    for g, id, who, text, mood, how in todo:
        if os.path.exists(f'{wd}/{id}.json'): continue
        sid, sp, st = WHO[who]; shout = 's' in how; G = sherpa_onnx.GenerationConfig(); G.sid = sid; G.num_steps = 14; pit = 1.055 if shout else 1.; pit *= 2 ** (st / 12); G.speed = sp * (.98 if shout else .94 if 'w' in how else 1.) / pit; G.extra['lang'] = 'de'; best = None; sp0 = G.speed
        for take in range(6 if asr else 1):       # several takes, keep the one a listener understands best
            G.speed = sp0 * (1, .95, 1.03, .90, .97, .86)[take]; G.num_steps = (14, 16, 12, 18, 20, 16)[take]; say = text if take < 2 else (text.rstrip('.!?') + ('!' if take % 2 == 0 else '.')) if len(text) < 14 else text; a = tts.generate(say, G); x = np.array(a.samples, np.float32); sr = a.sample_rate; x = resample_poly(x, SR, sr).astype(np.float32) if sr != SR else x
            if not asr: best = (0, x, ''); break
            w, r = heard(x, text); rate = len(text) / (len(x) / SR); w += max(0, rate - 19.5) * .03
            if best is None or w < best[0] - .02: best = (w, x, r)
            if w < .04: break
        x = best[1]; print('%.2f' % best[0], take, '|', text, '=>', best[2], end=' | ')
        if pit != 1: x = np.interp(np.arange(0, len(x) - 1, pit), np.arange(len(x)), x).astype(np.float32)
        e = np.sqrt(np.convolve(x ** 2, np.ones(441) / 441, 'same')); on = np.where(e > max(.006, e.max() * .025))[0]; x = x[max(0, on[0] - 1300):on[-1] + 3500]; x = sosfilt(butter(2, 75, 'high', fs=SR, output='sos'), x)
        if shout:     # effort: more upper mids, denser, a little rough
            hi = sosfilt(butter(1, [1400, 5200], 'band', fs=SR, output='sos'), x); x = x + hi * 1.15; x = x / (np.abs(x).max() + 1e-6); x = np.tanh(x * 2.6) / np.tanh(2.6)
        e = np.sqrt(np.convolve(x ** 2, np.ones(1764) / 1764, 'same')); act = np.sqrt((x[e > e.max() * .12] ** 2).mean()); tgt = .175 if shout else .10 if 'w' in how else .125; k = tgt / act; x = x * k; gr = 1 / np.maximum(1, np.convolve(np.maximum(np.abs(x) / .82, 1), np.ones(220) / 220, 'same')); x = np.clip(x * gr, -.97, .97); f = np.ones(len(x)); f[:200] = np.linspace(0, 1, 200); f[-1200:] = np.linspace(1, 0, 1200); x = (x * f).astype(np.float32)
        sf.write(f'{wd}/{id}.wav', x, SR); lip = lips(x, es, re.sub(r'\.\.\.', ',', text), how); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{wd}/{id}.wav', '-ac', '1', '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '64k', f'{wd}/{id}.mp3'], check=True)
        json.dump(dict(g=g, who=who, text=text, mood=mood, how=how, dur=round(len(x) / SR, 3), lip=(lip * 255).astype(int).tolist()), open(f'{wd}/{id}.json', 'w')); print(id, round(len(x) / SR, 2), flush=True)
def pack(wd, only=None):
    from mhlib import Pack
    out = os.path.dirname(os.path.abspath(__file__)) + '/../assets/voice/'; os.makedirs(out, exist_ok=True); tot = 0
    for g in ([only] if only else L):
        pk = Pack(); pk.h['fps'] = FPS; pk.h['names'] = VIS[:6]; pk.h['lines'] = {}
        for id, who, text, mood, how in L[g]: q = json.load(open(f'{wd}/{id}.json')); tot += q['dur']; hero = who in ('milo', 'zoe', 'kane'); pk.h['lines'][id] = dict(who=who, t=text, m=mood, h=how, d=q['dur'], a=pk.arr(np.frombuffer(open(f'{wd}/{id}.mp3', 'rb').read(), np.uint8)), **({'l': pk.arr(np.array(q['lip'], np.uint8).reshape(-1)), 'n': len(q['lip'])} if hero else {}))
        pk.write(out + g + '.bin'); print(g, len(L[g]), os.path.getsize(out + g + '.bin') // 1024, 'KB')
    print('seconds', round(tot))
if __name__ == '__main__': make(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]) if sys.argv[1] == 'make' else pack(*sys.argv[2:4])
