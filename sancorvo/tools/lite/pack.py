"""pack.py <raw dir> <jobs dir> <lite dir> [sheets|walls|map|fx|sky ...] : turns the single pictures from run.cjs into sheets, wall strips and map tiles"""
import json, math, os, sys, glob
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageFilter, ImageEnhance, ImageChops
import numpy as np, imagequant
RAW,JOBS,OUT=sys.argv[1:4]; what=sys.argv[4:] or ['sheets','walls','map','fx','sky']; os.makedirs(OUT,exist_ok=True)
def job(n): return json.load(open(f'{JOBS}/{n}.json'))
def quant(im,p,colors=256,dither=.6): imagequant.quantize_pil_image(im,dithering_level=dither,max_colors=colors,min_quality=0,max_quality=100).save(p,optimize=True)
def shelf(sizes,W):
    """tallest first, row by row; returns places and height"""
    o=sorted(range(len(sizes)),key=lambda i:(-sizes[i][1],-sizes[i][0])); P=[None]*len(sizes); x=y=h=0
    for i in o:
        w,q=sizes[i]
        if x+w>W: x=0; y+=h+1; h=0
        P[i]=(x,y); x+=w+1; h=max(h,q)
    return P,y+h
def sheet(a):
    """a: name, list of (file, ground row, centre column), scale; writes <name>.png and returns the frame table"""
    name,files,scale,W=a; F=[]; R=[]
    for p,gy,cx in files:
        im=Image.open(p).convert('RGBA')
        if scale!=1:
            q=im.convert('RGBa').resize((max(1,round(im.width*scale)),max(1,round(im.height*scale))),Image.LANCZOS if scale<.9 else Image.BICUBIC).convert('RGBA'); sx,sy=q.width/im.width,q.height/im.height; im=q
        else: sx=sy=1
        al=np.asarray(im)[...,3]; ys=np.where((al>24).any(1))[0]; xs=np.where((al>24).any(0))[0]
        if not len(ys): F.append(Image.new('RGBA',(1,1))); R.append([0,0]); continue
        l,t,r,b=xs[0],ys[0],xs[-1]+1,ys[-1]+1; F.append(im.crop((l,t,r,b))); R.append([round(cx*sx-l,1),round(gy*sy-t,1)])
    P,H=shelf([f.size for f in F],W); o=Image.new('RGBA',(W,H))
    for f,(x,y) in zip(F,P): o.paste(f,(x,y))
    quant(o,f'{OUT}/img/{name}.png'); T=[]
    for f,(x,y),(ox,oy) in zip(F,P,R): T+=[int(x),int(y),f.width,f.height,float(ox),float(oy)]
    return name,T,o.size,os.path.getsize(f'{OUT}/img/{name}.png')
def dim(p):
    """traffic lights are drawn with the green lamp lit: put it out, the game lights the right one itself"""
    from scipy.ndimage import binary_dilation
    a=np.asarray(Image.open(p).convert('RGBA')).copy(); q=a.astype(int); m=binary_dilation((q[...,1]-q[...,0]>55)&(q[...,1]>130)&(q[...,3]>128),iterations=2); a[...,:3][m]=(q[...,:3][m]*.18).astype(np.uint8); d=RAW+'/x'; os.makedirs(d,exist_ok=True); o=d+'/'+os.path.basename(p); Image.fromarray(a).save(o); return o
