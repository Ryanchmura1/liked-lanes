"""does the grid stay on the music? per 10 s window: lag of the hits against the grid 16th/8th, and how sharp"""
import numpy as np,json
S=json.load(open('/root/w/songs.json'))
for i in range(58):
    f=json.load(open(f'/root/w/feat/{i:02d}.json')); H=np.array(f['hits']); t=np.array(f['t']); 
    if not len(H): continue
    g=np.interp(H[:,0],t,np.arange(len(t))); step=f['per']/4; out=[]; bad=0; n=0
    for a in range(0,int(f['dur'])-5000,5000):
        m=(H[:,0]>=a)&(H[:,0]<a+10000)&(H[:,2]>.15); w=H[m,2]
        if m.sum()<20: continue
        best=None
        for mul in (1,2):   # 16th, 8th
            z=(w*np.exp(2j*np.pi*g[m]/mul)).sum()/w.sum(); 
            # best nearby tempo
            for r in np.arange(-.02,.0201,.001):
                q=(w*np.exp(2j*np.pi*(H[m,0]-a)*(1+r)/(step*mul))).sum()/w.sum()
                if best is None or abs(q)>best[0]+.0: best=(abs(q),r,mul)
            if mul==1: z1=z
            else: z2=z
        n+=1; lag=np.angle(z1)/(2*np.pi)*step
        if best[0]>.25 and max(abs(z1),abs(z2))<.6*best[0]: bad+=1; out.append((a//1000,round(float(abs(z1)),2),round(float(abs(z2)),2),round(float(best[0]),2),round(float(best[1])*100,1),best[2]))
        elif abs(lag)>14 and abs(z1)>.3: out.append((a//1000,'lag',round(float(lag))))
    if out: print(i,S[i]['file'][:30],'lock',round(f['lock'],2),'bpm',round(60000/f['per'],1),'bad',bad,'of',n,out[:9])
