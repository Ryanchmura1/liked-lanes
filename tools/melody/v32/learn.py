"""what makes a human place a note? logistic regression on every 16th, left-one-song-out"""
import sys,json,numpy as np; sys.path.insert(0,'/root/w/bin'); from human import load
from sklearn.linear_model import LogisticRegression as LR; from sklearn.metrics import roc_auc_score as auc
WT=np.array([.64,.36,.15,.35,.71,.15])
def feats(i):
    f=json.load(open(f'/root/w/feat/{i}.json')); X=np.array(f['X']); E=np.array(f['E']); n=len(X); Y=np.zeros_like(X)
    for j in range(6):
        g=np.percentile(X[:,j],92)
        for k in range(0,n,16): Y[k:k+16,j]=np.minimum(1.3,X[k:k+16,j]/max(np.percentile(X[max(0,k-48):k+64,j],92),.4*g,.08))
    k=np.arange(n); met=np.stack([k%16==0,k%16==8,k%8==4,k%4==2,k%2==1],1).astype(float)
    pit=np.array(f['pitch']); sus=np.minimum(8,np.array(f['sus']))/8; hasp=(pit>0).astype(float)
    mel=np.maximum(Y[:,3],Y[:,4]); any_=Y.max(1); nb=np.maximum(np.r_[0,any_[:-1]],np.r_[any_[1:],0]); pk=any_-nb
    pr=np.zeros((n,6))      # how regularly this spot is hit in the 4 bars around
    for d in (-32,-16,16,32): s=np.roll(Y,d,0); pr+=s/4
    share=E[:,:4]/(E[:,:4].sum(1,keepdims=True)+1e-6); F=np.c_[Y,met,hasp,sus*hasp,pk,pr,share,E[:,4],mel*met[:,3],mel*met[:,4]]
    old=Y@WT+np.where(k%4==0,.41,np.where(k%4==2,.06,-.47))+(k%16==0)*.3
    return f,F,old,E
NAMES=['kick','snare','hat','voc','oth','bass','bar1','bar3','beat24','8th','16th','pitch','sus','peak','Rk','Rs','Rh','Rv','Ro','Rb','shD','shB','shO','shV','loud','mel8','mel16']
def label(i,f,N,off):
    t=np.array(f['t'][:-1])/1000; y=np.zeros(len(t)); lost=0
    for q in N:
        k=np.abs(t-q[0]-off).argmin()
        if abs(t[k]-q[0]-off)<.05: y[k]=1
        else: lost+=1
    return y,lost
if __name__=='__main__':
    D={}
    for i in ('s1','s2','f1','f2'):
        f,F,old,E=feats(i); H=load(i); H.pop('_tempo',0); big=max(H.values(),key=len); S=[label(i,f,big,o)[0]@F[:,:6].max(1) for o in np.arange(-.1,.101,.01)]; off=np.arange(-.1,.101,.01)[int(np.argmax(S))]
        D[i]=(f,F,old,E,{k:label(i,f,N,off) for k,N in H.items() if len(N)>5}); print(i,'off',round(off,3),{k:(int(v[0].sum()),v[1]) for k,v in D[i][4].items()})
    for grp in (('s1','s2'),('f1','f2'),('s1','s2','f1','f2')):
        for te in grp:
            tr=[a for a in grp if a!=te]; XX=np.concatenate([D[a][1] for a in tr for k in D[a][4]]); yy=np.concatenate([D[a][4][k][0] for a in tr for k in D[a][4]])
            m=LR(C=.3,max_iter=3000).fit(XX,yy); p=m.decision_function(D[te][1])
            print(grp,'test',te,{k:(round(auc(v[0],D[te][2]),3),round(auc(v[0],p),3)) for k,v in D[te][4].items()})
        m=LR(C=.3,max_iter=3000).fit(np.concatenate([D[a][1] for a in grp for k in D[a][4]]),np.concatenate([D[a][4][k][0] for a in grp for k in D[a][4]])); print({n:round(c,2) for n,c in zip(NAMES,m.coef_[0])})