def sheets():
    J=[]; M={}
    for n in ('milo','ped0','ped1','cast'):
        for who,o in job(n)['L']:
            name=o.get('name',who); w=round(o['a']*2*o['k']); files=[]; idx={}
            for f in o['frames']: idx[f['id']]=len(files); files+=[(f'{RAW}/{name}_{f["id"]}_{i}.png',o['y1']*o['k'],w/2) for i in range(o['n'])]
            if not os.path.exists(files[-1][0]): print('missing',name); continue
            M[name]=dict(k=o['k'],n=o['n'],f=idx); J.append((name,files,1,2048 if name=='milo' else 1536))
    files=[]; idx={}; k=48   # street furniture: all in one sheet, everything at its own scale
    for t,o in job('props')['L']: idx[t]=[len(files),o['n'],o['k']]; files+=[(dim(f'{RAW}/o_{t}_{i}.png') if t=='signal' else f'{RAW}/o_{t}_{i}.png',o['y1']*o['k'],round(o['a']*2*o['k'])/2) for i in range(o['n'])]
    M['props']=dict(p=idx); J.append(('props',files,1,2048)); far=[]; fi={}
    for n in ('cars0','cars1','cars2'):
        for type_,name,_ in job(n)['L']:
            if not os.path.exists(f'{RAW}/{name}f_31.png'): print('missing',name); continue
            A=[(f'{RAW}/{name}_{i}.png',2.5*80,248) for i in range(32)]; M[name]=dict(k=48,n=32,type=type_); J.append((name,A,.6,1536)); M[name+'h']=dict(k=80,n=32,type=type_); J.append((name+'h',A,1,2048)); fi[name]=len(far); far+=[(f'{RAW}/{name}f_{i}.png',2.5*26,round(2.9*2*26)/2) for i in range(32)]
    if far: M['carfar']=dict(k=26,n=32,f=fi); J.append(('carfar',far,1,2048))
    os.makedirs(f'{OUT}/img',exist_ok=True)
    with ProcessPoolExecutor(3) as ex:
        for name,T,size,b in ex.map(sheet,J): M[name]['r']=T; print(name,size,b>>10,'KB')
    json.dump(M,open(f'{RAW}/sheets.json','w'),separators=(',',':')); print('table',os.path.getsize(f'{RAW}/sheets.json')>>10,'KB')

# ------------------------------------------------------------------ house fronts
SKY=np.array([150,178,205],np.int16)
def backdrop(a):
    """the paint behind everything, with its pink seam"""
    i=a.astype(np.int16); bg=np.abs(i-SKY).max(2)<=2; pink=(i[...,0]>225)&(i[...,2]>225)&(i[...,1]<205)&(i[...,0]-i[...,1]>40)
    for _ in range(3): n=bg.copy(); n[1:]|=bg[:-1]; n[:-1]|=bg[1:]; n[:,1:]|=bg[:,:-1]; n[:,:-1]|=bg[:,1:]; bg=bg|(n&pink)
    return bg
def roof(a,H):
    """a: picture as array, H: metres it is high; height of the roof line for every half metre, and the sky above it painted over with what is below it.
    A thin bar with sky under it is no roof; a column that is nothing but sky (the frame was wider than the house) takes over its neighbour"""
    bg=backdrop(a); h,w=bg.shape; top=np.argmax(~bg,axis=0); none=bg.all(0); top[none]=h-1; lo=max(3,int(1.2/H*h)); gr=h-int(4/H*h); bad=none.copy()
    for x in np.nonzero((bg&(np.arange(h)[:,None]>top[None,:]+2)).any(0))[0]:
        c=np.concatenate(([0],bg[:,x].astype(np.int8),[0])); d=np.diff(c); s=np.nonzero(d==1)[0]; e=np.nonzero(d==-1)[0]
        for p,q in zip(s,e):
            if q-p<lo or p<=top[x]: continue
            if q>=h-2: bad[x]|=p-top[x]<lo
            elif q<gr: top[x]=q
    good=np.nonzero(~bad)[0]; b=a.copy()
    if bad.any() and len(good):
        near=good[np.abs(good[None,:]-np.nonzero(bad)[0][:,None]).argmin(1)]; b[:,bad]=b[:,near]; top[bad]=top[near]
    rows=np.arange(h)[:,None]; mask=rows<top[None,:]+1; src=np.minimum(top+1,h-1); b[mask]=np.broadcast_to(b[src,np.arange(w)][None],b.shape)[mask]; return b,(h-top)/h*H
def door(a,kind):
    """one looks through the open doors of garage and hall: a shutter goes into the one, darkness into the other"""
    h,w=a.shape[:2]; hole=backdrop(a); ys,xs=np.nonzero(hole)
    if len(ys)<60: return a
    y0,y1,x0,x1=ys.min(),ys.max(),xs.min(),xs.max(); b=a.astype(np.float32).copy(); Y,X=np.mgrid[y0-1:y1+2,x0-1:x1+2]; Y=np.clip(Y,0,h-1); X=np.clip(X,0,w-1); t=(Y-y0)/max(1,y1-y0)
    if kind=='shop': v=(1-.12*t)*np.where(Y%4==0,.62,np.where(Y%4==1,1.12,1)); c=np.array([104,116,120],np.float32)
    else: v=.55+.9*np.clip(t-.5,0,1)**2*2; c=np.array([30,22,19],np.float32)
    v=v*np.where((X<=x0)|(X>=x1)|(Y<=y0),.45,1); b[Y,X]=v[...,None]*c; return np.clip(b,0,255).astype(np.uint8)
