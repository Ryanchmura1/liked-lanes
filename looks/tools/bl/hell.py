import sys;sys.path.insert(0,'/home/user/tt/r2/bl');from lib import *
which=sys.argv[1];Q=float(sys.argv[2]) if len(sys.argv)>2 else 1
LN=24;pi=math.pi
def mats():
    mat('stone',(.16,.13,.12));mat('iron',(.2,.19,.2));mat('rock',(.14,.11,.1));mat('bone',(.42,.36,.3));mat('lava',emit=(1,.2,.025),k=5.5);mat('hot',emit=(1,.42,.1),k=26);mat('deck',(.17,.16,.16))
def skull(sc=1.):
    """original horned demon skull, faces -y, about 2 wide"""
    def f(p):
        q=p.copy();q[...,0]=np.abs(q[...,0]);d=ell(q,(0,.1,.45),(1.0,1.15,.95));d=smin(d,ell(q,(.42,-.72,.02),(.5,.42,.32)),.28);d=smin(d,ell(q,(0,-.75,-.5),(.5,.55,.42)),.3) # brow side, muzzle
        d=smin(d,cap3(q,(.12,-1.0,.62),(.85,-.72,.95),.17,.22),.16) # angry brow
        d=smax(d,-ell(q,(.4,-1.05,.28),(.3,.42,.21)),.09);d=smax(d,-ell(q,(.1,-1.28,-.28),(.09,.25,.2)),.05) # eyes, nose
        d=smax(d,-ell(q,(0,-1.0,-.86),(.42,.6,.16)),.06) # mouth
        j=smin(cap3(q,(.62,.05,-.75),(.3,-.95,-1.2),.18,.2),cap3(q,(0,-1.1,-1.24),(.35,-.95,-1.2),.2,.2),.18);d=smin(d,j,.12);d=smin(d,cap3(q,(.72,.0,.0),(.62,.05,-.75),.2,.17),.15)
        for i,(x,h) in enumerate(((.1,.2),(.24,.36),(.37,.22))):d=np.minimum(d,cap3(q,(x,-1.2+x*.25,-.72),(x,-1.24+x*.25,-.72-h),.065,.012));d=np.minimum(d,cap3(q,(x+.05,-1.18+x*.25,-1.06),(x+.05,-1.24+x*.25,-1.06+h*.8),.06,.012))
        P=[(.62,.0,1.05),(1.25,.05,1.5),(1.85,-.1,1.55),(2.25,-.45,1.95),(2.3,-.75,2.6)];R=[.34,.3,.24,.16,.02]
        for i in range(4):d=smin(d,cap3(q,P[i],P[i+1],R[i],R[i+1]),.08)
        return d+.018*np.sin(p[...,2]*23+p[...,0]*4)*np.clip((q[...,0]-.7)*2,0,1)
    return sdf('bone',f,(-2.6,-1.8,-1.7),(2.6,1.5,2.8),.05,.3)
def deck():
    for i in range(8):
        y=-10.5+i*3;box('deck',0,y,-.25,6.9,2.94,.4,.06)
        for s in(-1,1):
            box('iron',s*3.7,y,-.12,.62,2.7,.5,.08);cyl('iron',s*3.7,y,.16,.13,.1,n=8);cyl('iron',s*3.7,y+1,.16,.09,.08,n=8)
            if i%2==0:cyl('iron',s*4.02,y+.6,.35,.17,1.0,.0,n=8,rot=(0,s*.9,0))
    for s in(-1,1):box('iron',s*2.6,0,-.95,.8,24,1.,.08)
    for i in range(4):box('iron',0,-9+i*6,-.95,7.4,.7,.8,.08)
def chain(x,y,z0,z1,r=.22):
    n=int((z1-z0)/(r*2.5))
    for i in range(n):torus('iron',x,y,z0+i*r*2.5,r,r*.3,rot=(pi/2,0,(i%2)*pi/2),sc=(1,1,1),n=12,k=6).data.transform(Matrix.Identity(4))
def arch(y,w,h,z0,th,dp,m='stone'):
    """pointed gothic rib"""
    P=[];R=w*1.25;cx=R-w;a1=math.acos(cx/R)
    N=18
    for i in range(N+1):
        a=a1*i/N;P.append((-(R*math.cos(a)-cx),z0+h+R*math.sin(a),a))
    L=[((-w,y,z0),(-1,0,0),(0,1,0))]+[((x,y,z),(-math.cos(a),0,math.sin(a)),(0,1,0)) for x,z,a in P];RR=[((-x,y,z),(-A[0],0,A[2]),B) for ((x,_,z),A,B) in L]
    pr=[(0,-dp*.28),(th*.35,-dp*.5),(th,-dp*.5),(th,dp*.5),(th*.35,dp*.5),(0,dp*.28)]
    sweep(m,pr,L,cap=True);sweep(m,pr[::-1],RR,cap=True);return z0+h+R*math.sin(a1)
