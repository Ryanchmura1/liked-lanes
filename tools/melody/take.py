"""read a take pasted from the game ("Copy my take"): take.py file -> JSON {song, dur, offset, lat, done, taps: [[ms, lane, ms held]]}"""
import sys,re,json
A='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
def dec(s):
    v=0
    for c in s: v=v*62+A.index(c)
    return v
def read(txt):
    m=re.search(r'TAPTAKE1\s+(\S+)\s+(\S+)\s+([A-Za-z0-9\s]+?)\s+END',txt)
    if not m: raise SystemExit('no complete take in this text')
    head,ck,d=m[1],m[2],re.sub(r'\s','',m[3]); h=2166136261
    for c in head+d: h=(h^ord(c))*16777619&0xffffffff
    if int(ck,36)!=h: raise SystemExit('the take was damaged on the way: checksum does not match')
    # the song id itself may hold an x, so split from the right
    song,n,dur,off,lat,done=head.rsplit('x',5); t=0; taps=[]
    for i in range(0,len(d),5):
        t+=dec(d[i:i+3]); l,ln=divmod(dec(d[i+3:i+5]),1281); taps.append([t,l,ln*10])
    assert len(taps)==int(n)
    return dict(song=song,dur=int(dur),offset=int(off)-1000,lat=int(lat),done=done=='1',taps=taps)
if __name__=='__main__': print(json.dumps(read(open(sys.argv[1]).read())))
