# Diagnóstico v1 · PE-011

## Propósito
Entregar a Codex y Claude evidencia concreta, sin escanear continuamente toda la base. No sustituye la prueba de compatibilidad con PS3Recomp.

## Cómo cerrar PE-012 (Windows)
1. Desde Project-Empire: `python tools/serve.py`. Abrir `http://127.0.0.1:8080` en Chrome o Edge.
2. Ejecutar WASM, benchmark, WebGPU, audio offline y paquete de controles sintético. Probar almacenamiento seleccionando OPFS y luego IndexedDB. No seleccionar datos privados: el VFS puede probarse por separado con archivos sintéticos.
3. Confirmar resultados en pantalla. Si una prueba falla, no marcarla aprobada. Si una prueba GPU/almacenamiento queda pendiente, registrar el bloqueo, no suponer éxito. La prueba Worker tiene límite de 10 s; GPU y almacenamiento no tienen timeout/cancelación todavía.
4. Exportar JSON y compartirlo después de revisarlo. Registrar manualmente versión de navegador/OS y mensaje de error relevante redactado si es necesario. El archivo no se sube automáticamente. El historial desaparece al recargar; limpiar historial también descarta registros de operaciones todavía en curso, sin cancelar esas operaciones.
5. Ejecutar `python tools/check.py` con Node disponible. Guardar salida y JSON en `docs/reviews/` solo si se desea compartir; no registrar archivos originales ni credenciales.

## Contrato
- `schema: 1`, `version: 0.0.11`, `scope: synthetic-only`.
- `capabilities`: presencia de APIs y aislamiento; no prueba funcionamiento.
- `memory`: estimación opcional del heap JS, `null` si no se expone. No mide RAM global ni VRAM.
- `storage`: estimación opcional de uso y cuota del origen durante exportación; `null` si no disponible. No equivale al espacio libre del disco.
- `history`: máximo 50 resultados de la sesión, ordenados por finalización. Cada registro contiene ID, prueba, estado, duración de extremo a extremo (incluye inicialización), métricas permitidas y código de error opcional. `pending` enumera pruebas iniciadas que no finalizaron.
- `errors`: hasta 50 códigos genéricos, sin mensajes originales ni stack traces. No contiene rutas, nombres, hashes, contenido de archivos seleccionados, URL ni user agent. No hay telemetría ni envío externo. Inspeccionar siempre el JSON antes de compartirlo.
- `benchmark`: 8192 pares de escritura y lectura de 32 bits (16384 llamadas WASM), compara cada lectura y un checksum. `elapsedMs` solo mide el bucle; `durationMs` mide el proceso desde la UI. `guestBytes` es arena sintética; `linearBytes` es memoria lineal asignada en la instancia. No es un benchmark del juego; ruido de reloj, calentamiento, JIT y carga del sistema afectan la medición. No comparar FPS ni proyectar rendimiento.

## Pruebas
`node --test tests/diagnostics.test.mjs` prueba collector, privacidad por allowlist, concurrencia, límites, snapshots, APIs simuladas y benchmark WASM real en Node. No prueba la UI de descarga ni APIs reales de navegador. Chromium del entorno de desarrollo bloquea loopback, por tanto PE-012 sigue pendiente.

## Handoff
Codex: cerrar PE-012 y luego ejecutar PE-001 en copia separada de PS3Recomp; documentar comandos, toolchain, salida y bloqueos. Claude: PE-002 en modo lectura. No desarrollar otro emulador ni modificar los repositorios originales. Si PE-001/002/003 son satisfactorias, diseñar PE-004, comparación nativo/WASM del mismo smoke sintético upstream. No ejecutar el juego todavía.

El probe `audio` registra solo frames, muestras correctas/totales, error máximo finito, sampleRate y underrun. Ver `AUDIO_FIXTURE.md`.

El probe `input` registra solo comprobaciones correctas/totales y tamaño del paquete; no registra botones pulsados, ejes, nombres ni identificadores de mandos. Ver `INPUT_FIXTURE.md`.
