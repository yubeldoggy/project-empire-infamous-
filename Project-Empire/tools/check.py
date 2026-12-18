"""Run local regression tests without installing dependencies."""
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    commands = [[sys.executable, '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py']]
    node = shutil.which('node')
    if not node:
        print('BLOCKED: Node.js not found; Python tests will still run.', flush=True)
    else:
        commands.append([node, '--test', *[str(p) for p in sorted((ROOT / 'tests').glob('*.test.mjs'))]])
    failed = not node
    for command in commands:
        print('RUN:', subprocess.list2cmdline(command), flush=True)
        failed = subprocess.run(command, cwd=ROOT, check=False).returncode != 0 or failed
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
