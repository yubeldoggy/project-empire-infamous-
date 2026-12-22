"""PE-031. Build only the pinned frequency handler and inline dispatch."""
import argparse
import io
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

from build_lift_probe import ROOT, prepare
from build_pe001 import verified_source


def build(work):
    prepare(work)
    from ppu_disasm import disassemble_bytes
    from ppu_lifter import PPULifter
    with zipfile.ZipFile(io.BytesIO(verified_source(ROOT))) as z:
        for name in ('runtime/syscalls/sys_timer.h', 'runtime/syscalls/lv2_syscall_table.h',
                     'include/ps3emu/error_codes.h'):
            dest = work/name
            dest.parent.mkdir(exist_ok=True, parents=True)
            dest.write_bytes(z.read('ps3recomp-master/'+name))
        src = z.read('ps3recomp-master/runtime/syscalls/sys_timer.c').decode()
        start = src.index('int64_t sys_time_get_timebase_frequency(ppu_context* ctx)')
        (work/'frequency.inc').write_text(src[start:src.index('\n}',start)+2])
    instructions = disassemble_bytes(bytes.fromhex('44000002 4e800020'),0x10000)
    fn = PPULifter().lift_function(instructions,0x10000,0x10008)
    body = '\n'.join(fn.body_lines)
    if fn.fallthrough_to or body.count('lv2_syscall(ctx);') != 1:
        raise ValueError('Unexpected translation')
    (work/'sc.inc').write_text(body)
    def run(*args):
        return subprocess.run(args,cwd=work,check=True,timeout=90,
                              stdout=subprocess.PIPE,text=True).stdout
    common = ['-std=gnu17','-O2','-I.',str(ROOT/'src/platform/lv2_probe.c')]
    run('gcc',*common,'-o','native')
    values = list(map(int,run('./native').splitlines()))
    if values != [79800000,0x80010003-2**32,79800000]:
        raise ValueError(values)
    run('emcc',*common,'--no-entry','-sSTANDALONE_WASM=1',
        '-sEXPORTED_FUNCTIONS=["_probe"]','-o','lv2.wasm')
    output = ROOT/'build/pe031'
    output.mkdir(exist_ok=True,parents=True)
    for name in ('LICENSE','lv2.wasm'):
        shutil.copyfile(work/name,output/name)
    print(values)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build',action='store_true',required=True)
    parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))
