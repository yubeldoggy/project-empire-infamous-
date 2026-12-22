# PE-030 y PE-015 · Memoria por páginas y llamadas sintéticas

Estos módulos JavaScript son independientes de la arena WASM ABI 1. El navegador no los carga automáticamente. Para repetir el ejemplo con Node desde la raíz del proyecto, ejecutar `node --input-type=module` con el siguiente código por entrada estándar.

```js
import { VirtualMemory, PAGE } from './web/virtual-memory.mjs';
const vm = new VirtualMemory();
vm.map(0x10000, 2 * PAGE);
console.log(vm.stats);
vm.write32(0x1fffe, 0x12345678);
console.log(vm.stats, vm.read32(0x1fffe).toString(16));
vm.protect(0x20000, 'r');
try {
  vm.write32(0x1fffe, 0);
} catch (error) {
  console.log(error.message);
}
console.log(vm.read32(0x1fffe).toString(16));
```

## Qué representa una dirección

Una dirección de 32 bits selecciona uno de 4.294.967.296 bytes posibles. Dividirla por 65.536 da el número de página en el cociente entero y la posición dentro de esa página en el resto. Así, 0x0001FFFE corresponde a la página 1, posición 65.534. Solo quedan dos bytes antes de entrar en la página 2.

| Operación | Bytes mapeados | Bytes en bloques de datos |
| --- | ---: | ---: |
| Crear el objeto | 0 | 0 |
| Mapear dos páginas | 131.072 | 0 |
| Leer una palabra inicial de ceros | 131.072 | 0 |
| Escribir una palabra que cruza ambas páginas | 131.072 | 131.072 |
| Proteger la segunda página | 131.072 | 131.072 |
| Liberar una página | 65.536 | 65.536 |

El orden big-endian coloca primero el byte más significativo. La palabra 0x12345678 queda distribuida así.

| Página | Dirección | Byte hexadecimal |
| --- | --- | --- |
| 1 | 0x0001FFFE | 12 |
| 1 | 0x0001FFFF | 34 |
| 2 | 0x00020000 | 56 |
| 2 | 0x00020001 | 78 |

La escritura comprueba todas las páginas antes de copiar. Si falta permiso, una dirección excede el límite o no hay presupuesto, se rechaza la operación. Al repetir la escritura con la segunda página protegida, la lectura conserva 0x12345678. Esta garantía se limita a operaciones síncronas con datos ordinarios en un solo hilo.

## Decisiones y límites

- Se usa un Map disperso de JavaScript para guardar descriptores de páginas mapeadas. La tabla compacta de 512 KiB del diseño inicial sigue siendo una alternativa futura. El coste real de los descriptores depende del motor.
- El límite predeterminado de 64 MiB admite 1.024 bloques de datos. Es configurable y excluye descriptores, copias de lectura y otros gastos de JavaScript. Cada lectura individual también está limitada al presupuesto. Liberar quita la referencia al bloque. El recolector decide cuándo recupera la RAM.
- Las páginas empiezan sin bloque. Cada primera escritura reserva un Uint8Array de 64 KiB por página nueva. El remapeo comienza en cero. El rango de direcciones se comprueba antes de cualquier conversión a 32 bits.
- En PET1 y PET2 las regiones se mapean en páginas enteras. La página cero y el tramo ambiguo principal/RSX quedan bloqueados. Las ventanas TLS y de callbacks exigen su rol. Es una política de prueba administrada por el mismo código de confianza. PET3 añade regiones parciales y permisos por segmento. Faltan dispositivos y concurrencia.
- El despachador admite funciones JavaScript síncronas de confianza. Comprueba alineación de cuatro bytes, permiso de ejecución y vigencia del registro. Los cambios de permisos y remapeos generan una nueva identidad de página. Solo la nueva identidad permite registrar destinos vigentes.
- Cada llamada copia 32 registros sintéticos de 32 bits, recibe el argumento en el registro 3 y devuelve un entero sin signo de 32 bits. Al volver o producirse una excepción se descarta el marco hijo. Los cambios en memoria compartida por las llamadas permanecen. El límite predeterminado es de 64 llamadas anidadas.
- El caso de profundidad se inspira en runtime/ppu/tests/test_ppu_dispatch_depth.cpp de la referencia 0.20.0. No se ha verificado equivalencia nativa. Faltan registros PPU de 64 bits, fibras, OPD, TOC, TLS, ejecución WASM y conexión con el cargador.

