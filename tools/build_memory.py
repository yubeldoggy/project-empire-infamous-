"""Build the fixed original PPC64 memory test only. No external ELF input."""
import argparse
import io
import shutil
import struct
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
    with zipfile.ZipFile(io.BytesIO(verified_source(ROOT))) as archive:
        for name in ('runtime/syscalls/sys_memory.h','runtime/syscalls/lv2_syscall_table.h',
                     'runtime/memory/vm.h','runtime/memory/vm_watch_hooks.h',
                     'include/ps3emu/error_codes.h','include/ps3emu/log_first.h'):
            dest = work/name
            dest.parent.mkdir(exist_ok=True,parents=True)
            dest.write_bytes(archive.read('ps3recomp-master/'+name))
        src = archive.read('ps3recomp-master/runtime/syscalls/sys_memory.c').decode()
        end = src.index('\n}',src.index('int64_t sys_memory_allocate('))+2
        free = src.index('int64_t sys_memory_free(')
        (work/'runtime/syscalls/allocator.inc').write_text(
            src[:end]+'\n'+src[free:src.index('\n}',free)+2])
    def run(*args):
        subprocess.run(args,cwd=work,check=True,timeout=90)
    platform = ROOT/'src/platform'
    run('clang-15','--target=powerpc64-linux-gnu','-c',str(platform/'memory_demo.s'),'-o','demo.o')
    (work/'demo.ld').write_text('''
ENTRY(_start)
PHDRS { text PT_LOAD FLAGS(5); data PT_LOAD FLAGS(6); }
SECTIONS {
    .text 0x10000 : { *(.text) } :text
    .data 0x20000 : { *(.data) } :data
    .bss : { *(.bss) } :data
}
''')
    run('ld.lld-15','-m','elf64ppc','-T','demo.ld','demo.o','-o','demo.elf')
    (work/'file.ld').write_text((work/'demo.ld').read_text().replace(
        '0x10000','0x40000').replace('0x20000','0x60000'))
    run('clang-15','--target=powerpc64-linux-gnu','-c',str(platform/'file_demo.s'),'-o','file.o')
    run('ld.lld-15','-m','elf64ppc','-T','file.ld','file.o','-o','file.elf')
    elf = (work/'demo.elf').read_bytes()
    if elf[:7]!=b'\x7fELF\x02\x02\x01' or struct.unpack_from('>HHIQ',elf,16)!=(2,21,1,65536):
        raise ValueError('Unexpected PPC64 ELF')
    table = struct.unpack_from('>Q',elf,32)[0]
    stride,count = struct.unpack_from('>HH',elf,54)
    segments = [struct.unpack_from('>II6Q',elf,table+i*stride) for i in range(count)]
    segment, = [s for s in segments if s[:2]==(1,5) and s[3]==65536]
    code = elf[segment[2]:segment[2]+segment[5]]
    if len(code)!=84:
        raise ValueError('Unexpected code size')
    for offset,end in ((0,48),(64,84)):
        pc = 65536+offset
        fn = PPULifter().lift_function(disassemble_bytes(code[offset:end],pc),pc,65536+end)
        if fn.fallthrough_to or not fn.body_lines:
            raise ValueError('Unexpected fallthrough')
        (work/f'{pc:x}.inc').write_text('\n'.join(fn.body_lines))
    (work/'bytes.inc').write_text(','.join(map(str,code)))
    common = ['-std=gnu17','-O2','-I.',str(platform/'memory_probe.c')]
    run('gcc',*common,'-pthread','-o','native')
    run('./native')
    (work/'hooks.js').write_text('mergeInto(LibraryManager.library,{'
        'event32:function(){throw Error()}});')
    run('emcc',*common,'--no-entry','-sSTANDALONE_WASM=1','--js-library','hooks.js',
        '-sEXPORTED_FUNCTIONS=["_run_demo","_code_byte"]','-o','demo.wasm')
    file_elf = (work/'file.elf').read_bytes()
    pc, table = struct.unpack_from('>QQ',file_elf,24)
    stride,count = struct.unpack_from('>HH',file_elf,54)
    headers = [struct.unpack_from('>II6Q',file_elf,table+i*stride) for i in range(count)]
    text, = [s for s in headers if s[:2]==(1,5) and s[3]==pc]
    data = file_elf[text[2]:text[2]+text[5]]
    fn = PPULifter().lift_function(disassemble_bytes(data,pc),pc,pc+len(data))
    body = '\n'.join(fn.body_lines)
    if fn.fallthrough_to or body.count('lv2_syscall(ctx);')!=3:
        raise ValueError('Unexpected file program')
    (work/'file.inc').write_text(body)
    (work/'file_bytes.inc').write_text(','.join(map(str,data)))
    (work/'file.js').write_text('mergeInto(LibraryManager.library,{'
        'file_op:function(){throw Error()},read32:function(){throw Error()}});')
    run('emcc','-std=gnu17','-O2','-I.',str(platform/'file_probe.c'),'--no-entry',
        '-sSTANDALONE_WASM=1','--js-library','file.js',
        '-sEXPORTED_FUNCTIONS=["_run_file","_code_byte"]','-o','file.wasm')
    output = ROOT/'build/pe031-memory'
    output.mkdir(exist_ok=True,parents=True)
    (output/'message.txt').write_bytes(b'EMPIRE\n')
    for name in ('demo.elf','file.elf','demo.wasm','file.wasm','LICENSE'):
        shutil.copyfile(work/name,output/name)
    for name in ('virtual-memory','dispatch','ppc-elf','file-run','vfs'):
        shutil.copyfile(ROOT/f'web/{name}.mjs',output/f'{name}.mjs')
    shutil.copyfile(ROOT/'tools/memory.html',output/'index.html')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build',action='store_true',required=True)
    parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        build(Path(folder))
