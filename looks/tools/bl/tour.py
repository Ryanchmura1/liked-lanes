import sys;sys.path.insert(0,'/home/user/tt/r2/bl');from lib import *
which=sys.argv[1];Q=float(sys.argv[2]) if len(sys.argv)>2 else 1;LN=32;pi=math.pi;R=random.Random(7)
def road(kerbA='red',kerbB='white',h=.12):
    box('road',0,0,-.2,7.0,32.02,.4,0)
    for s in(-1,1):
        for i in range(16):box(kerbA if i%2 else kerbB,s*3.85,-15+i*2,-.08,.7,1.98,.46,.1)
def blob(m,x,y,z,r,sq=1,seed=0,k=.15):
    b=bmesh.new();bmesh.ops.create_icosphere(b,subdivisions=3,radius=1)
    for v in b.verts:v.co*=1+k*nz(*(v.co*1.3+Vector((seed,0,0))),1,3)
    return xf(obj(b,m,smooth=True),(x,y,z),(0,0,seed),(r,r,r*sq))
def palm(x,y,z,h,seed):
    r=random.Random(seed);a=r.random()*6.3;lean=.22*h;P=[]
    for i in range(12):
        t=i/11;P.append((Vector((x+math.cos(a)*lean*t*t,y+math.sin(a)*lean*t*t,z+h*t)),Vector((1,0,0)),Vector((0,1,0))))
    for i in range(11):
        c=(P[i][0]+P[i+1][0])/2;rr=.34-.16*i/11;cyl('trunk',c.x,c.y,c.z,rr*1.12,h/11*1.04,rr*.86,n=12,rot=(math.sin(a)*-.2*i/11,math.cos(a)*.2*i/11,0))
    T=P[-1][0]
    for i in range(9):
        b=i*2*pi/9+r.random()*.4;L=h*.42+r.random()*.6;d=Vector((math.cos(b),math.sin(b),0));sd=Vector((-d.y,d.x,0));bm=bmesh.new();prev=None
        for j in range(9):
            t=j/8;p=T+d*L*t+Vector((0,0,.9*math.sin(t*2.6)*h*.16-1.9*t*t*h*.12));w=.62*math.sin(min(1,t*1.15+.12)*pi)**.7*h*.12+.02;row=[bm.verts.new(p+sd*w-Vector((0,0,w*.45))),bm.verts.new(p),bm.verts.new(p-sd*w-Vector((0,0,w*.45)))]
            if prev:
                for q in(0,1):bm.faces.new((prev[q],row[q],row[q+1],prev[q+1]))
            prev=row
        o=obj(bm,'leaf' if i%2 else 'leaf2',smooth=False,ang=60);so=o.modifiers.new('s','SOLIDIFY');so.thickness=.05;bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.modifier_apply(modifier='s');o.select_set(False)
    for i in range(4):blob('trunk',T.x+.25*math.cos(i*1.6),T.y+.25*math.sin(i*1.6),T.z-.25,.2,1,i,0)
def flags(x0,x1,y,z,cols,n=12):
    for i in range(n):
        t=(i+.5)/n;x=x0+(x1-x0)*t;zz=z-1.1*math.sin(t*pi);poly(cols[i%len(cols)],[(x-.36,zz),(x+.36,zz),(x,zz-.8)],.05,0).data.transform(Matrix.Translation((0,y,0)))
    for i in range(n*2):
        t=(i+.5)/n/2;x=x0+(x1-x0)*t;cyl('white',x,y,z-1.1*math.sin(t*pi)+.02,.035,abs(x1-x0)/n/2*1.1,n=6,rot=(0,pi/2+math.atan(1.1*pi*math.cos(t*pi)/(x1-x0)),0))
