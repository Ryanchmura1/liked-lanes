"""stems -> note events per stem + beat grid.  usage: transcribe.py id..."""
import sys,os,json,numpy as np,librosa,warnings,logging
warnings.filterwarnings('ignore'); logging.disable(50)
from scipy.ndimage import maximum_filter1d,median_filter,uniform_filter1d
from scipy.signal import find_peaks
import onnxruntime as ort
SR=22050; HOP=128; FPS=SR/HOP
W=__import__('os').environ.get('MELODY_WORK','/root/w')
from basic_pitch import inference as bpi
import pathlib,basic_pitch
_model=None
def bp(x):
    global _model
    import soundfile as sf,tempfile
    if _model is None:
        _model=bpi.Model(pathlib.Path(basic_pitch.__file__).parent/'saved_models/icassp_2022/nmp.onnx')
    with tempfile.NamedTemporaryFile(suffix='.wav') as t:
        sf.write(t.name,x,SR); o=bpi.run_inference(t.name,_model)
    from basic_pitch.note_creation import model_frames_to_time
    return o['note'],o['onset'],model_frames_to_time(o['note'].shape[0])
def flux(x,n_fft=1024,lo=0,hi=None,lag=4):
    S=np.abs(librosa.stft(x,n_fft=n_fft,hop_length=HOP,center=True))
    M=librosa.feature.melspectrogram(S=S**2,sr=SR,n_mels=64,fmin=max(30,lo),fmax=hi or 10000)
    L=np.log1p(200*M/(np.percentile(M.max(0),99)+1e-9)*10)
    ref=maximum_filter1d(L,3,axis=0)
    d=np.zeros_like(L); d[:,lag:]=np.maximum(0,L[:,lag:]-ref[:,:-lag])
    return d.mean(0)
def rms(x,win=1024):
    return librosa.feature.rms(y=x,frame_length=win,hop_length=HOP)[0]
def attack(x,t):
    """refine onset time: steepest log-energy rise within -35..+35 ms"""
    a=int((t-0.045)*SR); b=int((t+0.045)*SR)
    if a<240 or b>len(x)-300: return t
    h=48; s=x[a-240:b+240]; e=np.convolve(s*s,np.hanning(220),'same')[::h]
    l=np.log(e+1e-5*(e.max()+1e-9)+1e-10); d=l[4:]-l[:-4]
    tt=(np.arange(len(d))*h+2*h+a-240)/SR
    d=d*np.exp(-0.5*((tt-t)/0.022)**2); k=int(d.argmax())
    return float(tt[k]) if d[k]>0.5 else t
def peaks(f,k=1.0,mind=0.07):
    m=uniform_filter1d(f,int(FPS*.8)); fl=np.percentile(f,95)*.12
    p,_=find_peaks(f,height=np.maximum(m*1.25*k+fl*k,1e-6),distance=int(FPS*mind),prominence=fl)
    return p
