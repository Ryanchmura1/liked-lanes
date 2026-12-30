"""the built-in songs: gr/6x.json + v35/songs/*.mp3 -> entries with own/energy at the end of charts-35.json"""
import json,os,numpy as np,soundfile as sf
W='/root/w'; P=W+'/v35/charts-35.json'; J=json.load(open(P)); J['songs']=[s for s in J['songs'] if not s.get('own')]
A=[(60,'butter','Butter Side Up','city'),(61,'sheep','Counting Sheep','sky'),(62,'radio','Radio Silence','grid'),(63,'ropes','Double Dutch','jungle'),(64,'pigeon','Left on Read','metro')]
def env(x,sr,step): 
    y=np.abs(x.sum(1))/2; n=int(len(y)/sr*1000/step); k=(np.arange(n+1)*step*sr/1000).round().astype(int); c=np.r_[0,np.cumsum(y,dtype='f8')]; k=np.minimum(k,len(y)); return (c[k[1:]]-c[k[:-1]])/np.maximum(1,np.diff(k))
for i,id,ti,w in A:
    x,sr=sf.read(f'{W}/own/{i}.wav',dtype='float32'); o,_=sf.read(f'{W}/wav/{i}.wav',dtype='float32'); a,b=env(o,sr,1),env(x,sr,1); n=min(len(a),len(b)); a,b=a[:n]-a[:n].mean(),b[:n]-b[:n].mean()
    lag=max(range(-60,61),key=lambda d:np.dot(a[100:-100],np.roll(b,-d)[100:-100])); e=env(x,sr,1); L=1000
    best=max(range(5000,min(len(e)-L-300,90000),250),key=lambda t:np.abs(np.diff(e[t:t+L].reshape(-1,10).mean(1))).sum()); r=e[best:best+L]
    g=json.load(open(f'{W}/gr/{i}.json')); f=json.load(open(f'{W}/feat/{i}.json')); t=json.load(open(f'{W}/tr/{i}.json'))['grid']; lv={}
    for d in ('easy','normal','hard','expert'):
        l=0; Q=[]
        for q,la,h,k in g[d]: Q+=[q-l,la+k*4,h]; l=q
        lv[d]=Q
    en=env(x,sr,1000/30); en=np.minimum(1,en/np.percentile(en,98)); en=np.convolve(en,np.ones(3)/3,'same')
    J['songs'].append(dict(id='own-'+id,own=f'songs/{id}.mp3',size=-i,title=ti,artist='Slop Arcade',dur=round(len(x)/sr*1000),bpm=round(60/t['period']),period=round(t['period']*1000,3),phase=round(t['phase']*1000,1),ref=dict(t=best,env=np.round(r/r.max()*99).astype(int).tolist()),parts=g['parts'],env=w,energy=np.round(en*99).astype(int).tolist(),levels=lv)); print(id,'lag',lag,'ms')
json.dump(J,open(P,'w'),ensure_ascii=False,separators=(',',':')); print(os.path.getsize(P))
