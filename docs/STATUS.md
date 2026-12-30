# Estado de Project Empire · 0.0.11

## PE-097 a PE-112 · Diagnóstico local

- PPU de prueba con mulld, divd, divdu, sld y srd. División indefinida detiene el diagnóstico. VMX añade vmaxuw, vminuw, vcmpequw y vnor. Análisis estático limitado a 256 palabras, sin inferir cobertura del juego. Semáforo de prueba de dos permisos por sesión, sin planificador LV2 real.
- Distrito WebGPU con dos mallas construidas en uno o dos Workers. Presentación progresiva por prefijos, mapeo de escritura inicial y propiedad secuencial CPU y GPU. Dos lecturas para validar sombras y cero lecturas de imagen por cambio de cámara frente a 1.024.000 bytes por cuadro antes. Se destruye el búfer de lectura. Sin medida de RAM total. SIMD128 carga dos operandos una vez para cinco operaciones. Caché de hasta ocho pipelines por dispositivo para el material fijo.
- python -B tools/check.py pasó 36 pruebas Python y 279 Node. git diff --check limpio. Tras ampliar el diagnóstico se actualizaron dos expectativas estrictas y se corrigió la capacidad del caso nuevo de índices.
- build/bench6.py local, cinco navegaciones por navegador hasta verificar píxeles. Chrome 159 antes [689,283,269,272,264] ms y después [922,274,264,237,246]. Edge 159 antes [485,291,275,292,262] y después [601,283,271,271,257]. Empeora la primera navegación. Muestra pequeña, sin garantía de aceleración.
- SOAK=1 en el mismo banco antes del ajuste de presentación progresiva, 120 s por navegador, 5755 y 5715 actualizaciones sin errores de página. Pendiente prueba de horas. build/phase5-browser.py tras ajustar la presentación confirmó 74379 píxeles y 4304 de sombra en ambos navegadores, controles y dos ELF propios. Bancos locales fuera del paquete.
- python -B tools/package.py --output dist/Project-Empire-fase6-privado.zip. Lista privada de 209 entradas, cuatro fuentes de ensamblador explícitos y único WASM fijado por SHA-256. Búsqueda estática de patrones de claves, cargas web externas e importaciones relativas ausentes sin coincidencias. Sin garantía de ausencia de vulnerabilidades. Se excluyen ports, referencias, juego, resultados privados y herramientas externas. Sigue pendiente acreditar permisos y licencias de cada componente antes de publicar. Sin prueba de arranque del juego.


## Incremento 0.0.11
- PE-020: snapshot teclado/ratón y Gamepad estándar, zonas muertas, mapeo configurable, cuantización y paquete BE de 132 bytes. UI de captura explícita, limpieza al perder foco y diagnóstico sin estados reales.
- `python tools/check.py`: 15 Python + 102 Node = 117/117 (16 nuevas); 65.536 máscaras y 2.049 entradas de cuantización. `python tools/input_upstream.py --zip /mnt/data/ps3recomp-master.zip`: 27/27 constantes/offsets upstream; no ejecuta cellPad.c. `node --check web/input-ui.mjs`: correcto. `python tools/audit_sources.py --dir /mnt/data`: 3 MATCH.
- Decisión: seguir implementación efectiva de `cellPadGetData`, no comentario divergente de cabecera; usar Gamepad estándar y priorizarlo sobre teclado. Solo informe fresco básico. Navegador/mando físico no verificados, transporte Worker y HLE real pendientes. Ver INPUT_FIXTURE.md. No se ejecuta juego ni se modifica upstream; pendientes para Codex/Claude PE-021/022.

## Incremento 0.0.10
- PE-017: PCM estéreo BE, ring local con overflow/underrun, remuestreo lineal finito, reloj racional y ganancia; fixture offline y tono opcional. 101/101 regresión (15 Python + 86 Node), 16 nuevas; 1.024 operaciones diferenciales de cola.
- Prueba original `audio_pace` compilada en nativo: 8/8 simulaciones. Sin SDL2 ni smoke completo. 3 ZIP MATCH; WASM sin cambios.
- Navegador no probado; audio continuo, AudioWorklet, mezcla multicanal, HLE, resampler de streaming y sincronización A/V pendientes para Codex/Claude. Ver AUDIO_FIXTURE.md.

## Incremento 0.0.9
- Sonda de cabeceras CPU upstream: 675 casos PPU + 3.000 resultados de carriles SPU; 3.675 casos coincidentes nativo/WASM base/WASM con SIMD128 habilitado/oráculo JS. 3 traps de entrada inválida por módulo.
- Regresión 85/85; sonda anterior 45/45; hashes de los tres ZIP coinciden.
- No se compila runtime completo; Emscripten, SDL2, despacho, memoria definitiva, fibras, SPU DMA/FP, navegador y archivos del juego pendientes. Ver CPU_UPSTREAM.md y WORK_QUEUE.md.
- Decisión: mantener sonda CPU fuera del runtime y no agregar un despachador ficticio; Codex y Claude resolverán integración y revisiones.

## Incremento 0.0.8
- PE-013: sonda de cabecera upstream real, 45 combinaciones coincidentes nativo/WASM/oráculo JS y trap de ruta lenta.
- Generación upstream ELF/cabecera/NIDs correcta; inspector ELF estricto rechaza congruencia PT_LOAD. Smoke completo bloqueado por SDL2; Emscripten ausente.
- Ver `UPSTREAM_INTEGRATION.md` para evidencia, comandos, matriz y limitaciones. No se ejecuta el juego.


## Incremento 0.0.7
- PE-011: diagnóstico local, historial de 50 resultados y errores, exportación JSON con métricas permitidas, capacidades, heap JS opcional y cuota/uso estimados. Microbenchmark de 8192 pares escritura/lectura WASM con comparación por operación y checksum. No mide rendimiento PS3/FPS. No se modifica el WASM ni referencias.
- `python tools/check.py`: 15 Python + 70 Node = 85/85 (13 nuevas); auditoría de los 3 ZIP: MATCH; hash WASM idéntico al de 0.0.6.
- Chromium: `net::ERR_BLOCKED_BY_ADMINISTRATOR` en loopback. No se validó DOM, Worker, GPU, persistencia ni descarga JSON en navegador. Las pruebas nuevas comprueban lógica y WASM en Node.
- Siguiente: cerrar M0 con navegador real, luego PE-001/002/003 en paralelo. No ampliar fixtures hasta obtener evidencia de integración upstream. Sin juego original, sin push.

## Incremento 0.0.6
- PE-010: VFS de solo lectura, lectura acotada a 1 MiB, hash SHA-256 parcial, selección de archivos/carpeta; ranuras sintéticas OPFS/IndexedDB, sin modificación de archivos montados. Ver STORAGE_FIXTURE.md.
- `python tools/check.py`: 15 Python + 57 Node = 72/72 (15 nuevas). Pruebas de adaptadores con mocks, no APIs reales. `python tools/audit_sources.py --dir /mnt/data`: MATCH de tres ZIP. WASM original intacto.
- Chromium: navegación a http://127.0.0.1:8765 bloqueada por `net::ERR_BLOCKED_BY_ADMINISTRATOR`; persistencia real, selección de carpeta, Worker y WebGPU pendientes. No se ha probado el juego ni se ha integrado PS3Recomp.
- Próximo trabajo independiente: diagnóstico y exportación de evidencia; prioridad de integración sigue siendo PE-001/002/003. Evitar ampliar fixtures sin contraste upstream.

## Incremento 0.0.5
- PE-009: fixture WebGPU original con buffers de vértices/índices, WGSL, textura 2×2, profundidad, render offscreen 80×64 y lectura de siete píxeles. La UI muestra bytes reales solo si se obtiene readback. ABI WASM intacto.
- `python tools/check.py`: 15 Python + 42 Node = 57/57 (11 nuevas). Node no ejecuta el pipeline ni compila WGSL. `python tools/build_wasm.py`: 3655 bytes; `python tools/audit_sources.py --dir /mnt/data`: MATCH en los tres ZIP.
- Chromium 144: intento de navegación loopback bloqueado por `net::ERR_BLOCKED_BY_ADMINISTRATOR`. GPU real, shader, Worker y comparación de píxeles pendientes. No se ha portado RSX ni iniciado el juego. No se modificó upstream.
- Próximo trabajo independiente: interfaz de lectura local de archivos y almacenamiento de pruebas sintéticas, sin descifrado ni uso de recursos protegidos. PE-001/002/003 y PE-006 conservan alcance y dependencias.

