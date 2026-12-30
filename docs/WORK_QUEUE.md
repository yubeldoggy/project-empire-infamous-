# Cola de trabajo: una tarea por agente
| ID | Responsable | Tarea | Aceptación | Estado |
|---|---|---|---|---|
| PE-001 | Codex | Reproducir ps3recomp_boot_smoke en Linux/WSL en copia separada | Comandos, versión, salida, errores reales y archivos implicados en STATUS; no tocar núcleo web | PASS en Ubuntu 24.04, 11 marcadores. [Avisos revisados](reviews/PE-004.md). |
| PE-002 | Claude | Auditoría de portabilidad de ppu_loader.cpp, ppu_memory.h, spu_helpers.h, host_fiber y CMake | Matriz API/archivo/alternativa WASM/prueba; solo docs/reviews | Paralela a PE-001 |
| PE-003 | Usuario + ChatGPT | Identificar edición disponible y permisos de reutilización de cada repositorio | Registro de procedencia, licencias y región; no publicar | Pendiente |
| PE-004 | Codex | Diseñar spike Emscripten mínimo basado en una parte autorizada del smoke upstream | Build reproducible, fixture sintético, resultado contra nativo | [Contexto PPU 1024/1024 y secuencia propia con callback del smoke 40/40](reviews/PE-004.md). Pendiente arranque completo. |
| PE-005 | Claude | Revisar el spike y pruebas de PE-004 | Hallazgos priorizados, no cambios simultáneos | Disponibles adaptadores de contexto, secuencia traducida y callback. |
| PE-006 | Codex | Spike de RSX sintético y WebGPU | Comparación de píxeles y comandos | [Dibujo indexado sintético](reviews/PE-006.md) validado. FIFO y texturas sintéticas desde memoria virtual validados. WGSL, caché de texturas y cámara 3D sintéticos validados. Dos dibujos y cubo 3D texturizado desde PPU verificados. FIFO NV4097 parcial generado por PPU y cubo con traslación SPU por DMA. Traducción NV40 parcial MOV y TEX verificada. Pendientes más métodos y shaders RSX |

## Tareas propias de infraestructura
| ID | Responsable | Tarea | Estado |
|---|---|---|---|
| PE-007 | ChatGPT | Memoria sintética comprobada 8/16/32/64 bits, contrato y regresión | Hecho en 0.0.3 |
| PE-008 | ChatGPT / revisión Claude | Definir fixture de estado PPU y resultados esperados compatibles con el smoke upstream; no desarrollar un segundo emulador | Fixture propio terminado 0.0.4; contraste real pendiente PE-004 |

| PE-009 | ChatGPT / revisión Codex | Fixture independiente WebGPU con geometría indexada, textura, profundidad y oráculo de píxeles; no traducir RSX | Implementado en 0.0.5; Node OK, GPU real pendiente |

| PE-010 | ChatGPT / revisión Codex | Fixture VFS de solo lectura y persistencia sintética | Implementado 0.0.6; APIs reales pendientes de prueba |

| PE-011 | ChatGPT | Diagnóstico, microbenchmark sintético e informe JSON local | Implementado 0.0.7; navegador pendiente |
| PE-012 | Usuario + Codex | Cerrar M0: ejecutar las pruebas web y exportar evidencia, sin cambiar upstream | [8/8 en Chrome y Edge](reviews/PE-012.md), pruebas sintéticas |

| PE-013 | ChatGPT | Sonda de cabecera generada upstream: comparar nativo/WASM/oráculo, registrar bloqueos | Hecho 0.0.8; ver UPSTREAM_INTEGRATION.md |

**Prioridad siguiente:** PE-001/002/003 y PE-012. Se permiten fixtures independientes por petición del propietario, sin bloquear PE-001 ni duplicar el runtime. No saltar a PE-004 sin cerrar sus dependencias.

## Continuación CPU y despacho (0.0.9)
| ID | Responsable | Tarea | Aceptación | Estado |
|---|---|---|---|---|
| PE-014 | ChatGPT | Sonda PPU/SPU upstream | Nativo, WASM base, SIMD habilitado y oráculo | Hecho; 3.675 casos |
| PE-015 | Codex | Baseline de despacho upstream y spike compatible WASM | Profundidad, destino ausente, registro e invalidación, restauración de contexto | [Despacho directo e indirecto con ELF PET2](PAGED_MEMORY.md). Coinciden 4 casos directos y 11 indirectos con servicios privados. Verificados dos saltos diferidos, corte de ciclo y una espera reanudable entre hilos sintéticos. Pendiente validar el trampolín general del runtime. |
| PE-016 | Claude | Revisar sonda CPU y plan FP/DMA/SIMD | Matriz de cobertura, riesgos y nuevas pruebas con rutas | Pendiente, solo revisión |

