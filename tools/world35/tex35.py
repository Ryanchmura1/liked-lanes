"""64 clean, sharp tiles (256 px) for every look but the big dots -> art/fine-35.webp. Top half colour, bottom half glow or cut-out mask. Same numbers as tiles-34.png"""
import numpy as np; from PIL import Image, ImageDraw
S=512; R=np.random.default_rng(35); yy,xx=np.mgrid[:S,:S].astype(float); U=(xx+.5)/S; V=(yy+.5)/S; PI=np.pi; T={}; G={}
def nz(f=(4,8,16),w=(1,.5,.25),ay=1):
    o=np.zeros((S,S))
    for q,k in zip(f,w):
        p=max(1,int(q*ay)); g=R.random((p,q)); X=U*q; Y=V*p; a=X.astype(int); b=Y.astype(int); t=X-a; u=Y-b; t=t*t*t*(t*(t*6-15)+10); u=u*u*u*(u*(u*6-15)+10); a1=(a+1)%q; b1=(b+1)%p; a%=q; b%=p
        o+=k*((g[b,a]*(1-t)+g[b,a1]*t)*(1-u)+(g[b1,a]*(1-t)+g[b1,a1]*t)*u)
    return (o-o.min())/(o.max()-o.min())
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def mx(a,b,t): t=np.asarray(t,float); return np.asarray(a,float)+(np.asarray(b,float)-np.asarray(a,float))*(t[...,None] if t.ndim==2 else t)
def put(i,a,g=None): T[i]=np.clip(a,0,255); G[i]=np.zeros((S,S)) if g is None else np.clip(g,0,1)*255
# blocks laid in rows: colour per block, soft worn edges, light from the upper left
def blocks(rows,cols,off,c0,c1,mort,gap=.012,round_=.03,var=.5,jit=0):
    r=np.floor(V*rows).astype(int); o=(r%2)*off; x=U*cols+o; c=np.floor(x).astype(int)%cols; fx=(x%1)/cols; fy=(V*rows%1)/rows; w,h=1/cols,1/rows; n=nz((8,16,32),(1,.6,.4)); e=.004*(n-.5)
    dx=np.minimum(fx,w-fx)-gap+e; dy=np.minimum(fy,h-fy)-gap+e; d=np.where((dx<round_)&(dy<round_),round_-np.hypot(np.minimum(dx-round_,0),np.minimum(dy-round_,0)),np.minimum(dx,dy)); m=ss(0,.006,d); k=R.random((rows,cols))[r,c]
    a=mx(c0,c1,np.clip(k*var+n*(1-var),0,1)); hi=ss(.022,.004,np.minimum(fx-gap,fy-gap)); lo=ss(.022,.004,np.minimum(w-fx-gap,h-fy-gap)); a=a*(1+.22*hi-.24*lo)[...,None]; return mx(mort,a,m)
def lines(p,w): return ss(w,w*.5,np.abs((p+.5)%1-.5))
def rr(cx,cy,w,h,r): qx=np.abs(U-cx)-w+r; qy=np.abs(V-cy)-h+r; return np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r
A=lambda d,w=.004: ss(w,-w,d)
def vein(f,w,k): return ss(k,0,np.abs(nz(f,w)-.5)*2)
def poly(pts,s=S):
    im=Image.new('L',(s,s)); ImageDraw.Draw(im).polygon([(x*s,y*s) for x,y in pts],fill=255); return np.asarray(im)/255.
def star(cx,cy,r,q=.45,n=5): return poly([(cx+r*np.sin(i*PI/n)*(1 if i%2==0 else q),cy-r*np.cos(i*PI/n)*(1 if i%2==0 else q)) for i in range(2*n)])
n0=nz(); fine=nz((32,64,128),(1,.7,.5)); grit=(fine-.5)[...,None]
put(0,blocks(8,4,.5,(142,62,44),(196,98,66),(98,78,66))+grit*24)
put(1,blocks(6,3,.5,(168,146,112),(206,184,146),(118,100,78),.008)+grit*18)
put(2,blocks(2,2,0,(196,196,192),(224,224,218),(140,140,138),.006,.008,.3)+grit*8)
put(3,mx((138,138,132),(178,176,168),nz((3,6,12,48),(1,.6,.4,.2)))*(1-.35*lines(U*1,.006)-.35*lines(V*1,.006))[...,None]+grit*14)
put(4,blocks(4,2,.5,(196,168,118),(228,202,150),(146,120,82),.007,.02)+grit*16)
def planks(c0,c1,n=4,ax=0):
    P,Q=(U,V) if ax==0 else (V,U); r=np.floor(Q*n).astype(int); g=nz((3,6,12),(1,.7,.5),12) if ax==0 else nz((3,6,12),(1,.7,.5),12).T; k=R.random(n)[r]; a=mx(c0,c1,np.clip(.45*k+.55*g,0,1)); e=(Q*n)%1; return a*(1-.62*ss(.05,.01,np.minimum(e,1-e))+.12*ss(.14,.06,e)*ss(.03,.06,e))[...,None]