if which=='nave':
    s=reset();world((.05,.012,.01),.6);mats();deck()
    grid('lava',-11,11,-12,12,2,2,lambda x,y:(x,y,-3.2))
    for sd in(-1,1):
        # rocky banks breaking the lava
        grid('rock',0,1,-12,12,10,60,lambda u,y,sd=sd:(sd*(8.6+3.2*u+.6*nz(3+sd,math.cos(y*pi/12)*2,math.sin(y*pi/12)*2+u)),y,-3.9+u*2.5+1.1*nz(sd*7+u*2,math.cos(y*pi/12)*4,math.sin(y*pi/12)*4)))
        # wall with two bays
        for b in(-1,1):
            y=b*6
            box('stone',sd*13.6,y,7,1.2,12,22,.0)
            box('stone',sd*12.6,y-6*b*0-6+0,8,2.2,2.4,24,.18);box('iron',sd*11.9,y-6,3.0,1.6,2.9,1.0,.12);box('iron',sd*11.9,y-6,10.5,1.6,2.9,.8,.12)
            for k in range(3):box('iron',sd*11.35,y-6,-1+k*4.2+2.2,.3,.5,2.6,.06)
            for k in(-1,0,1):cyl('iron',sd*11.0,y-6+k*.95,3.0,.14,.2,n=8,rot=(0,pi/2,0))
            # niche: furnace slot
            for k in(-1,1):box('stone',sd*12.7,y+k*2.9,5,1.0,.7,14,.1)
            box('iron',sd*12.8,y,11.6,1.2,6.4,.9,.1)
            for k in range(5):box('iron',sd*12.75,y-2+k,6.4,.16,.2,9.6,.03)
        # molten fall on one bay, skull on the other
        fy=-6*sd;sy=6*sd
        grid('lava',-1,1,-3.4,11,3,12,lambda u,z,sd=sd,fy=fy:(sd*(12.6-.5*(1-u*u)),fy+u*2.2,z))
        k=skull();a=copy(k,(0,0,0));bpy.data.objects.remove(k);a.data.transform(Matrix.Translation((sd*11.0,sy,4.6))@Matrix.Rotation(-sd*pi*.2,4,'Z')@Matrix.Scale(2.0,4))
        for ey in(-1,1):
            c=Matrix.Rotation(-sd*pi*.2,4,'Z')@Vector((ey*.4*2.0,-.86*2.0,.28*2.0));xf(obj((lambda b:(bmesh.ops.create_uvsphere(b,u_segments=14,v_segments=10,radius=.3),b)[1])(bmesh.new()),'hot',smooth=True),(sd*11.0+c.x,sy+c.y,4.6+c.z))
        box('hot',sd*13,sy,5.5,.1,5,9,0)
        # braziers on the track edge
        for y in(-9,3):
            cyl('iron',sd*5.4,y,-1.2,.3,4,.18,n=10);cyl('iron',sd*5.4,y,1.1,.3,.9,.75,n=12);cyl('hot',sd*5.4,y,1.56,.62,.12,n=12)
            for q in range(6):
                an=q*pi/3;cyl('iron',sd*5.4+math.cos(an)*.72,y+math.sin(an)*.72,1.75,.07,.6,.0,n=6)
    for y in(-12+6,6):
        top=arch(y,11.2,7,-3,1.3,2.0)
        arch(y,10.4,7,-3,.5,.7,'iron')
        k=skull();a=copy(k);bpy.data.objects.remove(k);a.data.transform(Matrix.Translation((0,y-1.3,top-1.0))@Matrix.Scale(.95,4))
    arch(0,11.4,7,-3,.8,1.1);arch(12,11.4,7,-3,.8,1.1)
    # ridge beam and hanging chains
    box('iron',0,0,top+.6,1.4,24,1.2,.1)
    for x,y,z in((-6.5,-3,7),(7.2,9,6),(-7.5,8,8.5),(6.2,-9.5,8)):chain(x,y,z,17.5,.3)
    light('POINT',(0,-6,9),900,(1,.25,.1),1.5);light('POINT',(0,6,9),900,(1,.25,.1),1.5)
    finish('nave',LN,size=int(1536*Q),spp=int(160*Q),uvs=dict(stone=.11,iron=.2,rock=.14,deck=.145,lava=.09,bone=.3))