## Audio (0.0.10)
| ID | Responsable | Tarea | Estado |
|---|---|---|---|
| PE-017 | ChatGPT | Fixture PCM, prueba offline y baseline de audio_pace | Hecho; navegador pendiente |
| PE-018 | Codex | Integrar transporte y backend AudioWorklet desde cellAudio | Transporte sintético Worker → AudioWorklet probado. Pendiente cellAudio y PE-001/002/003. |
| PE-019 | Claude | Auditar audio, reloj, remuestreo y concurrencia | Pendiente; solo revisión |

## Controles (0.0.11)
| ID | Responsable | Tarea | Estado |
|---|---|---|---|
| PE-020 | ChatGPT | Fixture de entrada, paquete BE y comprobación de cabecera cellPad | Hecho; navegador pendiente |
| PE-021 | Codex | Transporte Worker y adaptación cellPad real; validar puertos, eventos y modos | Transporte de estados probado con teclado automatizado y mando simulado. Cubo PPU con teclado, ratón y palancas simuladas verificado. Pendientes mando físico, cellPad y PE-001/002/003. Ver INPUT_FIXTURE.md. |
| PE-022 | Claude | Revisar semántica, privacidad, foco, latencia y remapeo | Pendiente, solo revisión |

## Protocolo de entrega
Una rama por tarea: `task/pe-001-baseline`, `review/pe-002-portability` (no publicar). Si Claude y Codex necesitan escribir, usar worktrees separados y acordar archivos antes. No fusionar sin revisión del propietario. Registrar alcance, archivos, comandos, resultados, bloqueos, siguiente tarea. Para ahorrar tokens: pedir diff dirigido, no revisión global después de cada edición; pruebas completas al cerrar el hito.

## Primer prompt Codex
Lee AGENTS.md y docs/WORK_QUEUE.md. Ejecuta únicamente PE-001. Inspecciona references/ps3recomp-master y localiza la configuración del smoke sintético. Primero confirma herramientas y dependencias sin instalar nada. El target es UNIX-only; en Linux/WSL con autorización, si es posible, reproduce la prueba nativa en una copia de trabajo local separada. Si faltan herramientas, documenta el bloqueo y el comando exacto. No integres todavía inFAMOUS, no cambies el launcher, no push. Actualiza docs/STATUS.md con evidencia reproducible y siguiente paso. No ejecutes binarios precompilados de los ZIP.

## Primer prompt Claude
Lee AGENTS.md, CLAUDE.md y docs/WORK_QUEUE.md. Ejecuta solo PE-002 en modo lectura. Compara los archivos indicados de upstream con las necesidades de WASM. Identifica APIs no portables, semántica a preservar, opciones de adaptación y pruebas pequeñas. Devuelve hallazgos por prioridad y ruta; no edites el código. Si el usuario autoriza escritura, guarda en docs/reviews/PE-002.md.

