"""One-way extraction. Never invoked by the assembler or comparison."""
from pathlib import Path
import hashlib, re, json, csv, startup
from release_paths import src,out,inputs,root,six
src.mkdir(exist_ok=True)
data={k:next(root.glob(v)).read_bytes() for k,v in inputs.items()}
covered={k:bytearray(len(v)) for k,v in data.items()}
aliases=[tuple(int(x,16) for x in l.split()) for l in (out/'controller.blocks').read_text().splitlines()]
manifest={}
for name,base,unit,blocks in [('controller',0x84000,2,aliases),('cla',0x9000,2,[]),('grid',0x3f0000,2,[(8,0x8030,0x5ac)]),('display',0,1,[])]:
    file='controller' if name=='cla' else name
    m=covered[file]
    lines=['; file byte offset | runtime address | instruction (hexadecimal offsets)','; Inferred functions. Labels are for navigation, destinations use fixed addresses.']
    label='';seen=0
    for row in (out/(name+'.asm')).read_text().splitlines():
        if not row:continue
        if row.endswith(':'): label=row;continue
        addr,encoded,op=row.split(None,2)
        a=int(addr,16);b=bytes.fromhex(encoded)
        off=(a-base)*unit+(8 if name=='cla' else 0)
        for start,loc,n in blocks:
            if 0<=(a-loc)*unit<n:off=start+(a-loc)*unit;break
        assert data[file][off:off+len(b)]==b
        if any(m[off:off+len(b)]):
            assert all(m[off:off+len(b)])
            label=''
            continue
        m[off:off+len(b)]=bytes([1])*len(b)
        if label:lines+=['',label];label=''
        if name=='display':
            if b[0] in (0xc2,0xd2,0xb2,0x20,0x30,0x92,0xa2,0x72):op='BIT.'+op
        if name=='cla':op=op.lstrip('_')
        if name in ('grid','controller'):
            if op.startswith('MOV32 '):
                if b[:2]==b'\x03\xe2':op=op.replace('MOV32 ','MOV32.FPU ')
                elif b[1] in (0xbd,0xbf) and b[3]==15 and b[2]%4==2:op=op.replace('MOV32 ','MOV32.MAP ')
            if op.startswith('MOVH ') and '2..8' in op:op=op.replace('2..8','field'+str(b[3]))
            if op.startswith('RPTB ') and b[2:]==b'\xa6\x00':op=op.replace('loc16','@AR6')
        lines.append('%06x  %06x  %s'%(off,a,op))
        seen+=1
    (src/(name+'.s')).write_text('\n'.join(lines)+'\n')
    print(name,seen,'unique instructions')
for name,d in data.items():
    init=list(startup.records(name,d,six))
    with (src/(name+'.init.csv')).open('w',newline='') as fp:
        writer=csv.writer(fp)
        writer.writerow(['offset_hex','type','address_hex','values_hex'])
        for offset,kind,dst,values in init:
            b=startup.assemble(kind,dst,values)
            end=offset+len(b)
            assert b==d[offset:end] and not any(covered[name][offset:end])
            covered[name][offset:end]=bytes([2])*len(b)
            writer.writerow([hex(offset),kind,dst,values])
    lines=['; Data and undecoded bytes. Offsets and numeric operands in hex.']
    for gap in re.finditer(b'\x00+',covered[name]):
        pos=gap.start()
        for r in re.finditer(b'\x00{16,}|(?:[^\x00]|\x00(?!\x00{15})){1,32}',d[pos:gap.end()]):
            raw=r[0];off=pos+r.start()
            op=('.zero %x'%len(raw) if not any(raw) else '.bytes '+raw.hex())
            lines.append('%06x  %s'%(off,op))
    (src/(name+'.data')).write_text('\n'.join(lines)+'\n')
    manifest[name]={'length':len(d),'sha256':hashlib.sha256(d).hexdigest(),'instruction_bytes':covered[name].count(1),'init_bytes':covered[name].count(2),'init_records':len(init)}
(src/'images.json').write_text(json.dumps(manifest,indent=2)+'\n')
