"""Build selected upstream CPU headers against native and wasm32. No downloads."""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
ROOT=Path(__file__).resolve().parents[1]
PROBE=ROOT/'src/platform/cpu_probe'
def run(args):
    args=list(map(str,args)); print('RUN:',subprocess.list2cmdline(args),flush=True); subprocess.run(args,check=True)
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source',type=Path,default=ROOT/'references/ps3recomp-master')
    p.add_argument('--clang',default='clang');p.add_argument('--node',default='node')
    p.add_argument('--simd',action='store_true',help='also build wasm with -msimd128; not an explicit SIMD implementation')
    args=p.parse_args(); src=args.source.resolve()
    if not all((src/f).is_file() for f in ('runtime/ppu/ppu_ops.h','runtime/spu/spu_helpers.h')):p.error('Expected a trusted local PS3Recomp source tree')
    with tempfile.TemporaryDirectory(prefix='empire-cpu-') as d:
        d=Path(d); native=d/('native.exe' if sys.platform=='win32' else 'native'); common=['-std=c17','-O2','-fno-builtin','-DSPU_SCALAR_HELPERS','-I',src,PROBE/'probe.c']
        run([args.clang,*common,PROBE/'native_main.c','-o',native]); variants=[]
        for flags,name in [([], 'scalar')]+([(['-msimd128'],'simd-enabled')] if args.simd else []):
            wasm=d/(name+'.wasm');run([args.clang,'--target=wasm32','-ffreestanding','-nostdlib','-DEMPIRE_FREESTANDING','-I',PROBE/'freestanding',*flags,*common,'-Wl,--no-entry','-Wl,--export=empire_ppu','-Wl,--export=empire_spu','-o',wasm]);variants.append(wasm)
        run([args.node,PROBE/'compare.mjs',native,*variants])
    return 0
if __name__=='__main__':
    try: raise SystemExit(main())
    except (OSError,subprocess.CalledProcessError) as e:
        print(f'BLOCKED/FAILED: {e}',file=sys.stderr);raise SystemExit(1)
