"""note-placement weights from the opened human charts, with only what the phone can hear too"""
import warnings; warnings.filterwarnings('ignore'); import sys,json,numpy as np; sys.path.insert(0,'/root/w/bin'); from human import load; from learn import feats,label
from sklearn.linear_model import LogisticRegression as LR; from sklearn.metrics import roc_auc_score as auc
off={'s1':.01,'s2':-.04,'f1':-.04,'f2':-.04}
def F2(i):
    f,F,old,E=feats(i); Y=F[:,:6]; R=F[:,14:20]; g=lambda Y:np.c_[Y[:,0],Y[:,1],Y[:,2],np.maximum(Y[:,3],Y[:,4]),Y[:,5]]; per=f['per']; k=np.arange(len(Y))
    if 60000/per>=152: pass
    return f,np.c_[g(Y),g(R),F[:,6:11],F[:,11],E[:,4]],old
N=['kick','snare','hat','lead','bass','Rkick','Rsnare','Rhat','Rlead','Rbass','bar1','bar3','beat24','8th','16th','pitch','loud']
if __name__=='__main__':
    D={i:F2(i) for i in off}; Y={}
    for i in off:
        H=load(i); H.pop('_tempo',0); Y[i]=[label(i,D[i][0],n,off[i])[0] for n in H.values() if len(n)>100]
    def fit(ids):
        X=np.concatenate([D[a][1] for a in ids for _ in Y[a]]); y=np.concatenate([v for a in ids for v in Y[a]]); w=np.concatenate([np.full(len(v),1/len(Y[a])) for a in ids for v in Y[a]]); return LR(C=.02,max_iter=5000).fit(X,y,w)
    for t in off:
        m=fit([a for a in off if a!=t]); p=m.decision_function(D[t][1]); print(t,[(round(auc(v,D[t][2]),3),round(auc(v,p),3)) for v in Y[t]])
    m=fit(list(off)); print({n:round(float(c),2) for n,c in zip(N,m.coef_[0])},m.intercept_)
