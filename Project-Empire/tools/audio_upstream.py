"""Run original PS3Recomp simulated-clock tests, never modify the source archive."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--zip', type=Path, required=True, help='Original trusted PS3Recomp ZIP')
    p.add_argument('--cc', default='clang')
    args = p.parse_args()
    cc = shutil.which(args.cc)
    if cc is None:
        print('BLOCKED: C compiler not found')
        return 1
    paths = ['libs/audio/audio_pace.h', 'libs/audio/tests/test_audio_pace.c']
    with tempfile.TemporaryDirectory(prefix='empire-audio-') as tmp, zipfile.ZipFile(args.zip) as archive:
        root = Path(tmp)
        for name in paths:
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.read('ps3recomp-master/' + name))
        exe = root / 'audio_pace_test'
        subprocess.run([cc, '-std=c11', '-O2', str(root / paths[1]), '-o', str(exe)], check=True, timeout=60)
        # Default invocation is the deterministic simulation, not real-time sleep smoke.
        subprocess.run([str(exe)], check=True, timeout=60)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