put(5,planks((120,78,44),(186,130,80)))
put(6,mx((44,44,52),(72,72,80),nz((8,32,64,128),(.6,.6,.8,.8)))+grit*16)
n=nz((3,6,12,24),(1,.8,.6,.4)); put(7,mx((92,104,112),(176,92,52),ss(.42,.6,n))*(1-.5*lines(U*2,.01)-.4*lines(V*2,.01))[...,None]+grit*20)
put(8,blocks(8,8,0,(196,204,204),(228,234,232),(122,130,130),.008,.012,.6))
a=blocks(3,2,0,(108,114,122),(140,146,152),(52,56,64),.008,.02,.4); g=np.zeros((S,S))
for x,y,c in ((.25,.17,(90,240,190)),(.75,.5,(90,200,255)),(.25,.83,(255,180,70))):
    m=A(rr(x,y,.15,.08,.02)); a=mx(a,(18,24,34),m)
    for i in range(4): q=A(rr(x-.13+R.random()*.08+.04,y-.05+i*.033,.05+R.random()*.03,.007,.006),.002); a=mx(a,c,q); g+=q
put(9,a,g)
a=mx((36,40,52),(56,60,74),n0); g=np.zeros((S,S))
for i in range(3):
    for j in range(2):
        cx,cy=.25+j*.5,.17+i*.333; a=mx(a,(16,18,28),A(rr(cx,cy,.21,.135,.02))); 
        for q in range(9):
            c=((255,96,80),(90,220,255),(255,206,80),(120,255,150))[R.integers(4)]; m=A(rr(cx-.16+R.random()*.3,cy-.1+R.integers(0,5)*.05,.012+R.random()*.03,.008,.007),.002); a=mx(a,c,m); g+=m
put(10,a,g)
a=mx((86,88,96),(116,118,126),n0); p=np.floor(V*8)%2*.5; h=A(np.hypot(((U*8+p)%1-.5)/1.7,(V*8%1-.5))-.24,.03); put(11,mx(a,(22,22,28),h)*(1+.25*A(np.abs((V*8)%1-.22)-.05,.05)*(1-h))[...,None])
v=nz((4,8,16),(1,.6,.3)); w=np.abs(v-.5)*2; put(12,mx((62,14,16),(110,26,18),n0)+mx((0,0,0),(170,110,20),ss(.30,.02,w))+mx((0,0,0),(20,110,60),ss(.09,0,w)),ss(.36,.04,w))
w=np.abs(nz((4,8,16),(1,.6,.3))-.5)*2; put(13,mx((34,74,30),(168,240,80),ss(.55,.05,w)),.15+.6*ss(.45,.05,w))
a=mx((62,50,42),(92,76,62),n0); 
for r in range(4):
    for c in range(-1,4):
        cx=(c+.5+(r%2)*.5)/4; cy=(r+.46)/4; k=R.random()*.16+.92; m=np.maximum(A(np.hypot((U-cx)/1.1,V-cy)-.085),A(rr(cx,cy+.075,.05,.035,.015))); a=mx(a,np.array((214,198,164))*k,m); a=a*(1-.25*m*ss(cy-.05,cy+.12,V))[...,None]
        for q in (-.036,.036): a=mx(a,(34,24,24),A(np.hypot(U-cx-q,V-cy-.01)-.024))
        a=mx(a,(34,24,24),A(rr(cx,cy+.045,.007,.013,.004))); 
        for q in (-.022,0,.022): a=mx(a,(60,46,40),A(rr(cx+q,cy+.092,.003,.014,.002),.002))
