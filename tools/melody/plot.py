import sys; sys.path.insert(0,'/root/w/bin'); import json,warnings; warnings.filterwarnings('ignore')
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt, numpy as np, librosa
from chart import *
i,t0,t1=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]); tr=json.load(open(f'{W}/tr/{i}.json')); r,G,ld,u,rep,allv=build(tr)
z=np.load(f'{W}/stems/{i}.npz'); fig,ax=plt.subplots(5,1,figsize=(20,15),sharex=True,gridspec_kw=dict(height_ratios=[3,3,1.2,1.2,1.2]))
for a,k in zip(ax,('vocals','other')):
    x=z[k][int(t0*22050):int(t1*22050)].astype('f4')/32767; C=np.abs(librosa.cqt(x,sr=22050,hop_length=256,fmin=librosa.midi_to_hz(40),n_bins=60)); 
    a.imshow(librosa.amplitude_to_db(C,ref=C.max()+1e-3),origin='lower',aspect='auto',extent=[t0,t0+x.size/22050,39.5,99.5],vmin=-50,cmap='magma')
    for t,d,p,s in tr['notes'][k]:
        if t0<t<t1: a.plot([t,t+d],[p or 41]*2,c='cyan' if p else 'lime',lw=2); a.plot(t,p or 41,'w|',ms=10)
    a.set_ylabel(k)
old=json.load(open(f'{W}/old/{i}.json'))['levels']
for a,(n,L) in zip(ax[2:],(('old hard',old['hard']),('new normal',r['normal']),('new hard',r['hard']))):
    for t,l,ln in L:
        if t0*1000<t<t1*1000: a.plot(t/1000,l,'o',c='C%d'%l); ln and a.plot([t/1000,(t+ln)/1000],[l,l],lw=5,c='C%d'%l,alpha=.5)
    a.set_ylim(-.5,2.5); a.set_ylabel(n)
b=0
while G.t(b)<t1:
    if G.t(b)>t0: [a.axvline(G.t(b),c='gray',lw=.8 if b%16 else 2,alpha=.6) for a in ax]
    b+=4
h=[(G.t(j*2),k) for j,k in enumerate(ld) if t0<G.t(j*2)<t1]
for t,k in h: ax[3].text(t,2.55,k[0],fontsize=9)
plt.xlim(t0,t1); plt.tight_layout(); plt.savefig(f'{W}/p_{i}.png',dpi=55)
