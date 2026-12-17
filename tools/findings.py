"""Generate local report tables for the 8.32 profile in a fresh directory."""
from pathlib import Path
import os
import sys
import subprocess

if len(sys.argv) != 2 or os.getenv('ATLAS_ID') != 'hesp-832':
    raise SystemExit('Select hesp-832 and pass one fresh private output directory')
target = Path(sys.argv[1]).resolve()
root = Path(__file__).resolve().parent.parent
if root == target or root in target.parents:
    raise SystemExit('Use a directory outside the repository')
target.mkdir(mode=0o700)
for task in ['discoveries','record','connections']:
    subprocess.run(['node',root / 'tests/hesp' / (task+'-test.cjs')],
                   check=True,env={**os.environ, 'ATLAS_REPORTS': str(target)})
