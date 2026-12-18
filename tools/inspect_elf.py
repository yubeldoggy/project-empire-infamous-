"""Read-only metadata inspection for already available PPC64 big-endian ELF.
No decryption, mapping, execution, or proof of game identity/compatibility.
"""
import argparse
import json
import os
import struct
import sys
from pathlib import Path

HEADER = struct.Struct('>16sHHIQQQIHHHHHH')
PROGRAM = struct.Struct('>IIQQQQQQ')
GUEST_LIMIT = 1 << 32


def inspect(path: Path) -> dict:
    with path.open('rb') as f:
        size = os.fstat(f.fileno()).st_size
        raw = f.read(HEADER.size)
        if len(raw) != HEADER.size or raw[:4] != b'\x7fELF':
            raise ValueError('Expected an ELF file, not SELF/ISO/PKG or a truncated header')
        if raw[4:7] != b'\x02\x02\x01':
            raise ValueError('Expected ELF64, big-endian, version 1')
        _, kind, machine, version, entry, phoff, _, flags, ehsize, entsize, count, _, _, _ = HEADER.unpack(raw)
        if (kind, machine, version) != (2, 21, 1):
            raise ValueError('Expected ET_EXEC / EM_PPC64 / version 1')
        if ehsize != HEADER.size or entsize != PROGRAM.size or not 1 <= count <= 4096:
            raise ValueError('Unsupported ELF/program header layout')
        if phoff < ehsize or phoff + entsize * count > size:
            raise ValueError('Program header table outside file')
        if entry >= GUEST_LIMIT:
            raise ValueError('Entry outside 32-bit guest address space')
        f.seek(phoff)
        segments = []
        for i in range(count):
            ptype, pflags, off, va, _, filesz, memsz, align = PROGRAM.unpack(f.read(entsize))
            if ptype not in (1, 7):
                continue
            if filesz > memsz or off > size or filesz > size - off:
                raise ValueError(f'Segment {i}: invalid file/memory bounds')
            if va >= GUEST_LIMIT or memsz > GUEST_LIMIT - va:
                raise ValueError(f'Segment {i}: outside 32-bit guest address space')
            if align > 1 and (align & (align - 1) or (ptype == 1 and off % align != va % align)):
                raise ValueError(f'Segment {i}: invalid alignment')
            segments.append({'index': i, 'type': 'PT_LOAD' if ptype == 1 else 'PT_TLS', 'file_offset': off, 'guest_address': va, 'file_bytes': filesz, 'memory_bytes': memsz, 'zero_fill_bytes': memsz-filesz, 'flags': pflags, 'alignment': align})
        loads = [s for s in segments if s['type'] == 'PT_LOAD']
        if not loads:
            raise ValueError('No PT_LOAD segments')
        if not any(s['guest_address'] <= entry < s['guest_address'] + s['memory_bytes'] for s in loads):
            raise ValueError('Entry not contained in a loadable segment')
        return {'format': 'ELF64-BE-PPC64-ET_EXEC', 'file_bytes': size, 'entry': entry, 'elf_flags': flags, 'highest_load_end_exclusive': max(s['guest_address'] + s['memory_bytes'] for s in loads), 'segments': segments, 'scope': 'metadata only; identity, OPD, imports and execution not verified'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(inspect(args.path), indent=2))
    except (OSError, ValueError, struct.error) as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
