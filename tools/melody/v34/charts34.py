import json; ENVS=json.load(open('/root/w/bin/env34.json'))
import json,sys
old=json.load(open('/root/w/v30/charts-30.json')); songs=json.load(open('/root/w/songs.json')); sys.path.insert(0,'/root/w/bin'); out=[]
for m,s in zip(songs,old['songs']):
    assert s['size']==m['size']; g=json.load(open('/root/w/gr/%02d.json'%m['i']))
    lv={}
    for d in ('easy','normal','hard','expert'):
        l=0; L=[]
        for t,a,h,k in g[d]: L+= [t-l, a+k*4, h]; l=t      # flat: gap, lane (+4 = dodge), hold
        lv[d]=L
    out.append({k:s[k] for k in ('id','size','title','artist','dur','bpm','period','phase','ref')}|dict(parts=g['parts'],env=ENVS[str(len(out))],levels=lv))
out[50]['beats']=json.load(open('/root/w/bin/beats50.json'))
json.dump(dict(format=2,songs=out),open('/root/w/v34/charts-34.json','w'),ensure_ascii=False,separators=(',',':'))
