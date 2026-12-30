"""32 more tiles (32-63) under v32's, and three more skies. Right half: glow, or the cut-out mask for sprites"""
import numpy as np; from PIL import Image,ImageDraw
R=np.random.default_rng(33); T=[];G=[]; yy,xx=np.mgrid[:64,:64]; PI=np.pi
def tn(s=64,f=(4,8,16),w=(1,.6,.4)):
    o=np.zeros((s,s))
    for q,k in zip(f,w):
        g=R.random((q,q)); i=np.arange(s)*q/s; a=i.astype(int); t=i-a; t=t*t*(3-2*t); b=(a+1)%q; r=g[a][:,a]*(1-t)[None]+g[a][:,b]*t[None]; r2=g[b][:,a]*(1-t)[None]+g[b][:,b]*t[None]; o+=k*(r*(1-t)[:,None]+r2*t[:,None])
    return (o-o.min())/(o.max()-o.min())
def col(n,a,b): a,b=np.array(a,float),np.array(b,float); return a+(b-a)*np.asarray(n,float)[...,None]
def add(a,g=None,n=16):
    a=np.clip(a,0,255).astype('u1'); T.append(np.asarray(Image.fromarray(a).quantize(n,method=2,dither=0).convert('RGB'))); G.append(np.zeros((64,64)) if g is None else np.clip(np.asarray(g,float),0,1)*255)
def bevel(a,x0,y0,x1,y1,k=38): a[y0:y0+2,x0:x1]+=k; a[y0:y1,x0:x0+2]+=k*.7; a[y1-2:y1,x0:x1]-=k; a[y0:y1,x1-2:x1]-=k*.7
def draw(f,bg=(0,0,0)):
    im=Image.new('RGB',(64,64),bg); m=Image.new('L',(64,64),0); f(ImageDraw.Draw(im),ImageDraw.Draw(m)); return np.asarray(im).astype(float),np.asarray(m)/255.
