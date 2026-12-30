"""real, separate attacks in each instrument, with their own times -> hit/<id>.npz (t, band, strength); bands 0 kick 1 snare 2 hat 3 voice 4 lead 5 bass"""
import sys,os; sys.path.insert(0,'/root/w/bin'); import numpy as np,librosa
from scipy.signal import find_peaks; from scipy.ndimage import uniform_filter1d,maximum_filter1d,minimum_filter1d
SR=22050;HOP=128;FPS=SR/HOP;W='/root/w'
def flux(x,lo,hi,lag=2):
    M=librosa.feature.melspectrogram(S=np.abs(librosa.stft(x,n_fft=1024,hop_length=HOP))**2,sr=SR,n_mels=48,fmin=lo,fmax=hi); L=np.log1p(2000*M/(np.percentile(M.max(0),99)+1e-9)); r=maximum_filter1d(L,3,axis=0); d=np.zeros_like(L); d[:,lag:]=np.maximum(0,L[:,lag:]-r[:,:-lag]); return d.mean(0)
def rms(x): return np.sqrt(np.maximum(0,uniform_filter1d(x**2,int(.03*SR))))[::HOP]
def one(i,out=None):
    z=np.load(f'{W}/stems/{i}.npz'); st={a:z[a].astype('f4')/32767 for a in z.files}; mix=rms(sum(st.values())); ref=np.percentile(mix,95); R=[]
    for j,(s,lo,hi) in enumerate([('drums',30,150),('drums',180,3000),('drums',6000,10500),('vocals',100,8000),('other',80,9000),('bass',30,1500)]):
        f=flux(st[s],lo,hi); l=rms(st[s]); n=min(len(f),len(l),len(mix)); f=f[:n]; l=l[:n]; m=mix[:n]
        g=np.percentile(f,99)+1e-9; fl=f/g; bg=uniform_filter1d(fl,int(.25*FPS)); p,q=find_peaks(fl,height=.10,prominence=.09,distance=int(.045*FPS))
        after=np.array([l[a:a+int(.05*FPS)].max(initial=0) for a in p]) if len(p) else np.zeros(0); loc=np.array([m[a:a+int(.05*FPS)].max(initial=1e-6) for a in p]) if len(p) else np.zeros(0)
        # how clearly it stands out: height over what goes on around it, and loud enough in the mix not to be masked
        v=np.minimum(1.3,q['prominences'])*np.clip((after/(loc+1e-6)-.04)/.22,0,1)**.5*np.clip(after/(.05*ref)-.3,0,1)
        # back to where the rise starts
        for a,b in zip(p,v):
            if b<.05: continue
            c=a
            while c>0 and a-c<8 and fl[c-1]>.5*fl[a]: c-=1
            R.append((c/FPS,j,b))
    R=np.array(sorted(R),'f4').reshape(-1,3); np.savez_compressed(out or f'{W}/hit/{i}.npz',h=R); return R
if __name__=='__main__':
    for i in sys.argv[1:]: print(i,np.bincount(one(i)[:,1].astype(int),minlength=6),flush=True)
