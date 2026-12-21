# PE-013 · Puente upstream 0.20.0 (v0.0.8)

## Evidencia de esta versión
- Se inspeccionó la copia del ZIP fijado `ps3recomp-master.zip`, versión CMake 0.20.0. No se modificó el ZIP ni los ports 0.11.0.
- `tools/make_smoke_elf.py` generó 12.304 bytes de ELF sintético y 15.402 bytes de cabecera `ppu_recomp.h` (SHA256 `ff335acef3e0e3c7bd83b526753e872a6767fa9aab11bceab8b3a7f8800e639c`). `tools/gen_hle_nids.py --all` generó 1.244 entradas de 93 módulos. No se ejecutaron esos handlers.
- La configuración nativa CMake en Linux con `PS3RECOMP_ATRAC_LGPL=OFF` y `PS3RECOMP_BUILD_TESTS=OFF` falló por SDL2 no encontrado. No se instaló nada. No hay `emcc` en PATH. El smoke completo no se compiló ni ejecutó.
- Nuestro inspector estricto rechaza el ELF sintético upstream: PT_LOAD 0 tiene offset 0x1000, dirección 0x10000 y alineación declarada 0x10000; no son congruentes. PT_LOAD 1 debe revisarse también. No se relajó la validación ni se modificó el generador. Tratar como discrepancia de fixture/loader a investigar, no como prueba de incompatibilidad del juego.
- **Primer puente real:** `tools/upstream_probe.py` invoca el generador upstream y compila nuestra sonda contra su cabecera sin copiarla al proyecto. El ejecutable nativo y el WASM freestanding (Clang) coinciden con un oráculo JS independiente en 45 combinaciones (9 casos x 5 semillas). El caso 9 verifica un trap en WASM ante una ruta lenta no implementada. No se ejecuta `smoke_recomp.c`, PPU real ni juego. No se demuestra atomicidad entre hilos: la sonda es monohilo.

## Reproducción
Desde la raíz de Project Empire, con Python, Clang y wasm-ld, Node 20+ y un compilador/linker nativo configurado:

```powershell
python tools/upstream_probe.py --source references/ps3recomp-master
```

El script ejecuta código fuente local de confianza, genera archivos temporales y los elimina al finalizar. No instala herramientas. En Windows se requiere un toolchain nativo funcional para Clang; si falla, registrar el error o probar WSL2 con autorización. La opción `--emcc` intenta además compilar el mismo subconjunto con Emscripten instalado; esa opción NO ha sido validada en este entorno. No equivale a portar el runtime completo ni a ejecutar en navegador.

Para el smoke completo, ejecutar desde una terminal Linux/WSL con dependencias autorizadas, en una copia local de upstream:

```sh
cmake -S . -B build/empire-native -DPS3RECOMP_BUILD_TESTS=OFF -DPS3RECOMP_ATRAC_LGPL=OFF
cmake --build build/empire-native --target ps3recomp_boot_smoke --parallel 2
./build/empire-native/ps3recomp_boot_smoke build/empire-native/smoke/smoke.elf
```

`ps3recomp_boot_smoke` se declara solo bajo `if(UNIX)` y con Python encontrado. No prometer ese target en CMake nativo Windows. ATRAC desactivado usa un stub upstream que falla al abrir audio ATRAC; no es solución para el juego completo. No ejecutar binarios descargados; compilar desde fuente auditada. Para Emscripten, empezar por la sonda, no por el CMake completo.

## Matriz inicial de incompatibilidades
| Ruta upstream | Hallazgo observado | Propuesta / puerta de aceptación |
|---|---|---|
| `CMakeLists.txt` | SDL2 requerido fuera de Windows; smoke solo UNIX; C17/C++20 | baseline Linux/WSL; aislar target web mínimo; no tratar UNIX de Emscripten como POSIX completo |
| `runtime/ppu/ppu_loader.cpp`, `runtime/memory/vm.h` | Reserva, protección de páginas, señales, mapa guest y VM host | traducir direcciones mediante memoria lineal o páginas explícitas; preservar null, MMIO, límites; pruebas de accesos inválidos |
| `tools/ppu_lifter.py` / cabecera generada | `vm_base`, accesos inline y caminos lentos, atomics, TLS y tabla de funciones | sonda 0.0.8 valida subset monohilo; luego verificar layout ABI, rutas lentas, despacho y coherencia |
| `runtime/spu/spu_helpers.h` | SIMD SSE4.1/AVX2, NEON y alternativas escalares | empezar con `SPU_SCALAR_HELPERS` / `SPU_SCALAR_INT` donde aplique; comparar con referencias antes de wasm SIMD128 |
| `libs/spurs/cellFiber.c`, `runtime/platform/host_fiber.h` | Windows fibers, ucontext y opción AArch64 | diseñar scheduler/cooperación compatible con web; probar yield/resume y no bloquear hilo UI; no simular éxito |
| `libs/input`, `libs/audio` | SDL2 fuera de Windows; WASAPI en Windows | evaluar SDL de Emscripten, Gamepad y Web Audio; medir latencia y permisos de autoplay |
| `libs/video`, `CMakeLists.txt` | D3D12, Metal y Vulkan opcional; HLSL y traducción SPIR-V/MSL | backend WebGPU aislado y traducción de shaders; comparación de FIFO y píxeles |
| `libs/filesystem`, `runtime/ppu/ppu_fs.cpp` | HLE filesystem nativo | adaptar a VFS con operaciones asincrónicas y errores PS3; no entregar assets |
| `third_party/at3_standalone` | LGPL-2.1 según CMake y README de tercero | revisar licencias antes de distribución; mantener separados los componentes |