## Cierre de infraestructura 0.1.0 (consolidación de 0.0.12–0.0.20)
| ID | Responsable | Tarea | Aceptación / estado |
|---|---|---|---|
| PE-023 | ChatGPT | Servicios sintéticos | Hecho: dispatch validado, no LV2 |
| PE-024 | ChatGPT | Planificador experimental | Hecho: presupuesto, yield, sleep, fault; no hilos reales |
| PE-025 | ChatGPT | Protocolo de sesión y configuración | Hecho: envelope, validación, correlación |
| PE-026 | ChatGPT | Plan de carga ELF | Hecho: metadatos, presupuesto y regiones; no loader |
| PE-027 | ChatGPT | Trazas y depuración | Hecho: eventos acotados |
| PE-028 | ChatGPT | Integración sintética | Hecho en Node; Worker real pasa a PE-012 |
| PE-029 | ChatGPT | Preflight, empaquetado privado y handoff | Hecho: manifiesto explícito y criterios por gate |
| PE-030 | Codex | Loader y memoria real | [Cargador sintético y memoria por páginas](PAGED_MEMORY.md) probados en Chrome y Edge. OPD/TOC/TLS sintéticos probados. PET3 y seguimiento de escrituras por intervalo probados. GCC y Chrome coinciden en 32 campos PET2/PET3. Probados dos ELF propios con PT_LOAD. Pendiente cargador comercial |
| PE-031 | Codex | Syscalls y scheduler real | [PET2 con PPU traducida, LV2 145 y 147 e identificación de hilo HLE en Chrome](PAGED_MEMORY.md). Probadas 348 y 349 con reservas simultáneas y carga directa de demo.elf sin PET2. Pendientes arranque general, sincronización y sustitución de servicios privados |
| PE-032 | Claude | Auditoría de hilos, servicios y transporte | Pendiente D: matriz de semántica, carreras y casos reproducibles |
| PE-033 | Codex | VFS y persistencia real | [Lectura por bloques e historial de informes](STORAGE_FIXTURE.md) probados. 11 índices PSARC validados y lectura parcial con caché sintética probada. Verificados dos descriptores, seek y lectura PPU por bloques en Worker. Pendientes sys_fs completo y partidas reales. |
| PE-034 | Claude | GPU, recursos, rendimiento | Pendiente E: revisar shaders, memoria, streaming y medir cuellos de botella |
| PE-035 | Codex | Primer arranque autorizado | Pendiente F: log real, menú, misión como hitos distintos |
| PE-036 | Claude + propietario | Auditoría final legal, seguridad y distribución | Pendiente F: permisos, avisos, dependencias, pruebas; sin publicar automáticamente |

Ver `HANDOFF.md` para orden obligatorio. Todas las tareas propias se cierran con alcance sintético; sus validaciones externas quedan asignadas, no se marcan como resueltas.

## Fase 1 · [Compatibilidad del cargador](PHASE1.md)

| Tarea | Alcance | Estado |
|---|---|---|
| PE-037 | Cabeceras SELF | Verificado en lectura |
| PE-038 | Port US | Parcial, falta el ZIP para repetir la auditoría |
| PE-039 | Runtimes | Comparación documental, pendiente cotejo de ABI |
| PE-040 | Segmentos y TLS | Subconjunto sintético |
| PE-041 | Entrada OPD y TOC | Validación sintética |
| PE-042 | Importaciones por NID | Enlace sintético de funciones |
| PE-043 | Disponibilidad de entrada | Revisada, arranque bloqueado por falta de ELF compatible |

## Diagnóstico PPU y coherencia de memoria

| Tarea | Alcance | Estado |
|---|---|---|
| PE-048 | GPR de 64 bits opcionales en Dispatcher y diagnóstico ELF | Verificado en Node con ELF propio. ABI v1 intacto |
| PE-049 | Reservas de palabra PPU y línea SPU sobre VirtualMemory | Verificado en ejecución ordenada. Pendiente concurrencia entre Workers |

## Accesos Wasm32 y evaluación SIMD128

| Tarea | Alcance | Estado |
|---|---|---|
| PE-050 | Acceso de palabras alineadas desde Wasm32 a memoria paginada | Verificado con módulo propio en Node. Pendiente ejecutar las demos completas en navegador |
| PE-051 | Suma i32x4 en diagnóstico ELF y alternativa escalar | Verificado en Node. Pendientes navegador y otras operaciones vectoriales |

## Fase 2 · Diagnóstico de procesamiento con código propio

| Tarea | Alcance comprobado | Límite |
|---|---|---|
| PE-052 | SIMD128 suma, resta, XOR, AND y OR | Cuatro componentes enteros de 32 bits |
| PE-053 | Chrome y Edge, memoria paginada y SIMD | Prueba ELF local |
| PE-054 | Dos Workers concurrentes con conflictos y reintentos | PPU y SPU simuladas sobre una línea de prueba |
| PE-055 | 32 registros VMX, cinco operaciones y copia por llamada | Sin estado VMX completo |
| PE-056 | 32 FPR, suma, resta, multiplicación y división simples y dobles | Sin flags FPSCR ni modos de redondeo de PS3 |
| PE-057 | addi, addis, ori, xori, add y subf | Sin variantes de actualización de CR o XER |

## Fase 3 · Primer arranque

