# Arquitectura propuesta (ADR-001, provisional)
## Flujo final deseado
Copia compatible del usuario -> generación local autorizada de código -> runtime C/C++ portable -> WASM -> Worker + adaptadores navegador -> WebGPU / Web Audio / Gamepad / almacenamiento local. No se ha validado la generación local ni el runtime real; una etapa de preparación externa puede resultar necesaria aunque el juego termine ejecutándose en navegador.

## Separación de módulos
- `src/core`: ABI y experimentos de memoria guest (ahora memoria sintética de 64 KiB). No mapea RAM real PS3.
- `src/platform`: futuros adaptadores temporización, hilos, fibras y sistema de archivos. Por diseñar según resultados de upstream.
- `src/ppu` y `src/spu`: futuras adaptaciones de semántica y lifters; no duplicar PS3Recomp si es viable reutilizarlo.
- `src/rsx`: futuro backend de gráficos: comandos, recursos, shaders, sincronización. El triángulo/clear sintético nunca acredita compatibilidad RSX.
- `web`: lanzador y Worker; UI no contiene la lógica guest. `wasm/empire.wasm` es un módulo original sin imports y sin acceso a red. `gpu.mjs` y `gpu-scene.mjs` forman un fixture gráfico offscreen con geometría, textura, profundidad y readback; no son un backend RSX. Ver `WEBGPU_FIXTURE.md`.
- `tools`: compilación, auditoría, servidor de desarrollo. `tests`: regresión independiente del juego.

## ABI v1
`empire_abi_version() -> 1`; `empire_reset()`, `empire_write_be32(offset,value) -> 1/0`, `empire_read_be32(offset) -> u32` (0 si inválido, verificar con `empire_range_ok`), `empire_memory_ptr()`, `empire_memory_size()`, `empire_self_test() -> 1/0`. Todas las operaciones de 4 bytes validan rango sin overflow. Los resultados WASM i32 se convierten a unsigned con `>>> 0` en JS. No exponer punteros host como direcciones guest en un runtime futuro.

Extensión de memoria v1: `empire_memory_api_version`, `empire_mem_access_ok`, `empire_mem_read`, `empire_mem_write`. Se conserva el ABI base v1; el tamaño se consulta dinámicamente y aumenta de 64 bytes a 64 KiB. Véase `MEMORY_API.md` para el contrato.

Extensión fixture PPU v1: banco de pruebas original en `src/ppu/fixture.c`, con estado mínimo y operaciones seleccionadas. No utiliza el layout binario upstream ni ejecuta opcodes; ver `PPU_FIXTURE.md`. No sustituye el runtime real.

## Decisiones pendientes
Investigar límite de memoria wasm32, mapeo guest, endianess, SIMD128 versus SSE/AVX, hilos/SharedArrayBuffer, fibras/ucontext, llamadas bloqueantes y modelo de eventos. Evaluar Emscripten y WebGPU con una prueba reducida antes de adaptar el juego. No elegir estrategia de shaders HLSL->WGSL sin comparar semántica RSX y backends existentes. Preservar versión regional/hash y no mezclar direcciones de distintas ediciones.

## Fixture de almacenamiento v1
`web/vfs.mjs` monta referencias Blob en solo lectura y limita las lecturas; `web/save-store.mjs` separa ranuras sintéticas OPFS/IndexedDB. No implementa syscalls ni formatos PS3; ver `STORAGE_FIXTURE.md`. Integración guest pendiente.

## Diagnóstico v1
`web/diagnostics.mjs` mantiene datos de sesión acotados y un esquema JSON de escalares permitidos. `diagnostics-ui.mjs` presenta y exporta el informe. El microbenchmark usa el Worker y el módulo WASM original sin cambiar el ABI. No mide RAM total, VRAM, rendimiento RSX ni del juego; ver `DIAGNOSTICS.md`.

## Puente upstream (0.0.8)
Sonda independiente en `src/platform/upstream_probe/` contra cabecera generada localmente. No integra el runtime ni altera el ABI de Empire. Ver `UPSTREAM_INTEGRATION.md`.

## Sonda CPU upstream (0.0.9)
`src/platform/cpu_probe/` usa cabeceras locales PPU/SPU; interfaz escalar de ancho fijo sin exponer punteros ni estructuras host. `tools/cpu_probe.py` genera binarios temporales. No conecta con el launcher, la memoria fixture o el despacho definitivo. Ver `CPU_UPSTREAM.md`.

## Audio experimental (0.0.10)
`web/audio-pcm.mjs`: PCM estéreo float32, conversión BE, cola local, reloj y remuestreo de referencia. `web/audio-fixture.mjs`: prueba offline y tono finito. No es el backend cellAudio ni una cola de tiempo real. `tools/audio_upstream.py`: baseline nativo de temporización. Ver `AUDIO_FIXTURE.md`.

## Controles experimentales (0.0.11)
`web/input-pad.mjs` transforma entradas locales a snapshot y paquete CellPadData básico; `web/input-ui.mjs` captura solo en zona explícita. No hay transporte Worker ni HLE real. Ver `INPUT_FIXTURE.md`.

## Cierre 0.1.0
La sesión sintética integra VFS, memoria WASM, servicios privados, scheduler cooperativo, entrada y audio mediante `integration-fixture.mjs`. El Worker de integración es separado del smoke anterior; su protocolo no es IPC de PS3. `SESSION_FIXTURE.md` define límites y puntos de reemplazo. El loader real, dispatcher upstream, hilos, GPU, audio y pad reales pertenecen a la ruta crítica de `HANDOFF.md`.
