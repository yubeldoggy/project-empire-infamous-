# Project Empire · 0.1.0
Proyecto independiente de investigación para llevar inFAMOUS (2009) al navegador mediante recompilación estática. No oficial ni afiliado a Sony o Sucker Punch.

**Estado:** prototipo sintético de infraestructura; NO ejecuta el juego ni implementa el PPU, SPU o RSX completos. Incluye un banco semántico PPU sintético sin decodificador. No incluye archivos del juego, código de terceros ni instaladores externos. El WASM incluido se genera exclusivamente desde nuestro C original.

## Arranque local (Windows PowerShell)
1. Descomprime este ZIP. Abre una terminal dentro de `Project-Empire`.
2. Ejecuta `python tools/serve.py` (Python 3.10+). Si tu instalación usa `py`, sustituye `python` por `py`.
3. Abre http://127.0.0.1:8080 y pulsa «Ejecutar prueba WASM». «Probar WebGPU» dibuja una escena sintética y compara siete píxeles; pendiente de validación en navegador real, no del juego.
4. Prueba «Archivos locales» con datos sintéticos y «Probar almacenamiento» con OPFS e IndexedDB; ver `docs/STORAGE_FIXTURE.md`.
5. Pulsa «Probar audio offline» y, si quieres, «Reproducir tono breve». Prueba «Controles experimentales» (paquete sintético y captura opcional). Pulsa «Medir memoria WASM» y exporta el JSON de diagnóstico. Consulta `docs/DIAGNOSTICS.md` para registrar resultados de Chrome/Edge.
6. Para trabajar con Codex, ejecuta `git init` y `code .` desde esta carpeta; no publiques aún. Coloca los tres repositorios originales descomprimidos dentro de `references/` (ignorado por Git). Mantén intactas esas copias. No se requiere ejecutarlos para probar esta base.

## Desarrollo
- Controles experimentales: teclado/ratón, mandos estándar, zonas muertas y paquete BE de 132 bytes. Ver `docs/INPUT_FIXTURE.md`; `python tools/input_upstream.py --zip references/ps3recomp-master.zip` valida constantes de la cabecera original. No integra cellPad.
- Audio experimental: cola PCM estéreo, decodificación big-endian, remuestreo finito, reloj y pruebas Web Audio offline/tono opcional. Ver `docs/AUDIO_FIXTURE.md`. No reproduce audio del juego.
- Baseline de temporización original: `python tools/audio_upstream.py --zip references/ps3recomp-master.zip` (Linux/WSL, Clang).
- Sonda CPU upstream: `python tools/cpu_probe.py --source references/ps3recomp-master --simd` compara operaciones enteras reales PPU/SPU nativas y WASM contra oráculo JS. Ver `docs/CPU_UPSTREAM.md`. No ejecuta funciones del juego.
- Puente upstream: `python tools/upstream_probe.py --source references/ps3recomp-master` genera una cabecera real de PS3Recomp y compara accesos de memoria nativos y WASM. Ver `docs/UPSTREAM_INTEGRATION.md`; no es el smoke completo.
- Diagnóstico local v1: historial acotado, capacidades, memoria lineal WASM, estimaciones opcionales y microbenchmark sintético; exportación JSON sin archivos privados. Ver `docs/DIAGNOSTICS.md`.
- VFS de solo lectura y ranuras sintéticas independientes OPFS/IndexedDB; lectura acotada a 1 MiB. No es un filesystem PS3. Pruebas de navegador pendientes.
- Fixture WebGPU: geometría indexada, textura, profundidad y readback RGBA8; ver `docs/WEBGPU_FIXTURE.md`. Las pruebas Node validan el oráculo, no la GPU.
- Fixture PPU v1: 13 operaciones seleccionadas, registros y control de flujo sintético. Contrato en `docs/PPU_FIXTURE.md`; no es un emulador.
- Memoria sintética de 64 KiB, accesos big-endian de 8/16/32/64 bits y fachada JS comprobada. Contrato y límites: `docs/MEMORY_API.md`.
- `python tools/check.py`: suite Python + Node, sin instalar dependencias.
- `python tools/inspect_elf.py local/archivo.elf`: inspección local de metadatos de un ELF PPC64 BE ya disponible, sin ejecución ni descifrado. Consulta `docs/TEST_PLAN.md`.
- `node --test tests/*.test.mjs` (Node 20+): comprueba WASM y contrato de JS.
- `python -m unittest discover -s tests -p "test_*.py"` : comprueba el servidor.
- `python tools/build_wasm.py` : recompila con Clang 17+ y wasm-ld disponibles en PATH. También admite `--clang C:/ruta/clang.exe`. No requiere Emscripten para este módulo freestanding; el runtime real sí deberá evaluar Emscripten.
- `python tools/audit_sources.py --dir references` : registra ZIP originales, si los guardas allí. No ejecuta ni extrae contenido.
- La aplicación usa módulos JS, Worker, WASM y una prueba WebGPU opcional. El servidor solo publica `web/` y se enlaza a loopback. No recibe archivos del usuario en el servidor ni usa servicios remotos. El navegador puede leer archivos seleccionados localmente.

## Lectura obligatoria antes de modificar
`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/SOURCE_AUDIT.md`, `docs/DISTRIBUTION.md`, `docs/WORK_QUEUE.md`. Claude lee también `CLAUDE.md`. Actualizar `docs/STATUS.md` al concluir cada tarea.

La licencia de nuestro futuro código abierto queda pendiente de decisión del propietario. No concedemos permisos sobre el juego ni sobre código externo. No publicar hasta cerrar auditoría legal y técnica.

## Entrega final de infraestructura (0.1.0)
Empieza por **[docs/HANDOFF.md](docs/HANDOFF.md)**. Contiene los primeros encargos de Codex/Claude, dependencias y criterios de aceptación. `python tools/preflight.py` comprueba herramientas; `python tools/check.py` ejecuta regresión; «Probar integración» conecta fixtures en Worker (validación de navegador pendiente); `python tools/plan_load.py local/archivo.elf` genera solo metadatos; `python tools/package.py` empaqueta exclusivamente el starter enumerado en `docs/package-files.json` en dist/. No publicar este paquete. Ver `docs/SESSION_FIXTURE.md`. No hay port jugable todavía.
