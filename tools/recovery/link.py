"""Link independent fixed-address assembly and explicit data. No original image access."""
import json, hashlib, csv, startup
from pathlib import Path
from release_paths import src,work
for name,meta in json.loads((src/'images.json').read_text()).items():
    image=bytearray(meta['length'])
    filled=bytearray(len(image))
    def put(offset,chunk):
        i=int(offset,16)
        if not chunk or i+len(chunk)>len(image) or any(filled[i:i+len(chunk)]):
            raise ValueError(f'{name} invalid or overlapping span at {offset}')
        filled[i:i+len(chunk)]=b'\1'*len(chunk)
        image[i:i+len(chunk)]=chunk
    count=0
    for part in (['controller','cla'] if name=='controller' else [name]):
        expected=[row.split()[0] for row in (src/(part+'.s')).read_text().splitlines()
                  if row and not row.startswith(';') and not row.endswith(':')]
        ops=(work/(part+'.enc')).read_text().splitlines()
        if len(ops)!=len(expected):raise ValueError('Incomplete assembly '+part)
        for row,address in zip(ops,expected):
            offset,code=row.split()
            if offset!=address:raise ValueError('Wrong assembly offset '+row)
            put(offset,bytes.fromhex(code))
            count+=1
    code_bytes=sum(filled)
    with (src/(name+'.init.csv')).open(newline='') as fp:
        rows=csv.reader(fp)
        next(rows)
        for off,kind,dst,values in rows:
            put(off,startup.assemble(kind,dst,values))
    if code_bytes!=meta['instruction_bytes'] or sum(filled)-code_bytes!=meta['init_bytes']:
        raise ValueError('Source region sizes differ from release metadata')
    for row in (src/(name+'.data')).read_text().splitlines():
        if row.startswith(';') or not row:continue
        off,directive,operand=row.split()
        if directive=='.bytes':chunk=bytes.fromhex(operand)
        elif directive=='.zero':chunk=bytes(int(operand,16))
        else:raise ValueError(row)
        put(off,chunk)
    if not all(filled):raise ValueError('Unfilled offset '+hex(filled.index(0)))
    digest=hashlib.sha256(image).hexdigest()
    (work/(name+'.rebuilt')).write_bytes(image)
    print(name,count,'instructions,',code_bytes,'instruction bytes,',len(image)-code_bytes,'explicit data or unclassified bytes, SHA-256',digest)
