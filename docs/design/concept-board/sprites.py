import json,sys
PAL={'K':'#111214','S':'#F2C9A0','s':'#D39C74','H':'#2B2320','B':'#2440E6','b':'#7D90FF','W':'#F4F2EA','G':'#8C8E95','g':'#4A4C52','Y':'#E2A63B','O':'#7A4E2D','T':'#1C8A8C','R':'#BF3328','N':'#2E8B57'}
S={
'hero':["......KKKK......",".....KHHHHK..KK.","....KHHHHHHKKbbK","....KHSSSSHK.KK.","....KSKSSKSK..Y.","....KSSSSSSK..Y.",".....KSssSK...Y.","....KBBWWBBK..Y.","...KBBBWWBBBK.Y.","..KSKBBBBBBKKSY.","..KK.KBbbBK..KY.",".....KBBBBK...Y.",".....KgKKgK...Y.",".....KgK.KgK..Y.","....KKK...KKK.Y.","..............Y."],
'pm':["................","......KKKK......",".....KHHHHK.....","....KHHHHHHK....","....KHSSSSHK....","....KSKSSKSK....","....KSSSSSSK....",".....KSssSK.....","....KTTWWTTK....","...KTTTWWTTTKWWK","..KSKTTTTTTKSWWK","..KK.KTTTTK.KWWK",".....KTTTTK..KK.",".....KTTTTK.....","....KTTTTTTK....","....KKKKKKKK...."],
'arch':["................",".....KKKKKK.....","....KYYYYYYK....","...KYYYYYYYYK...","....KSSSSSSK....","....KSKSSKSK....","....KSSSSSSK....",".....KSssSK.....","....KGGYYGGK....","...KGGGYYGGGK...","KbbbKGGGGGGKSK..","KKKK.KGGGGK.KK..",".....KggggK.....",".....KgKKgK.....",".....KgK.KgK....","....KKK...KKK..."],
'dev':["................","......KKKK......",".....KHHHHK.....","....KHHHHHHK....","....KSSSSSSK....","....KSKSSKSK....","....KSSSSSSK....",".....KSssSK.....","....KNNOONNK.KKK","...KNNOOOONNKGGK","..KSKOOOOOOKSKOK","..KK.KOOOOK.K.O.",".....KggggK...O.",".....KgKKgK.....",".....KgK.KgK....","....KKK...KKK..."],
'design':["................",".....KKKKK......","....KRRRRRK.....","...KRRRRRRRK....","....KHSSSSHK....","....KSKSSKSK....","....KSSSSSSK....",".....KSssSK.....","....KWWWWWWK..Kb","...KWWWBWWWWK.O.","..KSKWWWWWWKSO..","..KK.KWWRWK.K...",".....KggggK.....",".....KgKKgK.....",".....KgK.KgK....","....KKK...KKK..."],
}
out={}
for name,rows in S.items():
    assert len(rows)==16,(name,len(rows))
    for i,r in enumerate(rows): assert len(r)==16,(name,i,len(r),r)
    paths={}
    for y,r in enumerate(rows):
        x=0
        while x<16:
            c=r[x]
            if c=='.': x+=1; continue
            x0=x
            while x<16 and r[x]==c: x+=1
            paths.setdefault(c,[]).append(f"M{x0} {y}h{x-x0}v1h-{x-x0}z")
    body="".join(f'<path fill="{PAL[c]}" d="{"".join(d)}"></path>' for c,d in paths.items())
    out[name]=f'<svg viewBox="0 0 16 16" width="100%" height="100%" shape-rendering="crispEdges" aria-hidden="true">{body}</svg>'
# mountains: stepped silhouettes in a 240x120 viewBox
import math
def layer(seed,base,amp,step,color):
    d=[]
    for i in range(0,240,step):
        h=int(base+amp*(0.5+0.5*math.sin(i*0.045+seed))*(0.6+0.4*math.sin(i*0.13+seed*2)))
        d.append(f"M{i} {120-h}h{step}v{h}h-{step}z")
    return f'<path fill="{color}" d="{"".join(d)}"></path>'
scene=('<svg viewBox="0 0 240 120" width="100%" height="100%" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" aria-hidden="true">'
 '<rect x="0" y="0" width="240" height="30" fill="#0F1230"></rect><rect x="0" y="30" width="240" height="22" fill="#171C4A"></rect>'
 '<rect x="0" y="52" width="240" height="14" fill="#232A66"></rect><rect x="0" y="66" width="240" height="8" fill="#3B3F8F"></rect>'
 '<rect x="0" y="74" width="240" height="3" fill="#B0577A"></rect><rect x="0" y="77" width="240" height="2" fill="#E2A63B"></rect>'
 +layer(0.3,38,30,6,'#2A2F6B')+layer(1.7,22,22,4,'#1E2352')+layer(3.1,12,12,3,'#151A3E')+'</svg>')
out['scene']=scene
json.dump(out,open(sys.argv[1],'w'))
print({k:len(v) for k,v in out.items()})
