"""PE-004: isolate the upstream smoke callback and lift original PPU words."""
import argparse
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

from build_pe001 import ROOT, verified_source


def prepare(work):
    with zipfile.ZipFile(io.BytesIO(verified_source(ROOT))) as archive:
        base = 'ps3recomp-master/'
        for name in ('LICENSE', 'runtime/ppu/ppu_context.h', 'include/ps3emu/ps3types.h',
                     'include/ps3emu/endian.h', 'tools/ppu_disasm.py', 'tools/ppu_lifter.py'):
            dest = work / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(archive.read(base + name))
        smoke = archive.read(base + 'runtime/ppu/tests/smoke/smoke_recomp.c').decode()
    start = smoke.index('void func_00010800(ppu_context* ctx)\n{')
    end = smoke.index('\n}', start) + 2
    (work/'callback.inc').write_text(smoke[start:end])
    sys.path.insert(0, str(work/'tools'))
    from ppu_disasm import disassemble_bytes
    from ppu_lifter import PPULifter
    # lwz r3,0(r4) / stw r3,0(r5) / lwz r6,0(r5) / blr
    code = bytes.fromhex('80640000 90650000 80c50000 4e800020')
    address = 0x11000
    instructions = disassemble_bytes(code, address)
    fn = PPULifter().lift_function(instructions, address, address+len(code))
    if fn.calls or fn.fallthrough_to or not fn.body_lines:
        raise ValueError('Unexpected control flow')
    (work/'lifted.inc').write_text('\n'.join(fn.body_lines))


def vectors():
    for src,dst in [(0x20ff0,0x22040),(0x20000,0x22ffc),(0x22ffc,0x20000),
                    (0x20004,0x20004),(0x1fffc,0x22040),(0x20ff0,0x23000),
                    (0x20001,0x22040),(0x20ff0,0x22042),(0x100020000,0x22040),
                    (0x20ff0,0x100022040)]:
        for value in (0x50533352,0,0x80000000,0xffffffff):
            yield [src,dst,value]


def build():
    with tempfile.TemporaryDirectory(prefix='empire-lift-') as tmp:
        work = Path(tmp)
        prepare(work)
        common = ['-std=c17','-O2','-I.',str(ROOT/'src/platform/ppu_lift_probe.c')]
        exports = ['_probe_memory','_probe_state','_probe_reset','_probe_run']
        subprocess.run(['cc',*common,'-o','native'], cwd=work, check=True, timeout=60)
        subprocess.run(['emcc',*common,'--no-entry','-sSTANDALONE_WASM=1',
                        '-sEXPORTED_FUNCTIONS='+json.dumps(exports,separators=(',',':')),
                        '-o','lift.wasm'], cwd=work, check=True, timeout=120)
        rows = list(vectors())
        request = ''.join(' '.join(map(str,row))+'\n' for row in rows)
        result = subprocess.run(['./native'], input=request.encode(), cwd=work, check=True,
                                stdout=subprocess.PIPE, timeout=10)
        if sys.byteorder != 'little' or len(result.stdout) != len(rows)*(1+40*8+0x3000):
            raise ValueError('Formato de traza nativa inesperado')
        output = ROOT/'build/pe004-lift'
        output.mkdir(parents=True,exist_ok=True)
        (output/'native.bin').write_bytes(result.stdout)
        (output/'vectors.json').write_text(json.dumps(rows))
        for name in ('LICENSE','lift.wasm'):
            shutil.copyfile(work/name,output/name)
        shutil.copyfile(ROOT/'tools/lift-probe.html',output/'index.html')
        print(len(rows),'casos de Linux preparados')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', action='store_true', required=True)
    parser.parse_args()
    build()
