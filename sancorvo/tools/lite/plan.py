"""plan.py <world.json> <jobs dir> : splits the pictures the light version needs into jobs for run.cjs"""
import json, math, os, sys
W=json.load(open(sys.argv[1])); D=sys.argv[2]; os.makedirs(D,exist_ok=True); B=W['box']; SIDE=[(-1,1,1,1),(1,1,1,-1),(1,-1,-1,-1),(-1,-1,-1,1)]
def dump(n,o): json.dump(o,open(f'{D}/{n}.json','w'))
# more boxes with real pictures on their sides: kiosks, containers, the hall on the pier, the ship, the two shops with rooms inside
X=[]
for o in W['obs']:
    lo,hi=o['lo']-o['g'],o['hi']-o['g']; w,d,x,z,m=o['w'],o['d'],o['x'],o['z'],o['mat']
    if z<-408: continue
    k=None
    if m=='metal' and 3<w<4.2 and 2<d<3: k='kiosk'
    elif m=='metal' and 2<w<3 and 5.5<d<7: k='cont'
    elif m=='metal' and d>100: k='ship'; o=dict(o,lo=o['g'])
    elif m=='stone' and 16<w<18 and 19<d<21 and hi>12: k='set'
    elif m=='stone' and 8<w<9 and 19<d<21 and hi>12: k='set'; o=dict(o,lo=o['g'])
    elif m=='metal' and w>19 and d>29: k='hall'; o=dict(o,lo=o['g'])
    elif m=='stone' and w>15.5 and 11<d<13 and lo>3: k='shop'; o=dict(o,lo=o['g'],w=16.3,d=12.6)
    if k: X.append(dict(x=x,z=z,w=o['w'],d=o['d'],ry=o['ry'],top=o['hi'],h=o['hi']-o['g'],kind=k,g=[o['g']]*4,solid=True))
print({k:sum(1 for b in X if b['kind']==k) for k in {b['kind'] for b in X}})
B+=X; W['box']=B
def inside(b,x,z,m=0): c,s=math.cos(b['ry']),math.sin(b['ry']); dx,dz=x-b['x'],z-b['z']; return abs(dx*c-dz*s)<b['w']/2+m and abs(dx*s+dz*c)<b['d']/2+m
def pt(b,lx,lz): c,s=math.cos(b['ry']),math.sin(b['ry']); return b['x']+lx*c+lz*s,b['z']-lx*s+lz*c
jobs=[]; skip=0
for i,b in enumerate(B):
    c,s=math.cos(b['ry']),math.sin(b['ry']); near=[o for j,o in enumerate(B) if j!=i and math.hypot(o['x']-b['x'],o['z']-b['z'])<(o['w']+o['d']+b['w']+b['d'])/2+2]; b['side']=[]
    for k,(nx,nz,hw,w) in enumerate([(s,c,b['d']/2,b['w']),(c,-s,b['w']/2,b['d']),(-s,-c,b['d']/2,b['w']),(-c,s,b['w']/2,b['d'])]):
        A=SIDE[k]; p=pt(b,A[0]*b['w']/2,A[1]*b['d']/2); q=pt(b,A[2]*b['w']/2,A[3]*b['d']/2); gap=1.3; hid=0
        for t in (.04,.2,.35,.5,.65,.8,.96):
            for e in range(1,14):
                x=p[0]+(q[0]-p[0])*t+nx*e*.1; z=p[1]+(q[1]-p[1])*t+nz*e*.1; H=[o for o in near if inside(o,x,z)]
                if H:
                    gap=min(gap,e*.1-.05)
                    if e<=8 and max(o['top'] for o in H)>=b['top']-.6: hid+=1
                    break
        if hid>=7: skip+=1; b['side'].append(0); continue
        b['side'].append(1); H=b['top']-b['g'][k]; dep=1.6
        if b['kind'] in('set','shop','hall'): dep=9
        if b['kind']=='ship': jobs.append([f'w{i}_{k}',b['x']+nx*hw,b['g'][k],b['z']+nz*hw,nx,nz,w,H+3,4,1.3,3]); continue
        if H>40: jobs.append([f'w{i}_{k}',b['x']+nx*hw,b['g'][k],b['z']+nz*hw,nx,nz,w,20,12,max(.1,gap),dep]); jobs.append([f'w{i}_{k}u',b['x']+nx*hw,b['g'][k]+20,b['z']+nz*hw,nx,nz,w,H-20+4,5,1.3,1.6])
        else: jobs.append([f'w{i}_{k}',b['x']+nx*hw,b['g'][k],b['z']+nz*hw,nx,nz,w,H+4,12 if b['kind']!='cont' else 16,max(.1,gap),dep])
print('walls',len(jobs),'hidden sides',skip); n=3
for p in range(n): dump(f'walls{p}',dict(job='walls',L=jobs[p::n]))
json.dump(W,open(sys.argv[1].replace('.json','2.json'),'w'))
# cars
C=[('sedan','sedan0',0xb23a1c),('sedan','sedan1',0xb4b8bc),('sedan','sedan2',0x23508c),('gt','gt0',0xf0880c),('suv','suv0',0x2f4a3a),('suv','suv1',0xe4e2da),('van','van0',0xc6ccd1),('piko','piko0',0x2a9d8f),('piko','piko1',0xe6c02a),('pickup','pickup0',0x7a2f1a),('taxi','taxi0',None),('police','police0',None)]
dump('cars0',dict(job='cars',L=C[:6])); dump('cars1',dict(job='cars',L=C[6:])); dump('cars2',dict(job='cars',L=[('gt','gt1',0x101216),('pickup','pickup1',0x3d6b8c),('van','van1',0x2b4034)]))