if which=='coast':
    s=reset();world((.42,.62,1.),1.0)
    for n,c in dict(road=(.2,.21,.25),red=(.8,.08,.06),white=(.85,.85,.85),grass=(.25,.55,.1),sand=(.85,.68,.42),rock=(.5,.46,.42),trunk=(.45,.28,.15),leaf=(.1,.5,.12),leaf2=(.22,.62,.12),yel=(.95,.65,.05),blue=(.05,.35,.8),pink=(.95,.25,.45),wood=(.6,.38,.2),foam=(.9,.95,1)).items():mat(n,c)
    road()
    P2=2*pi/32
    def gr(x,y):
        a=abs(x);sg=1 if x>0 else -1;w=.7*nz(x*.3,math.cos(y*P2)*2+sg,math.sin(y*P2)*2);return(x,y,-.25+ss(4.2,9,a)*(.7+.8*w)-ss(9.5,14,a+w)*3.4)
    def ss(a,b,x):x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)
    for sg in(-1,1):grid('grass',sg*4.1,sg*10.2,-16,16,16,60,gr);grid('sand',sg*10.2,sg*19,-16,16,20,60,gr)
    for i in range(150):
        sg=R.choice((-1,1));x=sg*R.uniform(4.7,9.6);y=R.uniform(-15.8,15.8);z=gr(x,y)[2]
        if i<110:cyl(R.choice(('grass','leaf2')),x,y,z+.18,.1,.5,.0,n=5,rot=(R.uniform(-.3,.3),R.uniform(-.3,.3),0))
        else:
            c=R.choice(('pink','yel','white'));
            for q in range(5):blob(c,x+.17*math.cos(q*1.257),y+.17*math.sin(q*1.257),z+.42,.12,.5,q,0)
            blob('yel',x,y,z+.45,.1,.7,0,0)
    for x,y,h,sd in((-7.2,-11,7.5,1),(-9.0,-8.5,5.8,2),(8.0,-3,8.2,3),(-8.6,6,8.6,4),(7.3,11,6.6,5),(9.6,13,5.2,6)):palm(x,y,gr(x,y)[2]-.1,h,sd)
    for x,y,r in((-12.5,0,1.7),(-14,1.8,1.1),(13,6.5,2.0),(12,-12,1.2),(14.5,8,1.2)):blob('rock',x,y,gr(x,y)[2]+.3,r,.85,r*9,.35)
    # beach hut and umbrellas
    x,y=11.2,-1.5;z=-.6
    for a in(-1.3,1.3):
        for b in(-1.1,1.1):cyl('wood',x+a,y+b,z+1,.11,3.4,n=8)
    box('blue',x,y-0,z+.9,2.9,2.4,1.3,.08);box('white',x,y,z+1.62,3.2,2.8,.16,.05)
    b=bmesh.new();bmesh.ops.create_cone(b,cap_ends=True,segments=4,radius1=2.9,radius2=.1,depth=1.5);xf(obj(b,'yel',ang=30),(x,y,z+3.4),(0,0,pi/4))
    for x,y,c in((-11.6,-13,'red'),(-12.2,10.5,'blue'),(12.6,1.8+13,'pink')):
        z=gr(x,y)[2];cyl('white',x,y,z+1.2,.06,2.6,n=8)
        for q in range(10):
            b=bmesh.new();a0,a1=q*2*pi/10,(q+1)*2*pi/10;V=[[b.verts.new((1.7*math.sin(t*1.25)/math.sin(1.25)*math.cos(a),1.7*math.sin(t*1.25)/math.sin(1.25)*math.sin(a),.75*math.cos(t*1.25)-.2)) for t in(0.02,.35,.7,1)] for a in(a0,a1)]
            for j in range(3):b.faces.new((V[0][j],V[0][j+1],V[1][j+1],V[1][j]))
            xf(obj(b,c if q%2 else 'white',ang=50),(x,y,z+2.1))
    # arch over the road
    for sg in(-1,1):cyl('white',sg*5.0,4,5,.2,11.4,n=16);blob('yel',sg*5.0,4,10.8,.4,1,0,0)
    flags(-5,5,4,10.6,('red','yel','blue','pink'))
    light('SUN',(0,0,30),4.6,(1,.9,.72),.012,(math.radians(48),0,math.radians(38)))
    finish('coast',LN,size=int(1536*Q),spp=int(140*Q))
