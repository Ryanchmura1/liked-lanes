import json,numpy as np
a=json.load(open('/root/w/v32/charts-32.json'))['songs'];b=json.load(open('/root/w/v33/charts-33.json'))['songs']
print('easy/normal/hard untouched',all(x['levels'][d]==y['levels'][d] for x,y in zip(a,b) for d in('easy','normal','hard')))
c=lambda x,d:len(x['levels'][d])/3; r=[(c(y,'expert')/c(y,'hard'),c(x,'expert')/c(x,'hard')) for x,y in zip(a,b)]; print(np.round(np.percentile([q[0] for q in r],[0,10,50,90,100]),2),'was',np.round(np.percentile([q[1] for q in r],[0,50,100]),2))