## Siguiente gate (Codex)
1. PE-001: baseline smoke completo en Linux/WSL, documentar stdout, stderr, código de salida y versión; resolver SDL2 con permiso del usuario. No corregir la alineación a ciegas.
2. PE-002: Claude revisa memoria/ABI, fibras y mapa de direcciones. No editar simultáneamente la sonda.
3. PE-004: emcc sobre la sonda, reproducir los 45 casos y trap, luego elegir una función levantada aislada con dependencias explícitas. Nada de stubs que reporten éxito sin semántica.
4. PE-012: probar en navegador real el lanzador y exportar informe.
5. Mantener separado el upstream 0.20.0 de cada port 0.11.0. No sustituir runtime hasta validar ABI, NIDs, memoria y permisos.

## Distribución
El ZIP de Empire solo incluye nuestra sonda y documentación; no contiene `ppu_recomp.h`, ELF upstream, NID generado, ejecutables de prueba ni código del juego. El usuario aporta el repositorio de referencia. La raíz de upstream declara MIT; revisar licencias de terceros y de cada port antes de publicar. No se asigna licencia a nuestro código sin decisión del propietario.

## PE-004 · Preparación de Emscripten

Ejecutar desde la raíz con Python y Node. Los dos primeros comandos funcionan sin SDK.

```powershell
python tools/plan_emcc.py
node tools/verify-wasm.mjs
```

El plan muestra argumentos para los perfiles escalar y SIMD128. Ambos compilan el núcleo C17 propio y su prueba PPU sintética. Comparten la lista de exportaciones de tools/build_wasm.py. El verificador comprueba la interfaz del binario existente, ausencia de importaciones del anfitrión, lecturas big-endian, enteros de 64 bits, límites y suma de 8.192 operaciones. La inicialización de cada instancia se comparte entre las pruebas básicas, la medición de memoria y la integración en Worker.

Cuando exista un SDK activo, ejecutar `python tools/plan_emcc.py --build`. El script compila en un directorio temporal y comprueba ambos resultados antes de guardarlos en build/pe004/scalar.wasm y build/pe004/simd128.wasm. Conserva web/wasm/empire.wasm. Según la [guía de compilación](https://emscripten.org/docs/compiling/Building-Projects.html), los módulos independientes sin entrada necesitan inicialización. El verificador exige _initialize en los nuevos perfiles y el adaptador la invoca una vez por instancia cuando existe.

La [opción SIMD128](https://emscripten.org/docs/porting/simd.html) habilita vectorización. Falta comprobar qué instrucciones se generan realmente. Conservar la vía escalar como referencia para SSE4.1 y probar operaciones AVX2 de 256 bits como dos vectores de 128, verificando las permutaciones entre mitades. No pasar banderas x86 al compilador web.

Esta preparación evita SDL2, bibliotecas gráficas nativas, pilas ucontext y reservas mmap. Los generadores se ejecutarían en el anfitrión. Quedan pendientes la compilación con emcc, la equivalencia nativa y la selección de una función autorizada de referencia. Véase [PE-002](reviews/PE-002.md).
## PE-001 · Modos de arranque preparados para Linux

Usar una copia aislada con el ZIP fijado y sin datos del juego. Cada invocación crea su propio directorio en `build/pe001/run-*`. Elegir un solo modo según la autorización disponible. Los modos de construcción repiten la comprobación de dependencias y no reutilizan ejecutables de intentos anteriores.

| Comando | Alcance |
|---|---|
| `python3 tools/build_pe001.py` | Verificar el ZIP y consultar dependencias sin compilar. |
| `python3 tools/build_pe001.py --build` | Configurar y construir solo la biblioteca. |
| `python3 tools/build_pe001.py --smoke` | Construir también ps3recomp_boot_smoke, incluido el paso de generación de archivos. No ejecutar el binario resultante. |
| `python3 tools/build_pe001.py --boot` | Construir y ejecutar exclusivamente la prueba sintética generada en ese intento. |

Se comprueba que existan el binario ejecutable, la cabecera generada, la tabla NID y el ELF con cabecera PPC64 big-endian. Esta comprobación de formato no resuelve la discrepancia de alineación documentada en PE-002. No se aplica ningún parche. La configuración tiene 300 s, cada construcción 1800 s y la prueba 60 s. El límite se aplica al grupo de procesos. Salidas 0 para éxito del modo elegido, 1 para fallo, 2 para entorno pendiente o argumentos incorrectos y 124 para tiempo agotado.

Revisar `pe001.log` y, solo en modo de ejecución, `boot.log`. El arranque requiere salida 0, una línea exacta `[smoke] PASS` y ninguna marca de fallo. Los registros permanecen en la carpeta local ignorada. Construir y ejecutar código externo requiere autorización. El límite de tiempo no proporciona aislamiento.

## PE-004 · Preparación de una comparación de control

`node tools/compare-ppu.mjs` ejecuta únicamente el WASM propio ya incluido. La opción explícita `--native` requiere Linux, autorización para compilar y ejecutar, y un compilador C17. Compila el mismo banco de Empire en un directorio temporal y contrasta 12 pasos con el WASM existente. Ambos reciben el mismo vector de operaciones. La herramienta informa de la primera diferencia o falla si falta parte de la traza.

Cada paso registra el estado, 32 GPR y CIA, LR, CTR, CR y XER en palabras big-endian de 64 bits, seguidos por los 65.536 bytes del banco de memoria. Incluye dos fallos previstos que no deben cambiar el estado. El lado WASM usa Node. La prueba no ejecuta el navegador ni compara una función levantada de PS3Recomp. Para cerrar PE-004 se necesita todavía la referencia PE-001, una función autorizada, el SDK y resultados nativos y web reproducibles.