def runs(y,w):
    """roof line as [share of the width where a piece ends, its height, ...]; a wall with one height only gives a number"""
    n=len(y); k=max(1,round(w*2)); e=np.linspace(0,n,k+1).astype(int); v=[float(np.median(y[e[i]:max(e[i]+1,e[i+1])])) for i in range(k)]; out=[]; i=0
    while i<k:
        j=i+1; m=v[i]
        while j<k and abs(v[j]-m)<.22: j+=1
        out.append((j/k,round(float(np.median(v[i:j])),2))); i=j
    return out[0][1] if len(out)==1 else [q for r in out for q in (round(r[0],4),r[1])]
def house(a):
    i,b=a; S=[None]*4; P=[None]*4; U=[None]*4; I=[]; L=[]; H=b['h']; tower=H>40; y=0; W=1
    for k in range(4):
        p=f'{RAW}/w{i}_{k}.png'
        if not b['side'][k] or not os.path.exists(p): continue
        im=Image.open(p).convert('RGB'); m=20 if tower else H+(3 if b['kind']=='ship' else 4); w=b['w'] if k%2==0 else b['d']; a_=np.asarray(im)
        if tower:
            u=Image.open(f'{RAW}/w{i}_{k}u.png').convert('RGB'); ua,r=roof(np.asarray(u),H-20+4); P[k]=runs(r+20,w); U[k]=(Image.fromarray(ua),H-20+4)
        else:
            a_,r=roof(a_,m); P[k]=runs(r,w)
            if b['kind'] in('shop','hall'): a_=door(a_,b['kind'])
        im=Image.fromarray(a_); I.append((k,im,m)); S[k]=[0,y,im.width,im.height,round(m,3)]; y+=im.height; W=max(W,im.width); L.append((k,im.resize((max(2,round(w*LOK)),max(2,round(m*LOK))),Image.LANCZOS),m))
    if I and b['kind']!='ship':
        o=Image.new('RGB',(W,y))
        for (k,im,m) in I: o.paste(im,(0,S[k][1])); im.width<W and o.paste(im.crop((im.width-1,0,im.width,im.height)).resize((min(8,W-im.width),im.height)),(im.width,S[k][1]))
        o.save(f'{OUT}/wall/{i}.jpg',quality=74,optimize=True); n=os.path.getsize(f'{OUT}/wall/{i}.jpg')
    else: n=0
    return i,S,P,[(k,m,im) for k,im,m in L],[(k,U[k][1],U[k][0]) for k in range(4) if U[k]],n
LOK=4
def walls():
    os.makedirs(f'{OUT}/wall',exist_ok=True); W=json.load(open(RAW.rstrip('/').rsplit('/',1)[0]+'/world2.json')); B=W['box']; T=[]; R=[]; tot=0
    with ProcessPoolExecutor(3) as ex:
        for i,S,P,L,U,n in ex.map(house,list(enumerate(B)),chunksize=8): R.append([S if n else 0,P]); tot+=n; T+=[(i,k,0,m,im) for k,m,im in L]+[(i,k,1,m,im) for k,m,im in U]
    # all of them small, on a few sheets: what is far away
    T.sort(key=lambda t:-t[4].height); N=2048; sh=[]; x=y=h=0; cur=Image.new('RGB',(N,N)); lo=[[None]*4 for _ in B]; up=[[None]*4 for _ in B]
    for i,k,u,m,im in T:
        w,q=im.size; w2,q2=w+2,q+1
        if x+w2>N: x=0; y+=h; h=0
        if y+q2>N: sh.append(cur); cur=Image.new('RGB',(N,N)); x=y=h=0
        cur.paste(im.crop((0,0,1,q)),(x,y)); cur.paste(im,(x+1,y)); cur.paste(im.crop((w-1,0,w,q)),(x+w+1,y)); (up if u else lo)[i][k]=[len(sh),x+1,y,w,q,round(m,3)]; x+=w2; h=max(h,q2)
    sh.append(cur.crop((0,0,N,y+h)))
    for n,im in enumerate(sh): im.save(f'{OUT}/img/lo{n}.jpg',quality=82,optimize=True); print('lo',n,im.size,os.path.getsize(f'{OUT}/img/lo{n}.jpg')>>10,'KB')
    for i in range(len(B)): R[i]+=[lo[i],up[i] if any(up[i]) else 0]
    json.dump(R,open(f'{RAW}/walls.json','w'),separators=(',',':')); print('houses',len(B),'KB',tot>>10,'table',os.path.getsize(f'{RAW}/walls.json')>>10)