put(14,a)
w=np.abs(nz((4,8,16),(1,.7,.4))-.5)*2; put(15,mx((96,20,26),(196,72,66),n0)+mx((0,0,0),(60,40,44),ss(.16,0,w)))
# stained glass
arch=np.where(V>.36,np.abs(U-.5)-.32,np.hypot(U-.5,V-.36)-.32); arch=np.maximum(arch,V-.95); a=mx((92,90,98),(126,122,126),n0); C=np.array([(222,58,58),(60,110,230),(250,196,70),(60,180,120),(168,80,214)]); cx=np.floor((U+V)*6).astype(int); cy=np.floor((U-V+1)*6).astype(int); cell=C[(cx*2+cy*3)%5]; ld=np.maximum(lines((U+V)*6,.07),lines((U-V)*6,.07)); m=A(arch); a=mx(a,cell*(.9+.25*n0)[...,None],m); a=mx(a,(26,22,30),np.maximum(ld*m,A(np.abs(arch)-.018))); put(16,a,m*(1-ld))
w=np.abs(nz((3,6,12),(1,.6,.35))-.5)*2; put(17,mx((116,180,222),(190,232,248),nz((3,6,12),(1,.6,.3)))+mx((0,0,0),(54,34,20),ss(.08,0,w)))
rip=np.sin((V*7+.5*np.sin(U*2*PI)*.5+.12*np.sin(U*4*PI+1))*2*PI); put(18,mx((214,160,96),(240,194,130),.5+.32*rip+.3*(n0-.5))+grit*12)
def grass(c0,c1): g=nz((24,48,96),(1,.8,.6),.35); return mx(c0,c1,np.clip(.5*nz((3,6),(1,.6))+.65*(g-.1),0,1))
put(19,grass((44,92,40),(128,178,72)))
put(20,blocks(4,3,.5,(86,82,100),(132,126,142),(44,40,54),.012,.045,.6)+grit*20)
w=np.abs(nz((3,6,12,24),(1,.6,.4,.2))-.5)*2; put(21,(mx((206,214,208),(240,242,236),n0)-mx((0,0,0),(80,64,70),ss(.09,0,w)))*(1-.3*lines(U,.004)-.3*lines(V,.004))[...,None])
a=mx((34,36,54),(46,48,68),n0); g=np.zeros((S,S)); W=[(255,214,136),(255,190,120),(150,212,255),(255,236,190)]
for r in range(5):
    for c in range(6):
        cx,cy=(c+.5)/6,(r+.5)/5; m=A(rr(cx,cy,.052,.062,.006),.002); on=R.random()<.45; q=(np.array(W[R.integers(4)])*(.8+.25*R.random()))[None,None]*(1.1-.5*(V-cy+.06)/.12)[...,None] if on else mx((18,22,38),(36,46,72),ss(cy+.06,cy-.06,V)); a=mx(a,q,m); g+=m*on; a=mx(a,(24,24,38),A(rr(cx,cy,.002,.06,.001),.002)*m*.8)
put(22,a,g)
def stroke(segs,w):
    d=np.full((S,S),9.)
    for x0,y0,x1,y1 in segs: dx,dy=x1-x0,y1-y0; t=np.clip(((U-x0)*dx+(V-y0)*dy)/(dx*dx+dy*dy+1e-9),0,1); d=np.minimum(d,np.hypot(U-x0-t*dx,V-y0-t*dy))
    return d-w
f=np.abs(rr(.5,.5,.42,.42,.08))-.012; q=stroke([(.25,.72,.25,.28),(.25,.28,.52,.28),(.38,.28,.38,.72),(.62,.72,.76,.28),(.57,.5,.8,.5)],.02); a=mx((22,20,32),(34,30,46),n0); a=a+np.array((120,20,60))*(np.exp(-np.maximum(f,0)*28)*.8)[...,None]+np.array((20,90,110))*(np.exp(-np.maximum(q,0)*28)*.8)[...,None]; a=mx(a,(255,130,190),A(f)); a=mx(a,(170,250,255),A(q)); put(23,a,np.maximum(A(f),A(q)))
h=1-V; w=.30*np.sin(np.clip(h*1.02,0,1)*3.0)**.8*(1-h*.45)+.015; f=np.clip(1-np.abs(U-.5+.07*np.sin(h*9))/w,0,1)*(h<.97); put(24,np.stack([255*np.ones_like(f),np.clip(.25+f*1.1,0,1)*235,np.clip(f*1.9-.75,0,1)*200],2),ss(.02,.09,f))
a=mx((110,112,118),(132,134,140),n0); m=A(rr(.5,.5,.42,.40,.03)); a=mx(a,(255,250,236),m); s_=np.maximum(lines(U*2+.0,.012)*1.,lines(V*4,.02))*m; a=mx(a,(200,196,186),s_); put(25,a,m*(1-.6*s_))
put(26,mx((40,38,44),(246,196,52),A(np.abs(((U+V)*4)%1-.5)-.25,.012))*(.88+.2*n0)[...,None])
a=np.full((S,S,3),(34,72,38.)); 
for k in range(420):
    x,y=R.random(2); an=R.random()*2*PI; l=.030+R.random()*.022; t=k/420; c=np.array((52,104,46))*(1-t)+np.array((136,190,84))*t; c=c*(.9+.2*R.random())
    dx=(U-x+.5)%1-.5; dy=(V-y+.5)%1-.5; u=dx*np.cos(an)+dy*np.sin(an); v=-dx*np.sin(an)+dy*np.cos(an); a=mx(a,c,A(np.abs(v)-l*.42*np.clip(1-(u/l)**2,0,1)+(np.abs(u)>l)*1.))
