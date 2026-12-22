"""Build only the original PE-006 triangle program."""
import argparse
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

from build_lift_probe import ROOT, prepare


def build(work,cube=False):
    prepare(work)
    from ppu_disasm import disassemble_bytes
    from ppu_lifter import PPULifter

    def run(*args):
        subprocess.run(args,cwd=work,check=True,timeout=90)

    src = ROOT/'src/platform'
    name = 'cube' if cube else 'triangle'
    (work/'demo.ld').write_text("""
ENTRY(_start)
PHDRS { text PT_LOAD FLAGS(5); data PT_LOAD FLAGS(6); }
SECTIONS {
    .text 0x80000 : { *(.text) } :text
    .data 0x90000 : { *(.data) } :data
    .bss : { *(.bss) } :data
}
""")
    run('clang-15','--target=powerpc64-linux-gnu','-c',str(src/f'{name}.s'),'-o','demo.o')
    run('ld.lld-15','-m','elf64ppc','-T','demo.ld','demo.o','-o','triangle.elf')
    elf = (work/'triangle.elf').read_bytes()
    pc, table = struct.unpack_from('>QQ',elf,24)
    segment = struct.unpack_from('>II6Q',elf,table)
    if segment[:2]!=(1,5) or pc!=segment[3] or pc!=0x80000:
        raise ValueError('Unexpected triangle entry')
    code = elf[segment[2]:segment[2]+segment[5]]
    fn = PPULifter().lift_function(disassemble_bytes(code,pc),pc,pc+len(code))
    body = '\n'.join(fn.body_lines)
    if fn.fallthrough_to or body.count('vm_write32')!=(41 if cube else 18):
        raise ValueError('Unexpected stores')
    (work/'draw.inc').write_text(body)
    (work/'bytes.inc').write_text(','.join(map(str,code)))
    common = ['-std=gnu17','-O2','-I.',str(src/f'{name}.c')]
    if cube:
        from build_dma import prepare_dma
        prepare_dma(work)
        common.extend(['-DCUBE_DMA','-DSPU_SCALAR_HELPERS',str(src/'cpu_probe/dma.c')])
    run('gcc',*common,'-o','native')
    run('./native')
    (work/'hooks.js').write_text('mergeInto(LibraryManager.library,{write32:function(){throw Error()},'
                                 'read32:function(){throw Error()},geometry:function(){throw Error()}});')
    run('emcc',*common,'--no-entry','-sSTANDALONE_WASM=1','--js-library','hooks.js',
        f'-sEXPORTED_FUNCTIONS=["_{name}","_code_byte"]','-o','triangle.wasm')
    output = ROOT/('build/pe006-cube' if cube else 'build/pe006-ppu')
    output.mkdir(exist_ok=True,parents=True)
    for ext in ('wasm','elf'):
        shutil.copyfile(work/f'triangle.{ext}',output/f'{name}.{ext}')
    shutil.copyfile(work/'LICENSE',output/'LICENSE')
    modules = ['virtual-memory','dispatch','ppc-elf','rsx-plan']
    if cube:
        run('emcc',*common[:4],'-DPARALLEL_PPU','--no-entry','-sSTANDALONE_WASM=1',
            '--js-library','hooks.js','-sEXPORTED_FUNCTIONS=["_cube","_code_byte"]','-o','ppu.wasm')
        run('emcc',*common[:3],*common[4:],'-DHALF_JOB','--no-entry','-sSTANDALONE_WASM=1',
            '-sEXPORTED_FUNCTIONS=["_job_buffer","_run_half"]','-o','spu.wasm')
        for extra in ('ppu.wasm','spu.wasm'):
            shutil.copyfile(work/extra,output/extra)
        shutil.copyfile(ROOT/'tools/parallel.html',output/'parallel.html')
        modules.extend(['cube','camera','vfs','input-pad','parallel-worker'])
        pixels = bytearray()
        for y in range(128):
            for x in range(128):
                a,b = abs(x-64),abs(y-64)
                r = max(a,b)
                c = 72 + (x*7+y*3)%5
                if r>59 or r in (51,52) or (a+b in (33,34,42) and min(a,b)>2):
                    c = 250
                elif r in (55,56) or (a<2 and b>37) or (b<2 and a>37):
                    c = 22
                elif a+b<22:
                    c = 230 if x>64 else 155
                elif a>39 and b>39 and a+b in range(85,91):
                    c = 250
                pixels.append(c)
        (output/'panel.bin').write_bytes(pixels)
    for module in modules:
        shutil.copyfile(ROOT/f'web/{module}.mjs',output/f'{module}.mjs')
    shutil.copyfile(ROOT/f'tools/{name}.html',output/'index.html')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build',action='store_true',required=True)
    parser.add_argument('--cube',action='store_true')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder),args.cube)
