"""pack a file: foo.bin -> foo.z.json, one JSON string with base64 of the raw-deflated bytes (read by src/core/assets.js)"""
import sys, zlib, os, base64, json
for p in sys.argv[1:]:
    c = zlib.compressobj(9, zlib.DEFLATED, -15); d = open(p, 'rb').read(); z = c.compress(d) + c.flush(); o = os.path.splitext(p)[0] + '.z.json'
    open(o, 'w').write(json.dumps(base64.b64encode(z).decode())); os.remove(p); print(os.path.basename(p), len(d) // 1024, '->', os.path.getsize(o) // 1024, 'KB')
