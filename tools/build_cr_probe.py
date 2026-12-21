"""Build the isolated PE-004 comparison from the pinned local ZIP on Linux."""
import argparse
import io
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

from build_pe001 import ROOT, verified_source


def vectors():
    values = [-(2**63), -(2**53+1), -1, 0, 1, 2**53, 2**53+1, 2**63-1]
    for field in range(8):
        for xer in (0x60000000, 0x80000000):
            for left in values:
                for right in values:
                    yield [0xA5C39F12, xer, field, str(left), str(right)]


def build():
    data = verified_source(ROOT)
    output = ROOT / 'build/pe004-cr'
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='empire-cr-') as tmp:
        work = Path(tmp)
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            for name in ('LICENSE', 'runtime/ppu/ppu_context.h',
                         'include/ps3emu/ps3types.h', 'include/ps3emu/endian.h'):
                path = work / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(archive.read('ps3recomp-master/' + name))
        common = ['-std=c17', '-O2', '-I.', str(ROOT/'src/platform/ppu_cr_probe.c')]
        subprocess.run(['cc', *common, '-o', 'native'], cwd=work, timeout=60, check=True)
        subprocess.run(['emcc', *common, '--no-entry', '-sSTANDALONE_WASM=1',
                        '-sEXPORTED_FUNCTIONS=["_empire_compare"]', '-o', 'compare.wasm'],
                       cwd=work, timeout=120, check=True)
        rows = list(vectors())
        inputs = ''.join(' '.join(map(str, row))+'\n' for row in rows)
        result = subprocess.run(['./native'], cwd=work, input=inputs, text=True,
                                stdout=subprocess.PIPE, timeout=10, check=True)
        answers = list(map(int, result.stdout.splitlines()))
        if len(answers) != len(rows):
            raise ValueError('Traza nativa incompleta')
        (work/'cases.json').write_text(json.dumps([r+[v] for r,v in zip(rows,answers)]))
        for name in ('LICENSE','cases.json','compare.wasm'):
            shutil.copyfile(work/name, output/name)
        shutil.copyfile(ROOT/'tools/cr-probe.html', output/'index.html')
        print(len(rows), 'casos nativos preparados en', output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', action='store_true', required=True)
    parser.parse_args()
    build()