if which=='ice':
    s=reset();world((.06,.16,.36),1.2)
    for n,c in dict(road=(.3,.5,.7),red=(.1,.3,.8),white=(.8,.88,.95),snow=(.8,.88,.97),pine=(.05,.25,.2),trunk=(.25,.15,.1),rock=(.2,.27,.4),wood=(.35,.2,.12)).items():mat(n,c)
    mat('crystal',emit=(.12,.6,1.),k=2.2);mat('crystal2',emit=(.55,.2,1.),k=2.0);mat('lamp',emit=(1,.55,.18),k=22)
    road();P2=2*pi/32
    def gr(x,y):
        a=abs(x);sg=1 if x>0 else -1;w=nz(x*.25,math.cos(y*P2)*2+sg,math.sin(y*P2)*2);t=min(1,max(0,(a-4.1)/14));return(x,y,-.25+.5*min(1,(a-4.1))+t*t*7*(1+.5*w)+.8*w*min(1,(a-4.1)*.3))
    for sg in(-1,1):grid('snow',sg*4.1,sg*24,-16,16,40,70,gr)
    def shard(m,x,y,z,r,h,rx,ry):
        b=bmesh.new();bmesh.ops.create_cone(b,cap_ends=True,segments=6,radius1=r*.7,radius2=r,depth=h*.62);o=xf(obj(b,m,ang=20),(0,0,h*.31));b=bmesh.new();bmesh.ops.create_cone(b,cap_ends=False,segments=6,radius1=r,radius2=0,depth=h*.38);o2=xf(obj(b,m,ang=20),(0,0,h*.81))
        for q in(o,o2):xf(q,(x,y,z-.5),(rx,ry,R.random()))
    for k,(x,y,s_) in enumerate(((-7.6,-9,1),(8.4,2,1.25),(-10.5,7,1.7),(13,-11,2.),(11,13,1.2),(-16,-2,2.4),(17,5,2.6))):
        for q in range(6):
            a=q*1.05+k;shard('crystal' if k%2==0 else 'crystal2',x+math.cos(a)*.7*s_*(q>0),y+math.sin(a)*.7*s_*(q>0),gr(x,y)[2],.42*s_*(1 if q==0 else .6),(4.2 if q==0 else 2.3)*s_,math.sin(-a)*.45*(q>0),math.cos(a)*.45*(q>0))
    for x,y,h in((-8.6,1.5,6),(-11.5,-6,7.5),(7.4,-7,5.4),(10.5,-3,8),(8.0,9,6.2),(-7.2,13,5),(-14.5,12.5,9),(15,12,9)):
        z=gr(x,y)[2];cyl('trunk',x,y,z+.4,.22,1.4,n=8)
        for q in range(4):
            r=h*.3*(1-q*.21);zz=z+1.2+q*h*.2;b=bmesh.new();bmesh.ops.create_cone(b,cap_ends=True,segments=14,radius1=r,radius2=r*.18,depth=h*.3);
            for v in b.verts:
                if v.co.z<0:v.co.z-=.14*h*.12*(1 if v.index%2 else -1);v.co.xy*=1 if v.index%2 else .86
            xf(obj(b,'pine',ang=30),(x,y,zz));b=bmesh.new();bmesh.ops.create_cone(b,cap_ends=False,segments=14,radius1=r*.74,radius2=r*.16,depth=h*.22);xf(obj(b,'snow',smooth=True),(x,y,zz+h*.052))
    for sg in(-1,1):
        for y in(-12,-4,4,12):
            cyl('wood',sg*4.9,y,.9,.09,2.2,n=8);box('wood',sg*4.7,y,2.0,.6,.1,.1,.02);cyl('lamp',sg*4.45,y,1.62,.16,.34,n=10);cyl('wood',sg*4.45,y,1.86,.22,.14,.05,n=10);cyl('wood',sg*4.45,y,1.42,.18,.06,n=10)
    # ice arch
    b=[]
    for i in range(25):
        a=pi*i/24;rr=9.6+.5*nz(i*.5,1,1);b.append((Vector((rr*math.cos(a),-14.2+.4*nz(i*.4,5,1),-.6+rr*1.15*math.sin(a))),Vector((math.cos(a),0,math.sin(a))),Vector((0,1,0))))
    sweep('rock',[(math.cos(t)*(.7+.2*(k%2)),math.sin(t)*1.0) for k,t in enumerate([j*2*pi/9 for j in range(9)])],b,ang=25)
    light('SUN',(0,0,30),1.1,(.5,.75,1.),.05,(math.radians(40),0,math.radians(-50)))
    finish('ice',LN,size=int(1536*Q),spp=int(140*Q))
