#!/bin/bash
cd "$(dirname "$0")"; PY=${PY:-/tmp/claude-0/s/698666756738/scratchpad/vbl/bin/python}; A=../assets/car/$1
$PY build_cars.py $1 2>&1 | grep -v "^$" && node carlod.mjs $A.raw $A.bin && rm $A.raw && python3 packz.py $A.bin