# ------------------------------------------------------------------ the town from above
TX,TZ,TS=(-13,17),(-12,10),40
def grade(a):
    """the shadows of the real picture are lit by the sky, very blue; on a flat map that is too much"""
    a=a.astype(np.float32); r,g,b=a[...,0],a[...,1],a[...,2]; e=np.clip(b-(r+g)/2-6,0,120); k=np.where(g-r>70,0,1)*(e>0); y=.3*r+.59*g+.11*b; n=np.stack([r+e*.42,g+e*.16,b-e*.42],2); y2=.3*n[...,0]+.59*n[...,1]+.11*n[...,2]; n*=((y*1.04+2)/np.maximum(y2,1))[...,None]; return np.where(k[...,None]>0,n,a)
def deep(d): e=np.exp(-d*.19); return np.array([44,146,156],np.float32)*e+np.array([16,74,114],np.float32)*(1-e)
def tile(q):
    i,j=q; p=f'{RAW}/g{i}_{j}.png'
    R=RAW.rstrip('/').rsplit('/',1)[0]; D=np.memmap(R+'/depth.bin',np.int16,'r',shape=(850,1160)); x0,z0=i*TS+500,j*TS+470; land=np.array([122,124,82],np.uint8)
    if not os.path.exists(p):
        q=np.array(D[np.clip(np.arange(z0,z0+TS),0,849)][:,np.clip(np.arange(x0,x0+TS),0,1159)],np.float32)/100; q=np.where(q>90,-6,q); c=np.where((q<0)[...,None],deep(np.clip(-q,0,20)[...,None]),land if j*TS<100 else (196,178,146)); return i,j,Image.fromarray(c.astype(np.uint8)).resize((160,160),Image.BICUBIC),-1
    a=np.asarray(Image.open(p).convert('RGB')); a=np.where((a.astype(int).sum(2)<6)[...,None]&(np.asarray(j)<-5),land,a); a=grade(a)
    # the sea over its bed: what lies deep turns blue
    pad=np.array(D[np.clip(np.arange(z0-1,z0+TS+1),0,849)][:,np.clip(np.arange(x0-1,x0+TS+1),0,1159)],np.float32)
    if x0>=1158: pad[:]=np.where(np.arange(z0-1,z0+TS+1)[:,None]>300,-900,pad)
    sea=0
    if (pad<0).any():
        dk=pad>9000; f=np.where(dk,0,pad); f=np.asarray(Image.fromarray(f).resize((int((TS+2)*12.8),)*2,Image.BICUBIC))[13:525,13:525]/100.; m=np.asarray(Image.fromarray((dk*255).astype(np.uint8)).resize((int((TS+2)*12.8),)*2,Image.NEAREST))[13:525,13:525]>127
        d=np.clip(-f,0,20)[...,None]; w=1-np.exp(-d*1.5); c=deep(d); wet=np.clip((f+.0)*-30,0,1)[...,None]; o=(a*(.80-.12*np.clip(d,0,1)))*(1-w)+c*w; o=a*(1-wet)+o*wet
        # wet sand just above the water
        damp=np.clip(1-np.abs(f-.12)/.22,0,1)[...,None]*(f>0)[...,None]; o*=1-.26*damp; a=np.where(m[...,None],a,o); sea=1 if ((f<-.25)&~m).mean()>.02 else 0
    im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); im.save(f'{OUT}/map/{i}_{j}.jpg',quality=70,optimize=True); return i,j,im.resize((160,160),Image.BOX),sea
