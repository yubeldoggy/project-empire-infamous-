import argparse
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
EXPORTS = ['abi_version','memory_size','memory_ptr','range_ok','reset','write_be32','read_be32','self_test','memory_api_version','mem_access_ok','mem_read','mem_write','ppu_fixture_version','ppu_reset','ppu_set_gpr','ppu_get_gpr','ppu_set_control','ppu_get_control','ppu_step']

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--clang', default='clang')
    args = parser.parse_args()
    out = ROOT / 'web/wasm/empire.wasm'
    out.parent.mkdir(parents=True, exist_ok=True)
    temporary = out.with_suffix('.tmp')
    command = [args.clang, '--target=wasm32', '-std=c17', '-O2', '-ffreestanding', '-fno-builtin', '-nostdlib', '-Wall', '-Wextra', '-Werror', '-Wl,--no-entry', '-Wl,--export-memory', *['-Wl,--export=empire_'+x for x in EXPORTS], str(ROOT/'src/core/empire.c'), str(ROOT/'src/ppu/fixture.c'), '-o', str(temporary)]
    try:
        subprocess.run(command, check=True)
        temporary.replace(out)
    finally:
        temporary.unlink(missing_ok=True)
    print(f'Built {out} ({out.stat().st_size} bytes)')

if __name__ == '__main__': main()
