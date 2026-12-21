"""Diagnóstico PE-001. Solo --build configura y compila la biblioteca nativa."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = "ps3recomp-master.zip"
TARGET = "ps3recomp_runtime"


def verified_source(root):
    lock = json.loads((root / "docs/source-lock.json").read_text(encoding="utf8"))
    entry = next((item for item in lock if item["file"] == ARCHIVE), None)
    data = (root / "build/pe001" / ARCHIVE).read_bytes()
    if not entry or hashlib.sha256(data).hexdigest() != entry["sha256"]:
        raise ValueError("SHA-256 incorrecto o ausente")
    return data


def dependencies(log):
    errors = []
    for tool in ("cmake", "make", "cc", "c++", "pkg-config"):
        path = shutil.which(tool)
        if not path:
            errors.append("Falta " + tool)
            continue
        if Path(path).suffix.lower() == ".exe":
            errors.append("Se requiere la versión Linux de " + tool)
            continue
        args = [path, "--version"]
        if tool == "pkg-config":
            args = [path, "--modversion", "sdl2"]
        try:
            result = subprocess.run(args, capture_output=True, text=True,
                                    errors="replace", timeout=15, check=True)
        except (OSError, subprocess.TimeoutExpired, subprocess.CalledProcessError) as exc:
            errors.append(f"{shlex.join(args)}: {exc} {getattr(exc, 'stderr', '') or ''}")
            continue
        version = result.stdout.strip().splitlines()
        if not version:
            errors.append("Sin versión para " + shlex.join(args))
            continue
        log(f"{shlex.join(args)}: {version[0]}")
        if tool == "cmake":
            match = re.search(r"cmake version (\d+)\.(\d+)", version[0])
            if not match or tuple(map(int, match.groups())) < (3, 20):
                errors.append("Se requiere CMake 3.20 o posterior")
    return errors


def commands(folder):
    out = str(folder / "native")
    return [
        ["cmake", "-S", str(folder / "ps3recomp-master"), "-B", out,
         "-G", "Unix Makefiles", "-DCMAKE_C_COMPILER=cc", "-DCMAKE_CXX_COMPILER=c++",
         "-DPS3RECOMP_BUILD_TESTS=OFF", "-DPS3RECOMP_ATRAC_LGPL=OFF",
         "-DPS3RECOMP_RSX_VULKAN=OFF", "-DPS3RECOMP_FFMPEG_RUNTIME=OFF",
         "-DPS3RECOMP_FIBER_BACKEND=ucontext"],
        ["cmake", "--build", out, "--target", TARGET, "--parallel", "2"],
    ]


def execute(root, folder, build, stream):
    def log(message):
        print(message, flush=True)
        print(message, file=stream, flush=True)

    phase = "integridad"
    try:
        log(f"Plataforma {sys.platform}, Python {sys.version.split()[0]}")
        data = verified_source(root)
        log("SHA-256 correcto: " + hashlib.sha256(data).hexdigest())
        if sys.platform != "linux":
            log("BLOQUEADO: se requiere Linux o WSL. Dependencias Linux sin evaluar.")
            return 2
        plan = commands(folder)
        for cmd in plan:
            log("Plan: " + shlex.join(cmd))
        phase = "dependencias"
        errors = dependencies(log)
        for error in errors:
            log("BLOQUEADO: " + error)
        if errors:
            return 2
        if not build:
            log("Precomprobación superada. Sin configurar ni compilar.")
            return 0
        phase = "extracción"
        with zipfile.ZipFile(io.BytesIO(data)) as source:
            source.extractall(folder)
        for phase, cmd in zip(("configuración", "compilación"), plan):
            log("Inicio de " + phase)
            subprocess.run(cmd, cwd=folder, stdout=stream, stderr=subprocess.STDOUT, check=True)
            log("Completada: " + phase)
        library = folder / "native/libps3recomp_runtime.a"
        if not library.is_file() or not library.stat().st_size:
            raise ValueError("No se encontró la biblioteca esperada")
        log("Biblioteca generada: " + str(library))
        return 0
    except (OSError, ValueError, zipfile.BadZipFile, subprocess.CalledProcessError) as exc:
        log(f"ERROR en {phase}: {exc}")
        return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", action="store_true", help="Configurar y compilar solo la biblioteca")
    args = parser.parse_args()
    work = ROOT / "build/pe001"
    work.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="run-", dir=work))
    path = folder / "pe001.log"
    print("Registro local:", path)
    with path.open("w", encoding="utf8") as stream:
        return execute(ROOT, folder, args.build, stream)


if __name__ == "__main__":
    sys.exit(main())