Pruebas dirigidas con `node --test tests/virtual-memory.test.mjs tests/dispatch.test.mjs`.

## Carga experimental en un Worker

Ejecuta `python tools/serve.py`, abre [el diagnóstico ELF](http://127.0.0.1:8080/elf.html) y pulsa **Ejecutar prueba**. Cada ejecución usa una memoria privada que solo se entrega al despachador tras validar y copiar la imagen completa. El Worker se cierra al terminar o al superar 15 segundos.

La imagen interna contiene dos segmentos PT_LOAD. El primero guarda ocho bytes de marcadores en una página de lectura y ejecución. El segundo empieza con el número 41 y abarca dos páginas de lectura y escritura. La zona sin datos iniciales (BSS) se lee como ceros. El despachador llama a una función JavaScript registrada que invoca otra para sumar uno y devolver 42. Los bytes de la imagen nunca se ejecutan.

| Momento | Espacio mapeado | Bloques de datos |
| --- | ---: | ---: |
| Tras cargar y comprobar los ceros | 192 KiB | 128 KiB |
| Tras escribir entre la segunda y tercera página | 192 KiB | 192 KiB |
| Tras liberar | 0 KiB | 0 KiB |

La contabilidad excluye el motor de JavaScript, la imagen, los descriptores y las copias temporales. El presupuesto del cargador limita el tamaño mapeado total, incluso las páginas que todavía no tienen bloque.

La primera variante del formato de laboratorio exige la marca PET1 en el relleno de la cabecera ELF64 big-endian PPC64. La marca identifica el formato y no autentica su origen. Solo se admiten segmentos PT_LOAD de páginas completas sin solapamientos y con permisos R, RW o RX. La entrada debe corresponder a cuatro bytes inicializados en RX. En PET1 no se admiten PT_TLS, OPD, importaciones ni reubicaciones. No se ha establecido compatibilidad con archivos comerciales ni con la imagen de prueba original de PS3Recomp.

Para comprobar las entradas inválidas y la integración en Node, ejecutar `node --test tests/elf-loader.test.mjs`.

## PET2 · Contexto de entrada y datos por hilo

El segundo formato usa la marca PET2. Como en tools/make_smoke_elf.py de la referencia 0.20.0, la entrada señala un descriptor OPD de dos palabras big-endian. Se valida que esté en datos inicializados y que el destino esté en código RX. La otra palabra señala la tabla de datos globales (TOC), cuya dirección se coloca en el registro 2.

La cabecera PT_TLS identifica una plantilla dentro del segmento de datos. Se copian cuatro bytes iniciales y los doce restantes se leen como ceros. Se reserva una página independiente por contexto, con 16 posiciones posibles en la ventana TLS de 1 MiB. El registro 13 apunta directamente a esa página por convención de prueba. No se reproduce el ABI completo de los hilos PPU.

El global vale 41 y cada contador local comienza en 1. Dos llamadas en A devuelven 42 y 43. La primera en B devuelve 42. Se simulan dos contextos secuenciales dentro de un Worker. Los contadores de memoria del JSON corresponden solo a PET1. PET2 comprueba la liberación por separado. Falta validar hilos simultáneos, desplazamientos TLS reales y descriptores adicionales.

## PET3 · Segmentos parciales y enlaces por NID

El botón «Ejecutar prueba» del [diagnóstico local](http://127.0.0.1:8080/elf.html) ejecuta tres muestras. PET3 usa entrada directa, independiente de la variante PET2 con OPD y TLS. La tercera muestra asigna una sola página de 64 KiB.

| Intervalo, fin excluido | Permiso | Contenido |
| --- | --- | --- |
| 0x10000 a 0x10008 | RX | Dos destinos de funciones JavaScript |
| 0x10008 a 0x10100 | Ninguno | Hueco |
| 0x10100 a 0x10110 | RW | Valor inicial 41 y doce bytes BSS |
| 0x10110 a 0x20000 | Ninguno | Resto de la página |

El cargador ordena los segmentos, rechaza intersecciones incluso sobre BSS y cobra cada página una sola vez contra el presupuesto. Tras copiar los datos en privado, sella los intervalos. El acceso se valida en su totalidad antes de escribir. El permiso de ejecución cubre cuatro bytes y el cambio global de permisos se bloquea en páginas selladas. Liberar una página descarta todas sus regiones.

La cabecera privada 0x60000001 describe hasta 256 importaciones de 20 bytes. Cada registro contiene 16 bytes para un nombre ASCII terminado y rellenado con ceros, más un NID big-endian sin signo de 32 bits. El enlazador usa la pareja biblioteca y NID, exige una función previamente registrada y rechaza el enlace completo si faltan destinos. Las llamadas utilizan el índice del registro y el despachador habitual. Invalidar la función obliga a volver a exportar y enlazar.

La muestra usa demoMath y el identificador ficticio 0xf0000001. La función suma uno al valor 41 y el resultado 42 se guarda en BSS. También se verifican el retorno al marco anterior y el rechazo de un enlace invalidado. Este formato privado no interpreta tablas PRX comerciales, no implementa bibliotecas de PS3 y no ejecuta instrucciones invitadas.

## PE-030 · Seguimiento de escrituras por intervalo

La llamada memory.watch(dirección, longitud) valida la lectura y registra el intervalo en cada página que atraviesa. La propiedad dirty empieza en false. Se activa después de una escritura que intersecta el intervalo, incluso si repite el mismo valor. Una escritura rechazada deja intactos los observadores. Sellar, cambiar permisos o liberar una página invalida todos sus intervalos observados.

Cada observador se retira de todas sus páginas en la primera invalidación. Si se descarta antes, el consumidor debe llamar a release(). No hay un historial acumulativo ni un indicador global que un consumidor pueda borrar para los demás. Tras releer se crea un observador nuevo. El modelo sigue siendo de un solo hilo y requiere que las escrituras pasen por VirtualMemory.
## PE-030 · Presupuesto y cierre del banco gráfico

Al superar el presupuesto de páginas residentes, la escritura busca páginas que solo contienen ceros y que no formen parte de su destino. Si bastan, se descarta el almacenamiento de esas páginas y se conservan permisos, mapas y observadores. Las lecturas posteriores siguen devolviendo ceros. Si no bastan, se rechaza la escritura sin tocar datos. El recorrido es síncrono y puede ser costoso para bancos grandes.

El dueño del banco llama a releaseAll al terminar. El monitor registra pico, bytes recuperados, rechazos y residuos del banco tras liberar los recursos gráficos. Comprueba también si quedaban observadores antes de desmontar los mapas. No mide el heap completo del navegador, VRAM ni la memoria física del equipo. El presupuesto protege este banco y no garantiza recuperación ante agotamiento general del sistema.
## PE-015 · Llamadas PPU directas e indirectas

El generador usa el traductor fijado de PS3Recomp 0.20.0 sobre ocho secuencias originales y el epílogo de una de ellas. En Ubuntu aislado, con autorización y el ZIP fijado, ejecutar `python3 tools/build_chain.py --build`. Desde la raíz donde se generaron los resultados, servir únicamente esa carpeta con `python -m http.server 8096 --bind 127.0.0.1 --directory build/pe015`. Abrir http://127.0.0.1:8096/ y finalizar el servidor con Ctrl+C. Los resultados y el aviso MIT quedan fuera de Git.

El navegador construye un ELF sintético PET2 con los bytes originales y comprueba que el segmento cargado coincida con la copia integrada en el módulo. La traducción se hace antes de cargar el ELF. La ruta directa registra tres funciones y la indirecta seis. El módulo importa read32, write32, dispatch y service. Los accesos big-endian pasan por la memoria virtual de Empire. El contexto PPU de 64 bits reside en WASM y el despachador JS controla los marcos, los permisos y la profundidad.

La entrada 0x10000 guarda LR y lee por r2. La función 0x10020 guarda su propio enlace y llama a 0x10040, que suma la palabra del hilo indicada por r13. Al volver, la intermedia añade uno y la entrada escribe los 32 bits bajos. Para 41 y 1 resulta 43. Se comparan los 32 registros generales, LR y la palabra de salida con GCC y una referencia JS, incluidos casos de desbordamiento de 32 bits. GCC usa direcciones fijas, sin el cargador JS.

Se comprueba que la pila quede vacía y el destino sin escribir ante destino ausente, registro obsoleto, límite de profundidad o protección de escritura. Cada caso descarta la instancia completa. No se garantiza reversión de los registros tras una excepción. No hay trampolines pendientes en estas instrucciones directas. La ruta directa comprueba el trampolín sin programar saltos. Quedan fuera del ensayo el cargador comercial y el arranque completo.

La entrada indirecta 0x10060 lee el puntero en TOC+8 y usa bctrl. Solo admite 0x10080 y 0x100a0. Ambos destinos marcan r11. El primero ejecuta sc directamente. El segundo pasa por 0x10050, que escribe 42 en r9 y deja pendiente 0x10090 para ejecutar sc. El adaptador usa un protocolo privado en r8. Los servicios 1 a 6 devuelven un reloj fijo, leen o escriben TOC+4, identifican el hilo simulado activo o activan y consumen una señal sin bloqueo. Los errores -1, -2 y -3 viajan como uint32 e indican servicio desconocido, dirección inválida o señal ausente. No hay LV2 ni concurrencia real.

En once solicitudes se contrastan resultado y memoria con GCC y valores previstos. Ambas rutas comprueban LR, CTR, r11, TOC y TLS. El navegador rechaza además la recursión a la entrada, una dirección desalineada, una dirección de datos y la entrada directa a los dos fragmentos diferidos o al epílogo antes de invocar el servicio. La lista de destinos se aplica en JS. El ejecutable nativo solo recibe los vectores fijos.

El traductor genera la asignación a g_trampoline_fn. El adaptador la borra antes de ejecutar el destino y admite hasta dos saltos por llamada. GCC y WASM verifican el número de saltos y la restauración de LR. La consulta 34 de chain_reg expone el contador del diagnóstico. No se ha validado el trampolín general del runtime.

En Chrome, FixtureScheduler alterna dos trabajos en ocho llamadas completas. El productor 7 escribe la palabra compartida y activa una señal. El consumidor 8 verifica que la señal falta antes de activarse, la consume, lee la palabra y comprueba que ya no queda señal. Cada trabajo usa una página TLS distinta. En esa secuencia se reinician los registros entre llamadas.

En una prueba adicional, la petición privada 7 aparca al consumidor entre los dos saltos cuando la señal está ausente. Se copia ppu_context, el destino pendiente y el contador. El anfitrión consulta la señal y solicita reanudar con el TLS del consumidor. El adaptador restaura el contexto, cambia r8 a 6 para consumir la señal, recibe el resultado en r3 y ejecuta el epílogo traducido de 0x10070. Chrome compara los 32 registros generales, LR y CTR con los valores esperados y revisa la palabra compartida. Se rechazan intentos sin señal, con TLS ajeno y tras completar la espera.

Solo hay una espera simultánea en un punto fijo. La pila del anfitrión se desenrolla al suspender. No se guarda una pila WASM arbitraria. Una función de prueba que vuelve a programarse comprueba el corte tras dos saltos. El límite protege el drenaje de trampolines, sin detectar bucles dentro de un fragmento.

## PE-030 · Referencia nativa PET2 y PET3

Desde la raíz en Linux, con build/ disponible, generar únicamente las imágenes sintéticas existentes.

```sh
node --input-type=module -e "import {inputs} from './tools/elf_compare.mjs';import fs from 'node:fs';fs.writeFileSync('build/pet.bin',Buffer.concat(inputs()))"
gcc -Wall -Wextra -Werror src/platform/elf_reference.c -o build/pet
build/pet < build/pet.bin > build/pet.json
node --input-type=module -e "import {compare} from './tools/elf_compare.mjs';import fs from 'node:fs';console.log(compare(JSON.parse(fs.readFileSync('build/pet.json'))))"
```

En Chrome se usa el mismo compare con el JSON generado. La referencia C solo admite los dos diseños fijos. Contrasta direcciones, longitudes, palabras iniciales, final de BSS, OPD, valores iniciales de r2 y r13, TLS y la importación privada. Compara las banderas del ELF con accesos efectivos en JS. No prueba protecciones del kernel, registros de una CPU en marcha ni el cargador comercial.

## PE-031 · Consulta de frecuencia LV2

Ejecutar `python3 tools/build_lv2.py --build` en Ubuntu aislado con el ZIP de PS3Recomp 0.20.0 verificado por build_pe001. El generador extrae temporalmente la función sys_time_get_timebase_frequency sin modificar y utiliza las cabeceras originales de registro y despacho. Conserva LICENSE junto al WASM local. El adaptador inicializa r11 y traduce sc y blr. La prueba probe selecciona la llamada 147 o el error de rango. La alternativa usa LV2_SYSCALL_MAX y nunca indexa una entrada sin registrar. El adaptador controla r2, r13, r11 y LR.

Servir solo build/pe031 en la interfaz local con `python3 -m http.server 8097 --bind 127.0.0.1 --directory build/pe031`. Abrir http://127.0.0.1:8097/ para ejecutar el diagnóstico integrado. La consulta de frecuencia aislada también se puede comprobar en la consola. Detener el servidor al terminar.

```js
const mod = await WebAssembly.compile(await (await fetch('./lv2.wasm')).arrayBuffer());
if (WebAssembly.Module.imports(mod).length) throw Error('Importaciones inesperadas');
const {exports:e} = await WebAssembly.instantiate(mod, {});
e._initialize?.();
const results = [0,1,0].map(i=>e.probe(i));
if (results.join() !== '79800000,-2147418109,79800000') throw Error('Diferencia LV2');
```

La frecuencia es una constante del runtime. No mide el reloj del equipo. CELL_ENOSYS se devuelve con extensión de signo. Este ensayo no integra el envoltorio de arranque de ppu_loader.cpp, la tabla completa, temporizadores activos ni planificación de hilos. No cambia el protocolo privado de PE-015.

### Hora controlada e integración PET2

El mismo generador extrae temporalmente sys_time_get_current_time y sys_ppu_thread_get_id del ZIP verificado. La cabecera fijada define la hora como 145 y la cancelación de eventos como 132, pese al comentario de colisión en sys_timer.c. Una aserción comprueba esos identificadores distintos. El reloj se sustituye por una muestra determinista de 1700000000 segundos y 999999999 ns. El rechazo de 1000000000 ns pertenece al adaptador. La consulta de hilo usa directamente la función HLE de sysPrxForUser con un contexto sintético. Se verifica el ID 7 y el valor especial 0x7ffffffe para un contexto sin registrar. No se resuelve un NID real.

El módulo integrado importa únicamente store32 y store64. Chrome carga PET2 y comprueba longitud y bytes frente a la secuencia traducida previamente. El despachador entra por el OPD y suministra r2 y r13. El adaptador escribe primero el ID del hilo mediante HLE. Después, nueve instrucciones PPU preparan los punteros desde r2, invocan 145, guardan el estado en r6, invocan 147 y escriben la frecuencia. Se comprueban LR, r2, r13, r6, r11 y r3. Las escrituras big-endian de segundos, nanosegundos, ID y frecuencia ocupan 28 bytes desde 0x20030. Una página de solo lectura debe impedir la primera escritura y un byte de código alterado debe impedir la ejecución.

GCC verifica los mismos valores de salida en un adaptador local sin cargar el ELF. La carga PET2 y los permisos de memoria se prueban en Chrome. La secuencia es fija y no ejecuta binarios externos.

## PE-031 · Memoria LV2 y programa PPC64 propio

En Ubuntu aislado, con el ZIP verificado y las herramientas ya disponibles, ejecutar `python3 tools/build_memory.py --build`. Servir únicamente el resultado con `python3 -m http.server 8098 --bind 127.0.0.1 --directory build/pe031-memory`. Abrir http://127.0.0.1:8098/ y detener el servidor al terminar.

Clang 15 y LLD 15 ensamblan y enlazan memory_demo.s como ELF64 PowerPC big-endian. El generador traduce previamente las dos funciones con PS3Recomp 0.20.0 y verifica el segmento de código traducido. Chrome lee directamente los dos segmentos PT_LOAD de demo.elf. Carga 84 bytes RX, cotejados con WASM, y 8 bytes RW seguidos de 56 bytes BSS a cero. El primer dato inicializa r2. El anfitrión proporciona TLS y el enlace de retorno. El despachador entra por e_entry en 0x10000. El cargador admite programas propios ELF64-BE con segmentos PT_LOAD alineados a 64 KiB, hasta 16 MiB mapeados, entrada ejecutable y TOC en la primera palabra del segmento escribible inferior. Proporciona páginas separadas para pila y TLS. Cada módulo traducido sigue ligado a su código. No equivale al arranque de firmware ni a una prueba en consola.

El adaptador limita las reservas al intervalo [0x10010000, 0x10200000), con respaldo C y reflejo en la memoria virtual JS. La consulta de reservas omite la primera página de gráficos. El diagnóstico solicita 64 KiB y 1 MiB mediante el despachador LV2, escribe en ambas reservas y libera la pequeña. El programa traducido recupera el hueco limpio mediante LV2 348, escribe y lee 42, almacena el resultado en TOC+36 y libera mediante 349. El adaptador comprueba que el último dato de la reserva grande sigue intacto y la libera. Se retira el mapeo JS página por página y se conserva el búfer C para reutilizarlo.

Se comprueban tamaño cero, agotamiento al pedir 2 MiB y doble liberación. Dos ejecuciones en la misma instancia verifican reinicialización, resultado, registros y contabilidad del asignador. Chrome comprueba además que todas las páginas liberadas resulten inaccesibles y que los bytes mapeados y residentes vuelvan al nivel inicial.

## PE-006 · Triángulo desde la PPU

En Ubuntu aislado ejecutar `python3 tools/build_triangle.py --build` con el ZIP fijado. Servir solo el resultado mediante `python3 -m http.server 8099 --bind 127.0.0.1 --directory build/pe006-ppu`, abrir http://127.0.0.1:8099/ en Chrome y detener el servidor al terminar.

El programa propio triangle.elf recibe un desplazamiento en r3 y escribe nueve palabras en memoria virtual desde r2. Incluyen el número de vértices, tres pares XY y dos canales de color. GCC y Chrome comprueban ambos paquetes. El navegador convierte las coordenadas a unidades normalizadas, fija el canal verde y dibuja en dos lienzos WebGPU de 480 por 300. La lectura de la textura comprueba color y fondo frente a la geometría esperada, excluyendo una franja en los bordes para evitar ambigüedad de rasterización. Es un protocolo propio de diagnóstico. No decodifica comandos ni shaders RSX.