## Incremento 0.0.4
- PE-008: fixture semántico original C/WASM, 32 GPR, CIA/LR/CTR/CR/XER y 13 operaciones seleccionadas. Sin decoder ni loader. API base y memoria intactas.
- Contrastado diseño de estado y propósito del smoke con `runtime/ppu/ppu_context.h`, `tools/ppu_lifter.py` y `runtime/ppu/tests/smoke/smoke_recomp.c` del ZIP original. No se compiló upstream ni se ejecutó un caso comparativo contra él.
- `python tools/build_wasm.py`: 3655 bytes. `python tools/check.py`: 15 Python + 31 Node = 46/46 (14 nuevas). Incluye 512 operaciones diferenciales add/xor, caso r6=82 CIA=LR=0x118, límites y fallos sin mutación. `python tools/audit_sources.py --dir /mnt/data`: MATCH en los 3 ZIP.
- Lanzador actualizado; no probado en navegador real. No se ha ejecutado código del juego, ni se implementó un intérprete PPU real. Licencias y tareas PE-001/002 siguen pendientes.
- Siguiente: contrastar fixture contra PE-004 cuando esté disponible. Para infraestructura independiente, prueba gráfica de triángulo con lectura de píxeles (sin afirmar compatibilidad RSX), evitando solaparse con PE-006.

## Incremento 0.0.3
- Núcleo original: 64 KiB de memoria sintética, operaciones BE de 1/2/4/8 bytes, validación de límites y alineación opcional. Se conserva ABI base v1 y se añade extensión de memoria v1. Interfaz `web/memory.mjs` con BigInt y validación previa a conversiones WASM.
- Clang 17: `python tools/build_wasm.py` → WASM de 1779 bytes. Node 22: 17 pruebas aprobadas (12 nuevas); Python: 15 pruebas aprobadas. Total 32/32 mediante `python tools/check.py`. Auditoría SHA-256 de los 3 ZIP: MATCH.
- Prueba diferencial: 1024 escrituras y lecturas de distintos anchos, además de comparación de los 65536 bytes finales con DataView.
- No se ejecutó el navegador en esta versión; la interfaz ahora informa tamaño y prueba de 64 bits. PE-001/002 continúan sin cambios. No se ha portado el mapa real, PPU, SPU ni integrado PS3Recomp. No hay garantía de rendimiento.
- Decisión: mantener el prototipo pequeño y separado, sin construir un emulador alternativo. Antes de ampliar a operaciones de CPU, comparar la API con upstream y elegir un fixture compatible con PE-004.

## Incremento 0.0.2
- Inspector ELF propio de solo lectura (`tools/inspect_elf.py`) y 11 pruebas sintéticas adicionales. No se inspeccionó un ELF real del juego.
- `tools/check.py` ejecuta las dos suites sin instalar dependencias. `docs/TEST_PLAN.md` define evidencia de aceptación.
- PE-001/002 siguen asignadas a Codex/Claude; no se modificó upstream ni el runtime. Las validaciones de navegador y licencias siguen pendientes.
- Resultado: 15 pruebas Python y 5 Node aprobadas. Los tres ZIP vuelven a coincidir con el registro de hashes.

## Historial 0.0.1
Fecha de preparación: 2026-12-10. M0 parcial: infraestructura sintética compilada, pendiente verificación en navegador real.

## Evidencia de esta entrega
- Clang 17 + wasm-ld: `python tools/build_wasm.py` compiló el C original a 948 bytes de WASM. No es el runtime PS3.
- Node 22.16.0: `node --test tests/*.test.mjs` → 5/5 pruebas correctas (ABI, endianess, límites, reset, imports).
- Python: `python -m unittest discover -s tests -p 'test_*.py'` → 4/4 pruebas correctas (cabeceras, MIME, rutas privadas, directorios).
- `python tools/audit_sources.py --dir /mnt/data` → los tres ZIP coinciden con los hashes registrados y conteos de archivos.
- Chromium/Playwright: se intentó navegar al servidor local; el entorno devolvió `net::ERR_BLOCKED_BY_ADMINISTRATOR`. No se completó prueba del Worker, interfaz ni WebGPU en navegador. No se acredita compatibilidad de GPU.

## Validación local que falta
1. `python tools/serve.py` y abrir http://127.0.0.1:8080 en Chrome/Edge.
2. Pulsar «Ejecutar prueba WASM»: esperado `PASS · ABI 1 · Worker + WASM`, bytes `89abcdef`, límites `OK`, memoria sintética 65536 bytes y 64 bits `OK`.
3. Confirmar aislamiento cross-origin y SharedArrayBuffer en diagnóstico. Pulsar WebGPU: registrar resultado real de siete muestras (ver WEBGPU_FIXTURE.md).
4. Repetir prueba WASM y revisar consola del navegador. Registrar navegador, versión, GPU y salida. Si no hay WebGPU, guardar el fallo sin bloquear la prueba WASM.

## Siguiente trabajo
PE-001 (Codex) y PE-002 (Claude); conservar las referencias intactas. Pendiente elegir región, auditar licencias y construir smoke upstream. No se ha compilado PS3Recomp ni arrancado inFAMOUS. No se ha creado repositorio remoto ni publicado nada. La licencia del código propio está pendiente del propietario.

### Validación 0.0.8
- `python tools/check.py`: 15 pruebas Python + 70 Node, 85/85 aprobadas.
- `python tools/upstream_probe.py --source <copia upstream>`: 45 comparaciones, más trap WASM esperado. Clang 17.0.0, Node 22.16.0, Linux x86-64.
- `python tools/audit_sources.py --dir <carpeta ZIP>`: 3/3 coinciden en SHA256 y recuento de archivos.
- CMake 3.31.6: configuración bloqueada por SDL2. Sin validación de Emscripten ni navegador real.

## Entrega consolidada 0.1.0 — cierre de infraestructura
- PE-023..029: servicios privados (no LV2), scheduler cooperativo, protocolo versionado, configuración, trazas acotadas, plan ELF solo metadatos, integración sintética VFS/WASM/entrada/PCM y empaquetado privado. Se consolidan las versiones propuestas 0.0.12–0.0.20; no se implementan runtimes paralelos. Ver SESSION_FIXTURE y HANDOFF.
- `python tools/build_wasm.py` y `python tools/check.py`: 21 Python + 113 Node = 134/134 aprobadas, 17 pruebas nuevas. Prueba integrada 6/6, 3 pasos; presupuesto insuficiente falla explícitamente. `node --check` para todos los módulos web: correcto. Se actualizó la expectativa de versión de una prueba de diagnóstico de 0.0.11 a 0.1.0; no se relajó el criterio funcional.
- `python tools/audit_sources.py --dir /mnt/data`: 3 MATCH. No se modificaron los ZIP. `python tools/preflight.py`: Linux, Node/Clang/wasm-ld/CMake/Ninja presentes; emcc ausente. No se reejecutaron las sondas upstream anteriores en esta entrega.
- Navegador real no validado en esta entrega; siguen pendientes GPU, Worker, OPFS/IDB, audio y mando. El bloqueo de SDL2 y la discrepancia de alineación se mantienen registrados; no se ha compilado el runtime completo ni ejecutado código del juego. PE-001/002/003/012 son las primeras tareas de entrega, el resto según HANDOFF. Sin publicación ni licencia propia seleccionada.

## PE-001 · Preparación del runtime nativo y SDL2
- Fuentes en build/pe001/ps3recomp-master.zip desde https://codeload.github.com/sp00nznet/ps3recomp/zip/refs/heads/master . SHA-256 idéntico a docs/source-lock.json. CMakeLists.txt confirma 0.20.0, biblioteca ps3recomp_runtime y SDL2 para cellPad y cellAudio fuera de Windows.
- Windows: wsl.exe --list --verbose informa que WSL no está instalado. CMake no está en PATH. python tools/build_pe001.py valida el hash y sale con código 1 por falta de Linux. Sin compilación ni detección efectiva de SDL2.
- El procedimiento actualizado está en [la revisión de compilación](reviews/SEGURIDAD.md). El modo predeterminado ahora solo diagnostica. La compilación requiere autorización y la opción --build.

## Revisión estática de PS3Recomp 0.20.0

