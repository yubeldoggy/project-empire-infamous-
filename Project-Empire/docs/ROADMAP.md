# Hoja de ruta por puertas de aceptación
| Fase | Entregable | Criterio de salida |
|---|---|---|
| M0 | Base web sintética | Compilar C a WASM, ejecutar Worker, probar memoria BE y servidor local. WebGPU opcional independiente. |
| M1 | Baselines reproducibles | Identificar versión regional disponible y permisos; reproducir smoke nativo upstream; inventariar dependencias y registrar comandos/versiones. Si se dispone de copia legítima, medir port nativo aparte. |
| M2 | Smoke guest en WASM | Ejecutar programa sintético equivalente al smoke PPU upstream; comparar registros/memoria y estados de salida nativo/WASM. Sin juego ni gráficos. |
| M3 | Runtime portable | Pruebas de SPU/DMA, SIMD, HLE, hilos/fibras, filesystem y tiempos. Sin stubs falsos de éxito. |
| M4 | RSX mínimo | Traducir comandos de clear y triángulo sintéticos a WebGPU; validar píxeles, luego texturas, profundidad y shaders. |
| M5 | Integración regional | Generación autorizada local y arranque verificable del ejecutable de una sola región; registrar primera imagen original. |
| M6 | Juego | Menú, controles, sonido, guardado, primera misión y mundo abierto; medir estabilidad, memoria y FPS. |
| M7 | Distribución | Auditoría de licencias, seguridad, pruebas de navegadores, empaquetado de infraestructura sin contenido no autorizado. |

Las fases son objetivos, no promesas. No estimar FPS ni fechas antes de M2/M4. M1 puede revelar que el enfoque requiere rediseño. La edición inicial se elige según la copia legítima disponible; no se ha confirmado ninguna.
