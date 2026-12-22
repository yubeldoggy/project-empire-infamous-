"""PE-031. Build isolated timer and thread queries with the pinned dispatcher."""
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
        prx = z.read('ps3recomp-master/runtime/ppu/ppu_sysprx.cpp').decode()
        def handler(source, signature):
            start = source.index(signature+'(ppu_context* ctx)')
            return source[start:source.index('\n}',start)+2]
        (work/'frequency.inc').write_text('\n'.join([
            handler(src,'int64_t sys_time_get_timebase_frequency'),
            handler(src,'int64_t sys_time_get_current_time'),
            handler(prx,'static void sys_ppu_thread_get_id')]))
    instructions = disassemble_bytes(bytes.fromhex('44000002 4e800020'),0x10000)
    fn = PPULifter().lift_function(instructions,0x10000,0x10008)
    body = '\n'.join(fn.body_lines)
    if fn.fallthrough_to or body.count('lv2_syscall(ctx);') != 1:
        raise ValueError('Unexpected translation')
    (work/'sc.inc').write_text(body)
    # Set result pointers from r2, query time, preserve status in r6,
    # query frequency and store it through the guest TOC.
    code = bytes.fromhex('38620020 38820028 39600091 44000002 38c30000 '
                         '39600093 44000002 90620038 4e800020')
    seq = PPULifter().lift_function(disassemble_bytes(code,0x10000),0x10000,0x10000+len(code))
    body = '\n'.join(seq.body_lines)
    if seq.fallthrough_to or body.count('lv2_syscall(ctx);') != 2 or 'vm_write32' not in body:
        raise ValueError('Unexpected integrated translation')
    (work/'sequence.inc').write_text(body)
    (work/'sequence_bytes.inc').write_text(','.join(map(str,code)))
    def run(*args):
        return subprocess.run(args,cwd=work,check=True,timeout=90,
                              stdout=subprocess.PIPE,text=True).stdout
    common = ['-std=gnu17','-O2','-I.',str(ROOT/'src/platform/lv2_probe.c')]
    run('gcc',*common,'-o','native')
    values = list(map(int,run('./native').splitlines()))
    if values != [79800000,0x80010003-2**32,79800000]:
        raise ValueError(values)
    run('emcc',*common,'--no-entry','-sSTANDALONE_WASM=1',
        '-sEXPORTED_FUNCTIONS=["_probe","_services","_result_word"]','-o','lv2.wasm')
    output = ROOT/'build/pe031'
    (work/'imports.js').write_text('mergeInto(LibraryManager.library,{'
        'store64:function(){throw Error()},store32:function(){throw Error()}});')
    run('emcc',*common,'-DBRIDGE','--no-entry','-sSTANDALONE_WASM=1',
        '--js-library','imports.js','-sEXPORTED_FUNCTIONS=["_integrated","_code_byte"]',
        '-o','integrated.wasm')
    output.mkdir(exist_ok=True,parents=True)
    for name in ('LICENSE','lv2.wasm','integrated.wasm'):
        shutil.copyfile(work/name,output/name)
    for name in ('elf-loader','elf-probe','virtual-memory','dispatch'):
        shutil.copyfile(ROOT/f'web/{name}.mjs',output/f'{name}.mjs')
    shutil.copyfile(ROOT/'tools/lv2.html',output/'index.html')
    print(values)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build',action='store_true',required=True)
    parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))
