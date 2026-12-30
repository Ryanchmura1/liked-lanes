import json,numpy as np
a=json.load(open('/root/w/v33/charts-33.json'))['songs'];b=json.load(open('/root/w/v34/charts-34.json'))['songs']
def U(c): t=np.cumsum(c[0::3]); return [(int(x),y,z) for x,y,z in zip(t,c[1::3],c[2::3])]
lost=0; add={}; bad=0; worst=[]
for i,(x,y) in enumerate(zip(a,b)):
    for d in x['levels']:
        A=set(U(x['levels'][d]));L=U(y['levels'][d]);B=set(L); lost+=len(A-B); n=len(B-A); add.setdefault(d,[]).append(n)
        for p,q in zip(L,L[1:]):
            if 0<q[0]-p[0]<90 or (p[1]==q[1] and q[0]-p[0]<130): bad+=1
        ov=[(p,q) for p,q in zip(L,L[1:]) if p[2] and q[0]<p[0]+p[2]+60]; bad+=len(ov)
        if d=='hard': worst.append((n,y['title'],len(A)))
print('lost',lost,'bad',bad,{d:(sum(v),sum(1 for q in v if q)) for d,v in add.items()}); print(sorted(worst,reverse=True)[:12])
g=U(b[50]['levels']['hard']); print([ (round(p[0]/1000,2),p[1],p[2]) for p in g if p[0]<42000][:70])
f=json.load(open('/root/w/feat/50.json'))
for d in ('easy','hard'): print(d,np.histogram([p[0]/1000 for p in U(b[50]['levels'][d])],bins=np.arange(0,195,5))[0])
