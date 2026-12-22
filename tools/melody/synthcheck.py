import json,numpy as np
T=json.load(open('/root/w/truth.json')); tr=json.load(open('/root/w/tr/s0.json')); import sys;C=json.load(open(f'/root/w/{sys.argv[1]}/s0.json'))
tt=np.array([a[0] for a in T]); print('bpm',C['bpm'],{k:len(v) for k,v in tr['notes'].items()})
for k in('other','vocals'):
    N=tr['notes'][k]
    if not N: continue
    o=np.array([n[0] for n in N]); d=np.abs(tt[:,None]-o[None]).min(1); j=np.abs(tt[:,None]-o[None]).argmin(1)
    print(k,'recall',(d<.05).mean(),'precision',(np.abs(tt[:,None]-o[None]).min(0)<.05).mean(),'pitch ok',np.mean([abs(N[jj][2]-a[2])%12==0 for jj,a,x in zip(j,T,d) if x<.05]),'med err ms',1000*np.median([N[jj][0]-a[0] for jj,a,x in zip(j,T,d) if x<.05]))
for d,L in C['levels'].items():
    n=np.array([[a,b,c] for i,(a,b,c) in enumerate(L) if a>1300 and not(i and abs(L[i-1][0]-a)<5)]); o=n[:,0]/1000; m=np.abs(tt[:,None]-o[None]); on=m.min(0)<.05; j=m.argmin(0)
    good=tot=0
    for i in range(1,len(n)):
        if on[i] and on[i-1] and j[i]!=j[i-1] and o[i]-o[i-1]<1.6:
            dp=np.sign(T[j[i]][2]-T[j[i-1]][2]); dl=np.sign(n[i,1]-n[i-1,1]); tot+=1; good+=dp==dl
    print(d,len(n),'on melody %.2f'%on.mean(),'melody covered %.2f'%(m.min(1)<.05).mean(),'contour %.2f'%(good/tot),'holds',(n[:,2]>0).sum())
