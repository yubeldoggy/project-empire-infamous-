"""Build the pinned native library only. Run under Linux or WSL."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
work = root / "build" / "pe001"
archive = work / "ps3recomp-master.zip"
lock = json.loads((root / "docs/source-lock.json").read_text(encoding="utf8"))
entry = next(item for item in lock if item["file"] == archive.name)
if hashlib.sha256(archive.read_bytes()).hexdigest() != entry["sha256"]:
    sys.exit("SHA-256 incorrecto")
print("SHA-256 OK", flush=True)
if sys.platform != "linux":
    sys.exit("Se requiere Linux o WSL para validar SDL2 con este baseline.")
subprocess.run(["pkg-config", "--modversion", "sdl2"], check=True)
with zipfile.ZipFile(archive) as source:
    source.extractall(work)
out = work / "native"
subprocess.run(["cmake", "-S", work / "ps3recomp-master", "-B", out,
                "-DPS3RECOMP_BUILD_TESTS=OFF", "-DPS3RECOMP_ATRAC_LGPL=OFF"],
               check=True)
subprocess.run(["cmake", "--build", out, "--target", "ps3recomp_runtime",
                "--parallel", "2"], check=True)
