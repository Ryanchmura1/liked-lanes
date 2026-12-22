"""note events -> 4 difficulties.  chart.py id... ; writes ch/<id>.json"""
import sys,json,numpy as np
W=__import__('os').environ.get('MELODY_WORK','/root/w')
class Grid:
    def __init__(s,g,dur):
        s.P=g['period'];s.ph=g['phase'];s.wt=np.array(g['wt']);s.off=np.array(g['off'])
        while s.ph>0.02: s.ph-=4*s.P
    def b(s,t): return (t-s.ph-np.interp(t,s.wt,s.off))/s.P
    def t(s,b): x=s.ph+b*s.P; return x+np.interp(x,s.wt,s.off)
def lead(tr,G,nb):
    """which part to play in each half bar: Viterbi over vocals/other/bass/drums"""
    src=['vocals','other','bass','drums']; dt=tr['rmsdt']; H=2
    n=int(np.ceil(nb/H)); R={k:np.array(tr['rms'][k]) for k in src}; S=np.zeros((n,4))
    tot=np.sqrt(sum(v**2 for v in R.values()))+1e-6
    pk={k:np.percentile(R[k],95)+1e-6 for k in src}
    cnt={k:np.histogram([G.b(e[0]) for e in tr['notes'][k]],bins=np.arange(n+1)*H)[0] for k in src}
    pits={k:[set() for _ in range(n)] for k in src}
    for k in src:
        for e in tr['notes'][k]:
            h=int(G.b(e[0])//H)
            if 0<=h<n and e[2]: pits[k][h].add(e[2])
    base={'vocals':1.5,'other':1.0,'bass':.55,'drums':.12}
    for h in range(n):
        a=int(max(0,G.t(h*H))/dt); b=max(a+1,int(max(0,G.t((h+1)*H))/dt))
        for j,k in enumerate(src):
            seg=R[k][a:b]
            if not len(seg): continue
            share=float((seg/tot[a:a+len(seg)]).mean()); lev=float(min(1,seg.mean()/pk[k]*1.6))
            c=cnt[k][h]; dens=min(1,c/3)*(1 if c<=11 else .8)
            mel=1 if k in('vocals','drums') else .55+.15*min(3,len(pits[k][h]))
            S[h,j]=base[k]*dens*mel*lev**.5*min(1,share*2.6)**.6 if c else 0
    sw=.55; D=S[0].copy(); bk=[]
    for h in range(1,n):
        c=D[None,:]-sw*(1 if h%2==0 else 1.5)*(1-np.eye(4)); j=c.argmax(1); bk.append(j); D=c[np.arange(4),j]+S[h]
    p=[int(D.argmax())]
    for j in bk[::-1]: p.append(int(j[p[-1]]))
    p=p[::-1]
    return [src[i] for i in p],S
def events(tr,G,nb):
    ld,S=lead(tr,G,nb); ev=[]
    for k,L in tr['notes'].items():
        for t,d,p,s in L:
            b=G.b(t); h=int(b//2)
            if b<0 or h>=len(ld): continue
            ev.append(dict(t=t,b=b,d=d,p=p,s=s,k=k,h=h,lead=ld[h]==k))
    ev.sort(key=lambda e:e['t'])
    main=[e for e in ev if e['lead']]
    # rests longer than 1.5 beats in the lead are answered by the next best part
    order={'vocals':0,'other':1,'bass':2,'drums':3}; out=list(main); tt=[e['b'] for e in main]
    edges=[-1.]+[e['b']+min(4,e['d']/G.P) for e in main]; nxt=tt+[nb]
    for a,b in zip(edges,nxt):
        if b-a<1.9: continue
        c=0
        for k in ('other','bass','vocals','drums'):
            f=[dict(e,fill=True) for e in ev if e['k']==k and not e['lead'] and a+.4<e['b']<b-.4 and e['s']>(.3 if k!='drums' else .55)]
            if len(f)>=max(1,(b-a)/3): out+=f; break
    out.sort(key=lambda e:e['t']); return out,ld,ev
def quant(ev,G):
    """put notes on the grid when they sit on it; triplets too; else leave them where they sound"""
    for e in ev:
        best=None
        for den,tol in((4,.034),(3,.02),(6,.014)):
            q=round(e['b']*den)/den; r=abs(e['b']-q)*G.P
            if r<=tol and (den==4 or best is None): best=q
        e['q']=best; e['tq']=G.t(best) if best is not None else e['t']; e['bq']=best if best is not None else e['b']
    return ev
def consensus(ev,nb):
    """bars that repeat (same part, same rhythm and shape) vote on their notes, so a loop is charted the same each time"""
    bars={}
    for e in ev: bars.setdefault(int(e['bq']//4),[]).append(e)
    def sig(L):
        v=np.zeros(16)
        for e in L: v[min(15,int(round((e['bq']%4)*4)))]=1
        return v
    def pit(L):
        v=np.full(16,np.nan)
        for e in L:
            if e['p']: v[min(15,int(round((e['bq']%4)*4)))]=e['p']
        return v
    cl=[]
    for b in sorted(bars):
        L=bars[b]; ks={e['k'] for e in L}
        if len(ks)>1 or len(L)<2: continue
        k=ks.pop(); s=sig(L); p=pit(L); hit=None; bs=.72 if k!='vocals' else .8
        for c in cl:
            if c['k']!=k: continue
            m=c['s']/c['n']; jac=np.minimum(m,s).sum()/np.maximum(m,s).sum()
            q=np.nanmedian(np.array(c['p']),0) if len(c['p']) else p
            both=~np.isnan(q)&~np.isnan(p); same=np.mean(np.abs(q[both]-p[both])<1.1) if both.sum()>1 else .5
            v=.6*jac+.4*same
            if v>bs: bs=v; hit=c
        if hit: hit['s']+=s; hit['n']+=1; hit['p'].append(p); hit['b'].append(b)
        else: cl.append(dict(k=k,s=s.copy(),n=1,p=[p],b=[b]))
    n=0; rep={}
    for ci,c in enumerate(cl):
        if c['n']<3: continue
        import warnings
        with warnings.catch_warnings(): warnings.simplefilter('ignore'); mp=np.nanmedian(np.array(c['p']),0)
        for b in c['b']:
            rep[b]=ci; keep=[]
            for e in bars[b]:
                sl=min(15,int(round((e['bq']%4)*4))); v=c['s'][sl]/c['n']
                if v<.34 and e['s']<.8: e['drop']=True; n+=1
                elif not np.isnan(mp[sl]): e['p']=int(round(mp[sl]))
    return [e for e in ev if not e.get('drop')],rep
CFG={'easy':dict(gap=.95,ms=420,cap=1.05,hold=1.4,ch=0),
     'normal':dict(gap=.48,ms=235,cap=1.9,hold=1.2,ch=.0),
     'hard':dict(gap=.24,ms=140,cap=3.1,hold=.95,ch=.04),
     'expert':dict(gap=.2,ms=95,cap=99,hold=.9,ch=.08)}
def metric(b):
    if abs(b*4-round(b*4))>.05: return .1
    q=int(round(b*4))
    return .5 if q%16==0 else .42 if q%8==0 else .34 if q%4==0 else .18 if q%2==0 else 0
def thin(ev,c,P):
    """keep the most important notes that fit; importance = accent, length, melodic turning points"""
    for i,e in enumerate(ev):
        l=ev[i-1] if i else None; r=ev[i+1] if i+1<len(ev) else None
        room=(r['tq']-e['tq'] if r else 1); before=(e['tq']-l['tq'] if l else 2)
        w=metric(e['bq'])+.35*min(1.2,e['s'])+.3*min(1,room/P/1.5)+.35*(before>P*.9)
        if l and r and e['p'] and l['p'] and r['p'] and l['k']==e['k']==r['k']:
            if (e['p']-l['p'])*(r['p']-e['p'])<0: w+=.12
            if e['p']==l['p']: w-=.1
        if e.get('fill'): w-=.25
        e['w']=w
    gap=max(c['gap']*P,c['ms']/1000)-.012; out=[]; T=[]
    import bisect
    cnt={}
    for e in sorted(ev,key=lambda e:-e['w']):
        i=bisect.bisect(T,e['tq'])
        if (i and e['tq']-T[i-1]<gap) or (i<len(T) and T[i]-e['tq']<gap): continue
        h=int(e['bq']//4)
        if cnt.get(h,0)>=c['cap']*4: continue
        cnt[h]=cnt.get(h,0)+1; T.insert(i,e['tq']); out.append(e)
    return sorted((dict(e) for e in out),key=lambda e:e['tq'])
def lanes(ev,P,join=1.6):
    """3 lanes by melodic contour: up goes right, down goes left, a repeated pitch stays put"""
    ph=[]; 
    for e in ev:
        if ph and e['k']==ph[-1][-1]['k'] and e['tq']-ph[-1][-1]['tq']<P*join and e['bq']-ph[-1][0]['bq']<8: ph[-1].append(e)
        else: ph.append([e])
    G={}
    for k in {e['k'] for e in ev}:
        q=[e['p'] for e in ev if e['k']==k and e['p']]
        if q: G[k]=np.percentile(q,[12,88])
    last=None
    for L in ph:
        p=np.array([e['p'] for e in L],float); n=len(L); has=p>0
        tgt=np.ones(n)
        if has.sum()>=1:
            # local pitch range, blended with the wider phrase
            lo,hi=np.percentile(p[has],[5,95]); span=max(hi-lo,4); mid=(lo+hi)/2
            loc=np.clip(1+(p[has]-mid)/span*2.5,0,2); a,b=G[L[0]['k']]; glo=np.clip((p[has]-a)/max(b-a,3)*2,0,2)
            w=min(.75,(hi-lo)/6*.75) if n>1 else 0; tgt[has]=w*loc+(1-w)*glo      # flat or single-note phrases sit where they lie in the song
        n_un=0; C=np.zeros((n,3,4))+1e9; B={}
        for l in range(3): C[0,l,0]=(.5*abs(l-tgt[0])**1.3 if has[0] else .1*abs(l-1))+(0.3 if last is not None and l==last else 0)
        for i in range(1,n):
            dt=L[i]['tq']-L[i-1]['tq']; dp=(p[i]-p[i-1]) if has[i] and has[i-1] else None
            for l in range(3):
                u=.5*abs(l-tgt[i])**1.3 if has[i] else .08*abs(l-1)
                for a in range(3):
                    if dp is None: c=.45 if a==l else (.1 if abs(a-l)==1 else .3)      # spoken/unpitched: roll across
                    elif abs(dp)<.6: c=0 if a==l else .9
                    elif dp>0: c=(0 if l==a+1 else .15 if l>a else .95 if l==a else 2.2)
                    else: c=(0 if l==a-1 else .15 if l<a else .95 if l==a else 2.2)
                    if dp is not None and abs(dp)>7 and abs(l-a)==2: c-=.15
                    for r in range(4):
                        v=C[i-1,a,r]
                        if v>=1e8: continue
                        rr=0
                        if a==l:
                            rr=min(3,r+1)
                            if dt<.17: v=v+(.35 if r==0 else 1.3 if r==1 else 3)      # thumbs can't hammer one lane fast
                            elif r>=2: v=v+(.5 if r==2 else 1.9)      # a droning note still moves every few taps
                        v=v+c+u
                        if v<C[i,l,rr]: C[i,l,rr]=v; B[i,l,rr]=(a,r)
        l,r=np.unravel_index(C[n-1].argmin(),(3,4)); l,r=int(l),int(r)
        for i in range(n-1,-1,-1):
            L[i]['l']=l
            if i: l,r=B[i,l,r]
        last=L[-1]['l']
def build(tr):
    G=Grid(tr['grid'],tr['dur']); nb=G.b(tr['dur']-.6); ev,ld,allv=events(tr,G,nb)
    ev=[e for e in ev if e['t']>1.2 and e['t']<tr['dur']-.8]
    quant(ev,G); ev,rep=consensus(ev,nb); res={}
    # one note per moment
    u=[]
    for e in ev:
        if u and e['tq']-u[-1]['tq']<.07:
            if e['s']>u[-1]['s'] and not e.get('fill'): u[-1]=e
            continue
        u.append(e)
    hits=np.array([e['t'] for e in allv if e['k']=='drums']); hs=np.array([e['s'] for e in allv if e['k']=='drums'])
    for d,c in CFG.items():
        n=thin(u,c,G.P); lanes(n,G.P,{'easy':2.6,'normal':2.1}.get(d,1.6)); out=[]
        acc=[]
        for i,e in enumerate(n):
            nx=n[i+1]['tq'] if i+1<len(n) else tr['dur']-.5
            ln=min(e['d'],nx-e['tq']-max(.12,G.P*.22),G.P*6)
            ln=ln if ln>=max(c['hold']*G.P,.42) and e['k']!='drums' and e['p'] else 0
            if ln: ln=max(.35,round(ln/G.P*4)/4*G.P)
            if ln and e['tq']+ln>nx-.1: ln=0
            out.append([round(e['tq']*1000),e['l'],round(ln*1000)])
            if c['ch'] and not ln and metric(e['bq'])>=.34 and len(hits):
                j=np.abs(hits-e['t']).argmin()
                if abs(hits[j]-e['t'])<.05: acc.append((hs[j]+e['s']+(.5 if metric(e['bq'])>=.5 else 0),i))
        # doubles only on the biggest accents where lead and drums land together
        acc.sort(reverse=True); used=[]; ex=[]
        for _,i in acc:
            if len(ex)>=c['ch']*len(n): break
            if any(abs(out[i][0]-t)<G.P*1900 for t in used): continue
            used.append(out[i][0]); l=out[i][1]; ex.append([out[i][0],(0 if l==2 else 2) if l!=1 else (2 if i%2 else 0),0])
        res[d]=sorted(out+ex)
    return res,G,ld,u,rep,allv
if __name__=='__main__':
    import collections
    for i in sys.argv[1:]:
        tr=json.load(open(f'{W}/tr/{i}.json')); r,G,ld,u,rep,allv=build(tr)
        json.dump(dict(levels=r,bpm=60/G.P),open(f'{W}/ch/{i}.json','w'))
        m=tr['dur']/60
        print(i,'%.1f'%(60/G.P),dict(collections.Counter(ld)),'rep',len(rep),{d:(round(len(n)/m),sum(x[2]>0 for x in n),[sum(x[1]==l for x in n) for l in range(3)]) for d,n in r.items()})
