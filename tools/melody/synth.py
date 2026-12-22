import numpy as np,soundfile as sf,json
sr=44100; bpm=122.; sp=60/bpm; rng=np.random.default_rng(1); T=70; x=np.zeros(int(T*sr)); 
def add(t,y,v): i=int(t*sr); y=y[:max(0,len(x)-i)]; x[i:i+len(y)]+=v*y
def tone(m,d,kind):
    n=int((d+.08)*sr); t=np.arange(n)/sr; f=440*2**((m-69)/12)
    y=sum(np.sin(2*np.pi*f*k*t)/(k if kind=='saw' else k*k*1.) for k in range(1,18 if kind=='saw' else 6) if f*k<16000)
    return y*np.minimum(1,t/.006)*np.minimum(1,np.maximum(0,(d+.05-t)/.05))*np.exp(-t*(1.2 if kind=='saw' else 3))
def kick(): t=np.arange(int(.25*sr))/sr; return np.sin(2*np.pi*(45*t+8*(1-np.exp(-t*30))))*np.exp(-t*14)
def nz(d,hp): y=rng.standard_normal(int(d*sr)); y=np.diff(y,prepend=0) if hp else y; return y*np.exp(-np.arange(len(y))/sr*(6/d))
A=[(0,1,64),(1,1,64),(2,1,65),(3,1,67),(4,1,67),(5,1,65),(6,1,64),(7,1,62),(8,1,60),(9,1,60),(10,1,62),(11,1,64),(12,1.5,64),(13.5,.5,62),(14,2,62)]
B=[(0,.5,72),(.5,.5,71),(1,.5,69),(1.5,.5,67),(2,1,69),(3,.5,64),(3.5,.5,67),(4,.75,72),(4.75,.25,74),(5,.5,76),(5.5,.5,74),(6,2,72),(8,.25,67),(8.25,.25,69),(8.5,.25,71),(8.75,.25,72),(9,1,74),(10,.5,71),(10.5,.5,67),(11,1,69),(12,3,72)]
truth=[]
for r in range(8):
    for b,d,m in (A if r%2==0 else B):
        t=.4+(r*16+b)*sp; add(t,tone(m+(12 if r%2==0 else 0),d*sp*.92,'saw'),.16); truth.append((t,d*sp*.92,m+(12 if r%2==0 else 0)))
prog=[48,43,45,41]
for b in range(8*16):
    t=.4+b*sp; add(t,kick(),.6); add(t+sp/2,nz(.05,1),.12); 
    if b%2: add(t,nz(.18,0),.16)
    root=prog[(b//4)%4]; add(t,tone(root-12,sp*.45,'saw'),.16); add(t+sp/2,tone(root-12,sp*.4,'saw'),.13)
    if b%4==0:
        for q in (0,4 if root!=45 else 3,7): add(t,tone(root+q+12,sp*3.8,'tri'),.05)
x/=np.abs(x).max()*1.05; sf.write('/root/w/wav/s0.wav',np.stack([x,x],1),sr); json.dump(truth,open('/root/w/truth.json','w'))
