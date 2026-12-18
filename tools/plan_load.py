"""Strict metadata-only load plan. No game bytes mapped or executed."""
import argparse, json, sys
from pathlib import Path
if __package__:
    from .inspect_elf import inspect
else:
    from inspect_elf import inspect


def plan(metadata, budget=64*1024*1024):
    if not isinstance(budget,int) or not 1 <= budget <= 2**32:
        raise ValueError('Invalid memory budget')
    loads=sorted((s for s in metadata['segments'] if s['type']=='PT_LOAD' and s['memory_bytes']),key=lambda s:s['guest_address'])
    total=0; end=0; regions=[]
    for s in loads:
        start=s['guest_address']; size=s['memory_bytes']
        if start<end: raise ValueError('Overlapping load segments: manual review required')
        end=start+size; total+=size
        if total>budget: raise ValueError('Load budget exceeded')
        regions.append({'start':start,'end_exclusive':end,'read':bool(s['flags']&4),'write':bool(s['flags']&2),'execute':bool(s['flags']&1),'file_offset':s['file_offset'],'file_bytes':s['file_bytes'],'zero_fill_bytes':s['zero_fill_bytes']})
    return {'scope':'metadata-only; OPD/TOC/TLS/imports unresolved; not a bootable image','entry':metadata['entry'],'mapped_bytes_estimate':total,'regions':regions,'tls_segments':sum(s['type']=='PT_TLS' for s in metadata['segments'])}


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('elf',type=Path);p.add_argument('--budget',type=int,default=64*1024*1024);a=p.parse_args()
    try: print(json.dumps(plan(inspect(a.elf),a.budget),indent=2))
    except (OSError,ValueError) as e: print(f'ERROR: {e}',file=sys.stderr);return 1
    return 0
if __name__=='__main__': raise SystemExit(main())
