"""Keep the temporary differential vectors private, even on failure."""
import subprocess
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory(dir='dist') as folder:
    vectors = Path(folder) / 'decisions.bin'
    subprocess.run(['node', 'tests/hesp/controller-test.cjs', vectors], check=True)
    subprocess.run(['dist/compare', vectors], check=True)
