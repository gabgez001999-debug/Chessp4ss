"""data.py <raw dir> <lite dir> : one file with everything the light version has to know about the town"""
import json, math, os, sys, shutil, collections
RAW,OUT=sys.argv[1:3]; W=json.load(open(RAW+'/world2.json')); S=json.load(open(RAW+'/full/sheets2.json')); H=json.load(open(RAW+'/full/walls.json')); M=json.load(open(RAW+'/full/map.json')); net=W['net']; AU,SV,AW,SW=net['AU'],net['SV'],net['AW'],net['SW']
r2=lambda v,k=100: round(v*k)/k
warp=lambda u,v:(u+10*math.sin(v/95),v+9*math.sin(u/120+.6))
def unwarp(x,z):
    u,v=x,z
    for _ in range(5): a=x-10*math.sin(v/95); v=z-9*math.sin(u/120+.6); u=a
    return u,v
def inside(b,x,z,m=0): c,s=math.cos(b['ry']),math.sin(b['ry']); dx,dz=x-b['x'],z-b['z']; return abs(dx*c-dz*s)<b['w']/2+m and abs(dx*s+dz*c)<b['d']/2+m
box=[]; wall=[]; KIND={'house':0,'kiosk':1,'cont':2,'set':3,'shop':4,'hall':5,'ship':6}
TWIN=[b.get('solid') is False and any(c['kind'] in('set','shop','hall') and inside(b,c['x'],c['z']) for c in W['box']) for b in W['box']]   # the same house once more, with its open ground floor
for b,h,tw in zip(W['box'],H,TWIN):
    if tw: box.append([1190,870,.01,.01,0,0,0]); wall.append(None); continue
    box.append([r2(b['x']),r2(b['z']),r2(b['w']),r2(b['d']),r2(b['ry'],1e4),r2(b['h']),KIND[b['kind']]]); wall.append(None if b['kind']=='kiosk' else h)
low=[]; circ=[]
def L(x,z,w,d,ry,h,mat): low.append([r2(x),r2(z),r2(max(w,.12)),r2(max(d,.12)),r2(ry,1e4),r2(h),mat])
legs=[]
for o in W['obs']:
    if o['z']<-425 or any(inside(b,o['x'],o['z']) for b in W['box'] if b['kind']!='cont'): continue
    w,d,h,m=o['w'],o['d'],o['hi']-o['g'],o['mat']
    if m=='leaf' and h>1: L(o['x'],o['z'],w,d,o['ry'],min(h,1.35),1)
    elif m=='stone' and 5<w<7 and d<1 and 100<o['z']<140: L(o['x'],o['z'],w,.5,o['ry'],.6,0)
    elif m=='metal' and .7<h<1.4 and o['lo']-o['g']<.4 and (w<.2 and d>5 or d<.2 and w>5): L(o['x'],o['z'],w,d,o['ry'],1.05,2)
    elif m=='metal' and .8<w<1.4 and .8<d<1.4 and 4<h<8: legs.append((o['x'],o['z'])); circ.append([r2(o['x']),r2(o['z']),.85,6])
print('crane legs',legs)
# the edge of the light version's town: a wall, so that nobody runs into nothing
W0,W1,V0=AU[0]-AW[0]/2-4,AU[-1]+AW[-1]/2+4,SV[-1]-SW[-1]/2-4
def fence(a,b,step=9.6,h=1.25,m=0):
    n=max(1,round(math.hypot(b[0]-a[0],b[1]-a[1])/step))
    for i in range(n):
        p=warp(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n); q=warp(a[0]+(b[0]-a[0])*(i+1)/n,a[1]+(b[1]-a[1])*(i+1)/n); l=math.hypot(q[0]-p[0],q[1]-p[1]); L((p[0]+q[0])/2,(p[1]+q[1])/2,l+.3,.5,math.atan2(-(q[1]-p[1]),q[0]-p[0]),h,m)
e=1.0; fence((W0-e,122),(W0-e,V0-e)); fence((W0-e,V0-e),(W1+e,V0-e)); fence((W1+e,V0-e),(W1+e,94)); fence((W1+e,94),(441,94)); fence((441,94),(441,-60)); fence((441,-60),(639,-60)); fence((639,-60),(639,-10)); fence((W0-e,122),(-472,122))
items={}; mk=open(RAW+'/maskraw.bin','rb').read()
def free(x,z,m=0):
    i,j=int(x+500),int(z+470); return 0<=i<1160 and 0<=j<850 and mk[j*1160+i]!=255
drop=0
for t,q in W['items'].items():
    o=[]
    for x,z,ry,s,k,y,g in q:
        u,v=unwarp(x,z)
        if not free(x,z) and not (u>W0-32 and u<W1+26 and v>V0-32 and v<125): drop+=1; continue
        if any(inside(b,x,z,-.05) for b in W['box'] if b['kind'] in ('house','hall','set','shop') and b['h']>3): drop+=1; continue
        o.append([x,z,r2(ry),r2(s),k] if k or s!=1 else [x,z,r2(ry)])
    if o: items[t]=o
wh=W['wheel']; circ+=[[r2(wh['x']+sx*3.5),r2(wh['z']+sz*9),.5,20] for sx in(-1,1) for sz in(-1,1)]
spots=[['fountain',-68.7,50.12,0,8.25],['pavil',-188,-118,0,5.6]]+[['guard',x,z,ry,2.1] for x,z,ry in [(-370,155,0),(-160,153,0),(140,169,0),(340,158,0)]]
spots+=[[f'kiosk{(i*7+i//5)%3}',b[0],b[1],b[4],0,i] for i,b in enumerate(box) if b[6]==1]
cr=[(legs[i:i+4]) for i in range(0,len(legs)//4*4,4)]; spots+=[['crane',r2(sum(p[0] for p in q)/4),r2(sum(p[1] for p in q)/4),0,0] for q in cr]
D=dict(sheet=S,box=box,wall=wall,low=low,circ=circ,item=items,spot=spots,wheel=[r2(wh['x']),r2(wh['z']),wh['R']],map=M,net=dict(AU=AU,SV=SV,AW=AW,SW=SW))
json.dump(D,open(OUT+'/data.json','w'),separators=(',',':')); shutil.copy(RAW+'/mask.bin',OUT+'/mask.bin'); print('data KB',os.path.getsize(OUT+'/data.json')>>10,'boxes',len(box),'low',len(low),collections.Counter(l[6] for l in low),'items',{k:len(v) for k,v in items.items()},'dropped',drop,'spots',spots)
