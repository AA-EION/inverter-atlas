from pathlib import Path
import hashlib,json
from release_paths import src,work,out,inputs,root
manifest=json.loads((src/'images.json').read_text())
report=['Static reconstruction only. No processor execution measured.']
for name,glob in inputs.items():
    p,=root.glob(glob)
    original=p.read_bytes()
    actual=(work/(name+'.rebuilt')).read_bytes()
    digest=hashlib.sha256(original).hexdigest()
    if digest!=manifest[name]['sha256']:raise ValueError('Release digest changed for '+name)
    if original!=actual:
        diff=[hex(i) for i,(x,y) in enumerate(zip(original,actual)) if x!=y]
        raise ValueError(f'{name}: {len(diff)} mismatched bytes, sizes {len(original)}, {len(actual)}. First offsets {diff[:12]}')
    n=manifest[name]['instruction_bytes']
    init=manifest[name]['init_bytes']
    count=manifest[name]['init_records']
    report.append(f'{name}: exact match for {len(actual):,} bytes. {n:,} from assembly and {init:,} from {count} startup records, {len(actual)-n-init:,} from other data and unresolved spans. SHA256 {digest}')
(out/'Build comparison.txt').write_text('\n'.join(report)+'\n')
print('\n'.join(report))