put(27,a)
a=planks((92,60,42),(142,98,66),4,1); 
for y in (.2,.8):
    a=mx(a,(66,68,80),A(np.abs(V-y)-.045)); a=mx(a,(110,112,124),A(np.abs(V-y+.04)-.004))
    for i in range(8): a=mx(a,(170,172,184),A(np.hypot(U-(i+.5)/8,V-y)-.012))
put(28,a)
a=mx((150,28,40),(182,42,52),fine); a=mx(a,(226,178,88),np.maximum(A(np.abs(np.abs(U-.5)-.42)-.018),A(np.abs(np.abs(U-.5)-.375)-.005))); d=np.abs(U-.5)+np.abs(V-.5); a=mx(a,(226,178,88),np.maximum(A(np.abs(d-.24)-.010),A(d-.06))); a=mx(a,(116,18,34),A(np.abs(d-.17)-.03)); put(29,a)
l=np.maximum(lines(U*4,.03),lines(V*4,.03)); put(30,mx((14,12,28),(190,110,255),l),l)
n=nz((3,6,12,24),(1,.7,.5,.3)); put(31,mx(mx((86,94,116),(138,146,166),fine),mx((214,228,246),(252,254,255),n),ss(.44,.50,n)))
# 32 road ... 40 rainbow
a=mx((62,62,72),(84,84,94),nz((16,64,128),(.6,1,1))); a=mx(a,(236,236,230),A(np.abs(np.abs(U-.5)-.43)-.018)); a=mx(a,(250,200,66),A(rr(.5,.38,.022,.25,.004))); put(32,a)
an=np.arctan2(V-.5,U-.5); r=np.hypot(V-.5,U-.5); s=(an/(2*PI)*3+r*3.2)*2; C=np.array([(255,92,158),(255,248,250),(110,212,255),(255,248,250)],float); k=np.floor(s*2).astype(int); t=ss(.93,1.,(s*2)%1); a=mx(C[k%4],C[(k+1)%4],t); put(33,a*(1.06-.28*r)[...,None]+90*np.array((1,1,1))*(np.exp(-((U-.34)**2+(V-.3)**2)*60)*.6)[...,None])
d=.42+.07*np.sin(U*4*PI)+.045*np.sin(U*10*PI+1); a=mx((232,174,104),(252,212,150),nz((16,32,64),(1,1,1))); a=mx(a,(255,250,240),A(np.abs(V-.72)-.035)); a=a*(1-.3*ss(d+.06,d,V))[...,None]; c=mx((255,150,200),(255,186,220),ss(0,.3,V)); c=c+70*np.array((1,1,1))*(np.exp(-((V-d+.05)/.012)**2)*.7)[...,None]; put(34,mx(a,c,A(V-d)))
p=((U+V)*3)%1; a=mx((255,250,250),(232,40,66),A(np.abs(p-.5)-.25,.012)); put(35,mx(a,(255,120,140),A(np.abs(p-.12)-.02,.01)*.8))
a=mx((88,48,30),(116,68,44),n0)*(1-.35*np.maximum(lines(U*2,.02),lines(V*2,.02)))[...,None]
for _ in range(64):
    x,y=R.random(2); q=R.random()*PI; dx=(U-x+.5)%1-.5; dy=(V-y+.5)%1-.5; u=dx*np.cos(q)+dy*np.sin(q); v=-dx*np.sin(q)+dy*np.cos(q); m=np.hypot(np.maximum(np.abs(u)-.022,0),v)-.009; a=a*(1-.35*A(m-.006,.008))[...,None]; a=mx(a,((255,104,166),(255,222,90),(120,226,255),(255,255,255),(150,246,140))[R.integers(5)],A(m,.002))