- [Seguridad](reviews/SEGURIDAD.md) · SHA-256 verificado con Get-FileHash. Comparación mediante zipfile de 1.181 archivos sin diferencias. Revisión dirigida de red, identidad, archivos, procesos y dependencias mediante búsquedas con rg y lectura de fuentes.
- [PE-002](reviews/PE-002.md) · Matriz de portabilidad y diagnóstico aritmético de los dos PT_LOAD. Pendiente validar las propuestas en ejecución.
- Solo documentación. Sin instalar herramientas, ejecutar código de PS3Recomp, modificar referencias ni reiniciar Windows. PE-001 sigue pendiente.

## PE-003 y prueba de alineación ELF

- [Inventario de licencias](reviews/PE-003.md) revisado para PS3Recomp 0.20.0. Edición y permisos de los ports pendientes. Sin cambio de licencia.
- [Parche experimental](reviews/elf-smoke-alignment.patch) para el generador sintético. Conserva la alineación de 64 KiB y mueve los datos del archivo a 0x10000 y 0x20000. La plantilla TLS sigue a los datos con su desplazamiento relativo original. El archivo crece 122.880 bytes y la memoria estimada de los dos segmentos continúa en 16 KiB.
- La [regla de congruencia ELF](https://gabi.xinuos.com/elf/07-pheader.html) se comprobó en tests/test_inspect_elf.py con marcadores sintéticos. Se rechazó cada segmento incongruente por separado. También pasó el control alternativo de 4 KiB. Se verificaron destinos, permisos, contenido, relleno, entrada y TLS a nivel de metadatos y bytes.
- `git apply --check --directory=build/pe001/ps3recomp-master docs/reviews/elf-smoke-alignment.patch` pasó sin aplicar cambios. La versión anterior del script reemplazaba los archivos de origen al extraer. Para una prueba futura usar otra copia después de extraer y comparar contra el original sin parchear.
- `python -m unittest discover -s tests -p test_inspect_elf.py` pasó 13 pruebas. `python tools/check.py` pasó 23 de Python y 113 de Node. No se ejecutaron el generador externo ni la prueba de arranque.

## PE-012 y PE-030
- [Navegadores](reviews/PE-012.md) · Se ejecutó python -m build.pe012 con un lanzador local temporal y Playwright Core ya disponible. Ambos JSON exportados verifican ocho resultados correctos por navegador, OPFS e IndexedDB independientes y cero errores o pendientes. La regresión python tools/check.py pasó 23 pruebas Python y 113 de Node.
- [Memoria virtual](reviews/PE-030.md) · Diseño y ocho casos de aceptación pendientes de implementación. Queda por contrastar la intersección de memoria principal con RSX en nativo. No se modificó la ABI.

## PE-030 y PE-015 · Prototipos de un solo hilo

- [Memoria por páginas y llamadas](PAGED_MEMORY.md). Siete pruebas de memoria y cuatro de despacho en Node. El ejemplo conserva 0x12345678 tras rechazar la escritura en una página protegida.
- `python tools/check.py` pasó 23 pruebas Python y 124 de Node. Sin cambios en la ABI ni ejecución del runtime externo. Pendientes validación nativa, integración WASM y pruebas en navegador de estos módulos.

## PE-030 y PE-015 · Carga sintética y pruebas de navegador

- [Procedimiento y límites](PAGED_MEMORY.md). El lanzador temporal local usó Playwright Core con perfiles aislados y navegadores instalados sin ventana. El primer intento falló al formar la URL local. Tras corregirla, [Chrome](reviews/ELF-chrome.json) y [Edge](reviews/ELF-edge.json) pasaron 15 comprobaciones por Worker y obtuvieron la suma 33550336 en 8.192 pares de escritura y lectura. Una medición por navegador, sin inferir rendimiento del juego.
- `python tools/check.py` pasó 23 pruebas Python y 143 de Node, incluidas 19 del cargador. El diagnóstico web repite el escenario sintético de Node. Quedan pendientes la referencia nativa y la integración con WASM.

## PET2 y PE-006
- [Contextos sintéticos](PAGED_MEMORY.md) y [plan gráfico](reviews/PE-006.md). Chrome y Edge pasaron 20 comprobaciones por Worker y la comparación completa de 5.120 píxeles. El lanzador temporal tuvo un fallo al reconocer el separador del resultado gráfico. Se corrigió y repitió la ejecución en ambos navegadores.
- python tools/check.py pasó 23 pruebas Python y 153 Node. Sin ejecución nativa, instalación ni reinicio.

## PE-033 · Perfil y lectura por bloques

- El verificador local confirmó el perfil de referencia por metadatos. No se guardaron archivos del disco, rutas personales ni volcado de cabeceras en el repositorio.
- Con datos sintéticos, Chrome y Edge comprobaron selección, resultado y desmontaje. Un Blob simulado de 8 GiB cubrió el cruce de 4 GiB y el último byte sin reservar ese volumen.
- node --test tests/disc.test.mjs pasó siete pruebas. python tools/check.py pasó 23 pruebas Python y 160 Node. Sin ejecución del juego ni integración del cargador con EBOOT.BIN.

## PE-033 y PE-006 · PSARC y FIFO

- [Lector por rangos](STORAGE_FIXTURE.md) probado en Node con bloques zlib, sin compresión, truncados y dañados. Chrome y Edge identificaron el índice sintético de dos entradas y tres bloques.
- [Comparación gráfica](reviews/PE-006.md) validada en ambos navegadores con perfiles temporales. Se corrigió el desplazamiento de una muestra de prueba que sobrescribía el inicio de primitivas.
- node --test tests/archive-fifo.test.mjs pasó ocho pruebas. python tools/check.py pasó 23 de Python y 168 de Node. Sin lectura de archivos originales del juego en esta etapa.

## PE-033 y PE-006 · Índices de disco y texturas virtuales

- [Auditoría PSARC](STORAGE_FIXTURE.md) estructural de 11/11 paquetes en modo de lectura. Sin extraer recursos ni registrar rutas personales.
- [Texturas virtuales](reviews/PE-006.md) verificadas en Chrome y Edge con datos sintéticos. node --test tests/texture-memory.test.mjs pasó cuatro pruebas. python tools/check.py pasó 23 pruebas Python y 172 Node.

## PE-030 y PE-015 · PET3

- [Segmentos parciales y resolución sintética](PAGED_MEMORY.md). Nueve pruebas nuevas de regiones y enlaces. python tools/check.py pasó 23 de Python y 181 de Node.
- [Chrome](reviews/PET3-chrome.json) y [Edge](reviews/PET3-edge.json) pasaron 28 comprobaciones cada uno en un Worker. Ocho de ellas corresponden a PET3. Las cifras de memoria y tiempos del informe siguen midiendo PET1.
- Sin acceso al juego ni cambios en la ABI WASM. Pendientes formato de importaciones real, equivalencia nativa y ejecución WASM.

## PE-004 y PE-006 · Preparación de compilación y WGSL

- [Plan de Emscripten](UPSTREAM_INTEGRATION.md) generado sin compilar. Faltan emcc, emcmake, CMake, Clang y wasm-ld en PATH. El WASM existente pasó tools/verify-wasm.mjs con suma 3932483584. No se reemplazó el binario.
- [Shaders sintéticos](reviews/PE-006.md) validados en Chrome y Edge, junto con la carga del WASM existente y seis comprobaciones de integración en Worker.
- python tools/check.py pasó 25 pruebas Python y 185 de Node. Sin instalación, reinicio ni acceso a archivos del juego.

## PE-030 y PE-006 · Seguimiento y reutilización de texturas

- [Seguimiento por intervalos](PAGED_MEMORY.md) y [caché WebGPU](reviews/PE-006.md) verificados con texturas sintéticas. Se mantuvieron los 5.120 píxeles de referencia y cambiaron los 583 previstos al modificar el texel.
- node --test tests/texture-cache.test.mjs pasó nueve pruebas. python tools/check.py pasó 25 de Python y 194 de Node. Chrome y Edge redujeron las cargas de textura de cinco a dos en la secuencia de prueba.

## PE-033 y PE-006 · Caché PSARC y cámara 3D

- Ocho pruebas nuevas para [caché de bloques](STORAGE_FIXTURE.md) y [transformaciones](reviews/PE-006.md). Datos sintéticos exclusivamente.
- Las primeras capturas de restablecimiento diferían. Con el lienzo completo visible y el encuadre final, el giro y el zoom cambiaron la imagen y el restablecimiento reprodujo la inicial en Chrome y Edge.

## PE-012 · Etapa B de evaluación de interfaces

- Rama local codex/etapa-b-diagnostico, base ad3ab2b. Ensayo sintético independiente del fork y del juego. No acredita el gate B de recompilación.
- `node --test tests/range-channel.test.mjs` pasó 4/4. L1–L4 cubren fin de archivo parcial, centinelas, duplicados, sesión anterior, plazo y tamaño incorrecto. La cancelación descarta el resultado lógico. Una lectura física en curso conserva su turno hasta terminar.
- `python -m build.stage-b` (automatización local temporal). Chrome quedó bloqueado al iniciar Crashpad en el entorno restringido. Con perfil temporal fuera de ese entorno, Chrome 159.0.8154.110 pasó. Para repetir sin automatización, ejecutar `python tools/serve.py`, abrir http://127.0.0.1:8080/stage-b.html y pulsar «Ejecutar diagnóstico local».
- El Worker respondió durante la espera, rechazó otra lectura mientras seguía ocupado y aceptó una lectura parcial tras liberar el proveedor. G1 verificó cinco entregas A, negro, A, A, B. G2 detectó la escritura omitida y G3 los píxeles antiguos. Se muestrean cuatro puntos de la escena WebGPU en un lienzo 2×2. No se mide presentación física ni rendimiento.
- `python tools/check.py` pasó 25 pruebas Python y 206 Node. Sin integración con WASM ni archivos comerciales.

## PE-012 · Lectura en WASM y recuperación del diagnóstico WebGPU

- `readGuest` copia únicamente los bytes válidos en la zona invitada del núcleo WASM existente. Conserva el desplazamiento y crea la vista al recibir la respuesta. El crecimiento de la memoria lineal no amplía esa zona. Cerrar el canal antes de reutilizar una instancia para otra sesión.
- `probeSession` vuelve a solicitar adaptador y dispositivo tras detectar una pérdida. Reconstruye la caché y los recursos de dibujo a partir de los datos sintéticos. Admite un reintento por dibujo. Los errores ordinarios se propagan.
- `node --test tests/range-channel.test.mjs tests/texture-cache.test.mjs` pasó 18/18. La pérdida durante un dibujo y la pérdida repetida se simularon en Node.
- `python -m build.stage-b` pasó en Chrome 159.0.8154.110. En /stage-b.html el Worker entregó una lectura parcial tras crecer la memoria una página. Los centinelas permanecieron intactos. Se destruyó deliberadamente el dispositivo del diagnóstico tras el tercer cuadro. El cuarto volvió a cargar la textura sin cambiar la fuente y se verificaron los cinco cuadros. No se probó una avería física ni el juego.
- `python tools/check.py` pasó 25 pruebas Python y 211 Node. `git diff --check` sin errores.

## PE-012 · Monitor y alcance de la prueba de compatibilidad

- [Revisión estática](reviews/PE-002.md) de la prueba de arranque 0.20.0 mediante zipfile y Get-FileHash sobre la copia local. Identificados puntos pendientes de despacho, sincronización, entrega de eventos y cierre. Sin compilar ni ejecutar el código de terceros.
- Desde la portada, abrir «Monitor de rendimiento» y ejecutar dos veces. La vista se actualiza por operación. El tiempo de cuadro incluye preparación, lectura y verificación. La memoria residente corresponde a las páginas del banco virtual. Los bytes de textura son datos en caché, no el uso total de VRAM.
- `python -m build.monitor` (comprobación local temporal, Chrome 159.0.8154.110). El primer intento pulsó antes de cargar el módulo. Se deshabilitó el botón hasta estar disponible. El segundo duplicó observaciones al conservar el observador anterior de la automatización. Tras desconectarlo, ambos anchos (1150 y 360 px) pasaron con cinco cuadros consecutivos, sin desbordamiento horizontal ni historial arrastrado. WASM creció de 192 a 256 KiB, lectura de 2 B y textura de 16 B. Se observó la segunda generación de dispositivo tras la pérdida controlada.
- `python tools/check.py` pasó 25 pruebas Python y 211 Node. Sin instalaciones ni datos comerciales.

## PE-012 · Señales entre Workers y revisión de operaciones PPU

- [Auditoría PPU](PPU_FIXTURE.md). Get-FileHash coincidió con el SHA-256 fijado. Con Python zipfile se comprobó que ppu_context.h, ppu_ops.h, ppu_memory.h y ppu_vmx.h coinciden con el ZIP 0.20.0. Revisión estática sin compilar ni ejecutar fuentes externas.
- Desde el monitor, pulsar «Probar sincronización». Dos Workers independientes usan 16 bytes compartidos y Atomics.waitAsync. Se comprueban publicación anterior a la espera y notificación posterior. Cada intento tiene memoria nueva y termina ambos Workers. No se comparte la memoria del núcleo WASM ni se implementan reservas PPU o servicios LV2.
- `node --test tests/sync-probe.test.mjs` pasó 3/3. `python tools/check.py` pasó 25 pruebas Python y 214 Node.
- `python -m build.sync` (automatización local temporal, Chrome 159.0.8154.110). La primera simulación omitió cabeceras de aislamiento del Worker y provocó un error de comunicación. Con las cabeceras del servidor, el Worker simulado sin respuesta agotó el plazo de 5 s y la página registró 56 pulsos de temporizador durante la prueba. Al reintentar con los módulos reales pasaron 2/2 señales. Una respuesta de prueba sin COEP mostró el aviso de aislamiento. No se cambió la configuración del servidor.
## PE-001 · Preparación del diagnóstico y la compilación

- `python tools/build_pe001.py` en Windows con Python 3.12.10 verificó el ZIP 0.20.0 y devolvió 2 por falta de entorno Linux en este proceso. El registro quedó excluido de Git. No se extrajeron fuentes ni se ejecutó CMake.
- [Auditoría preventiva y procedimiento](reviews/SEGURIDAD.md). La opción explícita `--build` reserva una carpeta por intento. Solo está prevista la biblioteca estática. Quedan pendientes la comprobación en Linux, la compilación y posteriormente la prueba de arranque.
- `python -m unittest discover -s tests -p test_build_pe001.py` pasó 5/5 con dependencias y fallos simulados. `python tools/check.py` pasó 30 pruebas Python y 214 Node. `git diff --check` sin errores.
## PE-018 y PE-021 · Transporte de audio y controles

- `node --test tests/audio.test.mjs tests/input.test.mjs` pasó 34 pruebas antes de añadir la de transiciones del Worker. La suite final `python tools/check.py` pasó 30 pruebas Python y 217 Node.
- `python -m build.media_probe` con automatización local temporal en Chrome 159.0.8154.110. Con recarga por temporizador se observaron siete bloques con faltantes (18,67 ms) en la cola de 2048 cuadros. Con notificación atómica pasaron cuatro ejecuciones de 48.000 cuadros (2048, 4096, 1024 y 2048 de capacidad), sin faltantes. El volumen de la prueba fue cero. No se comprobó la salida audible ni la latencia física.
- Se verificaron Cross con teclado automatizado, eje izquierdo, desconexión y reconexión de un mando simulado y estado neutro al abandonar la zona. Pendientes el mando físico y la conexión a cellPad y cellAudio. Sin archivos del juego.
## PE-033 y PE-030 · Versiones locales y cierre de memoria

- `node --test tests/storage.test.mjs tests/virtual-memory.test.mjs` pasó 28 pruebas antes de añadir el caso de copia excesiva. `python tools/check.py` pasó 30 Python y 224 Node. Se verificaron truncado, corrupción, errores de acceso, presión de memoria y liberación de observadores.
- `python -m build.slots` (automatización local temporal) abrió Chrome dos veces con un perfil de prueba. OPFS conservó la versión 2 y otra ranura vacía. Tras truncar la copia 2, se recuperó la versión 1. El banco gráfico alcanzó 128 KiB de 128 KiB y terminó con 0 KiB residentes sin observadores pendientes. Datos sintéticos únicamente. Pendiente conectar al runtime real.
## PE-001 y PE-004 · Automatización previa a Linux

- [Modos de construcción y comparación](UPSTREAM_INTEGRATION.md). Se revisaron CMake, la cabecera generada prevista y el veredicto del programa sintético. No se compiló ni ejecutó el upstream.
- `python tools/build_pe001.py --help` mostró los modos independientes. `python -m unittest discover -s tests -p test_build_pe001.py` pasó 8/8 con construcción y arranque simulados. El cierre efectivo del grupo de procesos sigue pendiente de Linux.
- `node tools/compare-ppu.mjs` registró 12 pasos del banco propio WASM. `node --test tests/compare-ppu.test.mjs` pasó 2/2 con controles de diferencias deliberadas. El adaptador C permanece sin compilar. No hay equivalencia nativa demostrada.
- `python tools/check.py` pasó 33 pruebas Python y 226 Node. Sin instalaciones ni archivos comerciales.
## PE-001 · Primer arranque nativo sintético aprobado

- Ubuntu 24.04.5 LTS en WSL 2, PS3Recomp 0.20.0 con SHA-256 fijado, GCC/G++ 13.3.0, CMake 3.28.3, SDL2 2.30.0. Se reinició solo la distribución. El primer aislamiento ocultó la carpeta de trabajo (226/NAMESPACE). Se habilitó esa carpeta dentro del espacio temporal privado.
- En una copia separada, `python3 -I tools/build_pe001.py --boot` como usuario sin privilegios, sin red, con /mnt inaccesible y controladores SDL de vídeo y audio dummy. Compilados libps3recomp_runtime.a y ps3recomp_boot_smoke. Se registraron 126 advertencias, entre ellas posibles argumentos nulos en códecs. Sin parches.
- Resultado del proceso 0 y veredicto [smoke] PASS. Los 11 marcadores aparecieron en orden, con hilo secundario y retorno, tres cuadros solicitados y presentados según el banco, tres llamadas vblank y estado invitado 39 esperado. Registros locales excluidos de Git en build/pe001/evidencia-bl_707y5/. Sin ejecución del juego, comparación WASM ni validación audiovisual física.
## PE-004 · Comparación del banco de control y revisión de avisos

- `node tools/compare-ppu.mjs --wsl` compiló el banco propio en Ubuntu como nobody y lo comparó con el módulo WASM existente en Node.js. Coincidieron 12/12 pasos y 790.080 bytes. `python -m build.compare_browser` (automatización temporal) repitió la comparación incluyendo Chrome 159.0.8154.110 con el mismo resultado.
- [Informe de comparación e inventario](reviews/PE-004.md). Revisadas 126 advertencias en 113 ubicaciones de PS3Recomp 0.20.0. Sin parches de terceros. Pendiente comparar una función upstream autorizada, no cubierta por el banco propio.
- `python tools/check.py` pasó 33 pruebas Python y 226 Node. Sin instalaciones, reinicios ni datos comerciales.
## PE-004 · Emscripten y primera función del contexto PPU

- Ubuntu 24.04 en WSL 2. Instalación desde el repositorio oficial noble/universe con `apt-get --no-install-recommends --no-remove install emscripten`. Emscripten 3.1.6, Clang 15 y Binaryen 108. dpkg --audit sin incidencias. La instalación emitió un aviso de secuencia de escape de Python en un script de benchmark del paquete.
- `python3 tools/build_cr_probe.py --build` ejecutado como nobody en una copia aislada sin red ni unidades Windows. [Prueba de ppu_cr_set_s64](reviews/PE-004.md) compilada desde el ZIP verificado. Resultados locales excluidos de Git en build/pe004-cr. No se modificó el WASM principal.
- `node build/check-cr.cjs` (automatización temporal en Chrome) confirmó 1024 coincidencias entre GCC, WASM y JS y rechazó la discrepancia deliberada del caso 1. `python tools/check.py` pasó 33 pruebas Python y 226 Node. Sin arranque web completo ni datos del juego.
## PE-004 y PE-030 · Secuencia traducida con memoria y registros

- `python3 tools/build_lift_probe.py --build` en Ubuntu sin red, sin acceso a las unidades Windows y con usuario sin privilegios. GCC y Emscripten compilaron cuatro instrucciones PPU propias traducidas por PS3Recomp 0.20.0 junto con el callback de vblank del smoke. Identificador de hilo simulado.
- `node build/check-lift.cjs` (automatización temporal de Chrome 159.0.8154.110) confirmó 40/40 casos y tres controles negativos. [Detalles, límites y reproducción](reviews/PE-004.md). Sin arranque web completo ni datos comerciales.
- `python tools/check.py` pasó 33 pruebas Python y 226 Node. Binarios y trazas en build/pe004-lift, fuera de Git.
## PE-015 · Despacho anidado con ELF sintético

- `python3 tools/build_chain.py --build` en Ubuntu aislado. El primer enlace de Emscripten rechazó las tres importaciones. Se declararon para el enlace y se verifica su lista exacta al instanciar. El primer ELF escribió la longitud en p_memsz y el cargador lo rechazó. Se corrigió el generador para modificar p_filesz sin relajar la validación.
- Node y `node build/check-chain.cjs` (prueba temporal de Chrome 159.0.8154.110) verificaron cuatro resultados nativos y cuatro rechazos controlados. Chrome rechazó además una instrucción alterada en memoria. [Alcance y reproducción](PAGED_MEMORY.md).
- `python tools/check.py` pasó 33 pruebas Python y 228 Node. Los artefactos quedaron en build/pe015, fuera de Git. Sin datos comerciales.

## PE-015 · Llamadas indirectas con servicios privados

- `python3 tools/build_chain.py --build` en Ubuntu aislado generó la referencia GCC y el módulo WASM. Tras completar la interfaz se copiaron el HTML y el módulo JS actualizados a build/pe015.
- `node build/check-calls.cjs` (control temporal en Chrome 159.0.8154.110) confirmó 4 casos directos, 11 indirectos, 7 rechazos y la detección adicional de un byte ELF alterado. [Alcance y reproducción](PAGED_MEMORY.md).
- `python tools/check.py` pasó 33 pruebas Python y 228 Node. Solo instrucciones sintéticas. Sin prueba de LV2 ni de arranque comercial.

## PE-015 · Trampolín acotado y servicios cooperativos

- `python3 tools/build_chain.py --build` en Ubuntu aislado con GCC y Emscripten. El traductor generó un salto diferido de 0x100a0 a 0x10090. Se actualizaron el HTML y el JS del diagnóstico en build/pe015 después de compilar.
- `node build/check-trampoline.cjs` (control temporal en Chrome 159.0.8154.110) confirmó 4 casos directos y 11 indirectos frente a GCC, 8 rechazos y detección de un byte ELF alterado. Solo en Chrome se verificaron los 8 pasos de dos trabajos cooperativos con TLS separado y señal de un consumo.
- `python tools/check.py` pasó 33 pruebas Python y 228 Node. `git diff --check` sin errores. [Límites y reproducción](PAGED_MEMORY.md). PE-031 sigue pendiente.

## PE-015 · Dos saltos diferidos y reanudación

- `python3 tools/build_chain.py --build` en Ubuntu aislado compiló GCC y WASM. GCC validó el límite de saltos y la recuperación del contexto. Tras completar la interfaz se actualizaron el HTML y el JS de build/pe015.
- `node build/check-trampoline.cjs` (control temporal en Chrome 159.0.8154.110) confirmó 4 casos directos y 11 indirectos frente a GCC, 10 rechazos de acceso y despacho, un ciclo acotado, una reanudación y tres intentos inválidos. Detectó también el byte ELF alterado. [Alcance y reproducción](PAGED_MEMORY.md).
- `python tools/check.py` pasó 33 pruebas Python y 228 Node. `git diff --check` sin errores. Prueba sintética con un solo punto de espera, sin LV2 real.

## PE-030 · Comparación nativa acotada

- Generación Node y GCC con los comandos de PAGED_MEMORY.md en copias temporales. `node build/check-pet.cjs` (temporal, Chrome 159.0.8154.110) confirmó 18 campos PET2 y 14 PET3 y rechazó un NID de referencia alterado. Sin archivos comerciales.

## PE-031 · Despacho del runtime para la llamada 147

- `python3 tools/build_lv2.py --build` en Ubuntu aislado y `node build/check-lv2.cjs` (control temporal en Chrome 159.0.8154.110) produjeron 79800000, -2147418109 y 79800000. El módulo WASM no importó funciones ni memoria externas. [Reproducción y límites](PAGED_MEMORY.md).
- Integración PE-030 y PE-031 con `python tools/check.py` aprobada, 33 Python y 228 Node. `git diff --check` sin errores. Los ensayos nativos y de Chrome son independientes de la suite.

## PE-031 · Hora, identificación de hilo y ejecución desde PET2

- Primera fase con `python3 tools/build_lv2.py --build` en Ubuntu aislado y `node build/check-clock.cjs` (temporal, Chrome 159.0.8154.110). GCC y Chrome verificaron hora controlada, ID 7, contexto sin registrar, rechazo de nanosegundos inválidos y recuperación tras CELL_ENOSYS.
- Segunda compilación con la secuencia integrada. GCC validó salidas y registros. `node build/check-integrated.cjs` abrió el diagnóstico de build/pe031 en Chrome. Pasaron nueve instrucciones, llamadas 145 y 147, escritura de 28 bytes, rechazo de código alterado y página de solo lectura. La identificación HLE se ejecutó antes de la secuencia PPU. [Reproducción y límites](PAGED_MEMORY.md).
- `python tools/check.py` aprobó 33 pruebas Python y 228 Node. Los ensayos GCC y Chrome son adicionales. `git diff --check` sin errores.

## PE-031 · Reserva y liberación con un programa PPC64 propio

- `python3 tools/build_memory.py --build` en Ubuntu aislado generó el ELF, tradujo sus dos funciones y verificó dos resultados 42 con GCC. Se comprobaron EINVAL para tamaño cero y doble liberación y ENOMEM para el límite del adaptador.
- `node build/check-alloc.cjs` y `node build/check-alloc-negative.cjs` (controles temporales, Chrome 159.0.8154.110) verificaron dos ejecuciones en la misma instancia, devolución de 64 KiB por ejecución, rechazo del acceso posterior y detección de un byte de código alterado. [Reproducción y límites](PAGED_MEMORY.md).
- `python tools/check.py` pasó 33 pruebas Python y 228 Node. `git diff --check` sin errores. Binarios locales fuera de Git.

## PE-031 · Reservas simultáneas y carga directa de demo.elf

- `python3 tools/build_memory.py --build` en Ubuntu aislado y `node build/check-alloc.cjs` en Chrome 159.0.8154.110 validaron primero las reservas de 64 KiB y 1 MiB, su aislamiento y reutilización.
- La primera carga directa rechazó el segmento RW de 8/68 bytes frente a los 4/64 previstos. LLD alineó .branch_lt a 8 bytes. Se declararon el relleno y BSS explícitos, con validación de ambos PT_LOAD al enlazar.
- Nueva compilación con GCC (dos resultados 42) y `node build/check-direct.cjs` (control temporal de Chrome). Dos ejecuciones directas sin PET2 con resultado 42 y memoria devuelta. Se rechazaron seis alteraciones de código, entrada, permisos RX y RW, tamaño y TOC. [Reproducción y alcance](PAGED_MEMORY.md).
- `python tools/check.py` aprobó 33 pruebas Python y 228 Node. `git diff --check` sin errores.

## PE-030 · Carga ELF de dos programas propios

- `python3 tools/build_memory.py --build` en Ubuntu aislado generó demo.elf y file.elf. Node cargó entradas 0x10000 y 0x40000 con código de 84 y 72 bytes y datos de 64 y 184 bytes. Rechazó seis mutaciones de entrada, permisos, solapamiento, tamaño y desplazamiento.
- `node build/check-files.cjs` temporal en Chrome comprobó dos ejecuciones del programa de memoria y rechazo de código alterado. El segundo programa solo se cargó en esta fase.

## PE-033 · Archivos desde la PPU

- `python3 tools/build_memory.py --build` en Ubuntu aislado y `node build/check-files.cjs` temporal en Chrome 159.0.8154.110. demo.elf devolvió 42 dos veces y file.elf leyó EMPI con las llamadas 801, 802 y 804. Se verificaron archivo ausente y descriptor cerrado. [Límites y reproducción](STORAGE_FIXTURE.md).
- Node ejecutó runFiles con los resultados locales y rechazó una instrucción modificada en una copia de file.elf. `python tools/check.py` pasó 33 pruebas Python y 228 Node. `git diff --check` sin errores.

## PE-033 · Lectura PPU bajo demanda

- `python3 tools/build_memory.py --build` en Ubuntu aislado y `node build/check-files.cjs` temporal en Chrome 159.0.8154.110 verificaron dos descriptores, siete llamadas PPU, lectura parcial, archivos ausentes y cierre. Tras actualizar file-run.mjs se repitió Chrome para comprobar dos bloques de 65.536 y 4 bytes y los tres orígenes de seek.

## PE-006 · Dos dibujos desde un programa PPC64

- `python3 tools/build_triangle.py --build` en Ubuntu aislado validó dos paquetes de nueve palabras con GCC. `node build/check-triangle.cjs` temporal abrió Chrome 159.0.8154.110 y comprobó 283.976 píxeles en dos lienzos. Se revisó la captura local build/triangle.png. [Reproducción y alcance](PAGED_MEMORY.md).
- Integración de PE-033 y PE-006 con `python tools/check.py` aprobada, 33 Python y 228 Node. `git diff --check` sin errores. Los binarios y la captura quedan fuera de Git.

## PE-006 · Cubo 3D desde la PPU

- `python3 tools/build_triangle.py --build --cube` en Ubuntu aislado y `node build/check-cube.cjs` temporal en Chrome 159.0.8154.110. GCC y WASM verificaron ocho vértices. Se comprobó la captura de tres caras, profundidad y textura del VFS. El contador de requestAnimationFrame mostró 144 FPS en un intervalo corto. No mide tiempo GPU ni rendimiento de un juego.
- Servir con `python3 -m http.server 8100 --bind 127.0.0.1 --directory build/pe006-cube` y abrir http://127.0.0.1:8100/. Finalizar con Ctrl+C. La PPU genera las posiciones. El navegador arma los índices de las caras y las matrices. WebGPU ejecuta shaders WGSL propios.

## PE-021 · Controles enviados a la PPU

- `python3 tools/build_triangle.py --build --cube` verificó con GCC la acumulación de seis ejes en dos llamadas. `node build/check-controls.cjs` temporal en Chrome 159.0.8154.110 verificó desplazamiento, órbita, rueda, pausa, reinicio y palancas simuladas. Se inspeccionó build/cube.png. Mando físico pendiente. [Uso y límites](INPUT_FIXTURE.md).
- Regresión con `python3 tools/build_triangle.py --build` y `node build/check-triangle.cjs` temporal, 283.976 píxeles comprobados. `python tools/check.py` pasó 33 pruebas Python y 228 Node. `git diff --check` sin errores.

## PE-006 · FIFO NV4097 generado por PPU

- Se cotejaron SET_COLOR_CLEAR_VALUE, CLEAR_SURFACE, SET_BEGIN_END y DRAW_ARRAYS con libs/video/rsx_commands.h del ZIP fijado. La PPU escribe nueve palabras big-endian desde TOC+36. El lector fifoPlan existente controla el borrado y el intervalo de dibujo de WebGPU. Los vértices y shaders siguen siendo propios.
- `python3 tools/build_triangle.py --build` en Ubuntu aislado confirmó dos paquetes de 18 palabras con GCC. `node build/check-rsx.cjs` temporal en Chrome 159.0.8154.110 verificó 283.976 píxeles.

## PE-014 · Transferencia y operaciones de una SPU

- La prueba adicional usa las cabeceras verificadas de PS3Recomp 0.20.0. No modifica la revisión PE-016. Primer enlace fallido por dependencias de memoria, vigilancia y sincronización. Se aislaron en el adaptador. Usa memoria preasignada, desactiva trazas y observadores y sustituye bloqueos y coherencia por funciones sin efecto para una sola SPU. Un intento de paginación provoca un fallo explícito.
- El primer control negativo devolvió 5. El runtime descarta un PUT de más de 16 KiB con estado cero antes de validar el tamaño y filtra escrituras en la primera página. Se trasladaron las direcciones a la segunda página y se verificó que el rango completo permaneciera intacto. El GET que excede el almacén local devuelve -1.
- `python3 tools/build_dma.py --build` en Ubuntu aislado pasó GCC y generó WASM. Se añadió la página al generador y se copió en build/pe014-dma. Servir con `python3 -m http.server 8101 --bind 127.0.0.1 --directory build/pe014-dma`, abrir http://127.0.0.1:8101/ y detener con Ctrl+C.
- `node build/check-dma.cjs` temporal en Chrome 159.0.8154.110 verificó 12 componentes con referencia JS y dos límites. GET de 32 bytes, helpers escalares de suma y XOR de cuatro componentes y PUT de 16 bytes. No hay decodificación de binarios SPU, ejecución concurrente ni prueba de SIMD acelerado.
- `python tools/check.py` aprobó 33 pruebas Python y 228 Node. `git diff --check` sin errores.

## PE-014 · Comunicación PPU y SPU en el cubo

- `python3 tools/build_triangle.py --build --cube` en Ubuntu aislado. GCC verificó dos trabajos, 24 coordenadas transformadas y rechazo de solicitudes repetidas y antiguas. `node build/check-controls.cjs` temporal en Chrome 159.0.8154.110 verificó que los controles siguen funcionando al ejecutar el intercambio por cuadro.
- La llamada privada de la PPU usa un número de solicitud, uno de finalización y un acuse en TOC+160, +164 y +168. El adaptador copia datos a la memoria de prueba del MFC. GET de 192 bytes, suma vectorial en punto fijo, PUT de 96 bytes y publicación del resultado en TOC+176. Una sola SPU síncrona. Sin ejecución paralela ni decodificación de programas SPU.

## PE-006 · Cubo combinado PPU, SPU y FIFO

- `python3 tools/build_triangle.py --build --cube` y `node build/check-combined.cjs` temporal en Chrome 159.0.8154.110. GCC validó el FIFO. En Chrome se probaron controles y mando simulado. Con giro pausado el centro horizontal de los píxeles opacos pasó de 512,4 a 554,7 al pulsar D. La captura local build/combined.png mostró 426 trabajos y 138 FPS en una muestra breve. [Reproducción y límites](INPUT_FIXTURE.md).
- Regresión con `python3 tools/build_dma.py --build` y `node build/check-dma.cjs` (12 componentes y dos límites), `python3 tools/build_triangle.py --build` y `node build/check-rsx.cjs` (283.976 píxeles). `python tools/check.py` aprobó 33 Python y 228 Node. `git diff --check` sin errores.

## PE-014 · Procesamiento paralelo de vértices

- `python3 tools/build_triangle.py --build --cube` en Ubuntu aislado. `python tools/serve.py --cube --port 8100` sirve el directorio de diagnóstico con COOP y COEP. Abrir http://127.0.0.1:8100/parallel.html y detener con Ctrl+C. La página principal conserva la versión síncrona.
- `node build/check-parallel.cjs` temporal en Chrome 159.0.8154.110. Una PPU en Worker comparte entradas y resultados por SharedArrayBuffer y Atomics con dos Workers de cuatro vértices. Cada uno usa memoria WASM privada y los ayudantes DMA y vectoriales del proyecto. La PPU espera dos acuses antes de continuar. Se verificó el límite de espera al omitir el segundo Worker.
- 256 cuadros, 6.144 componentes idénticas al camino síncrono. Una muestra de 81,16 ms con Workers frente a 54,59 ms síncronos sin inicialización. El coste incluye comunicación y comprobaciones. No se presupone una aceleración ni se emulan dos procesadores SPU completos.

## PE-006 · Microcódigo sintético NV40 a WGSL

- Se cotejaron formatos y campos con rsx_vp_decompiler.c, rsx_fp_decompiler.c y rsx_test_programs.h del ZIP fijado. La prueba temporal probe-shaders.py compiló en Ubuntu aislado un generador con esa cabecera para contrastar los vectores sintéticos. Sin archivos comerciales.
- Se admiten hasta tres MOV de vértice desde v0, v3 y v8 con selección de canales y escritura completa. Un fragmento incondicional MOV desde COL0 o TEX desde TC0 a la unidad 0 devuelve r0. Los demás formatos se rechazan. El diagnóstico es independiente del cubo.
- `python tools/serve.py` y http://127.0.0.1:8080/rsx-wgsl.html permiten reproducir la prueba. `python build/run-gpu.py` temporal en Chrome verificó 12.288 píxeles de tres imágenes RGBA8 de 64 por 64, el cubo síncrono y la prueba de Workers con el servidor del proyecto. Segunda muestra de 71,73 ms frente a 44,74 ms síncronos para 256 cuadros. Captura local build/rsx-wgsl.png.
- `python tools/check.py` pasó 33 pruebas Python y 232 Node con cuatro pruebas nuevas. `git diff --check` sin errores.

## Fase 1 · PE-037 a PE-043

- python -B tools/inspect_elf.py --headers sobre EBOOT.BIN confirmó SELF y ocho cabeceras. Inventario por extensiones sin ELF independiente. Arranque detenido antes de cargar. Ver [informe](PHASE1.md).
- python -B tools/audit_sources.py --dir build/pe001 devolvió 1 por ausencia de ambos ZIP de ports. PS3Recomp 0.20.0 coincidió con el registro. PE-038 y PE-039 quedan parciales.
- python -B -m unittest discover -s tests -p test_inspect_elf.py pasó 14 pruebas. node --test tests/ps3-elf.test.mjs falló inicialmente en el caso de duplicados porque el segundo NID era cero. Tras escribir dos NID iguales en el ejemplo pasaron ambas pruebas.
- python tools/check.py pasó 34 pruebas Python y 234 Node, sin omisiones en Node. git diff --check sin errores. Sin ejecución del juego, compilación, instalación ni publicación.

## PE-048 y PE-049 · Registros y reservas en el diagnóstico ELF

- PE-048. Dispatcher admite como tercer argumento {gprBits:64}. Usa 32 GPR BigUint64Array y devuelve BigInt sin signo. Admite enteros seguros de JS o BigInt desde -2^63 hasta 2^64-1. El llamador interpreta el signo de resultados de 32 bits antes de ampliarlos. Se conservan la pila opcional, TOC, TLS y la instantánea del llamador. El modo predeterminado de 32 bits y ABI v1 siguen intactos.
- PE-049. VirtualMemory.createReservation() crea una reserva independiente por participante. load32/store32 y getLine/putLine comparten vigilancia de líneas de 128 bytes legibles. Las escrituras completadas invalidan reservas solapadas incluso si se restituyen los datos. Cada intento condicional consume la reserva. Usar clear() al abandonar un intento. El modelo exige que coincidan dirección y tamaño. Un solo propietario ordena las operaciones. No verifica atomismo real entre Workers ni ejecuta instrucciones de PS3.
- web/elf-probe.mjs incluye 32 comprobaciones con datos propios. Se probó la función desde Node, sin sesión de navegador ni archivos comerciales.
- node --test tests/dispatch.test.mjs tests/elf-loader.test.mjs tests/context-rsx.test.mjs pasó 36 pruebas. node --test tests/virtual-memory.test.mjs tests/elf-loader.test.mjs pasó 34. Tras añadir la comprobación de OPD de 64 bits, python tools/check.py pasó 34 pruebas Python y 239 Node. git diff --check sin errores.

## PE-050 y PE-051 · Memoria de invitado y SIMD128

- PE-050. VirtualMemory.wasm32Imports() valida palabras alineadas de cuatro bytes. Interpreta i32 firmado como patrón de dirección de 32 bits y rechaza i64 negativo o superior a 0xfffffffc antes de convertirlo a Number. Se mantiene el orden big-endian, los permisos y la invalidación de reservas. La cadena PPU, el cubo, el Worker paralelo, el lector de archivos y el triángulo usan el puente. Se conservaron las restricciones por importación. Solo se adapta el acceso desde JavaScript, sin cambiar ABI v1 ni el runtime nativo.
- node --test tests/virtual-memory.test.mjs tests/elf-loader.test.mjs pasó 36 pruebas en la primera ronda. Se añadió después un módulo Wasm propio que reexporta dos funciones importadas para verificar la conversión real de i32 e i64. Se comprobó la última palabra con una página residente de 64 KiB.
- PE-051. web/elf.html muestra el modo de cálculo del Worker. Un módulo propio sin importaciones carga dos vectores, suma cuatro enteros de 32 bits y escribe el resultado. Se comparan la ruta escalar y valores esperados independientes. La conversión por componente separa el orden de bytes del invitado del de Wasm. Si el motor no valida el módulo se informa la ruta escalar. Si falla tras validarse se propaga el error.
- node --test tests/simd-probe.test.mjs pasó 2 pruebas. La importación local de web/elf-worker.mjs en Node con postMessage simulado devolvió 32 verificaciones ELF y [0, 2147483648, 2147483647, 287454020] en i32x4.add. No mide rendimiento, equivalencia VMX completa ni soporte de todas las instrucciones SSE o AVX.
- python tools/check.py pasó 34 pruebas Python y 244 Node sin omisiones. node --check pasó en ppu-chain, cube, file-run y parallel-worker. git diff --check sin errores. Sin ejecutar demos externas, navegador ni juego.

- PE-043 · Selector local conectado al cargador. node --input-type=module con inspectDisc y openAsBlob verificó la reserva virtual con cabeceras SELF en lectura. Arranque bloqueado. python tools/check.py pasó 34 pruebas Python y 246 Node. node --check web/main.mjs y git diff --check correctos. Sin sesión de navegador.

## PE-052 a PE-057 · Diagnóstico CPU integrado en web/elf.html

- Dispatcher de 64 bits conserva FPR y VMX por llamada. web/ppu-ops.mjs procesa palabras individuales de prueba y operaciones vectoriales por nombre. Operaciones simples mediante Math.fround tras el cálculo JS. La precisión completa de PowerPC, las excepciones y el flujo de instrucciones quedan pendientes. ABI v1 intacto.
- web/simd-probe.mjs compara cinco operaciones Wasm con referencias escalares y VMX, cruce de páginas y acceso al límite de 32 bits. web/coherence.mjs coordina dos Workers reales con roles simulados, reserva por versión y publicación atómica en una línea independiente de VirtualMemory. Sin integración con un procesador SPU comercial.
- node --test tests/simd-probe.test.mjs pasó 6 pruebas. python tools/check.py pasó 34 Python y 250 Node sin omisiones. Manifiesto de 198 rutas únicas presentes. git diff --check correcto.
- El primer lanzamiento de Chrome en el entorno restringido falló al iniciar Crashpad. Se repitió fuera de ese entorno con aislamiento del navegador activo. python -B build/phase2-browser.py (control local temporal) sirvió web/elf.html con tools/serve.py. Para repetir manualmente usar python tools/serve.py y el botón Ejecutar prueba en /elf.html.
- Ronda final de tres ejecuciones por navegador. Chrome 159.0.8154.113 registró 189, 175 y 141 reintentos. Edge 159.0.4402.78 registró 285, 310 y 180. Cada ejecución pasó 32 controles ELF y cinco operaciones SIMD128, obtuvo 768 con 256 incrementos de 1 y 256 de 2 y conservó los otros 124 bytes. El número de reintentos varía con la planificación. Sin archivos del juego.

## PE-058 a PE-064 · Arranque local controlado

- node --input-type=module con inspectDisc sobre la copia local leyó metadatos y cabeceras del SELF. Dos segmentos y 10112 KiB virtuales. El inventario por nombre no encontró ELF independiente en la carpeta. Imposible inferir cobertura o NID reales desde las cabeceras.
- En el selector Archivos de index.html solo el ELF propio de src/platform/memory_demo.s con huella completa coincidente admite el recorrido JS de 17 instrucciones. La carpeta de disco nunca habilita ejecución. El diagnóstico usa dos servicios acotados y no mide cobertura de PS3Recomp. Los demás ELF compatibles se inspeccionan en memoria temporal.
- node --test tests/ps3-elf.test.mjs tests/disc.test.mjs pasó 14 pruebas. python -B build/phase3-browser.py (control temporal) falló en el entorno restringido. Al repetir con perfiles temporales en Chrome y Edge, build/pe031-memory/demo.elf devolvió 42, servicios 348 y 349 y memoria liberada. Una variante con el último byte alterado en memoria fue rechazada en ambos. python tools/check.py pasó 34 pruebas Python y 252 Node. Manifiesto de 199 rutas presentes y únicas. git diff --check correcto.

## PE-065 a PE-070 · Entrada local y prueba de archivos

- Lectura estática con zipfile del manifiesto installer/infamous.toml (US 0d49cbc). La región coincide, pero el port espera un ELF identificado por huella, tablas PPU, importaciones, módulos SPU y recursos. Empire sigue limitado a inspección de SELF y ELF y dos programas propios por huella. No hay traducción registrada del juego.
- python -I -B con os.walk y hashlib sobre candidatos locales de C por nombre y cabecera. Ninguno de 13 ELF PPC64 coincide con las dos huellas del manifiesto. Se omitieron rutas protegidas, de sistema, local, references y enlaces. 38 errores de acceso. No es una búsqueda exhaustiva.
- node --input-type=module con inspectElfFile sin permiso de ejecución. Fallaron inicialmente nueve muestras PPC64 por TOC, TLS vacío o parámetros. Tras admitir TOC desplazado solo en inspección, TLS sin datos y parámetros vacíos o con relleno específico, las nueve cargaron y liberaron memoria. Entre 16 y 52 importaciones por muestra. Se rechazó una muestra de otro formato. Tras añadir oris, std y stdu se detectaron siete palabras antes del primer salto en las nueve. Ninguna muestra externa fue ejecutada.
- La primera aserción de informe exacto no incluía los nuevos campos de memoria y diagnóstico. Se amplió para verificarlos. python tools/check.py pasó 34 Python y 255 Node. python -B build/phase4-browser.py (control temporal) probó en Chrome y Edge el selector Archivos de index.html. demo.elf devolvió 42 en 17 instrucciones (192 KiB residentes de pico). file.elf ejecutó 38 instrucciones con dos descriptores, posicionamiento, lectura y cierre (128 KiB de pico en memoria invitada). Ambos liberaron mapas. Una variante alterada se rechazó. git diff --check correcto.

## PE-071 a PE-075 · Flujo PPU limitado a pruebas propias

- Se reemplazó el salto fijo por cálculo de destinos. Solo se admiten para ejecución las dos huellas propias. El diagnóstico estático no determina cobertura total y se detiene ante instrucciones no reconocidas. node --input-type=module con inspectElfFile detectó uno o dos destinos de llamada en cada una de nueve muestras PPC64 sin ejecutarlas. Se liberó la memoria y se rechazó el archivo de formato distinto.
- La primera prueba de add. reutilizaba el destino de subf y falló. Al separar los registros se verificaron ambos resultados. node --test tests/ppu-flow.test.mjs tests/simd-probe.test.mjs tests/ps3-elf.test.mjs pasó 19 pruebas antes del caso adicional de bucles y llamadas indirectas.
- python -B build/phase4-browser.py (control local temporal) pasó en Chrome y Edge. demo.elf recorrió dos funciones en 17 instrucciones y devolvió 42. file.elf completó 38 instrucciones y cerró dos archivos. Variante alterada rechazada en ambos. La ampliación posterior del análisis estático se verificó en Node.
- python tools/check.py pasó 34 Python y 261 Node. Manifiesto de 201 rutas únicas presentes. git diff --check sin errores. Sin ejecución del juego.

## PE-076 a PE-082 · Distrito puerto

- python tools/serve.py y /district.html. Escena de diagnóstico propia con 402 triángulos y cinco lotes al activar sombras. BC1 lineal sin mipmaps. La generación WGSL usa la IR del laboratorio. Sin traducción completa de RSX ni ejecución de inFAMOUS.
- python -B build/district-test.py (control local temporal) en Chrome 159.0.8154.113 y Edge 159.0.4402.78. Se corrigió la proyección de sombras fuera de la plataforma. Resultado final en ambos motores a 640 × 400 con cámara inicial a 28 grados, 74379 píxeles de escena y 4304 oscurecidos por las sombras. Comparación adicional al apagar sombras y mover la cámara a 180 grados. Captura local build/distrito-puerto.png.
- node --test tests/phase4.test.mjs pasó cinco pruebas. python tools/check.py pasó 34 Python y 266 Node. git diff --check sin errores.

## PE-083 a PE-096 · Verificación local

- python -I -B en lectura secuencial de 978 archivos, 7381270861 bytes sin vacíos ni cambios de tamaño o fecha observados. Sin referencia externa para acreditar integridad. node --input-type=module con inspectDisc verificó 11 índices PSARC y el perfil BCUS98119. SELF sigue bloqueando la ejecución del juego. No se guardaron archivos ni rutas de la copia.
- web/boot-services.mjs limita el diagnóstico a seis NID con sus dependencias y tres operaciones de sincronización modeladas. No reproduce el planificador de PS3. Registro en memoria de la página. Las ranuras solo persisten ángulo, textura y sombras del distrito por origen del navegador.
- python -B build/phase5-browser.py (control temporal) pasó en Chrome y Edge con perfiles temporales. Ambos ELF propios correctos, variante alterada rechazada, registro de bloqueo, pausa, teclado, Gamepad API simulada, guardado tras recarga y reinicio. Audio offline verificó distribución izquierda, centro y derecha. Solo salida estéreo. En ambos motores 74379 píxeles de escena y 4304 oscurecidos. El monitor mide cuadros dibujados bajo demanda y bytes de mallas y textura, no rendimiento comercial. Captura local build/fase5.png.
- python tools/check.py pasó 34 pruebas Python y 273 Node sin omisiones. Manifiesto de 208 rutas presentes y únicas. git diff --check correcto.
