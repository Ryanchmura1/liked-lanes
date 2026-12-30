import sys,json,warnings,numpy as np; warnings.filterwarnings('ignore'); sys.path.insert(0,'/root/w/bin'); from human import load; from cmpref import mine,match
def st(N,bar):
    t=np.array([n[0] for n in N]); T=t-t[0]; b=(T/bar+.02).astype(int); per=np.bincount(b); k=np.round((T%bar)/bar*16).astype(int); R={}
    for x,y,n in zip(b,k,N): R.setdefault(x,[]).append((y,tuple(n[2])))
    L=[n[2] for n in N]; run=np.mean([len({a[0],b_[0],c[0]})==3 for a,b_,c in zip(L,L[1:],L[2:])])
    return [round(float(v),2) for v in (len(N)/T[-1],per[per>0].std()/per[per>0].mean(),len({tuple(r) for r in R.values()})/len(R),np.mean([len(n[2])>1 for n in N]),np.mean([n[3]>0 for n in N]),run)]
print('columns: notes/s, bar-to-bar variation, share of bars that are unique, doubles, holds, runs over 3 lanes')
for i in sys.argv[1:]:
    H=load(i); H.pop('_tempo',0); f=json.load(open(f'/root/w/feat/{i}.json')); per=f['per']/1000; bar=per*4*(2 if per<.395 else 1)
    O=mine('ref/blind',i); V=mine('ref/v32a',i); big=max(H.values(),key=len); offs=np.arange(-.12,.121,.005); ev=[[a/1000] for a,x in zip(f['t'],f['X']) if max(x)>.6]; off=float(offs[int(np.argmax([match(ev,big,.02,o)[0] for o in offs]))])
    print('==',i,'shift',round(off,3))
    for k,N in H.items():
        if len(N)<60: continue
        nps=len(N)/(N[-1][0]-N[0][0]); pick=lambda M:min(M,key=lambda q:abs(np.log(len(M[q])/(M[q][-1][0]-M[q][0][0])/nps))); a,b=pick(O),pick(V); m1,m2=match(O[a],N,.045,off),match(V[b],N,.045,off); F=lambda m:round(2*m[0]*m[1]/(sum(m)+1e-9),2)
        print(f'human {k:9s}',st(N,bar)); print(f'  old {a:9s}',st(O[a],bar),'same moments',m1,F(m1)); print(f'  new {b:9s}',st(V[b],bar),'same moments',m2,F(m2))
