# Contrato provisional de memoria · 0.0.3

## Alcance
Arena plana de 65 536 bytes, offsets de 32 bits relativos al arena, bytes en orden big-endian. El tamaño no equivale a RAM PS3 ni a la memoria lineal total de WASM. Sin MMU, permisos de páginas, regiones RSX, DMA, MMIO, atomics, hilos ni semántica de excepciones PowerPC. No sustituye `ppu_memory.h` de upstream. La alineación es una política de prueba seleccionada por el llamador, no una regla universal de PPU.

## Exportaciones WASM
| Función | Parámetros | Resultado |
|---|---|---|
| empire_memory_api_version | ninguno | 1 |
| empire_mem_access_ok | offset u32, width u32, aligned u32 | 1 válido; 0 inválido |
| empire_mem_read | offset, width, aligned | u64; 0 si inválido (verificar rango primero) |
| empire_mem_write | offset, width, aligned, value u64 | 1 éxito; 0 error sin mutación por fallo de validación |

Width es 1, 2, 4 u 8 bytes. Aligned es 0 (permitir desalineación) o 1 (alineación natural). Las escrituras estrechas rechazan exceso de bits. El ABI anterior sigue disponible; no asumir el tamaño antiguo de 64 bytes. `empire_memory_ptr()` devuelve una dirección lineal WASM, no un offset guest. El API crudo de WASM convierte argumentos por ancho, por lo que no debe recibir números JS sin validar. No usar las escrituras como primitivas atómicas.

## Interfaz JS
```js
import { createGuestMemory } from './memory.mjs';
const {instance} = await WebAssembly.instantiate(bytes, {});
const mem = createGuestMemory(instance.exports);
mem.write(8, 8, 0xfedcba9876543210n, true);
console.assert(mem.read(8, 8, true) === 0xfedcba9876543210n);
```
`mem.size` expresa bytes. `read(offset,width,aligned=false)` devuelve BigInt sin signo, incluso para u64 con el bit alto activo. `write(offset,width,value,aligned=false)` recibe BigInt sin signo. `reset()` limpia el arena. Entradas inválidas producen RangeError o TypeError en vez de wrap o truncación. No devuelve vistas mutables a los consumidores; WASM exporta su memoria para diagnóstico, no como barrera de seguridad.

## Integración futura
Codex debe contrastar los accesos con la semántica de upstream antes de reutilizarlos: mapeo de regiones, errores y alineación por instrucción, endianess, TLS, sincronización y coste de acceso. La prueba diferencial actual valida solamente el contrato sintético contra DataView, sin pretender equivalencia con PS3Recomp. Mantener los experimentos aislados de PE-001 y PE-002. No añadir un intérprete completo si el recompilador permite reutilizar la semántica existente.
