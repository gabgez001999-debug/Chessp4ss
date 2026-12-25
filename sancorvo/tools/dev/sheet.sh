#!/bin/bash
# sheet.sh out.png size "query1" "query2" ... : renders several views in parallel into one contact sheet
SP=/tmp/claude-0/s/698666756738/scratchpad; out=$1; sz=$2; shift 2; d=$(mktemp -d -p $SP); i=0; cd "$(dirname "$0")"
for q in "$@"; do (node shot.cjs $d/$(printf %02d $i).png "$q" $sz $sz > $d/$(printf %02d $i).log 2>&1) & i=$((i+1)); [ $((i%4)) = 0 ] && wait; done; wait
grep -hE "ERR|error|warn" $d/*.log | sort | uniq -c | head -8
$SP/vbl/bin/python -c "
import sys,glob; from PIL import Image
f=sorted(glob.glob('$d/*.png')); z=$sz; c=min(len(f),3 if len(f)!=4 else 2); S=Image.new('RGB',(c*z,-(-len(f)//c)*z))
for i,p in enumerate(f): S.paste(Image.open(p).convert('RGB'),((i%c)*z,(i//c)*z))
S.save('$out')"; rm -rf $d
