"""Synthetic startup records, without any firmware inputs."""
from pathlib import Path
import sys
from struct import pack

sys.path.insert(0, str(Path('tools/recovery').resolve()))
from startup import assemble

assert assemble('short', '0x1111', '2222') == pack('<HHH',1,0x1111,0x2222)
assert assemble('wide', '0x10000', '1212 3434') == pack('<hIHH',-2,65536,0x1212,0x3434)
assert assemble('iram','20','0102') == bytes([2,32,1,2])
assert assemble('xdata','1234','11'*40) == bytes([96,40,18,52])+bytes([17])*40
assert assemble('bits','-','ab') == bytes([193,171])
try:
    assemble('xdata','12','11')
except ValueError:
    pass
else:
    raise AssertionError('Invalid address width accepted')
print('Synthetic startup record tests passed.')
