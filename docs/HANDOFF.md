# Entrega a Codex y Claude — 0.1.0

**Hito:** infraestructura independiente entregada, no port jugable. Se cierran los trabajos propios previstos 0.0.12–0.0.20 en un solo paquete, con alcance reducido a fixtures, contratos y herramientas. No quedan tareas de implementación asignadas a ChatGPT en esta fase. Los bloqueos pasan a los responsables indicados. No crear más emuladores paralelos.

## Inicio (propietario)
1. Descomprimir la entrega en carpeta nueva. Conservar 0.0.11 como respaldo. Mantener ZIP originales y carpetas extraídas en references/ (ignorados); los archivos privados del juego en local/.
2. Ejecutar `python tools/preflight.py`, `python tools/check.py`, `python tools/audit_sources.py --dir references` (requiere ZIP originales). No publicar ni instalar dependencias sin autorización.
3. `python tools/serve.py`; en Chrome/Edge abrir localhost:8080 y probar WASM, GPU, almacenamiento, audio, entrada e integración, benchmark. Exportar informe. Registrar resultados reales, incluso fallos. Consultar PE-012.
4. Si usa Git, `git init`, revisar `git status --ignored` antes de añadir archivos; commit local con identidad propia. No push. Crear ramas o worktrees separados y aprobar archivos antes de editar.

## Ruta crítica (no saltar etapas)
| Gate | Codex (implementación) | Claude (revisión, solo lectura) | Criterio de salida |
|---|---|---|---|
| A | PE-001 baseline nativo y PE-012 navegador | PE-002 portabilidad; PE-003 procedencia/licencias con propietario | smoke upstream real en Linux/WSL, comandos y log; identificar edición y permisos; evidencia web por API |
| B | PE-004 spike Emscripten | PE-005 revisar toolchain, ABI y pruebas | función recompilada upstream sintética con igualdad nativo/WASM, no solo helpers |
| C | PE-015, PE-030 memoria/loader/despacho | PE-016 revisar PPU/SPU, FP, DMA, SIMD y layout | llamadas recompiladas, fallos explícitos, estado y límites comparados; OPD/TOC/imports verificados |
| D | PE-031 syscalls y planificación | PE-032 concurrencia, temporización y transporte | funciones sintéticas upstream y sincronización con pruebas reproducibles, no IDs privados |
| E | PE-006 RSX/WebGPU; PE-018 audio; PE-021 pad; PE-033 VFS | PE-019/022 y PE-034 GPU, almacenamiento, rendimiento | backend con comandos y readback real; audio/input conectados a runtime; lectura local y pruebas de persistencia |
| F | PE-035 primer arranque de edición autorizada | PE-036 auditoría de seguridad, rendimiento y publicación | log de arranque verificable, primero menú y después misión; no afirmar juego completo; publicación es gate separado |

Las líneas upstream 0.20.0 y ports 0.11.0 no se mezclan automáticamente. El smoke completo sigue bloqueado localmente por SDL2, Emscripten ausente, discrepancia de alineación ELF registrada. No tratar los 3.675 casos auxiliares como ejecución de CPU completa ni el fixture gráfico como RSX. No utilizar como implementación real los IDs de servicios o el scheduler JS. Los ZIP de terceros no están incluidos. No se ha identificado ni probado un ejecutable original del juego. No hay licencia propia seleccionada ni permisos completos de los ports.

## Primer encargo a Codex (copiar)
Lee AGENTS.md, docs/HANDOFF.md, docs/STATUS.md y docs/WORK_QUEUE.md. Solo PE-001. Identifica versión y dependencias; intenta reproducir ps3recomp_boot_smoke en Linux/WSL con autorización, usando una copia de trabajo separada. Si no puedes, informa bloqueo exacto y comando. No modifiques references ni local, no instales sin permiso, no hagas push, no revises el repo entero sin objetivo. Registra evidencia y siguiente paso. Tras revisión del propietario, PE-012 y PE-004 cuando sus dependencias estén cerradas.

## Primer encargo a Claude (copiar)
Lee AGENTS.md, CLAUDE.md, docs/HANDOFF.md y docs/WORK_QUEUE.md. Solo PE-002. Revisa en lectura la portabilidad upstream: memoria, PPU, SPU, SIMD, hilos/fibras, loader, CMake. Entrega matriz ruta/API/riesgo/alternativa/prueba y prioridad, sin modificar archivos de Codex. Si se autoriza escribir, solo docs/reviews/PE-002.md. No vuelvas a implementar fixtures. Revisa los diffs pequeños de Codex cuando estén listos.

## Formato de cierre de cada tarea (ahorro de contexto)
ID / rama / versión upstream / archivos tocados / comandos y salida resumida / PASS-FAIL-BLOCKED / riesgos y siguiente paso. Adjuntar logs acotados; sin archivos de juego ni información privada. Una tarea por sesión, revisión cruzada por hito, no después de cada archivo. No afirmar éxito a partir de un mock.

**Distinción de baselines:** PE-001 valida PS3Recomp 0.20.0 sintético; antes de elegir el backend del juego, Codex debe reproducir también la compilación nativa del port de la edición seleccionada (runtime 0.11.0) si hay permiso y dependencias, y documentar diferencias. No presentar el smoke 0.20.0 como prueba del port 0.11.0. Si la procedencia impide reutilización, trabajar únicamente con componentes autorizados y pedir permiso a sus titulares.