def notes_for(name,x,mixr):
    """list of [t,dur,pitch(midi, 0=unpitched),strength]"""
    r=rms(x); f=flux(x,lo=80 if name!='bass' else 30,hi=8000 if name!='bass' else 1500)
    n=min(len(r),len(f)); r=r[:n]; f=f[:n]
    act=r>max(0.004,0.12*np.percentile(r,97))
    act&=r>0.06*np.maximum(uniform_filter1d(mixr[:n],int(FPS*2)),1e-4)
    N,O,tm=bp(x)
    lo,hi={'vocals':(40,84),'other':(45,100),'bass':(24,60)}[name]
    a,b=lo-21,min(hi-21+1,88); N=N[:,a:b]; O=O[:,a:b]
    # salience of the lead line: loud and, in the instruments, high
    tilt=np.linspace(.85,1.1,b-a) if name=='other' else np.ones(b-a)
    T=lambda t:int(np.searchsorted(tm,t))
    cand=[]
    fp=f/(np.percentile(f,99)+1e-9)
    for p in peaks(f,1.0):
        if act[min(n-1,p+int(.03*FPS))]: cand.append((p/FPS,min(1.5,fp[p]),0))
    om=(O*tilt).max(1); on=om/(np.percentile(om,99)+1e-9)
    pk,_=find_peaks(om,height=.45 if name!='vocals' else .4,distance=6)
    for p in pk:
        t=tm[p]
        if act[min(n-1,int(t*FPS)+4)] : cand.append((t,.5+.6*om[p],1))
    cand.sort(); ev=[]
    for t,s,k in cand:
        if ev and t-ev[-1][0]<.075:
            e=ev[-1]
            if k!=e[2]: e[1]+=s*.6; e[2]=2
            if k==0 : e[0]=t if e[2]!=2 or s>e[1] else e[0]
            e[1]=max(e[1],s)
        else: ev.append([t,s,k])
    out=[]; rs=rms(x,512)
    for i,(t,s,k) in enumerate(ev):
        nx=ev[i+1][0] if i+1<len(ev) else len(x)/SR
        i0=T(t+.02); i1=max(i0+3,min(T(nx),i0+30)); seg=(N[i0:i1]*tilt)
        pit=0
        if len(seg):
            sc=seg.mean(0)+.6*O[max(0,T(t)-3):T(t)+4].max(0)*tilt; j=int(sc.argmax())
            if N[i0:i1,j].mean()>.22: pit=j+lo
        # note end: pitch gone or level fallen
        fi=int(t*FPS); pkv=r[fi:fi+int(.12*FPS)].max() if fi<n-2 else 0
        e=fi+int(.06*FPS); lim=int(nx*FPS)
        while e<min(n,lim) and r[e]>pkv*(.35 if name=='vocals' else .3): e+=1
        d=e/FPS-t
        if pit:
            g=i0+3; miss=0
            while g<len(N) and tm[g]<nx and miss<8: miss=miss+1 if N[g,pit-lo]<.18 else 0; g+=1
            d=min(d,max(.08,tm[min(g,len(tm)-1)]-t-(miss/86))) if N[i0:i1,pit-lo].mean()>.3 else min(d,.3)
        else: d=min(d,.6)
        out.append([attack(x,t),float(d),int(pit),float(s)])
    # drop a re-detection of a note already ringing at the same pitch with a weak attack
    res=[]
    for o in sorted(out):
        if res and o[0]-res[-1][0]<.06:
            if o[3]>res[-1][3]: res[-1]=o
            continue
        if res and o[2] and o[2]==res[-1][2] and o[3]<.42 and o[0]-(res[-1][0]+res[-1][1])<.03:
            res[-1][1]=o[0]+o[1]-res[-1][0]; continue
        if res:
            # a held note that wobbles is one note: a new one needs the level to jump or the pitch to move
            q=int(o[0]*FPS); rise=rs[q:q+int(.07*FPS)].max(initial=0)/(rs[max(0,q-int(.05*FPS)):max(1,q-int(.005*FPS))].mean()+1e-6)
            ringing=o[0]-(res[-1][0]+res[-1][1])<.06
            if ringing and rise<(1.22 if o[2]==res[-1][2] or not o[2] else 1.0) and (not o[2] or not res[-1][2] or abs(o[2]-res[-1][2])<1):
                res[-1][1]=o[0]+o[1]-res[-1][0]; res[-1][2]=res[-1][2] or o[2]; continue
        res.append(o)
    return res
