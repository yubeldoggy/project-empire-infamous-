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
## Auditoría estática de operaciones PPU para WebAssembly

Se cotejaron cuatro cabeceras de `runtime/ppu/` byte a byte con el ZIP fijado de PS3Recomp 0.20.0. Los números de línea pertenecen a esa versión. Se revisaron operaciones representativas. No se ha ejecutado el código de esas cabeceras ni se ha evaluado el repertorio completo de instrucciones. Las correspondencias siguientes son candidatas para una futura comparación nativa y WASM.

El banco de Empire cubre 13 operaciones sintéticas en `src/ppu/fixture.c`. Los registros enteros deben conservar los 64 bits al cruzar JavaScript mediante BigInt. Un valor de prueba útil es 9007199254740993, que pierde precisión al convertirlo a Number. El contexto externo incluye 32 registros de coma flotante y estado adicional en `ppu_context.h:41–82`. Comparar campos individualmente, sin reinterpretar estructuras binarias.

| Grupo y fuente | Correspondencia propuesta | Comprobación que decide la aceptación |
|---|---|---|
| add, addi, addis, ori, xor · ppu_ops.h 30–38 y 173–175 | i64.add, i64.or e i64.xor. Preparar el inmediato con signo para las sumas y sin signo para ori. Tratar la base cero de addi/addis por separado. | Con r0 distinto de cero, addi con base 0 e inmediato −1 debe producir 64 unos. Sumar 1 al máximo sin signo debe dar 0. |
| addc y adde · ppu_ops.h 47–61 | Añadir una comparación sin signo al resultado modular y contemplar el acarreo entrante. Actualizar CA en XER sin perder SO ni OV. | Para adde con 0, máximo sin signo y CA inicial 1, exigir resultado 0 y CA final 1. Repetir con destino igual a la fuente. |
| divw · ppu_ops.h 115–120 | Proteger i32.div_s antes de dividir y extender el signo del cociente. La macro elige 0 para dos casos excepcionales. | Probar divisor 0 y mínimo firmado dividido por −1 sin trampa. Ese 0 describe la política del helper revisado. Confirmar por separado cualquier requisito del hardware. |
| sraw, sld y srd · ppu_ops.h 197–207 y 218–225 | Un desplazamiento WASM enmascara la cuenta. Clasificar primero los casos fuera del ancho. Para sraw reconstruir CA con bits descartados sin desplazar a la izquierda un entero negativo de C. | sld de 1 por 64 debe dar 0. sraw de −3 por 1 debe dar −2 y CA 1. Cubrir también 0, 31, 32, 63 y 127. |
| rlwinm · ppu_ops.h 247–255 | i32.rotl y máscara con numeración desde el bit más significativo. La expresión C de la línea 249 puede desplazar 32 posiciones si el giro es 0. Verificar si el generador evita ese caso. | Girar 0x12345678 por 0 con máscara completa conserva el valor. Con extremos 28 y 3 conservar solo 0x10000008. |
| lwz, stw, ld y std · ppu_memory.h 77–98 | Traducir la dirección, validar el intervalo completo e invertir el orden de bytes entre memoria invitada y cargas escalares WASM. | Para bytes 80 00 00 01, lwz debe dar 0x0000000080000001. Un fallo al cruzar una página no debe dejar una escritura parcial. |
| cmpd, b, bl y blr · banco local, casos 10–13 | Una comparación i64 firmada solo da un booleano. Construir el campo CR con SO y conservar los otros campos. El control de flujo necesita CIA y LR explícitos. | Comparar −1 con 0, alternar SO y observar únicamente el campo elegido. Reutilizar el caso de retorno ya documentado. |
| Reservas · ppu_memory.h 341–393 | Un intercambio condicional por valor no registra todas las escrituras intermedias. La notificación entre Workers tampoco representa una reserva PPU. | En una futura prueba, escribir un valor distinto y restaurar el original entre reserva y escritura. Comparar éxito, memoria y CR con la referencia. |
| VMX y coma flotante · ppu_vmx.h 26–27 y 119, ppu_context.h 55–82 | Evaluar i8x16.add_sat_u para vaddubs y calcular aparte la saturación acumulada de VSCR. Para FPR, f64 por sí solo no registra FPSCR. | Contrastar 254+1 y 255+1 por carril. Ambos producen 255, solo el segundo satura. Para FP comparar bits de ±0, redondeo, NaN y estado antes de declarar equivalencia. |

**Prioridad de integración.** Tras PE-001 y la revisión de permisos, comparar primero addi, xor y lwz sobre los vectores existentes. Después abordar acarreo, giros y divisiones. Mantener reservas, VMX y FP fuera del primer ensayo. Reutilizar el banco como referencia de resultados sin modificar la ABI v1 ni copiar las cabeceras de terceros.
