import numpy as np; from PIL import Image
from scipy.ndimage import gaussian_filter as gf, sobel
D='/root/w/tex/'; N=512; rng=np.random.default_rng(7)
rd=lambda n,k: np.asarray(Image.open(f'{D}{n}_{k}.png').convert('RGB'),float)/255
def hn(h,s):  # height -> normal xy
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s; l=np.sqrt(dx*dx+dy*dy+1); return -dx/l,dy/l
def fbm(f0,oct=5,g=.55,seed=0):
    r=np.random.default_rng(seed); o=np.zeros((N,N)); a=1
    fx=np.fft.fftfreq(N)*N; R=np.hypot(*np.meshgrid(fx,fx))
    for i in range(oct):
        w=np.fft.fft2(r.normal(size=(N,N))); f=f0*2**i; b=np.exp(-((R-f)/(f*.45))**2); x=np.real(np.fft.ifft2(w*b)); o+=a*x/x.std(); a*=g
    o-=o.min(); return o/o.max()
def lay(n,ns=1,hs=0,sat=1,gain=1,hsign=1):
    d,nm,r=rd(n,'d'),rd(n,'n'),rd(n,'r'); ao=rd(n,'o')[...,0]; L=d.mean(2)
    nx,ny=(nm[...,0]*2-1)*ns,(nm[...,1]*2-1)*ns
    if hs: a,b=hn(gf(L,.7,mode='wrap')*hsign,hs); nx+=a; ny+=b
    d=L[...,None]+(d-L[...,None])*sat; d=d*gain*(.35+.65*ao[...,None]); return d,nx,ny,r[...,1]
S=[]
S.append(lay('wall.brick-red',1.5,1.2,.8,.95)); S.append(lay('wall.brick-white',1.8,1.5,1,1))
c=lay('wall.concrete',1.6,2.5,1,1); g=fbm(3,seed=3); st=gf(fbm(40,2,seed=5),(18,.6),mode='wrap'); st=(st-st.min())/np.ptp(st)
S.append((c[0]*(1-.35*np.clip(st*1.6-.55,0,1)*g)[...,None],c[1],c[2],c[3]))
S.append(lay('wall.plaster-white',1.5,3,1,1.05)); S.append(lay('wall.stone',2.2,3,.7,.95)); S.append(lay('floor.walnut',1.4,1,1,1.15))
# asphalt: dark, gravelly, cracked, with smooth patches where water sits
a=fbm(90,3,.8,seed=11); big=fbm(3,4,seed=12); cr=rd('floor.concrete','d').mean(2); cr=np.clip((gf(cr,6,mode='wrap')-gf(cr,.8,mode='wrap'))*9,0,1)
h=a*.5-cr*.8; nx,ny=hn(h,3.0); alb=(.16+.10*a+.05*big-.1*cr)[...,None]*np.array([1,1,1.04]); S.append((alb,nx,ny,.55+.4*a))
# painted steel plates: ribs, rivets, chips down to rust
y,x=np.mgrid[0:N,0:N]; p=128; h=np.ones((N,N)); ex=np.minimum(x%256,255-x%256); ey=np.minimum(y%256,255-y%256); e=np.minimum(ex,ey); h=np.clip(e/5,0,1)*1.0
for cx in range(16,256,32):
    for (u,v) in ((x%256,y%256),(y%256,x%256)):
        for s in (12,243): r2=(u-cx)**2+(v-s)**2; h+=np.clip(1-r2/20,0,1)**.5*.8
chip=fbm(9,6,.75,seed=21); edge=np.exp(-e/9.); rust=np.clip((chip+edge*.28-.63)*9,0,1); rr=fbm(30,4,.8,seed=22)
paint=np.array([.44,.45,.47])*(.82+.3*fbm(5,5,seed=23)[...,None]); ru=np.array([.42,.2,.09])*(.45+.9*rr[...,None]); alb=paint*(1-rust[...,None])+ru*rust[...,None]
drip=np.roll(gf(rust,(26,1.2),mode='wrap'),24,0); alb*=(1-.45*np.clip(drip*1.6,0,1))[...,None]*(np.clip(e/4,.25,1))[...,None]
nx,ny=hn(gf(h,.8,mode='wrap')*2-rust*.5+rust*rr*.8,1.1); S.append((alb,nx,ny,.32+.55*rust+.1*rr))
S.append(lay('floor.stone',1.5,3.5,.7,.8))
n1,n2,n3=fbm(2,6,.6,seed=31),fbm(7,5,.65,seed=32),fbm(26,4,.7,seed=33); eq=lambda z:(np.argsort(np.argsort(z.ravel()))/z.size).reshape(N,N)
S.append((np.stack([eq(n1),eq(n2),eq(n3)],2),0*n1,0*n1,n2))
A=np.concatenate([np.clip(s[0],0,1) for s in S]); B=np.concatenate([np.stack([np.clip(s[1]*.5+.5,0,1),np.clip(s[2]*.5+.5,0,1),np.clip(s[3],0,1)],2) for s in S])
import os; os.makedirs('/root/w/v30/art',exist_ok=True)
Image.fromarray((A*255).astype('uint8')).save('/root/w/v30/art/surf-a.webp',quality=80,method=6); Image.fromarray((B*255).astype('uint8')).save('/root/w/v30/art/surf-n.webp',quality=82,method=6)
k=len(S); W=Image.new('RGB',(256*k,512))
for i in range(k):
    for j,Q in enumerate((A,B)): W.paste(Image.fromarray((Q[i*N:i*N+N]*255).astype('uint8')).resize((256,256)),(i*256,j*256))
W.save(D+'sheet.png'); print(k)
