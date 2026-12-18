# PE-008 · Contrato del banco de pruebas PPU v1

## Propósito
Banco semántico original, desechable y deliberadamente pequeño. No es un intérprete PowerPC ni un recompilador: no decodifica palabras de instrucciones, no obtiene instrucciones de memoria, no carga ELF ni ejecuta código externo. Los casos llaman operaciones explícitas. El objetivo es preservar resultados observables para contrastarlos con el futuro spike nativo/WASM de PS3Recomp; no se ha realizado todavía esa comparación.

## Referencia de upstream inspeccionada
En el ZIP `ps3recomp-master.zip` fijado en `source-lock.json`:
- `runtime/ppu/ppu_context.h`: 32 GPR de 64 bits, CIA/LR/CTR de 64 bits y CR/XER de 32 bits. El contexto real añade FPR, VMX, FPSCR, VSCR, estado de reservas, thread ID, etc. Nuestro fixture no es compatible en layout binario.
- `tools/ppu_lifter.py`: el enfoque upstream genera funciones C, no interpreta opcodes en el navegador. Los nombres de las operaciones de prueba son mnemónicos, no codificaciones de instrucciones.
- `runtime/ppu/tests/smoke/smoke_recomp.c`: el smoke real prueba carga, llamadas HLE/LV2, hilos, RSX y salida del proceso mediante funciones levantadas sintéticas. Nuestro caso NO sustituye ese smoke; solo aporta un oráculo reducido de registros/memoria.

## API C/WASM adicional (ABI base y memoria permanecen en v1)
- `empire_ppu_fixture_version() -> 1`
- `empire_ppu_reset()` limpia registros únicamente. `empire_reset()` limpia memoria únicamente.
- `empire_ppu_set_gpr(r, u64) -> 1/0`, `empire_ppu_get_gpr(r) -> u64` (0 si inválido).
- `empire_ppu_set_control(r, u64) -> 1/0`, `empire_ppu_get_control(r) -> u64`. Índices 0=CIA, 1=LR, 2=CTR, 3=CR, 4=XER. CIA alineada a 4; CR/XER limitados a 32 bits.
- `empire_ppu_step(op,d,a,b,imm) -> 0 éxito, 1 operandos/operación inválidos, 2 acceso inválido al arena`. Todos los registros deben estar en [0,31]; cmpd limita d a [0,7]. Los parámetros no usados se pasan como cero. Los errores comprobados no modifican estado. No hay excepciones arquitecturales reales.
- `web/ppu-fixture.mjs` valida argumentos antes de conversiones WASM, representa u64 como BigInt unsigned y traduce estados de fallo a RangeError. La API C cruda no reemplaza las validaciones del host.

| ID | Operación | Semántica seleccionada |
|---|---|---|
| 1 | addi | d = (a==0?0:GPR[a]) + imm firmado 16 bits |
| 2 | addis | Igual, inmediato desplazado 16 bits |
| 3 | ori | d = GPR[a] OR inmediato unsigned 16 bits; r0 real |
| 4 | add | d = GPR[a] + GPR[b], sin OE/Rc |
| 5 | xor | d = GPR[a] XOR GPR[b], sin Rc |
| 6/7 | lwz/stw | Carga zero-extended / guarda 32 bits bajos, BE |
| 8/9 | ld/std | Carga/guarda 64 bits BE, desplazamiento DS múltiplo de 4 |
| 10/11 | b/bl | Salto relativo firmado de 26 bits alineado a 4; bl actualiza LR a CIA+4 |
| 12 | blr | CIA = LR con dos bits inferiores en cero |
| 13 | cmpd | Comparación firmada 64 bits, CR[d] = LT/GT/EQ y SO desde XER |

Todos los pasos exitosos no ramificados avanzan CIA 4. Aritmética de 64 bits modular. CTR existe como estado pero no se decrementa ni hay saltos condicionales. No hay memoria concurrente ni permisos, MMU, reservas, traducción de direcciones, modo 32 bits, FP o vectores. El arena de 64 KiB requiere alineación natural para cargas/almacenamientos; rechaza EA fuera del arena incluso si algunas instrucciones reales admiten otros comportamientos. Esta es una política de prueba, no una especificación de fallos de PS3.

## Caso fijo de aceptación (sin juego)
CIA inicial 0x100. addi r3,0,42; addi r4,r3,-2; add r5,r3,r4; stw r5,0x200(0); lwz r6,0x200(0); bl +16; blr. Resultado r6=82, CIA=LR=0x118; memoria 0x200..203 = 00 00 00 52 antes del reset. El launcher muestra r6/CIA y reinicia el contexto. Los tests validan memoria, flags, límites, saltos, fallos, aislamiento y 512 operaciones add/xor contra BigInt independiente.

## Entrega a Codex/Claude
PE-001/002 conservan prioridad. Tras PE-004, contrastar los vectores con una función C levantada equivalente de upstream en nativo y WASM; adaptar únicamente el harness, no integrar este modelo como CPU de producción. Si la semántica o política difiere, registrar diferencias y justificar correcciones. No utilizar el fixture como evidencia de arranque real. No se copiaron archivos ni código de terceros.
