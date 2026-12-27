#!/bin/bash
# one.sh name : build one character start to finish
cd "$(dirname "$0")"; PY=${PY:-/tmp/claude-0/s/698666756738/scratchpad/vbl/bin/python}
$PY build_characters.py $1 || exit 1; A=../assets/char/$1
[ -f $A.raw ] && { node lod.mjs $A.raw $A.bin 9500 3200 900 && rm $A.raw; }
python3 packz.py $A.bin
node skinfix.mjs $1
