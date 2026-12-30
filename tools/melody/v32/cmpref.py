"""my chart vs the human one: cmpref.py dir ids..."""
import sys,json,numpy as np; sys.path.insert(0,'/root/w/bin'); from human import load
def mine(d,i):
    g=json.load(open(f'/root/w/{d}/{i}.json')); o={}
    for k in ('easy','normal','hard','expert'):
        N={}
        for t,l,h,_ in g[k]: N.setdefault(t,[t/1000,0,[],0]); N[t][2].append(l); N[t][3]=max(N[t][3],h/1000)
        o[k]=[N[t] for t in sorted(N)]
    return o
def stat(N,per):
    t=np.array([n[0] for n in N]); g=np.diff(t)/per; ch=[len(n[2])>1 for n in N]
    same=np.mean([a[2]==b[2] for a,b in zip(N,N[1:])]); same_long=np.mean([b[2]==a[2] and (b[0]-a[0])<.3 for a,b in zip(N,N[1:])])
    sl=np.round(t/per*4).astype(int); sl-=sl[0]; S={s:tuple(n[2]) for s,n in zip(sl,N)}
    def rep(k): 
        r=[(s-k in S) for s in S if s>=k]; l=[S[s-k]==S[s] for s in S if s-k in S]; return round(float(np.mean(r)),2),round(float(np.mean(l)) if l else 0,2)
    # zero gaps: bars without notes
    bars=len(set(sl//16))/(sl[-1]//16+1)
    gq=np.round(g*4)/4; vals,c=np.unique(gq,return_counts=True); top=sorted(zip(c/len(gq),vals))[::-1][:4]
    chg=np.mean(gq[1:]!=gq[:-1])
    return dict(n=len(N),nps=round(len(N)/(t[-1]-t[0]),2),chord=round(float(np.mean(ch)),2),hold=round(float(np.mean([n[3]>0 for n in N])),2),same=round(float(same),2),jack=round(float(same_long),2),rep1=rep(16),rep2=rep(32),rep4=rep(64),bars=round(bars,2),gapchange=round(float(chg),2),gaps=[(float(v),round(float(c),2)) for c,v in top])
def match(A,B,tol=.045,off=0):
    a=np.array([n[0] for n in A]); b=np.array([n[0] for n in B])+off; f=lambda x,y:np.mean([np.abs(y-v).min()<tol for v in x]); return round(float(f(a,b)),2),round(float(f(b,a)),2)
if __name__=='__main__':
    D=sys.argv[1]
    for i in sys.argv[2:]:
        H=load(i); H.pop('_tempo',0); M=mine(D,i); per=json.load(open(f'/root/w/feat/{i}.json'))['per']/1000; per=per/2 if per>.5 else per
        big=max(H.values(),key=len); mm=M['expert']; offs=np.arange(-.12,.121,.005); sc=[match(mm,big,.02,o)[0] for o in offs]; off=float(offs[int(np.argmax(sc))]); print('=====',i,'human chart shift',round(off,3),'per',round(per,3))
        for h,N in H.items():
            if len(N)<5: continue
            nps=len(N)/(N[-1][0]-N[0][0]); k=min(M,key=lambda k:abs(np.log(len(M[k])/(M[k][-1][0]-M[k][0][0])/nps)))
            print(f'H {h:9s}',stat(N,per)); print(f'M {k:9s}',stat(M[k],per),'mine-on-human, human-in-mine',match(M[k],N,.045,off))