put(36,a)
w=np.abs(nz((3,6,12),(1,.6,.3))-.5)*2; w2=np.abs(nz((4,8),(1,.5))-.5)*2; put(37,mx((20,112,190),(48,176,222),n0)+mx((0,0,0),(150,80,40),ss(.10,.01,w))+mx((0,0,0),(50,40,20),ss(.08,0,w2)))
a=mx((226,84,102),(255,156,126),nz((3,6,12),(1,.6,.3)))
for i in range(6):
    for j in range(6): cx,cy=(i+.5+(j%2)*.5)/6%1,(j+.5)/6; q=np.hypot((U-cx+.5)%1-.5,(V-cy+.5)%1-.5); a=mx(a,(255,220,184),A(q-.026)); a=mx(a,(200,66,92),A(q-.011))
put(38,a)
put(39,mx((206,222,246),(255,255,255),nz((3,6,12),(1,.5,.25))))
B=np.array([(255,64,84),(255,158,44),(255,232,72),(72,232,124),(64,170,255),(164,96,255)],float); a=B[np.clip((U*6).astype(int),0,5)]; a=mx(a*.80,a,((np.floor(V*4)+np.floor(U*6))%2)); e=np.maximum(lines(U*6,.03),lines(V*4,.02)); a=mx(a,(255,255,255),e*.55); g=.42+.3*e; 
for _ in range(9): x,y=R.random(2)*.9+.05; m=star(x,y,.03,.22,4); a=mx(a,(255,255,255),m); g=np.maximum(g,m)
put(40,a,g)
# 41-43 toy blocks
for i,(c,k) in enumerate((((232,56,54),0),((46,128,234),1),((252,196,52),2))):
    e=np.minimum(np.minimum(U,1-U),np.minimum(V,1-V)); a=mx(np.array(c)*1.0,np.array(c)*1.10+8,1-V); a=a*(1-.30*ss(.05,.0,np.minimum(1-U,1-V))+.0)[...,None]+60*ss(.05,.01,np.minimum(U,V))[...,None]; w=(255,250,238); a=mx(a,w,A(np.abs(rr(.5,.5,.34,.34,.06))-.022))
    if k==0: a=mx(a,w,np.maximum(0,poly([(.5,.27),(.72,.70),(.28,.70)])-poly([(.5,.43),(.60,.63),(.40,.63)])))
    elif k==1: a=mx(a,w,A(np.abs(np.hypot(U-.5,V-.5)-.165)-.05))
    else: a=mx(a,(216,78,44),star(.5,.52,.24))
    put(41+i,a)
a=mx((150,202,226),(166,214,234),A(np.abs((U*4)%1-.5)-.25,.02)); 
for x,y in ((.25,.22),(.75,.72)): a=mx(a,(255,246,206),A(np.maximum(np.hypot(U-x,V-y)-.09,-(np.hypot(U-x-.045,V-y+.025)-.075))))
for x,y in ((.75,.22),(.25,.72)): a=mx(a,(255,230,140),star(x,y,.075))
put(44,a)
put(45,mx((176,124,40),(255,222,116),np.clip(nz((32,64),(1,.6),.12)*.8+.2*n0,0,1)))
a=planks((168,40,34),(206,62,50),5,1); m=np.maximum(np.maximum(A(np.minimum(np.minimum(U,1-U),np.minimum(V,1-V))-.07),A(np.abs(U-V)*.707-.035)),A(np.abs(U+V-1)*.707-.035)); a=a*(1-.35*np.maximum(A(np.abs(U-V)*.707-.05,.02),A(np.abs(U+V-1)*.707-.05,.02)))[...,None]; put(46,mx(a,(250,244,232),m))
a=grass((74,154,56),(148,214,84))
for _ in range(22):
    x,y=R.random(2)*.92+.04; c=((255,255,255),(255,226,90),(255,140,170),(200,160,255))[R.integers(4)]
    for q in range(5): a=mx(a,c,A(np.hypot(U-x-.013*np.cos(q*1.2566),V-y-.013*np.sin(q*1.2566))-.009,.002))
    a=mx(a,(255,190,60),A(np.hypot(U-x,V-y)-.006,.002))