def grid(st):
    """constant tempo by circular fit of onset times; returns period, phase, quality"""
    nz=lambda a:a/(np.percentile(a,99.5)+1e-9)
    f=nz(flux(st['drums'],lag=3))+.45*nz(flux(st['other'],lag=3))+.15*nz(flux(st['bass'],lo=30,hi=1500,lag=3))
    f=nz(f); p=peaks(f,1.0,.05); t=p/FPS; w=np.minimum(f[p],1.2)
    # coarse autocorrelation prior
    z=f-f.mean(); F=np.fft.rfft(z,2*len(z)); ac=np.fft.irfft(F*np.conj(F))[:int(FPS*4)]; ac/=ac[0]
    def acat(L): i=int(L); return ac[i]*(1-L+i)+ac[i+1]*(L-i) if i+1<len(ac) else 0
    best=[]
    T=t[-1]-t[0]; 
    P=1/np.arange(70/60,190/60,1/(T*6))     # beat freq step fine enough
    def res(per): return abs(np.exp(2j*np.pi*np.outer(1/per,t))@w)/w.sum()
    r4=res(P/4); r2=res(P/2); r1=res(P)
    pr=np.exp(-.5*(np.log2(60/P/125)/.55)**2)
    A=np.array([acat(q*FPS)+.6*acat(2*q*FPS)+.4*acat(4*q*FPS) for q in P])
    sc=(r4*1.6+r2+r1*.6+.7*np.maximum(A,0))*pr
    j=int(sc.argmax()); per=P[j]
    q=[float(r4[j]),float(r2[j]),float(r1[j])]
    # refine
    for sp in (.0008,.0002):
        c=per*(1+np.linspace(-sp,sp,81)); s=res(c/4)+res(c/2)+res(c); per=c[int(s.argmax())]
    bpm=60/per
    for den in (1,2):
        wb=round(bpm*den)/den; c=60/wb
        if abs(wb-bpm)*T/60<.35 and (res(np.array([c/4]))+res(np.array([c/2])))[0]>.93*(res(np.array([per/4]))+res(np.array([per/2])))[0]: per=c;break
    ph=np.arange(0,per,.002); k=len(f)
    fs=maximum_filter1d(f,3); beats=np.arange(int(k/FPS/per)-1)*per
    s=np.array([fs[np.minimum(k-1,((beats+a)*FPS).astype(int))].mean() for a in ph])
    # kick/bass emphasis picks beat vs offbeat
    lowf=flux(st['drums'],lo=30,hi=160,lag=3); lowf=maximum_filter1d(lowf/np.percentile(lowf,99.5),3)[:k]
    s2=np.array([lowf[np.minimum(len(lowf)-1,((beats+a)*FPS).astype(int))].mean() for a in ph])
    phase=float(ph[int((s/s.max()+s2/(s2.max()+1e-9)).argmax())])
    d=((t-phase)/per*4); rr=(d-np.round(d))*per/4; ok=np.abs(rr)<.03
    if ok.sum()>10: phase+=float(np.average(rr[ok],weights=w[ok]))
    # drift: residual against 16ths per 8 s window, smooth
    wt=np.arange(0,len(st['drums'])/SR+4,4.); off=np.zeros(len(wt)); c=0; rs=[]
    for i,a in enumerate(wt):
        m=(t>a-6)&(t<a+6); 
        if m.sum()>10:
            zc=(np.exp(2j*np.pi*(t[m]-phase-c)/(per/2))*w[m]).sum()/w[m].sum()
            rs.append(abs(zc))
            if abs(zc)>.25: c+=np.angle(zc)/(2*np.pi)*per/2*.8
        off[i]=c
    # downbeat: chord/bass change and kick energy on beat b mod 4
    nb=int((len(st['drums'])/SR-phase)/per)-1; low=flux(st['bass'],lo=30,hi=600)+flux(st['drums'],lo=30,hi=160)
    bt=phase+np.arange(nb)*per; g=maximum_filter1d(low,9)
    ch=librosa.feature.chroma_stft(y=st['other']+st['bass'],sr=SR,hop_length=1024,n_fft=4096); cf=SR/1024
    dc=[]
    for b in bt:
        i=int(b*cf); u=ch[:,max(0,i-int(per*2*cf)):max(1,i)].mean(1); v=ch[:,i:i+max(1,int(per*2*cf))].mean(1); dc.append(np.linalg.norm(u-v))
    dc=np.nan_to_num(np.array(dc)); gv=g[np.minimum(len(g)-1,(bt*FPS).astype(int))]
    v=[dc[k::4].mean()/(dc.mean()+1e-9)*2+gv[k::4].mean()/(gv.mean()+1e-9) for k in range(4)]
    bar=int(np.argmax(v))
    return dict(period=per,phase=phase+bar*per,q=q,wt=wt.tolist(),off=off.tolist(),lock=float(np.mean(rs)) if rs else 0,bar=v)
if __name__=='__main__':
    for i in sys.argv[1:]:
        z=np.load(f'{W}/stems/{i}.npz'); st={k:z[k].astype('f4')/32767 for k in z.files}
        mix=sum(st.values()); mr=rms(mix)
        g=grid(st); o=dict(grid=g,dur=len(mix)/SR,notes={k:notes_for(k,st[k],mr) for k in ('vocals','other','bass')})
        dr=flux(st['drums'],lag=3); dr/=np.percentile(dr,99.5)+1e-9; lo=flux(st['drums'],lo=30,hi=160,lag=3); lo/=np.percentile(lo,99.5)+1e-9
        rd=rms(st['drums']); o['notes']['drums']=[[attack(st['drums'],p/FPS),.1,0,float(min(1.5,dr[p]+.5*lo[p]))] for p in peaks(dr,1.0) if rd[p]>.004]
        ds=int(FPS*.05); o['rms']={k:[round(float(v),4) for v in rms(st[k],2048)[::ds]] for k in st}; o['rmsdt']=ds/FPS
        json.dump(o,open(f'{W}/tr/{i}.json','w'),default=float)
        off=np.array(g['off']); print(i,'bpm %.2f'%(60/g['period']),'q',np.round(g['q'],2),'lock %.2f'%g['lock'],'drift ms',round(1000*(off.max()-off.min())),{k:len(v) for k,v in o['notes'].items()},'bar',np.round(g['bar'],2),flush=True)
