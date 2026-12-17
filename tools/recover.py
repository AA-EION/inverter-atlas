"""Private static analysis. All artifacts stay outside the source tree."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

TOOLS = Path(__file__).resolve().parent / 'recovery'
ROOT = TOOLS.parent.parent
PROFILES = json.loads((ROOT / 'profiles/hesp.json').read_text())
CPU = 'TMS320C28x:LE:32:default'


def identify(folder, profile):
    expected = PROFILES[profile]['files']
    files = {}
    for path in folder.rglob('*'):
        if path.is_symlink() or path.suffix.lower() != '.bin' or not path.is_file():
            continue
        for role in ('main', 'grid', 'T5L51.bin'):
            spec = expected[role]
            if path.stat().st_size == spec['bytes']:
                data = path.read_bytes()
                if hashlib.sha256(data).hexdigest() == spec['sha256']:
                    files[role] = data
    if len(files) != 3:
        raise SystemExit('Expected all three matching programs for ' + profile)
    return files


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('profile', choices=PROFILES)
    parser.add_argument('folder', type=Path)
    parser.add_argument('output', type=Path, help='New private directory outside the repository')
    parser.add_argument('--prepare', action='store_true', help='Verify hashes and generate roots only')
    args = parser.parse_args()
    dest = args.output.resolve()
    if dest == ROOT or ROOT in dest.parents or dest.exists():
        parser.error('Choose a new output directory outside the repository')
    gh = Path(os.environ.get('GHIDRA_HOME', '')) / 'support/analyzeHeadless'
    if not args.prepare and not gh.is_file():
        parser.error('Set GHIDRA_HOME to the Ghidra installation with C28x and CLA support')
    gh = gh.resolve()
    files = identify(args.folder, args.profile)
    dest.mkdir(mode=0o700)
    os.chdir(dest)
    for directory in ('input','workbench','recovered'):
        Path(directory).mkdir()
    for role, data in files.items():
        name = role if role.endswith('.bin') else role+'.bin'
        (Path('input') / name).write_bytes(data)
    Path('profile.txt').write_text(args.profile)

    def script(name):
        subprocess.run([sys.executable, '-B', TOOLS / (name+'.py')], check=True)

    script('six-roots' if args.profile == 'hesp-833' else 'roots')
    print('Three program digests checked. Relocation maps and candidate entry points generated.', flush=True)
    if args.prepare:
        return

    def headless(name, args, marker, count=1):
        log = Path(name+'.log')
        with log.open('w') as stream:
            status = subprocess.run([gh, 'workbench', 'Atlas_'+name, '-noanalysis',
                '-scriptPath', TOOLS, *args, '-deleteProject'], stdout=stream, stderr=subprocess.STDOUT)
        if status.returncode or log.read_text(errors='replace').count(marker) < count:
            raise SystemExit('Analysis stopped. Review the private '+str(log))
        print(name+' completed', flush=True)

    blocks = Path('recovered/controller.blocks').read_text().split()
    for name, file, lang, base, extra in [
        ('controller','input/main.bin',CPU,'84000',blocks),
        ('grid','input/grid.bin',CPU,'3f0000',['8','8030','5ac']),
        ('cla','workbench/cla.input','TMS320C28x:LE:32:cla','9000',[]),
        ('display','input/T5L51.bin','8051:BE:16:default','0000',[])]:
        headless(name, ['-import',file,'-processor',lang,'-loader','BinaryLoader',
             '-loader-baseAddr',base,'-postScript','Recover.java',dest/'recovered'/name,*extra],
             'RESULT functions')
    script('export_source')
    headless('encode',['-preScript','Encode.java',dest/'source',dest/'workbench'],'instructions 0 errors',4)
    script('link')
    script('compare')


if __name__ == '__main__':
    run()
