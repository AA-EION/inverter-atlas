"""Read startup tables using the record boundaries inferred from the three loaders."""
from struct import pack,unpack_from

def records(name,d,six=False):
    if name=='display':
        i=0x1658 if six else 0x1680
        while d[i]:
            offset=i
            tag=d[i];i+=1
            length=tag&31
            if tag&32:
                length=length*256+d[i];i+=1
            mode=tag>>6
            size=(1,2,1,0)[mode]
            dst=d[i:i+size].hex() or '-';i+=size
            values=d[i:i+length].hex()
            assert length and len(values)==2*length
            yield (offset,['iram','xdata','pdata','bits'][mode],dst,values)
            i+=length
        assert i==(0x273b if six else 0x27d2)
    else:
        i={'controller':0x577d2,'grid':0x4b6c}[name] if six else {'controller':0xba9c,'grid':0x43b0}[name]
        while True:
            offset=i
            n,=unpack_from('<h',d,i);i+=2
            if n==0:break
            wide=n<0
            dst,=unpack_from('<I' if wide else '<H',d,i);i+=4 if wide else 2
            n=abs(n)
            values=' '.join('%04x'%x for x in unpack_from('<%dH'%n,d,i))
            yield (offset,'wide' if wide else 'short',hex(dst),values)
            i+=2*n
        assert i==({'controller':0x5918a,'grid':0x4c8c} if six else {'controller':0xd13a,'grid':0x442a})[name]

def assemble(kind,address,values):
    if kind in ('wide','short'):
        wide=kind=='wide'
        words=[int(v,16) for v in values.split()]
        return pack('<hI' if wide else '<hH',-len(words) if wide else len(words),int(address,16))+pack('<%dH'%len(words),*words)
    mode=['iram','xdata','pdata','bits'].index(kind)
    target=bytes.fromhex(address) if address!='-' else b''
    raw=bytes.fromhex(values);n=len(raw)
    if len(target)!=(1,2,1,0)[mode] or not 0<n<8192:raise ValueError('Invalid startup record')
    tag=mode*64
    header=bytes([tag+n]) if n<32 else bytes([tag+32+(n>>8),n&255])
    return header+target+raw
