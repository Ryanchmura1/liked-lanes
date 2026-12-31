import sys;sys.path.insert(0,'/home/user/tt/r2/bl');from lib import *
# a sunny block of impossible architecture under the track: stairs, arches, towers, pools
Q=float(sys.argv[1]) if len(sys.argv)>1 else 1;pi=math.pi;R=random.Random(11);s=reset();world((.55,.7,1.),.9)
for n,c in dict(coral=(.9,.32,.24),pink=(.95,.6,.6),cream=(.95,.86,.7),sun=(.98,.66,.16),teal=(.08,.5,.52),navy=(.08,.12,.34),white=(.92,.92,.9),leaf=(.2,.5,.2)).items():mat(n,c)
C_=['coral','pink','cream','sun','teal','white']
def stairs(m,x,y,z,w,n,d=.55,h=.5,ax=0):
    for i in range(n):
        q=(x,y+i*d,z+i*h/2) if ax==0 else (x+i*d,y,z+i*h/2);box(m,q[0],q[1],q[2],w if ax==0 else d*1.01,d*1.01 if ax==0 else w,(i+1)*h,0)
def tower(m,x,y,w,d,z0,z1,cap=None,win=True):
    box(m,x,y,(z0+z1)/2,w,d,z1-z0,.06);box(cap or 'white',x,y,z1+.12,w+.35,d+.35,.28,.06)
    if win:
        for k in range(int((z1-z0-2)/2.6)):
            z=z1-1.6-k*2.6
            for o in((-.25,.25) if w>3 else (0,)):
                box('navy',x+o*w,y-d/2,z,.62,.12,1.15,.03);cyl('navy',x+o*w,y-d/2,z+.57,.31,.12,n=20,rot=(pi/2,0,0));box('white',x+o*w,y-d/2-.08,z-.66,.95,.3,.12,.03)
def archway(m,x,y,z0,w,h,t,ax=0):
    n=14;P=[(-w/2-t,z0),(-w/2-t,z0+h+t*.9+w/2),(w/2+t,z0+h+t*.9+w/2),(w/2+t,z0),(w/2,z0)]+[(w/2*math.cos(pi*i/n),z0+h+w/2*math.sin(pi*i/n)) for i in range(n+1)]+[(-w/2,z0)]
    o=poly(m,P,1.6,.05);o.data.transform(Matrix.Translation((0,-.8,0)))
    xf(o,(x,y,0),(0,0,pi/2 if ax else 0));return o
def dome(m,x,y,z,r):
    b=bmesh.new();bmesh.ops.create_uvsphere(b,u_segments=40,v_segments=20,radius=r);bmesh.ops.delete(b,geom=[v for v in b.verts if v.co.z<-.02],context='VERTS');xf(obj(b,m,smooth=True),(x,y,z));cyl('sun',x,y,z+r+.3,.07,.8,n=8);torus('white',x,y,z,r,.12,n=40)
G=-13
for sg in(-1,1):
    y=-6
    while y<62:
        w=R.uniform(3.2,6);x=sg*(6.6+w/2+R.uniform(0,1.5));h=R.uniform(-9,-2.8) if y<46 else R.uniform(-5,6);c=R.choice(C_);d=R.uniform(3.4,6);tower(c,x,y,w,d,G-6,h,R.choice(('white','sun','cream')))
        k=R.random()
        if k<.3:dome(R.choice(('teal','sun','coral')),x,y,h+.25,min(w,d)*.36)
        elif k<.55:stairs(R.choice(C_),x-w*.25,y-d*.35,h+.3,w*.4,6)
        elif k<.75:
            for q in range(3):cyl('white',x-w*.3+q*w*.3,y,h+1.1,.16,1.9,n=14)
            box('coral',x,y,h+2.2,w*.95,1.0,.3,.05)
        else:
            cyl('white',x,y,h+.55,.5,.6,n=20);xf(obj((lambda b:(bmesh.ops.create_icosphere(b,subdivisions=3,radius=1.05),b)[1])(bmesh.new()),'leaf',smooth=True),(x,y,h+1.7))
        x2=sg*(16+R.uniform(0,3));h2=min(h+R.uniform(0,5),-1.5) if y<40 else h+R.uniform(1,7);tower(R.choice(C_),x2,y+R.uniform(-1,1),R.uniform(5,7),5.6,G-6,h2,R.choice(('white','sun')))
        x3=sg*(24+R.uniform(0,5));tower(R.choice(C_),x3,y,7,6.5,G-6,h2+R.uniform(2,9))
        if R.random()<.5:archway(R.choice(('white','cream','pink')),x,y+d/2+1.2,G-6,2.2,h-G+1,.7,1)
        y+=d+R.uniform(.6,2.6)
for i in range(12):
    x=R.uniform(-5.5,5.5);y=-4+i*5.6;tower(R.choice(C_),x,y,R.uniform(2.6,4.6),R.uniform(3,5),G-6,R.uniform(-11,-6))
grid('teal',-45,45,-14,80,2,2,lambda x,y:(x,y,G))
light('SUN',(0,0,30),4.4,(1,.88,.72),.01,(math.radians(46),0,math.radians(42)))
finish('turns',None,size=int(2048*Q),spp=int(120*Q),neigh=0)
