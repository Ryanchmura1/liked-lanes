"""human charts -> {diff:[(t_sec, beat, [lanes], hold_beats)]}"""
import re,struct,glob
B='/root/w/ref/x/'
def ssc(path):
    s=open(path,encoding='utf8',errors='replace').read().replace('\r',''); s=re.sub(r'//.*','',s)
    head,*ch=s.split('#NOTEDATA:;'); tag=lambda t,x:(re.findall(r'#%s:([^;]*);'%t,x) or [''])[0]
    out={}
    for c in ch:
        if tag('STEPSTYPE',c).strip()!='dance-single': continue
        bp=tag('BPMS',c) or tag('BPMS',head); of=float(tag('OFFSET',c) or tag('OFFSET',head)); st=tag('STOPS',c) or tag('STOPS',head)
        bp=[tuple(map(float,x.split('='))) for x in bp.split(',') if '=' in x]; st=[tuple(map(float,x.split('='))) for x in st.split(',') if '=' in x]
        def T(b):
            t=-of
            for i,(b0,v) in enumerate(bp):
                b1=bp[i+1][0] if i+1<len(bp) else 1e9
                if b>b0: t+=(min(b,b1)-b0)*60/v
            return t+sum(d for q,d in st if q<b)
        N=[];open_={}
        for m,meas in enumerate(tag('NOTES',c).split(',')):
            rows=[r.strip() for r in meas.split('\n') if r.strip()]
            for i,r in enumerate(rows):
                b=m*4+4*i/len(rows); L=[]
                for l,k in enumerate(r):
                    if k in '124': L.append(l)
                    if k in '24': open_[l]=len(N)
                    if k=='3' and l in open_: j=open_.pop(l); N[j][3]=max(N[j][3],b-N[j][1])
                if L: N.append([T(b),b,L,0])
        out[tag('DIFFICULTY',c).strip()]=N
    return out
def mid(path):
    d=open(path,'rb').read(); div=struct.unpack('>H',d[12:14])[0]; p=14; tempo=[(0,500000)]; ev=[]; name=''
    while p<len(d):
        ln=struct.unpack('>I',d[p+4:p+8])[0]; q=p+8; e=q+ln; t=0; rs=0; nm=''; L=[]
        def vl():
            nonlocal q
            v=0
            while 1:
                b=d[q]; q+=1; v=v<<7|b&127
                if b<128: return v
        while q<e:
            t+=vl(); b=d[q]
            if b&128: rs=b; q+=1
            if rs==255:
                k=d[q]; q+=1; n=vl(); x=d[q:q+n]; q+=n
                if k==3: nm=x.decode('latin1')
                if k==81: tempo.append((t,int.from_bytes(x,'big')))
            elif rs in(240,247): n=vl(); q+=n
            else:
                n=1 if rs>>4 in(12,13) else 2; x=d[q:q+n]; q+=n
                if rs>>4==9 and x[1]: L.append((t,1,x[0]))
                elif rs>>4 in(8,9): L.append((t,0,x[0]))
        ev.append((nm,L)); p=e
    tempo=[x for x in tempo[1:]] or tempo[:1]; tempo=sorted({a:(a,u) for a,u in tempo}.values()) if tempo[0][0]==0 or 1 else tempo; tempo=[(0,500000)]*(tempo[0][0]>0)+tempo
    def T(t):
        s=0
        for i,(a,u) in enumerate(tempo):
            b=tempo[i+1][0] if i+1<len(tempo) else 1e18
            if t>a: s+=(min(t,b)-a)/div*u/1e6
        return s
    nm,L=max(ev,key=lambda x:len([1 for n in x[1] if 60<=n[2]<=100])); out={}
    for dn,b in (('Easy',60),('Medium',72),('Hard',84),('Expert',96)):
        on={};N={}
        for t,k,n in L:
            if not b<=n<b+5: continue
            if k: on[n]=t; N.setdefault(t,[T(t),t/div,[],0])[2].append(n-b)
            elif n in on: a=on.pop(n); h=(t-a)/div; N[a][3]=max(N[a][3],h if h>.6 else 0)
        out[dn]=[N[k] for k in sorted(N)]
    out['_tempo']=[(a/div,6e7/u) for a,u in tempo]; return out
def load(i):
    Y=B+'stepmania-5.0.9-Linux/stepmania-5.0/Songs/StepMania 5/'
    return ssc(glob.glob(Y+{'s1':'Springtime','s2':"Goin' Under",'s3':'MechaTribe Assault'}[i]+'/*.ssc')[0]) if i[0]=='s' else mid(B+'FretsOnFire/data/songs/'+{'f1':'bangbang','f2':'defy','f3':'twibmpg'}[i]+'/notes.mid')
