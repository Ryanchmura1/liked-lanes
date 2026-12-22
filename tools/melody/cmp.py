"""independent check: pitch by pYIN on the vocal stem (not used to build the levels), onsets by librosa on lead stems"""
import sys,json,numpy as np,librosa,os
W=__import__('os').environ.get('MELODY_WORK','/root/w')
def contour(L,f,t0,tol=.6):
    n=[a for i,a in enumerate(L) if not any(j!=i and 0<=j<len(L) and abs(L[j][0]-a[0])<5 for j in(i-1,i+1))]; g=t=0
    for a,b in zip(n,n[1:]):
        if b[0]-a[0]>900: continue
        p,q=f(a[0]/1000),f(b[0]/1000)
        if p is None or q is None or abs(p-q)<tol: continue
        t+=1; g+=np.sign(b[1]-a[1])==np.sign(q-p)
    return g,t
def main(i):
    fn=f'{W}/f0/{i}.npz'
    if not os.path.exists(fn):
        z=np.load(f'{W}/stems/{i}.npz'); v=z['vocals'].astype('f4')/32767
        f0,vo,_=librosa.pyin(v,fmin=80,fmax=900,sr=22050,frame_length=1024,hop_length=512,resolution=.3,max_transition_rate=60)
        m=librosa.hz_to_midi(f0); r=librosa.feature.rms(y=v,hop_length=512)[0]; m[r[:len(m)]<.15*np.percentile(r,97)]=np.nan
        on=np.sort(np.concatenate([librosa.onset.onset_detect(y=z[k].astype('f4')/32767,sr=22050,hop_length=256,units='time') for k in('vocals','other')]))
        np.savez(fn,m=m,on=on)
    z=np.load(fn); m=z['m']; on=z['on']
    def f(t):
        s=m[int((t+.03)*43.07):int((t+.16)*43.07)]; s=s[~np.isnan(s)]; return float(np.median(s)) if len(s)>=3 else None
    row=[i]
    for d in('old','ch_v1','ch'):
        L=json.load(open(f'{W}/{d}/{i}.json'))['levels']
        row.append({k:[int(q) for q in contour(L[k],f,0)] for k in('normal','hard')}|{'on':float(np.mean([np.abs(on-n[0]/1000).min()<.035 for n in L['hard']]))})
    print(json.dumps(row),flush=True)
for i in sys.argv[1:]: main(i)
