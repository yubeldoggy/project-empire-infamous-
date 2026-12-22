"""PE-015: translate fixed synthetic functions with the pinned PPU lifter."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from build_lift_probe import ROOT, prepare


def translate(work):
    prepare(work)
    from ppu_disasm import disassemble_bytes
    from ppu_lifter import PPULifter
    # Save LR, load via TOC, call, store, restore LR, return.
    # The middle function saves LR separately. The leaf reads the TLS word.
    bodies = {
        0x10000: '7d4802a6 80620000 48000019 90620004 7d4803a6 4e800020',
        0x10020: '7d6802a6 4800001d 38630001 7d6803a6 4e800020',
        0x10040: '808d0000 7c632214 4e800020',
        0x10050: '3920002a 4800003c',  # r9 = 42, tail branch to 10090
        # Save LR, load CTR via TOC, bctrl, restore LR and return.
        0x10060: '7d4802a6 81820008 7d8903a6 4e800421 7d4803a6 4e800020',
        0x10070: '7d4803a6 4e800020',  # resume at the existing epilogue
        # Mark the selected path in r11 before the private service hook.
        0x10080: '39600001 44000002 4e800020',
        0x10090: '44000002 4e800020',
        0x100a0: '39600002 4bffffac',  # tail branch to 10050
    }
    image = bytearray(0xac)
    for pc, body in bodies.items():
        data = bytes.fromhex(body)
        if pc == 0x10070 and image[0x70:0x78] != data:
            raise ValueError('Resume point differs from caller')
        image[pc-0x10000:pc-0x10000+len(data)] = data
        instructions = disassemble_bytes(data, pc)
        fn = PPULifter().lift_function(instructions, pc, pc+len(data))
        if fn.fallthrough_to or not fn.body_lines:
            raise ValueError('Unexpected fallthrough')
        (work/f'{pc:x}.inc').write_text('\n'.join(fn.body_lines))
        print(hex(pc), *fn.body_lines, sep='\n')
    return image


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', action='store_true', required=True)
    parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='empire-chain-') as tmp:
        work = Path(tmp)
        image = translate(work)
        (work/'code.inc').write_text(','.join(map(str,image)))
        common = ['-std=c17','-O2','-I.',str(ROOT/'src/platform/ppu_chain.c')]
        exports = ['_chain_init','_chain_call','_chain_reg','_chain_byte','_chain_request']
        exports += ['_chain_resume','_chain_cycle']
        subprocess.run(['cc',*common,'-o','native'],cwd=work,check=True,timeout=60)
        # emcc 3.1.6 checks JS symbols even for standalone modules. The browser
        # supplies the actual imports. Never ship or use these link-time stubs.
        (work/'imports.js').write_text(
            'mergeInto(LibraryManager.library,{dispatch:function(){throw Error()},'
            'service:function(){throw Error()},'
            'read32:function(){throw Error()},write32:function(){throw Error()}});')
        subprocess.run(['emcc',*common,'--no-entry','-sSTANDALONE_WASM=1',
                        '--js-library','imports.js',
                        '-sEXPORTED_FUNCTIONS='+json.dumps(exports,separators=(',',':')),
                        '-o','chain.wasm'],cwd=work,check=True,timeout=120)
        result = subprocess.run(['./native'],cwd=work,check=True,timeout=10,
                                stdout=subprocess.PIPE,text=True)
        output = ROOT/'build/pe015'
        output.mkdir(parents=True,exist_ok=True)
        (output/'reference.json').write_text(json.dumps(dict(
            code=list(image), **json.loads(result.stdout))))
        for name in ('LICENSE','chain.wasm'):
            shutil.copyfile(work/name,output/name)
        for name in ('elf-probe','virtual-memory','dispatch','elf-loader','ppu-chain','service-fixture','scheduler-fixture'):
            shutil.copyfile(ROOT/f'web/{name}.mjs',output/f'{name}.mjs')
        shutil.copyfile(ROOT/'tools/chain.html',output/'index.html')
