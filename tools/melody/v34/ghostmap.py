"""song 50 changes tempo (117.2, 180, 178.6, 117.2 BPM): give it a beat map of its own, then slots + feat + hits"""
import sys,json,numpy as np; sys.path.insert(0,'/root/w/bin'); import chart
tr=json.load(open('/root/w/tr/50.json')); O=chart.Grid(tr['grid'],tr['dur'])
beats=[O.t(b) for b in range(0,600)]; C=[t for t in beats if 92<t<=143.5]; k0=next(b for b in range(600) if beats[b]>92)
bias=((np.array(C)*1000+71+167.9)%335.86-167.9).mean(); print('old grid against the C pulse',round(float(bias),1),'first beat no',k0)
b0=k0-k0%4; off=bias/1000                                  # the picture of attacks runs this much late or early
# C backwards to where B's pulse meets it, then B (phase -12 mod 166.67), then A (-67 mod 256)
c0=beats[k0]; m=round((c0-86.5)/.33586); c1=c0-m*.33586
B1=(np.round((c1*1000+12-bias)/166.667)*166.667-12+bias)/1000; print('B meets C at',c1,'gap ms',round((B1-c1)*1000,1))
B=[B1-(j+1)*.333333 for j in range(int((B1-17.5)/.333333))][::-1]; a=B[0]; A1=(np.floor((a*1000+67-bias)/256)*256-67+bias)/1000
A1-=.512 if a-A1<.3 else 0
A=[A1-j*.512 for j in range(int(A1/.512)+1)][::-1]; print('A ends',A1,'B starts',a)
Cc=[c1+j*.33586 for j in range(m)]+C; d0=Cc[-1]; D1=(np.ceil(((d0+.4)*1000+50-bias)/256)*256-50+bias)/1000; D=list(np.arange(D1,tr['dur']+3,.512))
T=A+B+Cc+D; T=np.array(T); assert (np.diff(T)>.2).all(),np.diff(T).min()
r=(len(A)+len(B)+m-k0%4)%4; T=np.r_[[T[0]-.512*(j+1) for j in range((4-r)%4)][::-1],T] if r else T      # bars line up in the main part
off_=(4-r)%4 if r else 0; seg=[]
for i0,P in ((0,512.),(off_+len(A),333.333),(off_+len(A)+len(B),335.86),(off_+len(A)+len(B)+len(Cc),512.)):
    i1=min(len(T)-1,(i0+3)//4*4); seg.append([round(float(T[i1])*1000,1),P])
json.dump(seg,open('/root/w/bin/beats50.json','w')); print('beats',seg)
class G2:
    P=.33586
    def __init__(s,*a): pass
    def b(s,t): return np.interp(t,T,np.arange(len(T)))
    def t(s,b): return float(np.interp(b,np.arange(len(T)),T))
chart.Grid=G2; sys.argv=['x','50']; exec(open('/root/w/bin/slots.py').read().replace("__file__","'/root/w/bin/slots.py'")); exec(open('/root/w/bin/feat.py').read().replace("__file__","'/root/w/bin/feat.py'"))