if which=='fair':
    s=reset();world((.05,.03,.12),1.0)
    for n,c in dict(road=(.42,.24,.13),red=(.85,.07,.12),white=(.85,.82,.75),gold=(.8,.5,.12),teal=(.03,.5,.5),purple=(.25,.08,.45),wood=(.4,.23,.12),ground=(.16,.1,.2),pink=(.95,.25,.5),steel=(.4,.4,.5)).items():mat(n,c)
    mat('bulb',emit=(1,.62,.22),k=20);mat('neonp',emit=(1,.08,.5),k=9);mat('neonc',emit=(.05,.8,1),k=8)
    for i in range(32):box('road',0,-15.5+i,-.15,7.0,.95,.3,.04)
    for s_ in(-1,1):
        for i in range(16):box('red' if i%2 else 'gold',s_*3.85,-15+i*2,-.05,.6,1.98,.5,.1)
        for i in range(16):cyl('bulb',s_*3.85,-15+i*2,.26,.13,.12,n=10)
        grid('ground',s_*4.1,s_*26,-16,16,10,16,lambda x,y:(x,y,-.3))
    def tent(x,y,r,h,c):
        n=16
        for i in range(n):
            a0,a1=i*2*pi/n,(i+1)*2*pi/n;b=bmesh.new();rows=[]
            for t in(0,.25,.5,.75,1):
                rr=r*(1-t)**1.35+.02;zz=h*.45+h*.55*t;rows.append([b.verts.new((x+rr*math.cos(a),y+rr*math.sin(a),zz)) for a in(a0,a1)])
            for j in range(4):b.faces.new((rows[j][0],rows[j][1],rows[j+1][1],rows[j+1][0]))
            obj(b,c if i%2 else 'white',ang=60);b=bmesh.new();b.faces.new([b.verts.new((x+r*.94*math.cos(a),y+r*.94*math.sin(a),z)) for a,z in((a0,-.3),(a1,-.3),(a1,h*.46),(a0,h*.46))]);obj(b,'white' if i%2 else c)
            a=(a0+a1)/2;blob('bulb',x+r*1.02*math.cos(a),y+r*1.02*math.sin(a),h*.44,.13,1,0,0);b=bmesh.new();b.faces.new([b.verts.new((x+r*1.01*math.cos(q),y+r*1.01*math.sin(q),z)) for q,z in((a0,h*.46),(a,h*.34),(a1,h*.46))]);obj(b,'gold')
        cyl('gold',x,y,h+.6,.06,1.6,n=8);poly('gold',[(x,h+1.4),(x+1,h+1.1),(x,h+.8)],.05,0).data.transform(Matrix.Translation((0,y,0)))
    tent(-10.2,-9,4.0,8,'red');tent(11.5,-2,4.6,9.5,'teal');tent(-12.5,8,5.2,10.5,'purple');tent(10.2,12.5,3.4,7,'pink')
    def booth(x,y,sg,c):
        box('wood',x,y,.55,1.8,3.2,1.7,.06);box('gold',x-sg*.05,y,1.45,2.1,3.4,.14,.04)
        for a in(-1.5,1.5):cyl('white',x-sg*.8,y+a,2.2,.07,1.8,n=8)
        for i in range(7):box(c if i%2 else 'white',x-sg*.15,y-1.5+i*.5,3.3,2.4,.5,.12,.03,rot=(0,-sg*.35,0))
        for i in range(7):cyl('bulb',x-sg*1.3,y-1.5+i*.5,2.82,.09,.1,n=8)
        for i in range(5):blob(('pink','teal','gold','red','purple')[i],x+sg*.2,y-1.1+i*.55,1.78,.24,1,i,0)
    booth(-6.6,0,-1,'teal');booth(6.8,6.6,1,'red');booth(-6.8,14,-1,'pink');booth(6.6,-10.5,1,'purple')
    for y in(-13,3):
        n=25;p=[]
        for i in range(n):
            a=pi*i/(n-1);p.append((Vector((5.2*math.cos(a),y,9.6*math.sin(a)*1.05+1)),Vector((math.cos(a),0,math.sin(a))),Vector((0,1,0))))
        sweep('purple',[(-.28,-.35),(.28,-.35),(.28,.35),(-.28,.35)],p)
        for i,(q,A,_) in enumerate(p):blob('bulb' if i%2 else ('neonp' if y<0 else 'neonc'),q.x-A.x*.05,q.y-.42,q.z,.17,1,0,0)
        for sg in(-1,1):box('gold',sg*5.2,y,.4,1.0,1.1,1.6,.08)
    for y0,x0 in((-5,1),(11,-1)):
        for i in range(13):
            t=i/12;x=x0*(-6+12*t);blob(('bulb','neonp','bulb','neonc')[i%4],x,y0+1.5*t,10.8-1.3*math.sin(t*pi),.12,1,0,0)
        for i in range(12):
            t=(i+.5)/12;cyl('steel',x0*(-6+12*t),y0+1.5*t,10.92-1.3*math.sin(t*pi),.025,1.05,n=5,rot=(0,pi/2+x0*math.atan(1.3*pi*math.cos(t*pi)/12),0))
        for sg in(-1,1):cyl('steel',sg*6,y0+(1.5 if sg==x0 else 0),5.3,.09,11.2,n=8)
    # balloons
    for x,y,z in((-5.4,6,3.2),(5.7,1,3.5)):
        for q in range(6):
            a=q*1.05;blob(('red','gold','teal','pink','white','purple')[q],x+.42*math.cos(a),y+.42*math.sin(a),z+.35*(q%3),.36,1.2,0,0);cyl('white',x+.2*math.cos(a),y+.2*math.sin(a),z-1.2,.012,2.2,n=4)
    finish('fair',LN,size=int(1536*Q),spp=int(170*Q))
