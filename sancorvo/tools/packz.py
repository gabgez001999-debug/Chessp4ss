"""raw-deflate a file: foo.bin -> foo.binz (read by src/core/assets.js)"""
import sys, zlib, os
for p in sys.argv[1:]:
    c = zlib.compressobj(9, zlib.DEFLATED, -15); d = open(p, 'rb').read(); z = c.compress(d) + c.flush()
    open(p + 'z', 'wb').write(z); os.remove(p); print(os.path.basename(p), len(d) // 1024, '->', len(z) // 1024, 'KB')
