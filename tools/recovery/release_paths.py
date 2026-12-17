"""Run inside an isolated analysis directory, one release per directory."""
from pathlib import Path
import json

six = Path('profile.txt').read_text().strip() == 'hesp-833'
src, work, out = map(Path, ['source', 'workbench', 'recovered'])
root = Path('input')
inputs = {'controller':'main.bin', 'grid':'grid.bin', 'display':'T5L51.bin'}
