"""three button colours per world; checks that they stay apart, also for colour-blind eyes, and stand out from the dark track"""
import numpy as np,json
P=dict(hell='ff3a1e ffc629 b45cff',base='38e07c ffa21f 6fa8ff',sewer='b4fa3a 18a2ac ff9440',crypt='9a55ff f3e0a8 4fb4ff',meat='f03a5f ffd2ae 9a45e6',grid='ff2fa8 2fe6ff 8a5cff',orbit='5f7dff ffb347 5cf2d0',metro='ff5a34 ffd84a 1fb8b0',club='ff3da0 b8ff3c 6f5cff',rainbow='ff4f5e ffe14d 38a8ff',ice='2a5cff b4f6ff ea7cf0',mall='ff74ba a6f7e0 5a5cff',palace='e0284f ffcf52 24b8c8',manor='d2364c ffbe58 86dcd8',church='8a4bff ffd05a 48bfff',noir='f0282e f5e6c4 6890bc',city='ff5468 ffdc94 9a4dff',jungle='ff8038 ffeb7a 0f9a72',desert='e64f28 ffdc8c 1fb0b4',blossom='ea3f34 ffc2dc 2f9a80',candy='ff4f98 ffe58a 7468ff',beach='ff6650 ffdc4a 14b4d6',reef='ff6e52 a6f5dc 8a5cff',toys='e8382e ffcb1f 2f78ff',farm='d8362a ffd462 4f8fe0',clock='d8602c ffd98a 3fa89a',sky='ff7f4a fff0a4 3f8fff',fair='f03850 ffe39a 16b0b8',stereo='f0245c ffb82e 4cf09a')
def lin(h): c=np.array([int(h[i:i+2],16) for i in (0,2,4)])/255; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def lab(l):
    x=np.array([[.4124,.3576,.1805],[.2126,.7152,.0722],[.0193,.1192,.9505]])@np.clip(l,0,1)/np.array([.9505,1,1.089]); f=np.where(x>.008856,np.cbrt(x),7.787*x+16/116); return np.array([116*f[1]-16,500*(f[0]-f[1]),200*(f[1]-f[2])])
# Machado 2009, full strength
D=np.array([[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.011820,.042940,.968881]]); R=np.array([[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]])
for k,v in P.items():
    L=[lin(h) for h in v.split()]; q=lambda M:min(np.linalg.norm(lab(M@L[a])-lab(M@L[b])) for a,b in ((0,1),(1,2),(0,2))); n,d,r=q(np.eye(3)),q(D),q(R); print(k.ljust(8),'normal %3.0f deutan %3.0f protan %3.0f lightness'%(n,d,r),[round(lab(l)[0]) for l in L],'  <-- CLOSE' if n<48 or min(d,r)<24 else '')
print(len(P)); json.dump({k:v.split() for k,v in P.items()},open('/root/w/bin/lanes38.json','w'))
