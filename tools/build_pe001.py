"""Diagnóstico PE-001. Construcción y arranque requieren opciones explícitas."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = "ps3recomp-master.zip"
TARGET = "ps3recomp_runtime"
SMOKE = "ps3recomp_boot_smoke"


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


def check_smoke(folder):
    out = folder / "native"
    for name in (SMOKE, "smoke/smoke.elf", "smoke/ppu_recomp.h", "smoke/ppu_hle_nids.cpp"):
        path = out / name
        if (not path.is_file() or path.resolve() != path or not path.stat().st_size):
            raise ValueError("Artefacto ausente o no válido: " + name)
    with (out / "smoke/smoke.elf").open("rb") as f:
        header = f.read(64)
    if len(header) != 64 or header[:6] != b"\x7fELF\x02\x02" or header[16:20] != b"\0\2\0\x15":
        raise ValueError("Se esperaba ELF64 big-endian ejecutable PPC64")
    if not os.access(out / SMOKE, os.X_OK):
        raise ValueError("El binario de prueba no tiene permiso de ejecución")
    return [str(out / SMOKE), str(out / "smoke/smoke.elf")]


def limited(cmd, folder, stream, seconds):
    # Linux only. Include make's descendants in timeout cleanup.
    with subprocess.Popen(cmd, cwd=folder, stdout=stream, stderr=subprocess.STDOUT,
                          stdin=subprocess.DEVNULL, start_new_session=True) as process:
        try:
            return process.wait(timeout=seconds)
        except (subprocess.TimeoutExpired, KeyboardInterrupt):
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            raise


def verdict(code, lines):
    passes = 0
    for line in lines:
        if b"[smoke] FAIL" in line:
            return False
        passes += line.strip() == b"[smoke] PASS"
    return code == 0 and passes == 1


def execute(root, folder, build, stream, smoke=False, boot=False):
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
        phases = ["configuración", "biblioteca"]
        if smoke or boot:
            plan.append(["cmake", "--build", str(folder / "native"), "--target",
                         SMOKE, "--parallel", "2"])
            phases.append("construcción del arranque")
        for cmd in plan:
            log("Plan: " + shlex.join(cmd))
        phase = "dependencias"
        errors = dependencies(log)
        for error in errors:
            log("BLOQUEADO: " + error)
        if errors:
            return 2
        if not (build or smoke or boot):
            log("Precomprobación superada. Sin configurar ni compilar.")
            return 0
        phase = "extracción"
        with zipfile.ZipFile(io.BytesIO(data)) as source:
            source.extractall(folder)
        for phase, cmd in zip(phases, plan):
            log("Inicio de " + phase)
            code = limited(cmd, folder, stream, 300 if phase == "configuración" else 1800)
            if code:
                raise subprocess.CalledProcessError(code, cmd)
            if phase == "biblioteca":
                library = folder / "native/libps3recomp_runtime.a"
                if not library.is_file() or not library.stat().st_size:
                    raise ValueError("No se encontró la biblioteca esperada")
                log("Biblioteca generada: " + str(library))
            log("Completada: " + phase)
        if smoke or boot:
            phase = "validación de artefactos"
            command = check_smoke(folder)
            log("Artefactos presentes y cabecera PPC64 verificada")
            if boot:
                phase = "arranque sintético"
                log("Arranque: " + shlex.join(command))
                with (folder / "boot.log").open("x+b") as output:
                    code = limited(command, folder, output, 60)
                    log(f"Salida del proceso: {code}. Registro: boot.log")
                    output.seek(0)
                    if not verdict(code, output):
                        raise ValueError("Arranque fallido o veredicto incompleto")
                log("Arranque sintético aprobado")
        return 0
    except subprocess.TimeoutExpired as exc:
        log(f"Tiempo agotado en {phase} ({exc.timeout} s)")
        return 124
    except (OSError, ValueError, zipfile.BadZipFile, subprocess.CalledProcessError) as exc:
        log(f"ERROR en {phase}: {exc}")
        return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--build", action="store_true", help="Compilar solo la biblioteca")
    mode.add_argument("--smoke", action="store_true", help="Construir la prueba sin ejecutarla")
    mode.add_argument("--boot", action="store_true", help="Construir y ejecutar la prueba sintética")
    args = parser.parse_args()
    work = ROOT / "build/pe001"
    work.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="run-", dir=work))
    path = folder / "pe001.log"
    print("Registro local:", path)
    with path.open("w", encoding="utf8") as stream:
        return execute(ROOT, folder, args.build, stream, args.smoke, args.boot)


if __name__ == "__main__":
    sys.exit(main())
