"""64 px tiles for the low poly look -> art/tiles.png (left: colour, right: what glows) and art/sky.png"""
import numpy as np; from PIL import Image,ImageDraw,ImageFilter
R=np.random.default_rng(7); src=Image.open('/root/w/v31/art/surf-a.webp').convert('RGB'); T=[];G=[]
def tilenoise(s=64,f=(4,8,16),w=(1,.6,.4)):
    o=np.zeros((s,s))
    for q,k in zip(f,w):
        g=R.random((q,q)); i=np.arange(s)*q/s; a=i.astype(int); t=i-a; t=t*t*(3-2*t); b=(a+1)%q
        r=g[a][:,a]*(1-t)[None]+g[a][:,b]*t[None]; r2=g[b][:,a]*(1-t)[None]+g[b][:,b]*t[None]; o+=k*(r*(1-t)[:,None]+r2*t[:,None])
    return (o-o.min())/(o.max()-o.min())
def quant(a,n=14):
    im=Image.fromarray(np.clip(a,0,255).astype('u1')); return np.asarray(im.quantize(n,method=2,dither=0).convert('RGB')).astype(float)
def add(a,g=None,n=14): T.append(quant(a,n)); G.append(np.zeros((64,64)) if g is None else np.clip(g,0,1)*255)
def scan(i,box=512,gain=1.25,con=1.35,sat=1.25,x0=0,y0=0):
    a=np.asarray(src.crop((x0,i*512+y0,x0+box,i*512+y0+box)).resize((64,64),Image.BOX)).astype(float); m=a.mean((0,1)); a=(a-m)*con+m; l=a.mean(2,keepdims=True); return ((a-l)*sat+l)*gain
def col(n,a,b): a,b=np.array(a,float),np.array(b,float); return a+(b-a)*n[...,None]
def bevel(a,x0,y0,x1,y1,k=38):
    a[y0,x0:x1]+=k; a[y0:y1,x0]+=k*.7; a[y1-1,x0:x1]-=k; a[y0:y1,x1-1]-=k*.7
def panel(base=(92,98,96)): return col(tilenoise(),np.array(base)*.8,np.array(base)*1.15)+R.normal(0,4,(64,64,1))
# 0-8 scans
add(scan(0,384)); add(scan(1,300,1.0)); add(scan(2)); add(scan(3,512,1.1,2)); add(scan(4,512,1.05,1.6)); add(scan(5,384,1.35,1.6)); add(scan(6,512,1.0,2.2)); add(scan(7,512,1.1,1.3,1.6)); add(scan(8,256,1.25,1.7))
# 9 tech wall
a=panel((104,104,92)); g=np.zeros((64,64))
for x in (0,32):
    for y0,y1 in ((0,40),(40,64)): bevel(a,x+1,y0+1,x+31,y1-1)
a[6:20,5:27]=(26,30,30); a[8:18,7:25]=col(tilenoise(16)[:10,:16].repeat(1,0),(10,60,20),(60,230,80))[:, :, :] if False else (20,90,40)
for y in range(9,18,2): w=R.integers(4,16); a[y,8:8+w]=(120,255,130); g[y,8:8+w]=1
for i in range(5): a[26,37+i*5:39+i*5]=((255,60,40),(255,190,50),(90,255,100),(255,190,50),(255,60,40))[i]; g[26,37+i*5:39+i*5]=1
a[8:22:3,37:59]-=40; a[46:58:3,6:58]-=34; add(a,g,20)
# 10 computer bank
a=panel((70,76,84)); g=np.zeros((64,64)); 
for y in (3,24,45):
    for x in (3,35):
        a[y:y+16,x:x+26]=(14,18,26); 
        for q in range(10): i,j=R.integers(2,14),R.integers(2,23); c=((255,70,50),(80,220,255),(255,200,60),(90,255,120))[R.integers(4)]; a[y+i,x+j:x+j+2]=c; g[y+i,x+j:x+j+2]=1
        bevel(a,x-1,y-1,x+27,y+17)
