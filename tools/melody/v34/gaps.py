import json,sys,numpy as np
C=json.load(open(sys.argv[1]))['songs']; S=json.load(open('/root/w/songs.json')); tot={}
G={'easy':4.0,'normal':3.0,'hard':2.2,'expert':2.0}
for i,c in enumerate(C):
    f=json.load(open('/root/w/feat/%02d.json'%i)); H=np.array([h for h in f.get('hits',[]) if h[2]>.25]) ; row=[]
    for d,g in G.items():
        L=c['levels'][d]; t=np.cumsum(L[0::3]); e=t+np.array(L[2::3]); T=np.r_[0,t,f['dur']]; E=np.r_[0,e,f['dur']]; gaps=[(E[k],T[k+1]) for k in range(len(T)-1) if T[k+1]-E[k]>g*1000]
        inner=0; big=0; hc=0
        for a,b in gaps:
            q=((H[:,0]>a+300)&(H[:,0]<b-300)).sum() if len(H) else 0
            if q>=2: inner+=b-a; big=max(big,b-a); hc+=q
        row.append((round(inner/1000),round(big/1000,1),int(hc))); tot[d]=tot.get(d,0)+inner/1000
    n=len(c['levels']['hard'])/3
    if max(r[0] for r in row)>5 or i==50: print(i,S[i]['file'][:34].ljust(34),'lock',round(f['lock'],2),'dur',round(f['dur']/1000),'nHard',int(n),row)
print({k:round(v) for k,v in tot.items()})
