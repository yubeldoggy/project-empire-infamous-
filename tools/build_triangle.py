"""Build only the original PE-006 triangle program."""
import argparse
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

from build_lift_probe import ROOT, prepare


def build(work):
    prepare(work)
    from ppu_disasm import disassemble_bytes
    from ppu_lifter import PPULifter

    def run(*args):
        subprocess.run(args,cwd=work,check=True,timeout=90)

    src = ROOT/'src/platform'
    (work/'demo.ld').write_text("""
ENTRY(_start)
PHDRS { text PT_LOAD FLAGS(5); data PT_LOAD FLAGS(6); }
SECTIONS {
    .text 0x80000 : { *(.text) } :text
    .data 0x90000 : { *(.data) } :data
    .bss : { *(.bss) } :data
}
""")
    run('clang-15','--target=powerpc64-linux-gnu','-c',str(src/'triangle.s'),'-o','demo.o')
    run('ld.lld-15','-m','elf64ppc','-T','demo.ld','demo.o','-o','triangle.elf')
    elf = (work/'triangle.elf').read_bytes()
    pc, table = struct.unpack_from('>QQ',elf,24)
    segment = struct.unpack_from('>II6Q',elf,table)
    if segment[:2]!=(1,5) or pc!=segment[3] or pc!=0x80000:
        raise ValueError('Unexpected triangle entry')
    code = elf[segment[2]:segment[2]+segment[5]]
    fn = PPULifter().lift_function(disassemble_bytes(code,pc),pc,pc+len(code))
    body = '\n'.join(fn.body_lines)
    if fn.fallthrough_to or body.count('vm_write32')!=9:
        raise ValueError('Unexpected stores')
    (work/'draw.inc').write_text(body)
    (work/'bytes.inc').write_text(','.join(map(str,code)))
    common = ['-std=gnu17','-O2','-I.',str(src/'triangle.c')]
    run('gcc',*common,'-o','native')
    run('./native')
    (work/'hooks.js').write_text('mergeInto(LibraryManager.library,{write32:function(){throw Error()}});')
    run('emcc',*common,'--no-entry','-sSTANDALONE_WASM=1','--js-library','hooks.js',
        '-sEXPORTED_FUNCTIONS=["_triangle","_code_byte"]','-o','triangle.wasm')
    output = ROOT/'build/pe006-ppu'
    output.mkdir(exist_ok=True,parents=True)
    for name in ('triangle.elf','triangle.wasm','LICENSE'):
        shutil.copyfile(work/name,output/name)
    for name in ('virtual-memory','dispatch','ppc-elf'):
        shutil.copyfile(ROOT/f'web/{name}.mjs',output/f'{name}.mjs')
    shutil.copyfile(ROOT/'tools/triangle.html',output/'index.html')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build',action='store_true',required=True)
    parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))