add(a,g,22)
# 11 grate
a=panel((74,72,70)); 
for y in range(0,64,8):
    for x in range(0,64,8): o=4*((y//8)%2); a[y+2:y+6,(x+o)%64:(x+o)%64+5]*=.35; a[y+1,(x+o)%64:(x+o)%64+5]+=30
add(a)
# 12 lava 13 slime
n=tilenoise(64,(4,8,16),(1,.8,.5)); v=np.abs(n-.5)*2; a=col(np.clip(1-v*3.2,0,1),(70,14,6),(255,150,30))+col(np.clip(1-v*9,0,1),(0,0,0),(0,90,60)); add(a,np.clip(1.15-v*3,0,1))
n=tilenoise(64,(4,8,16),(1,.7,.3)); v=np.abs(n-.5)*2; add(col(np.clip(1-v*2.5,0,1),(30,52,18),(150,235,60)),np.clip(.75-v*1.6,.1,.8))
# 14 skulls
a=col(tilenoise(),(58,46,36),(92,76,58)); im=Image.fromarray(np.clip(a,0,255).astype('u1')); d=ImageDraw.Draw(im)
for r in range(4):
    for c in range(-1,4):
        x=c*21+(r%2)*10; y=r*16; k=int(R.integers(-14,14)); b=(176+k,156+k,122+k)
        d.ellipse((x,y,x+15,y+11),fill=b); d.rectangle((x+3,y+8,x+12,y+14),fill=(150+k,130+k,100+k)); d.ellipse((x+2,y+4,x+6,y+8),fill=(22,12,10)); d.ellipse((x+9,y+4,x+13,y+8),fill=(22,12,10)); d.point((x+7,y+9),fill=(30,18,12)); [d.line((x+q,y+11,x+q,y+14),fill=(50,38,28)) for q in (5,7,10)]; d.arc((x,y,x+15,y+11),200,300,fill=(220,204,170))
add(np.asarray(im).astype(float))
# 15 flesh
n=tilenoise(64,(4,8,16),(1,.9,.5)); v=np.abs(n-.5)*2; add(col(n,(74,14,16),(176,58,48))+col(np.clip(1-v*7,0,1),(0,0,0),(70,30,40)))
# 16 stained glass
yy,xx=np.mgrid[:64,:64]; a=col(tilenoise(),(62,60,64),(96,92,94)); g=np.zeros((64,64)); C=np.array([(200,40,40),(40,80,210),(240,180,40),(40,160,90),(150,50,190)])
arch=(np.abs(xx-32)<20)&((yy>24)|((xx-32)**2+(yy-24)**2<400))&(yy<60); cell=((xx+yy)//8+((xx-yy+64)//8)*3+(yy//16))%5; a[arch]=C[cell[arch]]*1.1; g[arch]=1; lead=arch&(((xx+yy)%8==0)|((xx-yy)%8==0)|(xx==32)); a[lead]=(18,16,20); g[lead]=0; add(a,g,24)
# 17 ice 18 sand 19 grass
n=tilenoise(64,(4,8,16),(1,.7,.6)); v=np.abs(tilenoise(64,(4,8),(1,.6))-.5)*2; add(col(n,(70,120,160),(170,220,240))+col(np.clip(1-v*12,0,1),(0,0,0),(70,50,40)))
add(col(tilenoise(64,(8,16,32),(1,.6,.7)),(150,108,62),(214,170,110))+((np.sin((yy+3*np.sin(xx/64*12.566))/64*50.27)>.6)*-12)[...,None]); add(col(tilenoise(64,(8,16,32),(.6,.8,1)),(24,40,16),(86,116,44)))
# 20 dark cobble 21 marble
a=np.full((64,64,3),22.)
for r in range(4):
    x=(r%2)*8-8
    while x<64:
        w=int(R.integers(12,20)); k=R.integers(60,96); 
        for xx_ in range(x+1,x+w-1): 
            if xx_>=0: a[r*16+1:r*16+15,xx_%64]=np.array((k,k*.97,k*1.02))+R.normal(0,7,(14,1))
        if 0<=x<62 and x+w<=64: bevel(a,x+1,r*16+1,x+w-1,r*16+15,24)
        x+=w
add(a+(tilenoise()[...,None]-.5)*40)
n=tilenoise(64,(4,8,16),(1,.8,.6)); v=np.abs(n-.5)*2; a=col(np.clip(1-v*3,0,1),(34,62,48),(116,156,122)); bevel(a,0,0,64,64,30); add(a)
# 22 city windows
a=col(tilenoise(),(30,30,40),(46,44,56)); g=np.zeros((64,64))
for y in range(3,64,13):
    for x in range(3,64,10):
        on=R.random()<.42; c=np.array((255,206,120) if R.random()<.7 else (130,200,255)); a[y:y+8,x:x+6]=c*(.8+R.random()*.3) if on else (14,16,26); g[y:y+8,x:x+6]=on; a[y+4,x:x+6]*=.5
add(a,g,18)
# 23 neon sign
a=col(tilenoise(),(16,14,20),(30,26,36)); im=Image.fromarray(a.astype('u1')); d=ImageDraw.Draw(im); d.rectangle((5,5,58,58),outline=(255,60,150),width=2); m=Image.new('L',(64,64)); e=ImageDraw.Draw(m); e.rectangle((5,5,58,58),outline=255,width=2)
for q in (d,e):
    c=(80,240,255) if q is d else 255; q.line((16,18,16,46),fill=c,width=3); q.line((16,18,34,18),fill=c,width=3); q.line((25,18,25,46),fill=c,width=3); q.line((40,46,48,18),fill=c,width=3); q.line((36,32,50,32),fill=c,width=3)
add(np.asarray(im).astype(float),np.asarray(m)/255.)
# 24 flame (black = cut out), 25 light panel
a=np.zeros((64,64,3)); h=(63-yy)/63.; w=.30*np.sin(np.clip(h*1.02,0,1)*3.0)**.8*(1-h*.45)+.02; dx=np.abs((xx-31.5)/64+.07*np.sin(h*9)); f=np.clip(1-dx/w,0,1)*(h<.97); f[f<.12]=0; a=np.stack([np.clip(f*6,0,1)*255,np.clip(f*2.4-.1,0,1)*230,np.clip(f*2-1,0,1)*190],2); a[f==0]=0; T.append(a); G.append((f>0)*255.)
a=panel((90,90,92)); g=np.zeros((64,64)); a[8:56,6:58]=(255,250,232); g[8:56,6:58]=1; a[8:56:12,6:58]=(190,186,170); a[8:56,31:33]=(120,118,110); g[8:56,31:33]=.2; bevel(a,5,7,59,57,-50); add(a,g)
# 26 hazard, 27 leaves, 28 iron door
a=np.where((((xx+yy)//8)%2)[...,None],(206,160,30),(26,24,22)).astype(float); a*=.7+.5*tilenoise()[...,None]; add(a)
n=R.random((16,16)).repeat(4,0).repeat(4,1); add(col((n*.5+tilenoise(64,(8,16),(1,1))*.5),(12,26,12),(70,104,38))+R.normal(0,8,(64,64,1)))
a=scan(5,384,.8,1.4); a[:, ::16]*=.4
for y in (8,30,52): a[y:y+5]=(58,60,66); a[y]=(104,106,112); a[y+2,4::8]=(150,150,154)
add(a)
# 29 carpet 30 circuit 31 snow rock
a=col(tilenoise(64,(16,32),(1,1)),(104,14,20),(150,26,30)); a[:, :5]=(170,126,46); a[:,59:]=(170,126,46); a[:,5]=(70,10,12); a[(np.abs(xx-32)+np.abs(yy-32))==14]=(178,132,50); add(a)
a=np.full((64,64,3),(10,10,20.)); g=np.zeros((64,64)); a[::16]=(150,40,255); a[:, ::16]=(150,40,255); g[::16]=.9; g[:, ::16]=.9; add(a,g)
n=tilenoise(64,(4,8,16),(1,.8,.7)); add(np.where((n>.52)[...,None],col(n,(170,186,206),(246,250,255)),col(n,(50,54,66),(120,124,136))))
N=len(T); out=np.zeros((N*64,128,3),'u1')
for i,(t,g) in enumerate(zip(T,G)): out[i*64:i*64+64,:64]=np.clip(t,0,255); out[i*64:i*64+64,64:]=g[...,None]
import os; O='/root/w/v32/art/'; Image.fromarray(out).save(O+'tiles-32.png',optimize=True)
# skies: red = brightness towards the horizon colour, green = dark shapes, blue = stars and lights
S=np.zeros((5*128,256,3))
def ridge(seed,amp,base,fr=(2,5,11,23)):
    r=np.random.default_rng(seed); x=np.arange(256)/256*6.28318; return base+amp*sum(np.sin(x*f+r.random()*6.3)/f**.8 for f in fr)
y=np.arange(128)[:,None]; r=np.random.default_rng(3)
def cloud(seed): 
    global R; R=np.random.default_rng(seed); c=tilenoise(256,(4,8,16,32),(1,.7,.5,.3)); return c[:128]
for k in range(5):
    s=S[k*128:k*128+128]; s[...,0]=np.clip((y/127.)**1.6*.75+cloud(k+20)*(.5,.25,.85,.12,.35)[k]-.12,0,1)
    if k in(0,4): 
        for q,(a,b) in enumerate(((16,74),(12,94))): s[...,1]=np.maximum(s[...,1],(y>ridge(k*7+q,a,b,(3,7,13,29) if k==0 else (5,17,41,63)))*(.6+.4*q))
    if k==1:
        x=0
        while x<256: w=int(r.integers(6,18)); h=int(r.integers(40,104)); s[h:,x:x+w,1]=1; m=r.random((128-h,w))<.10; m[::2]=0; s[h:,x:x+w,2]=np.where(m[:, :s[h:,x:x+w].shape[1]],1,0); x+=w
    if k in(0,1,3,4): m=(r.random((128,256))<(.012 if k==3 else .004))&(s[...,1]==0); s[...,2]=np.maximum(s[...,2],m*r.random((128,256)))
    if k==3: q=(np.arange(256)[None]-170)**2+(y-44)**2; s[...,1]=np.where(q<26**2,.35,s[...,1]); s[...,0]=np.where(q<26**2,np.clip(.9-((np.arange(256)[None]-156)**2+(y-34)**2)/1500.,.05,1),s[...,0]); s[...,2]=np.where(q<26**2,0,s[...,2])
Image.fromarray((np.round(S*15)/15*255).astype('u1')).save(O+'sky-32.png',optimize=True)
c=Image.new('RGB',(8*132+520,4*132)); 
for i in range(N): c.paste(Image.fromarray(out[i*64:i*64+64,:64]).resize((128,128),0),(i%8*132,i//8*132))
c.paste(Image.open(O+'sky-32.png').resize((512,512*640//256*2//5)),(8*132+4,0)); c.save('/root/w/shots/tiles.png'); print(N,os.path.getsize(O+'tiles-32.png'),os.path.getsize(O+'sky-32.png'))
