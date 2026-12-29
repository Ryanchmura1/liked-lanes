"""stems + grid -> loudness of each attack type on every 16th: sl/<id>.npz (all that groove.py needs besides tr/)"""
import sys; sys.path.insert(0,__file__.rsplit('/',1)[0]); import json; from transcribe import *; from chart import Grid
for i in sys.argv[1:]:
    tr=json.load(open(f'{W}/tr/{i}.json')); G=Grid(tr['grid'],tr['dur']); z=np.load(f'{W}/stems/{i}.npz'); st={a:z[a].astype('f4')/32767 for a in z.files}
    mix=rms(sum(st.values()),2048); ref=np.percentile(mix,97)
    F=dict(kick=flux(st['drums'],lo=30,hi=150,lag=2),snare=flux(st['drums'],lo=180,hi=3000,lag=2),hat=flux(st['drums'],lo=6000,hi=10500,lag=2),voc=flux(st['vocals'],lag=2),oth=flux(st['other'],lag=2),bass=flux(st['bass'],lo=30,hi=1500,lag=2))
    src=dict(kick='drums',snare='drums',hat='drums',voc='vocals',oth='other',bass='bass'); lv={k:rms(v,2048) for k,v in st.items()}
    n=int(G.b(tr['dur'])*4); ts=np.array([G.t(s/4) for s in range(n)]); X=np.zeros((n,6)); E=np.zeros((n,5))
    for j,(k,f) in enumerate(F.items()):
        f=f*np.clip(lv[src[k]][:len(f)]/(.05*ref)-.2,0,1)          # leakage in a silent part is not an attack
        f=np.minimum(1.5,f/(np.percentile(f,99)+1e-9))
        for s,q in enumerate(ts): X[s,j]=f[max(0,int((q-.03)*FPS)):max(1,int((q+.03)*FPS)+1)].max(initial=0)
    for j,k in enumerate(('drums','bass','other','vocals')):
        for s,q in enumerate(ts): E[s,j]=lv[k][max(0,int(q*FPS)):max(1,int((q+G.P/4)*FPS))].mean() if q>=0 else 0
    for s,q in enumerate(ts): E[s,4]=mix[max(0,int(q*FPS)):max(1,int((q+G.P/4)*FPS))].mean() if q>=0 else 0
    np.savez_compressed(f'{W}/sl/{i}.npz',X=X.astype('f4'),E=(np.nan_to_num(E)/ref).astype('f4')); print(i,n,flush=True)
