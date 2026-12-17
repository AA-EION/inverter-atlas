from pathlib import Path
from struct import unpack
def save(name, roots):
    Path('recovered/'+name+'.roots').write_text(''.join('%x\n'%x for x in sorted(roots)))
for name,pat,base,lo,hi,delta in [('grid','grid.bin',0x3f0000,0x8030,0x8306,0x802c),('controller','main.bin',0x84000,0x15000,0x1a600,0xe700)]:
    d=next(Path('input').glob(pat)).read_bytes()
    w=unpack('<%dH'%(len(d)//2),d)
    calls={((x&63)<<16)+y for x,y in zip(w,w[1:]) if x&0xffc0==0x7640}
    roots={lo,base+4 if name=='grid' else base+2}
    if name=='grid':
        # Reset-like prologue, dispatcher, main code after RAM block.
        roots.update([0x3f6000,0x3f1a47,0x3f1d7f,0x3f02da,0x811a])
    else:
        # Function pointers in tables at the end of the text section.
        for i in range(0x53b88,0x53d7c,4):
            a=int.from_bytes(d[i:i+4],'little')
            if 0x8fd2a<=a<0xadd34:roots.add(a)
        roots.update([0x1a42a,0x1a500,0x1a530,0x1a55e,0x1a572,0x1a586])
    for k in calls:
        if lo<=k<hi or base<=k<base+len(w):
            i=k-(delta if k<base else base)
            if i>0 and w[i-1] in (6,0x7610,0x0000): roots.add(k)
    # Adjacent assembly entry stubs and floating point helpers shared across images.
    if name=='grid':
        for i in range(0x30b2,0x33a8,2):
            if w[i//2:i//2+3]==(0x761b,0x2942,0x5616):roots.add(base+i//2)
        offsets=[0x32b0,0x37b2,0x37ce,0x37dc,0x38fe]
    else:
        offsets=[0x28c84,0x299da,0xadd31,0x4468a,0x446fe,0x4475c,0x51138,0x51154,0x51162,0x51832]
        for i in range(0x495e2,0x4969c,6):
            assert d[i:i+2]==b'\xa9\x28' and d[i+5]==0x6f
            offsets.append(i)
    roots.update(base+o//2 for o in offsets)
    save(name,roots)
d=next(Path('input').glob('T5L51.bin')).read_bytes()
from collections import Counter
calls=Counter(int.from_bytes(d[i+1:i+3],'big') for i,x in enumerate(d[:-2]) if x==18)
methods={k for k,n in calls.items() if 0<k<len(d) and (d[k-1]==34 or n>=5)}
# The short-jump table in the compiler's multi-space copy helper.
methods.update(i for i in range(0x621a,0x623a,2) if d[i]==0x80)
save('display',methods|{i for i in [0]+list(range(3,0x100,8)) if d[i]==2 and int.from_bytes(d[i+1:i+3],'big')<len(d)})

d=next(Path('input').glob('main.bin')).read_bytes()
blocks=[]
for i in range(7):
    flags,src,dst,count=unpack('<4I',d[0xd144+16*i:0xd154+16*i])
    assert flags==65536 and 0x84000<=src<src+count<=0xbe000
    blocks.append('%x %x %x'%((src-0x84000)*2,dst,count*2))
Path('recovered/controller.blocks').write_text('\n'.join(blocks)+'\n')

# 8051 helpers pop the return address to read inline literals or branch tables.
import re
d=next(Path('input').glob('T5L51.bin')).read_bytes()
with open('recovered/display.inline','w') as fp:
    for helper,stride in [(0x6601,0),(0x66f0,3),(0x6716,4)]:
        for m in re.finditer(b'\x12'+helper.to_bytes(2,'big'),d):
            start=i=m.end()
            targets=[]
            if stride:
                while d[i:i+2]!=b'\0\0':
                    assert i<len(d)-4
                    targets.append(int.from_bytes(d[i:i+2],'big'))
                    i+=stride
                targets.append(int.from_bytes(d[i+2:i+4],'big'))
            else:
                targets.append(i+4)
            assert all(0<t<len(d) for t in targets)
            print('%x %x %x'%(start,i+4-start,helper),*(format(t,'x') for t in sorted(set(targets))),file=fp)

# CLA vector writes are in the controller program beginning at 0xA976A.
d=next(Path('input').glob('main.bin')).read_bytes()
tasks=[]
for j in range(8):
    i=(0xa976a+7*j-0x84000)*2
    op,addr,mov,reg,store=unpack('<5H',d[i:i+10])
    assert (op,mov,reg,store)==(0x8f40,0x8f00,0x1400+j,0x7dc4)
    tasks.append(addr)
cla=d[8:8+0x1fda*2]
ends=[j+4 for j in range(0,len(cla),4) if cla[j:j+4]==bytes.fromhex('0000807f')]
assert ends[-1]==len(cla) and len(ends)==8 and all(0x9000<=v<0xafda for v in tasks)
Path('workbench/cla.input').write_bytes(cla)
save('cla',tasks)
Path('recovered/cla-vectors.csv').write_text('task,word_address,byte_offset,bytes_to_next_linear_stop\n'+''.join(
    '%d,%#x,%#x,%d\n'%(j+1,t,8+(t-0x9000)*2,next(e for e in ends if e>(t-0x9000)*2)-(t-0x9000)*2)
    for j,t in enumerate(tasks)))
