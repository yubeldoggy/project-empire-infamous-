# PE-014 · CPU upstream: PPU y SPU (0.0.9)

## Objetivo y alcance
Sonda reproducible de las cabeceras reales `runtime/ppu/ppu_ops.h`, `runtime/ppu/ppu_context.h`, `runtime/spu/spu_helpers.h` y sus dependencias locales de PS3Recomp 0.20.0. No es un decodificador, ni una ejecución de funciones levantadas del juego, ni un port del runtime. No se distribuyen cabeceras externas ni binarios derivados de ellas; se generan temporalmente en el PC del desarrollador. Mantener la versión de upstream fijada por `docs/source-lock.json`; no mezclar con 0.11.0 de los ports.

## Reproducción
Desde la raíz, con Clang 17+, wasm-ld, Python 3.10+ y Node 20+:

```
python tools/cpu_probe.py --source references/ps3recomp-master --simd
```

Sin `--simd` se ejecuta solo la variante WASM base. El programa construye una sonda nativa y WASM freestanding, comprueba que los módulos no tengan imports y compara ambos contra BigInt/operaciones de bytes independientes en JavaScript. La opción SIMD128 habilita el target del compilador, pero no demuestra que se hayan emitido instrucciones SIMD ni mide aceleración. `SPU_SCALAR_HELPERS` fuerza las rutas escalares de upstream en todas las compilaciones. Las cabeceras de libc mínimas solo permiten parsear rutas no utilizadas; no implementan funciones falsas de logging, math o sistema. `memcpy`/`memset` son las únicas implementaciones auxiliares freestanding. No usar este conjunto para el runtime completo.

## Resultados verificados
Linux x86-64, Clang 17.0.0, Node 22.16.0: 75 pares de entrada (11 casos límite y 64 generados determinísticamente). 675 casos PPU y 3.000 resultados de carriles SPU. Los 3.675 casos coinciden en nativo, WASM base, WASM con `-msimd128` y oráculo JS (11.025 comparaciones con el oráculo). Las tres entradas no válidas provocan trap en cada módulo WASM. Regresión anterior: 85/85; sonda de memoria: 45/45. No son 3.675 instrucciones diferentes ni pruebas del juego.

| PPU (9 casos por par) | SPU (10 operaciones por carril) |
|---|---|
| ADD, SUBF, XOR, AND | a, sf, xor, and |
| ADDC: carry | cg: carry de 32 bits |
| CR comparación signed/unsigned | ceq, clz |
| SO persistente después de quitar OV | shl, rot |
| ADDI con RA=0 e inmediato -1 | rotqbyi en orden de bytes SPU |

Se verifican desbordamientos modulares, signo, campos CR, rotaciones cruzando palabras y desplazamientos de borde. No se compara todavía el estado PPU completo, FPR, VR, instrucciones flotantes SPU, DMA, reservas atómicas ni barreras. Los datos no provienen del juego.

## Despacho real: puntos de integración para Codex
- `runtime/ppu/ppu_loader.cpp`: `ppu_recomp_register` registra la tabla de funciones generada; `ppu_lookup` busca una dirección guest y `ppu_lookup_icall` usa caché local a hilo con generación. `ps3_indirect_call` y el manejo de profundidad deben conservar semántica al cambiar de fibra. No convertir direcciones guest a punteros WASM directamente.
- `runtime/ppu/tests/test_ppu_dispatch_depth.cpp` y `tools/test_ppu_dispatch_depth.py`: prueba upstream de corutinas que depende de `ucontext`. Ejecutar baseline nativo antes de proponer sustituto web. En WASM, diseñar prueba con entrada conocida, llamada anidada, destino ausente, invalidación por registro y cambio de contexto; demostrar restauración de profundidad. Los destinos ausentes deben conservar la política explícita de upstream, nunca retornar éxito simulado.
- `runtime/ppu/ppu_memory.h`: esta cabecera usa `vm_base + guest_addr`; no asumir que los 4 GiB guest pueden reservarse como un único bloque WASM. Definir mapa y traducción, rangos, coherencia SPU, protección y errores antes de conectar el fixture propio. Mantener tipos guest de 32 bits separados de offsets y punteros host.
- SPU: evaluar primero funciones escalares y después una ruta explícita wasm SIMD128 contrastada contra escalares. No habilitar AVX2/SSE en wasm32. Revisar el orden de bytes por palabra descrito en `spu_helpers.h` y verificar cada tipo de operación. El uso de `-msimd128` de esta sonda no cierra esa tarea.

## Gates pendientes (no bloquean empaquetar la infraestructura)
1. Codex PE-001: baseline upstream completo, SDL2 y entorno Linux/WSL; registrar comandos.
2. Claude PE-002: revisar ABI PPU/SPU, mapa de memoria, fibras y coherencia; documentar diferencias entre ramas y versiones.
3. Codex PE-015: ejecutar prueba de despacho original y diseñar spike aislado WASM con los mismos criterios; no integrar si PE-001/002/003 siguen abiertos.
4. Claude PE-016: auditar los casos y proponer pruebas de FP, DMA y SIMD explícito; no tocar archivos del spike concurrentemente.
5. PE-004: Emscripten, scheduler, imports de runtime y equivalencia con nativo. PE-012: navegador real. No se ha ejecutado inFAMOUS.
