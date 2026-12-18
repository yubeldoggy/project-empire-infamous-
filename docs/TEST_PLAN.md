# Plan de pruebas por puertas · 0.0.6
La suite actual prueba infraestructura propia; no representa cobertura del juego. Una fase no se cierra con stubs que devuelvan éxito.

| Puerta | Prueba | Evidencia / criterio | Responsable |
|---|---|---|---|
| M0 | Memoria BE, ABI, límites, reset | Node: todas las pruebas | ChatGPT / Codex |
| M0 | Servidor y privacidad | Python: MIME, cabeceras, rutas privadas | ChatGPT / Codex |
| M0 | Worker y WebGPU | Chrome/Edge reales; consola, resultado, versión GPU/navegador | Usuario |
| M1 | Inspección ELF sintética | ELF64 PPC64 BE, PT_LOAD/PT_TLS, rechazo de rangos inválidos | ChatGPT (hecho) |
| M1 | Smoke nativo upstream | Comparar salida con el fixture upstream, registrar exit code y dependencias | Codex PE-001 |
| M2 | Smoke WASM | Misma semántica observable que el nativo, no solo compilación | Codex PE-004 |
| M3 | Memoria, SPU/DMA, TLS, sincronización | Fixtures independientes, resultados nativos/WASM equivalentes | Codex, revisión Claude |
| M4 | RSX y WebGPU | Clear, triángulo, texturas y profundidad; comparación de píxeles con tolerancia documentada | Codex |
| M5 | Arranque regional | Edición identificada, primera imagen original, sin redistribución de datos | Usuario y Codex |
| M6 | Juego | Misiones, guardado, audio, controles, estabilidad y memoria | Equipo |
| M7 | Distribución | Licencias, contenido autorizado, pruebas en navegadores, instalador local | Equipo |

## Registro por tarea
Anotar ID, hash/versión del código, herramientas, comando exacto, plataforma, salida/exit code, criterio esperado, resultado real y bloqueos. No incluir datos del juego, claves, rutas personales ni logs sensibles en reportes públicos.

## Inspección ELF
`python tools/inspect_elf.py local/archivo.elf` opera sobre un ELF ya disponible, no obtiene ni descifra archivos. Solo comprueba un subconjunto del formato que interesa al proyecto: ET_EXEC PPC64 BE con direcciones guest de 32 bits, PT_LOAD/PT_TLS, límites, alineación y ubicación del entry. No resuelve OPD, no valida imports, no certifica la identidad de inFAMOUS ni garantiza que sea ejecutable. No es un loader. El límite de 4096 encabezados es una política conservadora del prototipo, no un límite universal ELF.

Pruebas generadas con datos sintéticos propios; no se requiere el juego. No subir ELF ni reportes privados a repositorios públicos.

## Regresión de memoria 0.0.3
`tests/memory.test.mjs`: 12 pruebas nuevas, incluye comparación determinista de 1024 operaciones y de cada byte del arena contra DataView, límites, alineación opcional, valores de 64 bits, aislamiento y rechazo de escrituras inválidas. No es evidencia de mapeo PS3 ni de comportamiento concurrente.

## Regresión PPU 0.0.4
`tests/ppu-fixture.test.mjs`: 14 pruebas del adapter semántico, incluyendo 512 operaciones diferenciales add/xor. Ver `PPU_FIXTURE.md`. No satisface M2: pendiente comparación nativo/WASM upstream.

## Regresión gráfica 0.0.5
`tests/gpu-scene.test.mjs`: 11 pruebas Node de layout, padding, muestras sintéticas, errores y geometría. La puerta M0 WebGPU requiere siete muestras reales verificadas en navegador, no solo esta suite. Ver `WEBGPU_FIXTURE.md`. M4 sigue pendiente.

## Regresión de almacenamiento 0.0.6
`tests/storage.test.mjs`: 15 pruebas Node de rutas, slices, hash parcial, límites, copias, selección y adaptadores mock. Probar OPFS e IndexedDB reales en navegador según STORAGE_FIXTURE.md; no satisface M3.
