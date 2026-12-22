"""Build a single-SPU transfer test from verified local headers."""
import argparse
import io
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from build_pe001 import ROOT, verified_source


def prepare_dma(work):
    with zipfile.ZipFile(io.BytesIO(verified_source(ROOT))) as z:
        for name in ('LICENSE','runtime/spu/spu_helpers.h','runtime/spu/spu_context.h',
                     'runtime/spu/spu_dma.h','runtime/spu/spu_coherency.h',
                     'runtime/platform/win32_compat.h','include/ps3emu/ps3types.h',
                     'include/ps3emu/log_first.h','include/ps3emu/endian.h'):
            path=work/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(z.read('ps3recomp-master/'+name))


def build(work):
    prepare_dma(work)
    def run(*args):
        subprocess.run(args,cwd=work,check=True,timeout=90)
    common=['-std=gnu17','-O2','-DSPU_SCALAR_HELPERS','-I.',
            str(ROOT/'src/platform/cpu_probe/dma.c')]
    run('gcc',*common,'-o','native')
    run('./native')
    run('emcc',*common,'--no-entry','-sSTANDALONE_WASM=1',
        '-sEXPORTED_FUNCTIONS=["_transfer","_lane"]','-o','dma.wasm')
    output=ROOT/'build/pe014-dma'
    output.mkdir(exist_ok=True,parents=True)
    shutil.copyfile(ROOT/'tools/dma.html',output/'index.html')
    for name in ('dma.wasm','LICENSE'):
        shutil.copyfile(work/name,output/name)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build',action='store_true',required=True)
    parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))
