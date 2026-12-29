import sys,re,base64,struct,json,io
from PIL import Image
P='/tmp/npk/fitout-assets/package/models/'; ims=[]
for n in 'wall.brick-red wall.brick-white wall.concrete wall.plaster-white wall.stone floor.tile floor.stone floor.walnut floor.concrete floor.terrazzo'.split():
    s=open(P+n+'.js').read(); b=base64.b64decode(re.search(r'"([A-Za-z0-9+/=]+)"',s).group(1))
    jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); bo=20+jl+8
    m=j['materials'][0]; pb=m['pbrMetallicRoughness']; 
    slots={'d':pb.get('baseColorTexture'),'n':m.get('normalTexture'),'r':pb.get('metallicRoughnessTexture'),'o':m.get('occlusionTexture')}
    for k,v in slots.items():
        if not v: continue
        t=j['textures'][v['index']]; src=t.get('source',t.get('extensions',{}).get('EXT_texture_webp',{}).get('source'))
        bv=j['bufferViews'][j['images'][src]['bufferView']]; o=bo+bv.get('byteOffset',0)
        im=Image.open(io.BytesIO(b[o:o+bv['byteLength']])).convert('RGB'); im.save(f'/root/w/tex/{n}_{k}.png')
        if k in 'dn': ims.append(im.resize((256,256)))
    print(n,{k:bool(v) for k,v in slots.items()},im.size,m.get('extensions'),pb.get('baseColorFactor'))
W=Image.new('RGB',(256*10,512))
for i,im in enumerate(ims): W.paste(im,(i//2*256,i%2*256))
W.save('/root/w/tex/sheet.png')
