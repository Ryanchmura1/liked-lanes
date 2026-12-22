"""ch/*.json -> charts.json for the game"""
import json,subprocess,numpy as np,soundfile as sf,sys,os
W=__import__('os').environ.get('MELODY_WORK','/root/w'); out=[]
def h36(s):
    h=2166136261
    u=s.encode('utf-16-le')
    for i in range(0,len(u),2): h^=u[i]|u[i+1]<<8; h=h*16777619&0xffffffff
    d='0123456789abcdefghijklmnopqrstuvwxyz'; r=''
    while h: h,m=divmod(h,36); r=d[m]+r
    return r or '0'
for m in json.load(open(f'{W}/songs.json')):
    i='%02d'%m['i']
    if not os.path.exists(f'{W}/ch/{i}.json'): continue
    c=json.load(open(f'{W}/ch/{i}.json')); tr=json.load(open(f'{W}/tr/{i}.json'))['grid']
    tg=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','format_tags','-of','json',f'{W}/audio/{i}.mp3'])).get('format',{}).get('tags',{})
    tg={k.lower():v for k,v in tg.items()}; base=m['file'].rsplit('.',1)[0]; ar,_,ti=base.partition(' - ')
    x,sr=sf.read(f'{W}/wav/{i}.wav',dtype='float32'); y=np.abs(x.sum(1))/2; dur=len(y)/sr
    k=(np.arange(int(dur*1000)+1)*sr/1000).round().astype(int); cs=np.r_[0,np.cumsum(y,dtype='f8')]; k=np.minimum(k,len(y)); env=(cs[k[1:]]-cs[k[:-1]])/np.maximum(1,np.diff(k))
    L=1000; best=max(range(5000,min(len(env)-L-300,90000),250),key=lambda a:np.abs(np.diff(env[a:a+L].reshape(-1,10).mean(1))).sum())
    e=env[best:best+L]; e=np.round(e/e.max()*99).astype(int).tolist()
    out.append(dict(id='s'+h36(m['file']+'|'+str(m['size'])),size=m['size'],title=tg.get('title') or ti,artist=tg.get('artist') or ar,dur=round(dur*1000),bpm=round(c['bpm']),period=round(tr['period']*1000,3),phase=round(tr['phase']*1000,1),ref=dict(t=best,env=e),levels=c['levels']))
json.dump(dict(format=1,songs=out),open(sys.argv[1],'w'),ensure_ascii=False,separators=(',',':')); print(len(out),os.path.getsize(sys.argv[1]))
