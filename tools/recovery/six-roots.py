from pathlib import Path
from struct import unpack
import re,collections
d=Path('input')
out=Path('recovered')
def save(name,roots):
 (out/(name+'.roots')).write_text(''.join('%x\n'%k for k in sorted(roots)))
for name,pat,base in [('controller','main.bin',0x84000),('grid','grid.bin',0x3f0000)]:
 raw=next(d.glob(pat)).read_bytes()
 w=unpack('<%dH'%(len(raw)//2),raw)
 blocks=[]
 if name=='controller':
  for j in range(7):
   i=0xbbe4+j*16
   flag,src,dest,n=unpack('<4I',raw[i:i+16])
   assert flag==65536 and 0x84000<=src<src+n<=0xbe000
   blocks.append((src,dest,n))
  (out/'controller.blocks').write_text(''.join('%x %x %x\n'%((src-base)*2,dst,n*2) for src,dst,n in blocks))
 else:blocks=[(base+4,0x8030,0x2d6)]
 roots={base+2,((w[2]&63)<<16)|w[3]}|{r[1] for r in blocks}
 if name=='controller':
  roots.update([0x923f0,0xa06ab,0xa615f,0xace03,0xae93c,0xa5520,0xa3d7b,0xa8370,0x9da6f])
  for j in range(77):
   offset=0x89d16-base+2*j
   target=w[offset]+65536*w[offset+1]
   assert 0x923f0<=target<=0x92ff9
   roots.add(target)
 else:roots.update([base+0x2da,0x3f0e8e])
 for x,y in zip(w,w[1:]):
  if x&0xffc0!=0x7640:continue
  a=((x&63)<<16)|y
  i=a-base
  for src,dest,n in blocks:
   if dest<=a<dest+n:i=a-dest+src-base
  if 0<i<len(w) and w[i-1] in (6,0x7610,0):roots.add(a)
 save(name,roots)
raw=(d/'T5L51.bin').read_bytes()
calls=collections.Counter(int.from_bytes(raw[i+1:i+3],'big') for i,x in enumerate(raw[:-2]) if x==18)
roots={k for k,n in calls.items() if 0<k<len(raw) and (raw[k-1]==34 or n>=5)}
roots.update(i for i in range(0x6127,0x6147,2) if raw[i]==0x80)
save('display',roots|{i for i in [0]+list(range(3,0x100,8)) if raw[i]==2 and int.from_bytes(raw[i+1:i+3],'big')<len(raw)})
with (out/'display.inline').open('w') as fp:
 for helper,stride in [(0x650e,0),(0x65fd,3),(0x6623,4)]:
  for m in re.finditer(re.escape(b'\x12'+helper.to_bytes(2,'big')),raw):
   start=i=m.end();targets=[]
   if stride:
    while raw[i:i+2]!=b'\0\0':
     assert i<len(raw)-4
     targets.append(int.from_bytes(raw[i:i+2],'big'));i+=stride
    targets.append(int.from_bytes(raw[i+2:i+4],'big'))
   else:targets.append(i+4)
   assert all(0<t<len(raw) for t in targets)
   print('%x %x %x'%(start,i+4-start,helper),*(format(t,'x') for t in sorted(set(targets))),file=fp)

save('cla', [0xad6e,0xa306,0xa060,0x9000,0xae68,0xa4fa,0xa8a4,0x99ac])
Path('workbench/cla.input').write_bytes((d/'main.bin').read_bytes()[8:8+0x1e72*2])