put(47,a)
t=np.tanh(np.cos(an*10)*3)*.5+.5; d=np.maximum(r-(.38+.09*t),.08-r); a=mx((190,132,56),(238,188,96),n0*.5+.5*(1-V)); sp=np.maximum(np.abs(r-.25)-.05,-(np.cos(an*5)*.5+.12)*.2); a=mx(a,(74,46,26),A(sp)); a=a*(1-.35*ss(.03,0,-d))[...,None]; put(48,a,A(d,.003))
e=np.minimum(np.minimum(U,1-U),np.minimum(V,1-V)); a=mx((150,102,48),(200,148,78),nz((4,8,32),(1,.5,.4)))*(1-.4*ss(.03,0,e))[...,None]
for x in (.08,.92):
    for y in (.08,.5,.92): q=np.hypot(U-x,V-y); a=mx(a,(246,210,140),A(q-.022)); a=mx(a,(120,78,36),A(np.abs(q-.024)-.004))
q=np.hypot(U-.5,V-.4); a=mx(a,(250,242,220),A(q-.21)); a=mx(a,(96,60,30),A(np.abs(q-.215)-.02))
for i in range(12): c,s=np.cos(i*PI/6),np.sin(i*PI/6); a=mx(a,(70,50,40),A(stroke([(.5+c*.16,.4+s*.16,.5+c*.185,.4+s*.185)],.004),.002))
a=mx(a,(206,44,36),A(stroke([(.5,.4,.60,.29)],.010))); a=mx(a,(70,46,30),A(q-.02)); put(49,a)
a=mx((255,246,226),(228,44,58),A(np.abs((U*2)%1-.5)-.25,.008))*(.90+.14*np.abs(np.sin(U*4*PI)))[...,None]; put(50,mx(a,(252,206,84),A(V-.1)))
a=np.full((S,S,3),(156,26,46.)); g=np.zeros((S,S)); q=np.hypot((U*5)%1-.5,(V*5)%1-.5); a=mx(a,(255,170,70),ss(.44,.26,q)*.8); a=mx(a,(255,246,196),A(q-.24,.02)); put(51,a,ss(.42,.2,q))
put(52,mx((34,32,42),(246,244,238),((np.floor(U*4)+np.floor(V*4))%2))*(1-.10*np.maximum(lines(U*4,.02),lines(V*4,.02)))[...,None])
m=np.zeros((S,S)); a=np.full((S,S,3),(48,130,52.))
for a0,l in ((-2.9,.47),(-2.4,.49),(-1.9,.38),(-1.25,.38),(-.75,.49),(-.25,.47)):
    P=[(.5+np.cos(a0)*l*k/8,.375+np.sin(a0)*l*k/8*.6+(k/8)**2*.4) for k in range(9)]
    for k in range(8): d=stroke([(*P[k],*P[k+1])],.055*(1-k/9)); a=mx(a,(56+k*8,146+k*9,58),A(d)); m=np.maximum(m,A(d))
put(53,a,m)
a=np.full((S,S,3),(226,120,160.))
for k in range(520):
    x,y=R.random(2); an=R.random()*2*PI; l=.026+R.random()*.02; t=k/520; c=np.array((236,136,172))*(1-t)+np.array((255,222,232))*t; c=c*(.93+.12*R.random()); dx=(U-x+.5)%1-.5; dy=(V-y+.5)%1-.5; u=dx*np.cos(an)+dy*np.sin(an); v=-dx*np.sin(an)+dy*np.cos(an); a=mx(a,c,A(np.hypot(u,v*1.35)-l*.62))
