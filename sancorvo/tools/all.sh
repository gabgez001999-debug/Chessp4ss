#!/bin/bash
# all.sh log-dir : builds every character, four at a time
cd "$(dirname "$0")"; printf '%s\n' milo zoe kane cop goon m1 m2 m3 m4 f1 f2 f3 f4 | xargs -P 4 -I{} sh -c "timeout 150 ./one.sh {} > $1/b_{}.log 2>&1 || echo FAILED {}"
