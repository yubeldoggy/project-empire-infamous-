"""Plan or build isolated scalar and SIMD128 Emscripten probes."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

if __package__:
    from .build_wasm import ROOT, EXPORTS
else:
    from build_wasm import ROOT, EXPORTS


def command(compiler, output, simd):
    return [compiler, '-std=c17', '-O2', '--no-entry', '-sSTANDALONE_WASM=1',
            '-sEXPORTED_FUNCTIONS=' + json.dumps(['_empire_' + name for name in EXPORTS],
                                                 separators=(',', ':')),
            *(['-msimd128'] if simd else []),
            'src/core/empire.c', 'src/ppu/fixture.c', '-o', str(output)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', action='store_true', help='Compile with an existing SDK')
    args = parser.parse_args()
    compiler = shutil.which('emcc')
    node = shutil.which('node')
    print('emcc:', compiler or 'missing', 'node:', node or 'missing')
    out = ROOT / 'build' / 'pe004'
    variants = [('scalar.wasm', False), ('simd128.wasm', True)]
    if not args.build:
        for name, simd in variants:
            print(subprocess.list2cmdline(command(compiler or 'emcc', out / name, simd)))
        return
    if not compiler or not node:
        parser.error('Build requires emcc and node on PATH')
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as directory:
        tmp = Path(directory)
        for name, simd in variants:
            subprocess.run(command(compiler, tmp / name, simd), cwd=ROOT, check=True)
        subprocess.run([node, 'tools/verify-wasm.mjs', '--reactor',
                        *[str(tmp / name) for name, _ in variants]], cwd=ROOT, check=True)
        for name, _ in variants:
            (tmp / name).replace(out / name)


if __name__ == '__main__':
    main()
