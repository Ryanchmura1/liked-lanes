"""local pulse of a song: sharpness of hits folded at each step, per 12 s window"""
import numpy as np,json,sys
def win(H,a,b,lo=160,hi=800):
    m=(H[:,0]>=a)&(H[:,0]<b); t=H[m,0]; w=H[m,2]**1.0
    if len(t)<10: return None
    P=np.exp(np.arange(np.log(lo),np.log(hi),.0012)); Z=np.abs((w[None]*np.exp(2j*np.pi*t[None]/P[:,None])).sum(1))/w.sum()
    return P,Z,len(t)
if __name__=='__main__':
    i=int(sys.argv[1]); f=json.load(open(f'/root/w/feat/{i:02d}.json')); H=np.array(f['hits']); print('grid beat',f['per'],'16th',f['per']/4)
    for a in range(0,int(f['dur']),int(sys.argv[2]) if len(sys.argv)>2 else 10000):
        r=win(H,a,a+12000)
        if not r: continue
        P,Z,n=r; ix=np.argsort(-Z); got=[]
        for k in ix:
            if all(abs(np.log(P[k]/P[q]))>.03 for q in got): got.append(k)
            if len(got)==5: break
        gz=[round(float(Z[np.argmin(abs(P-g))]),2) for g in (f['per']/2,f['per'],f['per']*1.5,f['per']*2) if g<800]
        print(a//1000,n,[(round(float(P[k]),1),round(float(Z[k]),2)) for k in got],'grid 8th/beat/x1.5/x2',gz)
