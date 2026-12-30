import sys,json,warnings,numpy as np; warnings.filterwarnings('ignore'); sys.path.insert(0,'/root/w/bin'); from human import load; from cmpref import mine,match
P=[]
for i in ['s1','s2','s3','f1','f2','f3']:
    H=load(i); H.pop('_tempo',0); big=max(H.values(),key=len); f=json.load(open(f'/root/w/feat/{i}.json')); offs=np.arange(-.12,.121,.005); h=[[t/1000] for t,j,v in f['hits'] if v>.5]; off=float(offs[int(np.argmax([match(big,h,.02,-o)[0] for o in offs]))]); top=np.array([n[0] for n in big])+off; r=[i,len(big)]
    for d in ('ref/v32a','ref/v33a'):
        M=mine(d,i); hd=np.array([n[0] for n in M['hard']]); t=np.array([n[0] for n in M['expert']]); ex=[x for x in t if abs(hd-x).min()>.02]; a=np.mean([abs(top-x).min()<.045 for x in t]); b=np.mean([abs(t-x).min()<.045 for x in top]); e=np.mean([abs(top-x).min()<.045 for x in ex]); r+= [len(t),len(ex),round(e,2),round(2*a*b/(a+b),2)]
    P.append([r[4],r[8],r[5],r[9]]); print(r)
print('mean: extra notes a person also plays old/new, overall match old/new',np.round(np.mean(P,0),3))