def town():
    os.makedirs(f'{OUT}/map',exist_ok=True); L=[(i,j) for i in range(*TX) for j in range(*TZ)]; n=60; A=Image.new('RGB',((TX[1]-TX[0])*n,(TZ[1]-TZ[0])*n),(24,84,118)); T0=[]; T1={}
    with ProcessPoolExecutor(3) as ex:
        for i,j,s,sea in ex.map(tile,L,chunksize=6):
            if sea>=0: T0.append([i,j,sea])
            A.paste(s.resize((n,n),Image.BOX),((i-TX[0])*n,(j-TZ[0])*n)); T1.setdefault((i//4,j//4),[]).append((i%4,j%4,s))
    for (I,J),q in T1.items():
        im=Image.new('RGB',(640,640),(24,84,118) if J>=0 else (120,124,84))
        for a,b,s in q: im.paste(s,(a*160,b*160))
        im.save(f'{OUT}/map/m{I}_{J}.jpg',quality=74,optimize=True)
    A.save(f'{OUT}/img/town.jpg',quality=80,optimize=True); json.dump(dict(t0=T0,t1=[list(k) for k in T1],box=[TX[0]*TS,TZ[0]*TS,(TX[1]-TX[0])*TS,(TZ[1]-TZ[0])*TS]),open(f'{RAW}/map.json','w'),separators=(',',':')); S=sum(os.path.getsize(p) for p in glob.glob(f'{OUT}/map/*.jpg')); print('tiles',len(T0),'coarse',len(T1),'KB',S>>10,'town',A.size,os.path.getsize(f'{OUT}/img/town.jpg')>>10)
# ------------------------------------------------------------------ fire and smoke: the effect sheet of the big game, coloured in
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def ramp(h): h=np.clip(h*1.15,0,1.2)[...,None]; return (np.array([1.25,.17,.015])*ss(.02,.45,h)+np.array([1.9,.82,.10])*ss(.28,.85,h)+np.array([1.2,1.35,.75])*ss(.72,1.15,h))*1.5
def fx(root):
    S=np.asarray(Image.open(f'{root}/assets/fx/sheet.webp').convert('RGB')).astype(np.float32)/255; cell=lambda i,row: S[(row+i//8)*128:(row+i//8)*128+128,(i%8)*128:(i%8)*128+128]; N=96
    def pic(i,row,base,heat,op=1,gain=1.0,amb=.42,lit=1.15):
        c=cell(i,row); r,g,b=c[...,0],c[...,1],c[...,2]; A=np.clip(b*op*1.25,0,1); L=(amb+lit*r)[...,None]*np.array(base); e=ramp(g)*heat*gain; rgb=L*A[...,None]+e; al=np.clip(A+np.clip(e.max(2),0,1)*.9,0,1); rgb=rgb/np.maximum(al,1e-3)[...,None]; rgb=rgb/(1+np.maximum(rgb-1,0)*.35); o=np.dstack([np.clip(rgb,0,1)**(1/1.12),al]); return Image.fromarray((o*255).astype(np.uint8),'RGBA').resize((N,N),Image.LANCZOS)
    o=Image.new('RGBA',(N*16,N*4)); 
    for n in range(24): o.paste(pic(round(n*63/23*.92),0,(.36,.33,.30),1,1,1.2),(n%16*N,n//16*N))          # blast
    for n in range(8): o.paste(pic(n*4,8,(.30,.27,.25),1,.35,1.25),((8+n)*N,N))                              # fire
    for n in range(16): o.paste(pic(n*2,12,(.62,.62,.64),0,.95),(n*N,2*N))                                  # pale smoke, dust
    for n in range(16): o.paste(pic(n*2,12,(.20,.20,.21),0,1.1),(n*N,3*N))                                  # black smoke
    quant(o,f'{OUT}/img/fx.png'); print('fx',o.size,os.path.getsize(f'{OUT}/img/fx.png')>>10,'KB')
    a=Image.open(f'{root}/assets/ui/faces.webp').convert('RGB'); a.save(f'{OUT}/img/faces.jpg',quality=86,optimize=True); print('faces',a.size,os.path.getsize(f'{OUT}/img/faces.jpg')>>10,'KB')
def extra():
    """things cut out one by one: fountain, pavilion, beach tower, crane, ferris wheel, swimming, hedge and wall"""
    R1=RAW.rstrip('/').rsplit('/',1)[0]+'/s1'; J={o['name']:o for n in ('spots','sp2','sp3','sp4') for o in json.load(open(f'{JOBS}/{n}.json'))['L']}; M=json.load(open(f'{RAW}/sheets.json')); files=[]; idx={}
    for n,o in J.items(): idx[n]=[len(files),o['n'],o['k']]; files+=[(f'{R1}/{n}_{i}.png',o['y1']*o['k'],round(o['a']*2*o['k'])/2) for i in range(o['n'])]
    # the thin rods of the wheel would vanish: make them stronger
    tmp=R1+'/x'; os.makedirs(tmp,exist_ok=True)
    for n in ('wheel_rim','wheel_frame','wheel_cab'):
        im=Image.open(f'{R1}/{n}.png').convert('RGBA'); a=np.asarray(im).astype(np.float32)
        if n!='wheel_cab': a[...,3]=np.clip(a[...,3]*(2.4 if n=='wheel_rim' else 1.3),0,255); a[...,:3]=np.clip(a[...,:3]*1.25+18,0,255)
        im=Image.fromarray(a.astype(np.uint8)); im.save(f'{tmp}/{n}.png'); idx[n]=[len(files),1,24 if n=='wheel_cab' else 9]; files.append((f'{tmp}/{n}.png',im.height/2 if n!='wheel_frame' else im.height,im.width/2))
    M['spots']=dict(p=idx); name,T,size,b=sheet(('spots',files,1,2048)); M['spots']['r']=T; print('spots',size,b>>10,'KB')
    # swimming: what is under water shimmers through
    o=json.load(open(f'{JOBS}/swim.json'))['L'][0][1]; files=[]; f={}
    for id_ in ['s%d'%i for i in range(6)]+['u0','u1']:
        f[id_]=len(files)
        for i in range(o['n']):
            top=np.asarray(Image.open(f'{R1}/milosw_{id_}_{i}.png').convert('RGBA')).astype(np.float32); all_=np.asarray(Image.open(f'{R1}/milosw_{id_.upper()}_{i}.png').convert('RGBA')).astype(np.float32); t=top[...,3:]/255; u=all_[...,3:]/255*.62; c=(all_[...,:3]*.42+np.array([26,104,122])*.62); al=t+u*(1-t); rgb=(top[...,:3]*t+c*u*(1-t))/np.maximum(al,1e-3); Image.fromarray(np.dstack([np.clip(rgb,0,255),al*255]).astype(np.uint8),'RGBA').save(f'{tmp}/sw_{id_}_{i}.png'); files.append((f'{tmp}/sw_{id_}_{i}.png',o['y1']*o['k'],round(o['a']*2*o['k'])/2))
    name,T,size,b=sheet(('milosw',files,1,1536)); M['milosw']=dict(k=o['k'],n=o['n'],f=f,r=T); print('milosw',size,b>>10,'KB')
    # hedge and low wall, as long as they get
    h=Image.open(f'{R1}/hedge.png').convert('RGB'); k=32; h=h.crop((0,h.height-int(1.28*k),h.width,h.height)); a=np.asarray(h).astype(np.float32); a=np.clip((a/255)**.72*255*1.12,0,255); h=Image.fromarray(a.astype(np.uint8)).resize((640,41)); w=Image.open(f'{R1}/lowwall.png').convert('RGB'); w=w.resize((192,w.height)); o_=Image.new('RGBA',(640,164),(0,0,0,0)); o_.paste(h,(0,0)); [o_.paste(w,(x,44)) for x in range(0,640,192)]; t=np.clip(np.asarray(h.crop((0,8,640,24))).astype(np.float32)*1.38+10,0,255); o_.paste(Image.fromarray(t.astype(np.uint8)),(0,130)); t=np.clip(np.asarray(w.crop((0,10,192,26))).astype(np.float32)*.98+6,0,255); [o_.paste(Image.fromarray(t.astype(np.uint8)),(x,147)) for x in range(0,640,192)]
    from PIL import ImageDraw
    d=ImageDraw.Draw(o_); y0=88; [d.rectangle([x,y0,x+2,y0+39],fill=(222,224,222,255)) for x in range(0,640,48)]; [d.rectangle([0,y0+y,639,y0+y+t],fill=c) for y,t,c in ((0,3,(238,240,238,255)),(13,1,(206,210,210,255)),(25,1,(206,210,210,255)))]
    o_.save(f'{OUT}/img/low.png',optimize=True); print('low',os.path.getsize(f'{OUT}/img/low.png')>>10,'KB'); json.dump(M,open(f'{RAW}/sheets2.json','w'),separators=(',',':'))
def sky(p):
    im=Image.open(p).convert('RGB'); a=np.asarray(im); im.save(f'{OUT}/img/sky.jpg',quality=88,optimize=True); print('sky',im.size,os.path.getsize(f'{OUT}/img/sky.jpg')>>10,'KB top colour',a[0].mean(0).round(),'horizon',a[int(im.height*.95)].mean(0).round())
if __name__=='__main__':
    if 'sheets' in what: sheets()
    if 'walls' in what: walls()
    if 'map' in what: town()
    if 'fx' in what: fx(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))
    if 'extra' in what: extra()
    if 'sky' in what: sky(RAW.rstrip('/').rsplit('/',1)[0]+'/t5/sky.png')
