# Integración sintética final (0.1.0)
PE-023 a PE-029: los nuevos componentes son herramientas de prueba reemplazables, no implementaciones de la consola.

| Componente | Contrato y alcance | Integración posterior |
|---|---|---|
| service-fixture | IDs privados CLOCK/READ_WORD/WRITE_WORD, argumentos BigInt, acceso alineado y fallos explícitos | sustituir con ABI LV2 real y NIDs; no reutilizar sus números ni códigos de error |
| scheduler-fixture | round-robin cooperativo de funciones JS, tick virtual, sleep/yield/done, presupuesto 1..4096 pasos | evaluar hilos, fibras, prioridad, sincronización y temporización real upstream |
| session-protocol | protocolo 1, request ID, respuesta correlacionada, Worker aislado | negociar ABI y transporte, backpressure, cancelación real |
| plan_load.py | usa inspector ELF estricto, detecta solapamientos, presupuesto y permisos, enumera TLS, no mapea | PPU loader, OPD/TOC, relocaciones, imports, TLS, mapa real; no relajar validación sin evidencia |
| session-config | perfil sintético con límite de pasos y de trazas | definir parámetros reales después de pruebas de compatibilidad |
| session-trace | eventos enumerados, tick y límite 256; no captura contenido de archivos ni estado de usuarios | correlacionar fallos upstream sin filtrar datos privados |
| integration-fixture | VFS -> lectura -> memoria WASM -> servicio; planificador -> paquete de entrada y PCM -> oráculo | reemplazar fixtures solo cuando haya baseline real |

`node --test tests/integration.test.mjs` ejecuta el módulo WASM real del laboratorio, no código de PS3. Resultado esperado: 6/6 verificaciones, 3 pasos, orden load/write/input/audio/read/done. Con presupuesto 1 debe fallar. En navegador, `Probar integración` usa un Worker nuevo y timeout de 10 s. No depende de una GPU o de audio físico. La suite Node no acredita el Worker del navegador.

`python tools/plan_load.py local/archivo.elf --budget 67108864` solo acepta ELF ya disponible; no descifra ni inicia nada. El presupuesto es sintético y no representa los 256 MiB de RAM de la consola ni su mapa. No se debe usar este plan como cargador real.

`python tools/preflight.py` comprueba presencia de herramientas. `python tools/package.py` crea un ZIP privado reproducible de archivos enumerados. No es una auditoría de licencias ni una herramienta de publicación; revisar cada adición al manifiesto. Se excluyen los archivos del juego y los ZIP originales; no añadir contenido derivado sin revisión.
