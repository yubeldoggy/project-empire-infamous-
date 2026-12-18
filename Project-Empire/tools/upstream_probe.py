"""Build a small, real PS3Recomp generated-header probe. No game, no full runtime.
Only run against a trusted local source tree. Does not install or download anything.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PROBE = ROOT / 'src/platform/upstream_probe'


def run(args, **kwargs):
    args = [str(x) for x in args]
    print('RUN:', subprocess.list2cmdline(args), flush=True)
    return subprocess.run(args, check=True, **kwargs)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source', type=Path, default=ROOT/'references/ps3recomp-master')
    p.add_argument('--clang', default='clang')
    p.add_argument('--node', default='node')
    p.add_argument('--emcc', action='store_true', help='also try compiling with emcc; requires installed SDK')
    args = p.parse_args()
    src = args.source.resolve()
    generator = src/'tools/make_smoke_elf.py'
    if not generator.is_file() or not (src/'tools/ppu_lifter.py').is_file():
        p.error('Expected local PS3Recomp source tree with tools/make_smoke_elf.py and ppu_lifter.py')
    with tempfile.TemporaryDirectory(prefix='empire-upstream-') as td:
        work = Path(td)
        header = work/'ppu_recomp.h'
        run([sys.executable, '-B', generator, '--out', work/'smoke.elf', '--header', header], cwd=work)
        print('Generated header SHA256:', hashlib.sha256(header.read_bytes()).hexdigest(), flush=True)
        native = work/('native.exe' if sys.platform=='win32' else 'native')
        wasm = work/'probe.wasm'
        common = ['-std=c17','-O2','-fno-builtin','-I',work,PROBE/'probe.c']
        run([args.clang,*common,PROBE/'native_main.c','-o',native])
        run([args.clang,'--target=wasm32','-ffreestanding','-nostdlib','-DEMPIRE_FREESTANDING','-I',PROBE/'freestanding',*common,'-Wl,--no-entry','-Wl,--export=empire_upstream_probe','-o',wasm])
        with (work/'native.txt').open('w') as f:
            run([native],stdout=f)
        run([args.node,PROBE/'compare.mjs',wasm,work/'native.txt'])
        if args.emcc:
            target=work/'emscripten.wasm'
            run(['emcc',*common,'--no-entry','-sSTANDALONE_WASM=1','-sEXPORTED_FUNCTIONS=["_empire_upstream_probe"]','-sERROR_ON_UNDEFINED_SYMBOLS=1','-o',target])
            print('Emscripten build completed; standalone/WASI instantiation and comparison are separate gates.')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (OSError, subprocess.CalledProcessError) as exc:
        print(f'BLOCKED/FAILED: {exc}',file=sys.stderr)
        raise SystemExit(1)