| Tarea | Evidencia | Estado del juego |
|---|---|---|
| PE-058 | Copia local SELF y ELF propio identificado por huella | Falta entrada compatible autorizada |
| PE-059 | Mapa declarado admitido y carga de ELF propio | Carga completa pendiente |
| PE-060 | Recorrido acotado de 17 instrucciones propias por diagnóstico JS | Cobertura de recompilación desconocida |
| PE-061 | Enumeración de NID por biblioteca en ELF compatible | Importaciones reales desconocidas |
| PE-062 | Reserva y liberación para la prueba propia | Faltan requisitos reales |
| PE-063 | Contexto inicial de un hilo de prueba, pila, TOC y TLS | Pendiente inicialización real |
| PE-064 | Resultado 42 en Chrome y Edge con el programa propio | Detenido antes de ejecutar instrucciones comerciales |

## Compatibilidad de entrada

| Tarea | Resultado |
|---|---|
| PE-065 a PE-067 | Se compararon los requisitos del port US con el cargador y se comprobaron los candidatos accesibles. Falta el ELF compatible del título. |
| PE-068 | Carga estática de nueve muestras PPC64 externas. Ejecución limitada a dos pruebas propias verificadas. |
| PE-069 | Clasificación de la entrada hasta el primer salto, servicio, operación no reconocida o 64 palabras. No estima cobertura de recompilación. |
| PE-070 | Servicios de memoria y archivos en Worker. Pico de páginas residentes y comprobación de liberación. |

## Fase 3.5 · Procesamiento avanzado

| Tarea | Alcance verificado |
|---|---|
| PE-071 | Saltos directos y condicionales, enlace y retorno mediante LR y CTR |
| PE-072 | Acceso big-endian de 8, 16, 32 y 64 bits y actualización de base en ld y std con actualización |
| PE-073 | Comparaciones inmediatas, CR, acarreo y desbordamiento de XER en aritmética seleccionada |
| PE-074 | Inspección de llamadas directas e indirectas limitada a 256 posiciones del segmento de entrada |
| PE-075 | Dos funciones del ELF de memoria propio con retorno y servicios verificados en Chrome y Edge |

## Fase 4 · Integración gráfica experimental

| Tarea | Alcance comprobado con escena propia |
|---|---|
| PE-076 | FIFO NV4097 con recorte horizontal y vertical y máscara de profundidad |
| PE-077 | Generador WGSL de la IR propia con normales, tinte, normalización y mezcla. Sin nuevas instrucciones binarias NV40 |
| PE-078 | BC1 de bloques lineales a RGBA8 en CPU |
| PE-079 | Luz direccional, ambiente y sombras planas recortadas |
| PE-080 | Geometría indexada de ocho edificios y cámara orbital |
| PE-081 | CPU JavaScript, memoria virtual, FIFO y lotes WebGPU |
| PE-082 | Lectura de píxeles y controles en Chrome y Edge |

## Fases 4.5 y 5 · Diagnóstico y Distrito puerto

| Tarea | Resultado local |
|---|---|
| PE-083 y PE-084 | Legibilidad, estructura, edición y formato. Pendientes referencia íntegra y ELF autorizado |
| PE-085 y PE-086 | Inspección automática, reconocimiento por biblioteca y NID para tiempo, hilo y archivos con montaje |
| PE-087 | Cesión y mutex de prueba con dos identificadores cooperativos. LV2 completo pendiente |
| PE-088 y PE-089 | Índices PSARC en VFS y registro de 32 bloqueos de sesión |
| PE-090 y PE-091 | Teclado, mando simulado y tres ranuras de estado local |
| PE-092 y PE-093 | Tres buses de efectos estéreo y dos variantes de textura BC1 |
| PE-094 a PE-096 | Carga por pares de edificios, pausa, reinicio y monitor de cuadros y recursos |
| PE-097 y PE-098 | Cinco operaciones enteras de 64 bits y cuatro VMX adicionales en el intérprete de diagnóstico |
| PE-099 y PE-100 | Semáforo cooperativo acotado y recuento estático con direcciones pendientes |
| PE-101 a PE-103 | Mapeo inicial WebGPU, mallas asíncronas, máscara de color y comparación de profundidad |
| PE-104 a PE-108 | Prefijos de geometría, operandos SIMD, cola de Workers, caché de pipelines y presentación directa |
| PE-109 y PE-110 | Medición de arranque y prueba corta sostenida. Pendiente sesión de varias horas y optimización de primera carga |
| PE-111 y PE-112 | Revisión de lista privada y ZIP reproducible. Publicación bloqueada por permisos y auditoría pendiente |
