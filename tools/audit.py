"""Review the source distribution. This cannot establish ownership or legal clearance."""
import argparse
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote
import zipfile

ROOT = Path(__file__).resolve().parent.parent


def check(archive=False):
    allow = {line[2:] for line in (ROOT / '.gitignore').read_text().splitlines()
             if line.startswith('!/') and not line.endswith('/')}
    errors = []
    files = set()
    for path in ROOT.rglob('*'):
        rel = path.relative_to(ROOT)
        name = rel.as_posix()
        if rel.parts[0] == '.git':
            continue
        if path.is_symlink():
            errors.append('Symlink '+name)
            continue
        # Finder creates these automatically. Tracked metadata still fails below.
        if path.is_dir() or rel.parts[0] == 'dist' or path.name == '.DS_Store':
            continue
        if name not in allow:
            errors.append('Unreviewed path '+name)
            continue
        files.add(name)
        if path.stat().st_size > 120000:
            errors.append('Unexpected size '+name)
            continue
        text = path.read_text(encoding='utf8')
        if re.search(r'\x00|[a-zA-Z0-9+/]{180}|-----BEGIN [A-Z ]*PRIVATE KEY-----|/(Users|home)/[^/\s]+/', text):
            errors.append('Possible binary, key or personal path in '+name)
        if path.suffix == '.md':
            for link in re.findall(r'\]\(([^)]+)\)', text):
                dest = unquote(link.split('#')[0])
                if not dest or dest.startswith('https://'):
                    continue
                target = (path.parent / dest).resolve()
                if ROOT not in target.parents or not target.exists():
                    errors.append('Broken local link '+name+' -> '+dest)
    for name in allow-files:
        errors.append('Missing required file '+name)
    if (ROOT / '.git').exists():
        tracked = subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode().split('\0')
        for name in set(tracked)-files-{''}:
            errors.append('Unexpected tracked file '+name)
    if errors:
        raise SystemExit('\n'.join(sorted(errors)))
    print('Reviewed',len(files),'source files. No publication check failures.')
    if archive:
        out=ROOT/'dist'
        out.mkdir(exist_ok=True)
        with zipfile.ZipFile(out/'inverter-atlas.zip','w',zipfile.ZIP_DEFLATED) as z:
            for name in sorted(files):
                z.write(ROOT/name,'inverter-atlas/'+name)
        print('Source archive created in dist/.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',action='store_true')
    check(parser.parse_args().archive)
