import sys; from PIL import Image
o,k,w,h=sys.argv[1],sys.argv[2].split(','),int(sys.argv[3]),int(sys.argv[4]); E=sys.argv[5:]
c=Image.new('RGB',(len(E)*(w+6),len(k)*(h+6)))
for i,e in enumerate(E):
    for j,q in enumerate(k): c.paste(Image.open(f'/root/w/shots/e_{o}_{e}_{q}.png').convert('RGB').resize((w,h),Image.LANCZOS),(i*(w+6),j*(h+6)))
c.save('/root/w/shots/sheet.png')
