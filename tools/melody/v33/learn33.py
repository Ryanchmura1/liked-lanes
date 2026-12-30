import sys,json,warnings,numpy as np; warnings.filterwarnings('ignore'); sys.path.insert(0,'/root/w/bin'); from human import load; from cmpref import mine,match
from sklearn.linear_model import LogisticRegression as LR; from sklearn.metrics import roc_auc_score as auc
D={}
for i in ['s1','s2','s3','f1','f2','f3']:
    H=load(i); H.pop('_tempo',0); big=max(H.values(),key=len); f=json.load(open(f'/root/w/feat/{i}.json')); offs=np.arange(-.12,.121,.005); hh=[[t/1000] for t,j,v in f['hits'] if v>.5]; off=float(offs[int(np.argmax([match(big,hh,.02,-o)[0] for o in offs]))]); top=np.array([n[0] for n in big])+off
    hd=np.array([n[0] for n in mine('ref/v32a',i)['hard']]); h=np.array(f['hits']); h[:,0]/=1000; w=json.load(open(f'/tmp/w_{i}.json')); T=np.array(w['T'])/1000; S=np.array(w['S']); Y=np.array(w['Y']); live=S[S>-8]; X=[];y=[];TT=[]
    for k in range(1,len(T)-1):
        t=T[k]
        if t<top[0]-.1 or t>top[-1]+.1 or abs(hd-t).min()<.06: continue
        q=h[abs(h[:,0]-t)<.038]; v=np.zeros(6)
        for a in q: v[int(a[1])]=max(v[int(a[1])],a[2])
        if v.max()<.1: continue
        m=k%16; pv=hd[hd<t]; nx=hd[hd>t]; a=t-pv[-1] if len(pv) else 1; b=nx[0]-t if len(nx) else 1; slot=T[k+1]-T[k]
        rep=np.mean([Y[k+d].max() for d in(-32,-16,16,32) if 0<=k+d<len(Y)]); per=np.mean((S[max(0,k-32):k+32])>S[k]); nb=[h[(h[:,1]==j)&(abs(abs(h[:,0]-t)-slot)<.03)] for j in range(6)]; run=[min(1,len(z)/2)*v[j] for j,z in enumerate(nb)]
        X.append(list(v)+[v.max(),(v>.2).sum(),S[k],per,m%4==0,m%4==2,m%2==1,rep,min(a,.6),min(b,.6),abs(a-b)<.03,w['p'][k]>0,run[0]+run[1],run[2],run[3],run[4],run[5],np.mean((h[(abs(h[:,0]-t)<1),2]).sum())/20]); y.append(abs(top-t).min()<.045); TT.append(t)
    X=np.array(X,float); y=np.array(y); D[i]=(X,y,np.array(TT))
N='kick snare hat voc oth bass max nb S pctl beat off8 off16 rep gapL gapR mid pitch runD runH runV runO runB dens'.split()
for i,(X,y,_) in D.items(): print(i,len(y),round(y.mean(),2),' '.join(f'{n}{auc(y,X[:,j]):.2f}' for j,n in enumerate(N)))
print('mean',' '.join(f'{n}{np.mean([auc(y,X[:,j]) for X,y,_ in D.values()]):.2f}' for j,n in enumerate(N)))
def norm(X): return X
for cols in (['S'],['max'],['S','max'],N,['S','max','rep','beat','off8','gapL','gapR','voc','oth','snare','kick','pitch','nb']):
    c=[N.index(n) for n in cols]; R=[]
    for i in D:
        A=np.vstack([D[k][0][:,c] for k in D if k!=i]); b=np.hstack([D[k][1] for k in D if k!=i]); w=np.hstack([np.full(len(D[k][1]),1/len(D[k][1])) for k in D if k!=i]); mu,sd=A.mean(0),A.std(0)+1e-9; m=LR(C=.3).fit((A-mu)/sd,b,sample_weight=w/w.mean()); s=m.decision_function((D[i][0][:,c]-mu)/sd); y=D[i][1]; o=np.argsort(-s); n=[int(len(y)*q) for q in(.1,.2,.35)]; R.append([auc(y,s)]+[y[o[:k]].mean() for k in n])
    print(len(cols),cols[:4],'left-out song auc, precision at top 10/20/35%',np.round(np.mean(R,0),3)); 
print(dict(zip(cols,np.round(m.coef_[0],2))))
print('--- final')
cols=['S','max','rep','nb','mid']; c=[N.index(n) for n in cols]
def fit(ks):
    A=np.vstack([D[k][0][:,c] for k in ks]); b=np.hstack([D[k][1] for k in ks]); g=np.hstack([np.full(len(D[k][1]),j) for j,k in enumerate(ks)]); w=1/np.bincount(g)[g]; mu,sd=A.mean(0),A.std(0); m=LR(C=.3).fit((A-mu)/sd,b,sample_weight=w/w.mean()); q=m.coef_[0]/sd; return np.append(q,m.intercept_[0]-(q*mu).sum())
W={i:np.round(fit([k for k in D if k!=i]),3).tolist() for i in D}; W['all']=np.round(fit(list(D)),3).tolist(); print(cols,W['all']); json.dump(W,open('/tmp/W.json','w'))
for i in D:
    X,y,_=D[i]; s=X[:,c]@np.array(W[i][:-1])+W[i][-1]; print(i,'auc',round(auc(y,s),2),[(round(1/(1+np.exp(-t)),2),int((s>t).sum()),round(y[s>t].mean(),2) if (s>t).any() else None) for t in (-.4,0,.4,.8)])
