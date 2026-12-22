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


def inspect(path: Path, *, headers=False) -> dict:
    with path.open('rb') as f:
        size = os.fstat(f.fileno()).st_size
        raw = f.read(HEADER.size)
        wrapped = headers and raw[:4] == b'SCE\0'
        if wrapped:
            _, revision, _, subtype, _, limit, payload, _, _, elf, table = struct.unpack(
                '>4sIHHIQQQQQQ', raw)
            if (revision != 2 or subtype != 1 or limit + payload != size or
                    not 112 <= elf <= table - HEADER.size or table > limit):
                raise ValueError('Invalid SELF wrapper')
            f.seek(elf)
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
        if wrapped:
            if phoff != table - elf:
                raise ValueError('Inconsistent SELF table')
            phoff = table
        if phoff < ehsize or phoff + entsize * count > (limit if wrapped else size):
            raise ValueError('Program header table outside file')
        if entry >= GUEST_LIMIT:
            raise ValueError('Entry outside 32-bit guest address space')
        f.seek(phoff)
        segments = []
        known = {1: 'PT_LOAD', 7: 'PT_TLS'}
        if headers:
            known.update({0x60000001: 'PT_PROC_PARAM', 0x60000002: 'PT_PROC_PRX_PARAM'})
        for i in range(count):
            ptype, pflags, off, va, _, filesz, memsz, align = PROGRAM.unpack(f.read(entsize))
            if ptype not in known:
                continue
            if filesz > memsz or (not wrapped and off + filesz > size):
                raise ValueError(f'Segment {i}: invalid file/memory bounds')
            if va >= GUEST_LIMIT or memsz > GUEST_LIMIT - va:
                raise ValueError(f'Segment {i}: outside 32-bit guest address space')
            if align > 1 and (align & (align - 1) or (ptype == 1 and (memsz or not headers) and off % align != va % align)):
                raise ValueError(f'Segment {i}: invalid alignment')
            segments.append({'index': i, 'type': known[ptype], 'file_offset': off, 'guest_address': va, 'file_bytes': filesz, 'memory_bytes': memsz, 'zero_fill_bytes': memsz-filesz, 'flags': pflags, 'alignment': align})
        loads = [s for s in segments if s['type'] == 'PT_LOAD']
        if not loads:
            raise ValueError('No PT_LOAD segments')
        if not any(s['guest_address'] <= entry < s['guest_address'] + s['memory_bytes'] for s in loads):
            raise ValueError('Entry not contained in a loadable segment')
        if wrapped:
            return {'format': 'SELF', 'loadable': False, 'entry': entry, 'segments': segments,
                    'scope': 'Embedded declarations only. Offsets relative to ELF. No payload validation.'}
        return {'format': 'ELF64-BE-PPC64-ET_EXEC', 'file_bytes': size, 'entry': entry, 'elf_flags': flags, 'highest_load_end_exclusive': max(s['guest_address'] + s['memory_bytes'] for s in loads), 'segments': segments, 'scope': 'metadata only; identity, OPD, imports and execution not verified'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    parser.add_argument('--headers', action='store_true', help='Include SELF v2 metadata only')
    args = parser.parse_args()
    try:
        print(json.dumps(inspect(args.path, headers=args.headers), indent=2))
    except (OSError, ValueError, struct.error) as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
