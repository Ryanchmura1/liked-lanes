# writes 4 stems at 22.05k mono (melody work) ; usage: sep.py outdir threads files...
import sys,time,os,torch,numpy as np,soundfile as sf,librosa
torch.set_num_threads(int(sys.argv[2]))
from demucs.states import load_model
from demucs.apply import apply_model
out=sys.argv[1]
pk=torch.load('/root/w/models/955717e8-8726e21a.th',map_location='cpu',weights_only=False)
m=load_model(pk); m.eval()
for f in sys.argv[3:]:
    n=os.path.basename(f)[:-4]
    if os.path.exists(f'{out}/{n}.npz'): continue
    t=time.time(); x,sr=sf.read(f,dtype='float32'); x=torch.from_numpy(x.T); r=x.mean(0); mu,sd=r.mean(),r.std()+1e-8
    with torch.no_grad(): y=apply_model(m,((x-mu)/sd)[None],shifts=0,split=True,overlap=0.1)[0]*sd
    s={k:librosa.resample(y[i].mean(0).numpy(),orig_sr=sr,target_sr=22050) for i,k in enumerate(m.sources)}
    np.savez(f'{out}/tmp{n}.npz',**{k:(np.clip(v,-1,1)*32767).astype('i2') for k,v in s.items()}); os.rename(f'{out}/tmp{n}.npz',f'{out}/{n}.npz')
    print(n,x.shape[1]/sr,round(time.time()-t,1),flush=True)
