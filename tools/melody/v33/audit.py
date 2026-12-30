import sys,json,numpy as np
def bias(H,t):   # how late the detector is against the grid, per band
    o=np.zeros(6); 
    for j in range(6):
        x=H[H[:,1]==j]; x=x[x[:,2]>.3]; 
        if len(x)>20: k=np.clip(np.searchsorted(t,x[:,0]),1,len(t)-1); d=np.where(abs(x[:,0]-t[k])<abs(x[:,0]-t[k-1]),x[:,0]-t[k],x[:,0]-t[k-1]); o[j]=np.median(d[abs(d)<.04])
    return o
def aud(H,ts,w=.03):
    r=[];d=[]
    for t in ts:
        a,b=np.searchsorted(H[:,0],[t-w,t+w]); s=H[a:b]; r.append(s[:,2].max(initial=0)); d.append(s[s[:,2].argmax(),0]-t if len(s) else np.nan)
    return np.array(r),np.array(d)
if __name__=='__main__':
    D=json.load(open('/root/w/v32/charts-32.json' if len(sys.argv)<2 else sys.argv[1])); A=[]
    for i,s in enumerate(D['songs']):
        H=np.load(f'/root/w/hit/{i:02d}.npz')['h']; f=json.load(open(f'/root/w/feat/{i:02d}.json')); g=np.array(f['t'])/1000; b=bias(H,g); H=H.copy(); H[:,0]-=b[H[:,1].astype(int)]; H=H[H[:,0].argsort()]
        T={}
        for d in ('normal','hard','expert'):
            l=np.array(s['levels'][d]).reshape(-1,3); T[d]=np.unique(np.cumsum(l[:,0]))/1000
        ex=np.array([t for t in T['expert'] if abs(T['hard']-t).min()>.02]); kept=np.mean([abs(T['expert']-t).min()<.02 for t in T['hard']])
        q=[aud(H,x) for x in (T['normal'],T['hard'],T['expert'],ex)]
        A.append([np.mean(x[0]>.2) for x in q]+[np.mean(x[0]<.08) for x in q]+[kept,np.nanmedian(abs(q[1][1]))*1000,np.nanmedian(abs(q[3][1]))*1000,len(ex)/len(T['expert'])])
        if i%6==4 or i==34: print(i,s['title'][:16],np.round(A[-1],2),np.round(b*1000))
    print('clear hit: normal hard expert extra | nothing there: same | hard kept in expert, off ms hard/extra, share extra'); print(np.round(np.mean(A,0),3))
