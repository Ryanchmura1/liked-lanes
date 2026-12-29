"""sl/ + tr/ -> feat/<id>.json, the input of groove.js"""
import sys,json,numpy as np; sys.path.insert(0,__file__.rsplit('/',1)[0]); from chart import Grid,W
for i in sys.argv[1:]:
    tr=json.load(open(f'{W}/tr/{i}.json')); G=Grid(tr['grid'],tr['dur']); z=np.load(f'{W}/sl/{i}.npz'); X,E=z['X'],z['E']; n=len(X)
    pit=np.zeros(n,int); sus=np.zeros(n); st=np.zeros(n)
    lead=np.where(E[:,3]>.12,'vocals','other')
    for k in ('other','vocals','bass'):
        for t,d,p,s in tr['notes'][k]:
            q=int(round(G.b(t)*4))
            if not 0<=q<n or not p or (k!='bass' and lead[q]!=k): continue
            if k=='bass' and pit[q]: continue
            if s>st[q] or k!='bass' and not pit[q]: pit[q]=p+(24 if k=='bass' else 0); sus[q]=d/G.P*4; st[q]=s
    json.dump(dict(id=i,n=n,per=G.P*1000,dur=tr['dur']*1000,lock=max(tr['grid']['q'][:2]),t=[round(G.t(s/4)*1000,1) for s in range(n+1)],
      X=np.round(X,3).tolist(),E=np.round(E,3).tolist(),pitch=pit.tolist(),sus=np.round(sus,1).tolist()),open(f'{W}/feat/{i}.json','w'),default=float)