grain=lambda k:R.normal(0,k,(64,64,1))
# 32 road
a=col(tn(64,(16,32),(1,1)),(52,52,58),(78,78,84)); a[:,3:6]=(214,214,206); a[:,58:61]=(214,214,206); a[8:40,30:34]=(236,190,50); add(a)
# 33 lollipop swirl (round, centred) 34 cream over sponge 35 candy cane 36 chocolate with sprinkles
an=np.arctan2(yy-31.5,xx-31.5); r=np.hypot(yy-31.5,xx-31.5); s=((an/(2*PI)*4+r/16)%1); C=np.array([(255,96,160),(255,244,248),(120,220,255),(255,244,248)]); add(C[(s*4).astype(int)%4]*(1-.004*r[...,None])+0,None)
a=col(tn(64,(8,16,32),(1,1,1)),(226,168,98),(250,206,142)); d=26+6*np.sin(xx/64*2*PI*2)+4*np.sin(xx/64*2*PI*5+1); a[yy<d]=(255,158,204); a[(yy<d)&(yy>d-4)]=(232,118,176); a[(yy>42)&(yy<47)]=(255,240,226); add(a)
a=np.where((((xx+yy)//11)%2)[...,None],(236,44,66),(255,246,246)).astype(float); a[((xx+yy)%32<3)]=(255,200,206); add(a)
a=col(tn(),(74,40,24),(102,60,36)); im=Image.fromarray(a.astype('u1')); dr=ImageDraw.Draw(im)
for _ in range(46): x,y=R.integers(0,62,2); q=R.random()*PI; dr.line((x,y,x+4*np.cos(q),y+4*np.sin(q)),fill=((255,96,160),(255,220,80),(110,220,255),(250,250,250),(140,240,130))[R.integers(5)],width=2)
add(np.asarray(im).astype(float),None,24)
# 37 sea 38 coral 39 cloud
n=tn(64,(4,8,16),(1,.8,.5)); v=np.abs(n-.5)*2; add(col(n,(16,96,170),(40,160,210))+col(np.clip(1-v*7,0,1),(0,0,0),(170,90,40)))
n=tn(64,(8,16),(1,.8)); a=col(n,(196,62,84),(255,150,120)); a[(np.sin(xx/64*2*PI*8+2*np.sin(yy/64*2*PI*2))*np.sin(yy/64*2*PI*8))>.55]=(255,214,170); add(a)
n=tn(64,(4,8,16),(1,.6,.3)); add(col(np.round(n*5)/5,(176,200,236),(255,255,255)))
# 40 rainbow road (glows)
B=np.array([(255,60,70),(255,150,40),(255,230,60),(70,225,110),(60,170,255),(150,90,255)]); a=B[np.clip(xx*6//64,0,5)].astype(float); a*=(.80+.30*((yy//8+xx//11)%2))[...,None]; g=np.full((64,64),.62)
for _ in range(14): x,y=R.integers(2,61,2); a[y-1:y+2,x]=255; a[y,x-1:x+2]=255; g[y,x]=1
add(a,g,32)
# 41-43 toy blocks
for c,k in (((228,52,48),0),((48,120,226),1),((250,196,46),2)):
    a=np.full((64,64,3),c,float)+grain(3); bevel(a,0,0,64,64,46); w=(255,248,232)
    im=Image.fromarray(np.clip(a,0,255).astype('u1')); dr=ImageDraw.Draw(im); dr.rectangle((9,9,54,54),outline=w,width=3)
    if k==0: dr.polygon([(32,16),(47,46),(17,46)],fill=w); dr.polygon([(32,27),(39,42),(25,42)],fill=c)
    elif k==1: dr.ellipse((17,17,46,46),fill=w); dr.ellipse((25,25,38,38),fill=c)
    else: dr.polygon([(32+15*np.sin(q*PI/5)*(1 if q%2==0 else .45),32-15*np.cos(q*PI/5)*(1 if q%2==0 else .45)) for q in range(10)],fill=(200,70,40))
    add(np.asarray(im).astype(float))
# 44 wallpaper 45 corn / hay 46 barn 47 flower meadow
a=np.where(((xx//8)%2)[...,None],(142,190,214),(158,204,226)).astype(float); im=Image.fromarray(a.astype('u1')); dr=ImageDraw.Draw(im)
for x,y in ((16,14),(48,46)): dr.ellipse((x-6,y-6,x+6,y+6),fill=(255,240,190)); dr.ellipse((x-2,y-8,x+9,y+4),fill=(152,198,220))
for x,y in ((48,14),(16,46)): dr.polygon([(x+5*np.sin(q*PI/5)*(1 if q%2==0 else .45),y-5*np.cos(q*PI/5)*(1 if q%2==0 else .45)) for q in range(10)],fill=(255,224,130))
add(np.asarray(im).astype(float))
a=col(R.random((1,64)).repeat(64,0)*.6+tn(64,(16,32),(1,1))*.5,(136,92,26),(248,212,96)); add(a)
a=col(R.random((1,8)).repeat(8,1).repeat(64,0)*.5+tn()*.5,(150,30,26),(190,52,42)); a[:,::8]*=.6; im=Image.fromarray(a.astype('u1')); dr=ImageDraw.Draw(im); dr.rectangle((1,1,62,62),outline=(240,232,220),width=4); dr.line((3,3,60,60),fill=(240,232,220),width=4); dr.line((60,3,3,60),fill=(240,232,220),width=4); add(np.asarray(im).astype(float))
a=col(tn(64,(8,16,32),(.6,.8,1)),(62,138,44),(122,196,70))
for _ in range(16): x,y=R.integers(1,62,2); c=((255,255,255),(255,220,70),(255,120,150))[R.integers(3)]; a[y,x-1:x+2]=c; a[y-1:y+2,x]=c; a[y,x]=(250,180,40)
add(a,None,20)
# 48 gear (cut out) 49 brass panel
t=np.cos(an*10); m=(r<24+5.5*(t>0))&(r>5); a=col(tn(),(150,100,40),(214,160,74)); a[(r>13)&(r<19)&(np.cos(an*5)>-.3)]*=.35; a[r<10]*=1.15; a[(yy<31)&(r>22)]*=1.2; add(a,m)
a=col(tn(),(112,74,34),(160,112,54)); bevel(a,0,0,64,64,34)
for x in (6,57):
    for y in (6,31,57): a[y-1:y+2,x-1:x+2]=(232,190,110)
q=np.hypot(xx-32,yy-26); a[q<14]=(238,226,196); a[(q>=12)&(q<15)]=(70,44,20); im=Image.fromarray(np.clip(a,0,255).astype('u1')); dr=ImageDraw.Draw(im); dr.line((32,26,40,18),fill=(180,30,20),width=2); [dr.line((14,46+k*5,50,46+k*5),fill=(66,42,20),width=2) for k in range(3)]; add(np.asarray(im).astype(float))
# 50 tent 51 bulbs (beat light) 52 checker
a=np.where(((xx//16)%2)[...,None],(220,40,50),(250,238,214)).astype(float); a*=(.9+.1*tn())[...,None]; a[:7]=(246,200,70); add(a)
a=np.full((64,64,3),(150,24,40.)); g=np.zeros((64,64))
for x in range(4,64,12):
    for y in range(4,64,12): m=np.hypot(xx-x,yy-y); a[m<4]=(255,236,150); g[m<4]=1; a[(m>=4)&(m<5.5)]=(255,150,50)
add(a,g)
a=np.where(((xx//16+yy//16)%2)[...,None],(240,238,232),(28,26,32)).astype(float)+grain(3); add(a)
# 53 palm frond (cut out) 54 pine with snow
def frond(d,m):
    for q in (d,m):
        w=q is m
        for a0,l in ((-2.9,30),(-2.4,31),(-1.9,24),(-1.25,24),(-.75,31),(-.25,30)):
            px,py=32,24
            for k in range(1,9): x=32+np.cos(a0)*l*k/8; y=24+np.sin(a0)*l*k/8*.6+(k/8)**2*26; q.line((px,py,x,y),fill=255 if w else (52,130+k*6,44),width=max(2,8-k)); px,py=x,y
add(*draw(frond,(40,110,40)))
n=tn(64,(8,16,32),(1,1,.8)); a=col(n,(16,50,34),(48,104,62)); sn=((yy%16)<5+3*np.sin(xx/64*2*PI*4)); a[sn]=col(n,(190,210,236),(250,252,255))[sn]; add(a)
# 55 fish 56 ghost 57 bat (cut outs)
def fish(d,m):
    for q,w in ((d,0),(m,1)): q.polygon([(14,32),(2,18),(2,46)],fill=255 if w else (255,120,40)); q.ellipse((10,16,60,48),fill=255 if w else (255,160,50))
    d.rectangle((24,17,30,47),fill=(255,244,230)); d.rectangle((41,18,45,46),fill=(255,244,230)); d.ellipse((49,25,56,32),fill=(20,20,30)); d.polygon([(28,16),(40,16),(30,6)],fill=(255,120,40)); m.polygon([(28,17),(42,17),(30,6)],fill=255)
add(*draw(fish))
def ghost(d,m):
    for q,w in ((d,0),(m,1)):
        c=255 if w else (206,222,246); q.ellipse((12,4,52,46),fill=c); q.rectangle((12,24,52,54),fill=c)
        for x in (12,25,38): q.polygon([(x,53),(x+14,53),(x+7,63)],fill=c)
    d.rectangle((44,16,51,54),fill=(160,180,224)); d.ellipse((20,18,29,31),fill=(24,24,48)); d.ellipse((35,18,44,31),fill=(24,24,48)); d.ellipse((27,34,37,46),fill=(60,50,90))
add(*draw(ghost))
def bat(d,m):
    for q,w in ((d,0),(m,1)): c=255 if w else (34,26,48); q.polygon([(32,30),(18,14),(1,18),(8,28),(8,40),(17,34),(24,43),(32,38),(40,43),(47,34),(56,40),(56,28),(63,18),(46,14)],fill=c); q.ellipse((26,22,38,44),fill=c); q.polygon([(26,26),(27,15),(32,24),(37,15),(38,26)],fill=c)
    d.rectangle((28,28,30,30),fill=(255,190,60)); d.rectangle((34,28,36,30),fill=(255,190,60))
add(*draw(bat))
# 58 balloon 59 car tail (glow) 60 palm bark 61 cactus 62 planet 63 waterfall
a=B[(xx//11)%6].astype(float)*(1.05-.35*(yy/64))[...,None]; add(a,None,24)
a=np.full((64,64,3),(40,44,60.)); g=np.zeros((64,64)); a[6:24,8:56]=(20,26,40); a[8:13,10:54]=(80,110,150); a[30:46]=(56,62,84); a[33:41,3:16]=(255,40,40); a[33:41,48:61]=(255,40,40); g[33:41,3:16]=1; g[33:41,48:61]=1; a[36:42,25:39]=(230,230,220); a[52:]=(14,14,18); add(a,g)
a=col(tn(64,(16,32),(1,1)),(120,86,52),(170,128,82)); a[(yy+3*np.sin(xx/64*2*PI*2)).astype(int)%11<3]*=.6; add(a)
a=col(tn(64,(16,32),(1,1)),(44,112,56),(76,152,78)); a[:, ::9]=(24,70,40); a[4::12,4::9]=(240,240,200); add(a)
n=tn(64,(4,8,16),(1,.7,.5)); add(col(np.round((n*.4+.6*(.5+.5*np.sin(yy/64*2*PI*3+n*5)))*7)/7,(214,96,70),(255,214,150)))
a=col(np.clip(tn(64,(8,16),(1,1))*.3+R.random((1,64)).repeat(64,0)*.5+.3*np.abs(np.sin((yy+R.integers(0,64,(1,64)))/64*2*PI*2)),0,1),(70,150,200),(246,252,255)); add(a)
O='/root/w/v33/art/'; N=len(T); new=np.zeros((N*64,128,3),'u1')
for i,(t,g) in enumerate(zip(T,G)): new[i*64:i*64+64,:64]=t; new[i*64:i*64+64,64:]=g[...,None]
old=np.asarray(Image.open('/root/w/v32/art/tiles-32.png').convert('RGB')); out=np.vstack([old,new]); Image.fromarray(out).save(O+'tiles-33.png',optimize=True)
# skies 5 puffy clouds, 6 round hills with clouds, 7 nebula
S=np.zeros((3*128,256,3)); y=np.arange(128)[:,None]; X=np.arange(256)[None]; r3=np.random.default_rng(5)
def puffs(s,n,lo,hi):
    for _ in range(n):
        cx,cy=r3.integers(0,256),r3.integers(lo,hi); w=r3.integers(14,30)
        for k in range(7): x=cx+(k-3)*w/3.2; q=w*(.55-.1*abs(k-3)); dx=(X-x+128)%256-128; m=(dx**2+(y-cy+q*.35)**2<q*q)&(y<cy+3); s[...,0][m]=np.maximum(s[...,0][m],1-.35*np.clip((y-cy+q)/(q*1.6),0,1).repeat(256,1)[m])
s=S[:128]; s[...,0]=(y/127.)**1.8*.75; puffs(s,9,40,104)
s=S[128:256]; s[...,0]=(y/127.)**1.8*.7; puffs(s,6,30,84)
for a,b,q,ph in ((78,14,.35,0),(96,10,.75,2)): h=a+b*np.sin(X/256*2*PI*3+ph)*np.cos(X/256*2*PI*2+ph*2); m=y>h; s[...,1]=np.where(m,q,s[...,1])
s=S[256:]; R=np.random.default_rng(9); c=tn(256,(4,8,16,32),(1,.8,.6,.4))[:128]; s[...,0]=np.clip((c-.45)*2.0,0,1); s[...,2]=(r3.random((128,256))<.02)*r3.random((128,256))
so=np.array(Image.open('/root/w/v32/art/sky-32.png').convert('RGB')); q=so[128:256]; q[...,1:]=0; r9=np.random.default_rng(4); x=0
while x<256: w=int(r9.integers(6,17)); h=int(r9.integers(66,112)); q[h:,x:x+w,1]=255; m=r9.random((128-h,min(w,256-x)))<.12; m[::2]=0; q[h:,x:x+w,2]=m*255; x+=w
Image.fromarray(np.vstack([so,(np.round(np.clip(S,0,1)*15)/15*255).astype('u1')])).save(O+'sky-33.png',optimize=True)
c=Image.new('RGB',(8*132+520,4*132))
for i in range(N): c.paste(Image.fromarray(new[i*64:i*64+64,:64]).resize((128,128),0),(i%8*132,i//8*132))
c.paste(Image.fromarray((np.clip(S,0,1)*255).astype('u1')).resize((512,384),0),(8*132+4,0)); c.save('/root/w/shots/tiles.png'); print(N,out.shape,np.asarray(Image.open(O+'sky-33.png')).shape)
