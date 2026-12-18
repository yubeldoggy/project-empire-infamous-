# Auditoría inicial de los tres ZIP aportados
Inspección estática de nombres, README, CMake y manifiestos. No se han ejecutado instaladores ni compilado upstream. SHA-256 de los ZIP identifica las copias recibidas, no autentica su origen ni sustituye un commit upstream.

| Archivo | Archivos (sin directorios) | Runtime según CMake | Licencia raíz |
|---|---:|---|---|
| inFAMOUSreborn-main.zip | 932 | 0.11.0 integrado | No encontrada |
| inFAMOUS-US-main.zip | 1008 | 0.11.0 integrado | No encontrada |
| ps3recomp-master.zip | 1181 | 0.20.0 | MIT (Ned Heller / sp00nznet, 2026) |

- Ambos README declaran que no incluyen código ni datos originales del juego. `infamous-recomp/CMakeLists.txt` espera unidades traducidas y ofrece variantes AVX2/SSE4.1. Los manifiestos `installer/infamous.toml` describen generación de artefactos; no es una build web lista.
- Reborn identifica BCES00220; US identifica BCUS98119 y su manifiesto también enumera BCES00220. No asumir intercambiabilidad: conservar región, hash y árbol correspondiente.
- `ps3recomp-master/CMakeLists.txt`: target `ps3recomp_boot_smoke`, backend de fibras ucontext/AArch64, opciones Vulkan, y detección de SSE4.1. El README distingue smoke sintético de ejecución comercial en plataformas.
- Archivos de entrada para análisis: `runtime/ppu/ppu_loader.cpp`, `runtime/ppu/ppu_memory.h`, `runtime/spu/spu_helpers.h`, `runtime/platform/host_fiber.h`, `libs/video/rsx_null_backend.h`, `tools/ppu_lifter.py`, `tools/spu_lifter.py`; en los ports, `infamous-recomp/main.cpp`, `stubs.cpp`, `CMakeLists.txt` e `installer/infamous.toml`.
- No se ha revisado exhaustivamente cada dependencia ni probado compatibilidad entre las versiones. No copiar código de los ports sin permiso. El runtime MIT tiene terceros con licencias propias.
- `docs/source-lock.json` registra SHA-256 exactos. Las referencias originales se mantienen fuera de este paquete.