put(53,a)
sn=(V*4)%1-(.36+.14*np.sin(U*6*PI+np.floor(V*4)*2)); a=mx((26,82,60),(66,136,86),nz((16,32,64),(1,.7,.5),.4)); a=a*(1-.35*ss(.12,0,sn)*(sn>0))[...,None]; put(54,mx(a,mx((214,230,250),(255,255,255),n0),A(sn,.03)))
# 55 fish 56 ghost 57 bat
b=np.hypot((U-.55)/.39,(V-.5)/.25)-1; tl=poly([(.24,.5),(.03,.27),(.09,.5),(.03,.73)]); fn=poly([(.42,.28),(.68,.30),(.48,.10)]); m=np.maximum(np.maximum(A(b,.012),tl),fn); a=mx((255,122,40),(255,186,70),1-V)
for x,w in ((.42,.045),(.68,.035)): a=mx(a,(255,250,240),A(np.abs(U-x-.05*np.cos((V-.5)*6))-w)*A(b,.012))
a=mx(a,(255,255,255),A(np.hypot(U-.81,V-.44)-.052)); a=mx(a,(24,24,40),A(np.hypot(U-.825,V-.44)-.03)); put(55,a,m)
bd=np.where(V<.38,np.hypot(U-.5,V-.38)-.31,np.abs(U-.5)-.31); hem=V-(.88+.055*np.cos(U*6*PI/.62*.62*1.6)); m=A(np.maximum(bd,hem)); a=mx((186,204,240),(248,252,255),ss(.95,.1,V))*(1-.14*ss(.55,.85,U))[...,None]
for x in (.39,.62): a=mx(a,(36,34,66),A(np.hypot((U-x)/.75,V-.38)-.072))
a=mx(a,(66,56,100),A(np.hypot((U-.505)/.8,V-.61)-.075)); put(56,a,m)
m=np.maximum(poly([(.5,.45),(.30,.20),(.02,.28),(.12,.44),(.12,.62),(.27,.52),(.38,.68),(.5,.58),(.62,.68),(.73,.52),(.88,.62),(.88,.44),(.98,.28),(.70,.20)]),np.maximum(A(np.hypot(U-.5,(V-.5)/1.4)-.1),poly([(.41,.42),(.42,.24),(.5,.37),(.58,.24),(.59,.42)]))); a=mx((42,32,60),(74,58,98),1-V)
for x in (.455,.545): a=mx(a,(255,206,80),A(np.hypot(U-x,V-.46)-.02))
put(57,a,m)
a=B[(np.floor(U*6)).astype(int)%6]; put(58,a*(1.12-.4*V)[...,None]+50*np.exp(-((U*6%1-.35)/.12)**2)[...,None])
a=mx((52,58,82),(84,92,122),1-V); a=mx(a,(22,30,52),A(rr(.5,.24,.38,.14,.05))); a=mx(a,(120,160,210),A(np.abs(U+V*.6-.62)-.04)*A(rr(.5,.24,.37,.13,.05))*.6); g=np.zeros((S,S))
for x in (.155,.845): m=A(rr(x,.58,.10,.055,.025)); a=mx(a,(255,70,64),m); g+=m
a=mx(a,(240,240,232),A(rr(.5,.62,.12,.045,.01))); a=mx(a,(22,24,36),A(.82-V)); put(59,a,g)
a=mx((136,98,62),(192,148,100),nz((16,32),(1,1))); q=(V*6+.06*np.sin(U*4*PI))%1; put(60,a*(1-.45*ss(.22,0,q)+.12*ss(.3,.5,q)*ss(.9,.6,q))[...,None])
q=np.abs((U*7)%1-.5)*2; a=mx((92,176,96),(42,120,66),q**2); sp=A(np.hypot(((U*7)%1-.5)/7,(((V*6)+.5*(np.floor(U*7)%2))%1-.5)/6)-.009,.003); put(61,mx(a,(250,250,214),sp))
n=nz((3,6,12),(1,.6,.4)); q=.5+.5*np.sin(V*6*PI+n*4); put(62,mx((222,104,82),(255,220,168),np.clip(.6*q+.45*(n-.1),0,1)))
f=nz((24,48),(1,.7),.12); put(63,mx((84,170,222),(250,254,255),np.clip(f*1.15-.05,0,1)))
K=256; out=np.zeros((2048,4096,3),'u1')
for i in range(64):
    x,y=i%16*K,i//16*K; out[y:y+K,x:x+K]=np.asarray(Image.fromarray(T[i].astype('u1')).resize((K,K),Image.BOX)); out[1024+y:1024+y+K,x:x+K]=np.asarray(Image.fromarray(G[i].astype('u1')).resize((K,K),Image.BOX))[...,None]
import os; O='/root/w/v35/art/fine-35.webp'; Image.fromarray(out).save(O,quality=88,method=6); print(os.path.getsize(O)); Image.fromarray(out[:1024]).resize((2048,512),Image.LANCZOS).save('/root/w/shots/sheet.png')