if which=='open':
    s=reset();world((.22,.05,.035),1.0);mats();deck()
    grid('lava',-60,60,-12,12,2,2,lambda x,y:(x,y,-5.5))
    random.seed(5)
    for sd in(-1,1):
        for i in range(9):
            y=random.uniform(-12,12);x=sd*random.choice((9,12,17,24,32,42))+random.uniform(-2,2);h=random.uniform(3,8)+abs(x)*.24*random.random();r=random.uniform(1.4,2.6)+abs(x)*.05;sh=random.random()*50
            if abs(x)-r*1.5<6:x=sd*(6+r*1.6);h*=.6
            def f(u,v,r=r,h=h,sh=sh,x=x,y=y):
                a=u*2*pi;k=(1-v)**.75*(1+.35*math.sin(v*7+sh));q=r*k*(1+.55*nz(math.cos(a)*1.3+sh,math.sin(a)*1.3,v*4,1,5));return(x+q*math.cos(a)+.6*v*math.sin(sh),y+q*math.sin(a),-6+h*v*1.35)
            grid('rock',0,1,0,.985,28,34,f)
        # half sunk iron pylon with chain to the deck
        box('iron',sd*7.2,-8*sd,-1,1.6,1.6,9,.15);box('iron',sd*7.2,-8*sd,3.9,2.2,2.2,.8,.15);cyl('iron',sd*7.2,-8*sd,5.2,.8,1.9,0,n=4);cyl('hot',sd*7.2,-8*sd,3.1,.9,.25,n=16)
        for q in range(9):
            t=q/8;torus('iron',sd*(6.4-2.2*t),-8*sd+t*2,2.6-2.6*t-1.2*math.sin(t*pi),.3,.09,rot=(pi/2*(q%2),.7*sd,0),n=12,k=6)
        for y in(-10,2):
            y+=sd*2;cyl('iron',sd*4.5,y,.3,.1,1.6,n=8);cyl('hot',sd*4.5,y,1.25,.17,.35,n=10);torus('iron',sd*4.5,y,1.25,.24,.04)
    light('SUN',(0,0,20),2.2,(1,.32,.2),.05,(math.radians(62),0,math.radians(200)))
    finish('open',LN,size=int(1280*Q),spp=int(160*Q),uvs=dict(stone=.11,iron=.2,rock=.12,deck=.145,lava=.06,bone=.3))
if which=='gate':
    s=reset();world((.1,.025,.02),.8);mats()
    k=skull();a=copy(k);bpy.data.objects.remove(k);a.data.transform(Matrix.Translation((0,0,15.5))@Matrix.Scale(5.2,4))
    for e in(-1,1):cyl('hot',e*2.1,-4.2,17.0,.75,.6,n=16,rot=(pi/2,0,0))
    for sd in(-1,1):
        box('stone',sd*8.6,.5,4,5,6,22,.3);box('iron',sd*8.6,-2.9,2,4,.9,.8,.1);box('iron',sd*8.6,-2.9,9,4,.9,.8,.1);box('stone',sd*17,2,7,12,5,30,.3);box('stone',sd*8.6,.5,15.3,6,7,1.6,.25)
        for q in range(3):cyl('iron',sd*(7.2+q*1.4),-2.9,5.5,.28,6,n=10);cyl('stone',sd*(13+q*4.5),1,24+q*2,2.2-q*.3,10,0,n=6)
        box('hot',sd*16,-.6,6,2.2,.2,9,0);box('hot',sd*20.5,-.6,6,1.2,.2,8,0)
        for q in(-1,0,1):box('iron',sd*16+q*.7,-.8,6,.18,.3,9.4,.03)
    box('stone',0,1.6,14,13,3,6,.2)
    for q in range(-3,4):cyl('iron',q*1.45,-.4,11.2,.34,2.6,0.02,n=8,rot=(pi,0,0))
    light('AREA',(0,-16,-2),3500,(1,.3,.08),14,(math.radians(110),0,0));light('POINT',(0,4,5),2500,(1,.25,.06),2)
    finish('gate',None,size=int(1024*Q),spp=int(160*Q),uvs=dict(stone=.11,iron=.2,rock=.12,bone=.12))
