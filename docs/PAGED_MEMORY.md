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
- Las regiones se mapean en páginas enteras. La página cero y el tramo ambiguo principal/RSX quedan bloqueados. Las ventanas TLS y de callbacks exigen su rol. Es una política de prueba administrada por el mismo código de confianza. Faltan regiones parciales, permisos por segmento ELF, dispositivos y concurrencia.
- El despachador admite funciones JavaScript síncronas de confianza. Comprueba alineación de cuatro bytes, permiso de ejecución y vigencia del registro. Los cambios de permisos y remapeos generan una nueva identidad de página. Solo la nueva identidad permite registrar destinos vigentes.
- Cada llamada copia 32 registros sintéticos de 32 bits, recibe el argumento en el registro 3 y devuelve un entero sin signo de 32 bits. Al volver o producirse una excepción se descarta el marco hijo. Los cambios en memoria compartida por las llamadas permanecen. El límite predeterminado es de 64 llamadas anidadas.
- El caso de profundidad se inspira en runtime/ppu/tests/test_ppu_dispatch_depth.cpp de la referencia 0.20.0. No se ha verificado equivalencia nativa. Faltan registros PPU de 64 bits, fibras, OPD, TOC, TLS, ejecución WASM y conexión con el cargador.

Pruebas dirigidas con `node --test tests/virtual-memory.test.mjs tests/dispatch.test.mjs`.
