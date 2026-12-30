"""hit/<id>.npz -> f.hits in feat/<id>.json (times corrected for how late each band is heard)"""
import sys,json,numpy as np; sys.path.insert(0,'/root/w/bin'); from audit import bias
for i in sys.argv[1:]:
    p=f'/root/w/feat/{i}.json'; f=json.load(open(p)); H=np.load(f'/root/w/hit/{i}.npz')['h'].astype(float); b=bias(H,np.array(f['t'])/1000); H[:,0]-=b[H[:,1].astype(int)]; H=H[H[:,0].argsort()]; f['hits']=[[round(t*1000,1),int(j),round(v,3)] for t,j,v in H]; json.dump(f,open(p,'w'))
