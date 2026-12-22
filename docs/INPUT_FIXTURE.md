# Controles experimentales · PE-020 (0.0.11)

## Alcance
`web/input-pad.mjs` convierte entradas sintéticas de teclado, ratón y Gamepad API estándar a un snapshot local: máscara digital u16; LX/LY/RX/RY normalizados [-1,1]; L2/R2 [0,1]. `web/input-ui.mjs` muestra el snapshot y los primeros 20 bytes de un paquete de prueba. No es un backend HLE, no escribe memoria guest y no ejecuta inFAMOUS. No hay captura global de teclas, persistencia, telemetría ni envío de datos. La exportación diagnóstica solo incluye resultados sintéticos, nunca estados reales, nombres de dispositivos ni teclas.

## Contrato provisional
- `validateBindings`: mapa de `KeyboardEvent.code` a acción digital o dirección de eje; devuelve copia inmutable. UI permite cambiar Cross entre Espacio y J; API permite otros mapas válidos. WASD mueve stick izquierdo; flechas son cruceta. Las direcciones opuestas se cancelan. Ratón mueve stick derecho con deltas por frame (sin pointer lock, sensibilidad provisional dependiente de frecuencia de frames). Clic izquierdo/derecho acciona R2/L2. El foco se limita a la zona de prueba; Escape, blur y documento oculto detienen captura y limpian entradas. Cambiar configuración puede desactivar la captura; reactivarla después.
- Mando: solo `mapping === 'standard'`, primer mando conectado; prioridad sobre teclado/ratón. Otros mapas no se interpretan. Joysticks con zona muerta radial reescalada, saturación y normalización diagonal; Y negativo = arriba. Gatillos digitales desde 0,15 por defecto; valor analógico se conserva en snapshot, no en paquete estándar. Dispositivo físico y hotplug en navegador pendientes. No hay PS/Home, presión, sensores, vibración, múltiples puertos, detección de cambios ni cola de eventos guest.
- `axisByte`: -1→0, 0→128, +1→255; redondeo por semieje. El punto medio es 128. No presume identidad exacta con curvas XInput/SDL upstream.
- `encodePad`: 132 bytes = s32 len (8) + 64 u16 big-endian. `button[0]=0`, `[1]=0x74`, `[2]=mask & 0xff`, `[3]=(mask >> 8) & 0xff`, `[4..7]=RX, RY, LX, LY`. Resto cero. Es un informe sintético fresco, no implementa `len=0` ni modos de presión/sensores.

## Contraste upstream 0.20.0
Revisados `libs/input/cellPad.h` y `libs/input/cellPad.c` (funciones `pad_poll_keyboard`, backend SDL/XInput, `cellPadGetData`). El comentario del layout de la cabecera dice que button[0] lleva longitud, pero la implementación efectiva usa cero en [0], modo en [1], separa máscara en dos bytes y escribe `len`/`button[]` mediante `vm_write32`/`vm_write16`. Se priorizó ese comportamiento efectivo para el fixture. La política de teclado local difiere de las teclas upstream a propósito; no es un mapeo oficial del juego. Verificar versión 0.11.0 del port regional antes de integrar.

`python tools/input_upstream.py --zip references/ps3recomp-master.zip` extrae temporalmente solo tres cabeceras originales, compila un programa propio y comprueba 27 constantes/offsets/tamaño de estructura. No enlaza cellPad.c ni ejecuta pruebas originales SDL. No distribuye cabeceras ni binarios derivados.

## Evidencia y aceptación
`node --test tests/input.test.mjs`: 16 pruebas, incluidas las 65.536 máscaras digitales y 2.049 entradas de cuantización. `python tools/check.py`: regresión completa. Prueba en PC: abrir launcher, pulsar Probar paquete sintético (10/10), activar captura, probar WASD/clics/remapeo, soltar teclas, pulsar Escape, cambiar ventana, conectar/desconectar mando estándar y verificar neutralización. Comprobar privacidad exportando JSON. Estas acciones no se han ejecutado en navegador aquí.

## Handoff
Codex PE-021: implementar transporte main/Worker y adaptador real cellPad conforme al baseline regional; validar memoria guest, big-endian, puertos, `len=0`, modos y eventos; probar mando/teclado reales. No simular éxito cuando la API no está implementada. Claude PE-022: revisar semántica y privacidad, deadzones, scheduling, pérdida de foco, latencia, snapshots vs eventos y remapeo. Mantener interfaz de diagnóstico separada y no duplicar HLE upstream.
## PE-021 · Transporte experimental posterior

«Activar captura» abre un Worker por sesión. La página envía únicamente el estado normalizado y el índice del mando estándar seleccionado. El Worker devuelve un paquete de 132 bytes, secuencia y transición de conexión. Solo se permite una petición pendiente. Son instantáneas y pueden omitir pulsaciones breves entre muestras. El modo local se indica si falla el Worker o no responde en dos segundos.

Escape o pérdida de foco cierra la sesión y restablece el estado visible. El transporte no implementa cellPad, memoria invitada, puertos múltiples simultáneos ni los modos del runtime.

## PE-021 · Cubo PPU interactivo

Generar con `python3 tools/build_triangle.py --build --cube` en Ubuntu aislado. Desde la raíz, servir con `python -m http.server 8100 --bind 127.0.0.1 --directory build/pe006-cube`. Abrir http://127.0.0.1:8100/ en Chrome con WebGPU. Detener el servidor con Ctrl+C.

WASD mueve el cubo. Las flechas o el arrastre orbitan la cámara. La rueda ajusta la distancia. Espacio pausa el giro y R restablece la posición. Con un mando estándar, las palancas controlan objeto y cámara, los gatillos ajustan la distancia y los botones inferior y superior pausan y restablecen.

El navegador normaliza entradas y limita los desplazamientos. Escribe seis deltas en punto fijo a partir de TOC+96. La PPU recompilada los suma a la posición, orientación, distancia y giro en TOC+128. El navegador lee los resultados para construir las matrices de WebGPU. Es un protocolo de diagnóstico independiente de cellPad. El contador muestra la frecuencia de callbacks de animación.

### Cubo combinado con SPU y FIFO

El mismo comando con --cube genera la escena combinada. La PPU produce la geometría y acumula entradas. El adaptador entrega las coordenadas y desplazamientos a una SPU aislada mediante GET de 192 bytes. Las sumas vectoriales de PS3Recomp convierten las posiciones a punto fijo y aplican la traslación. PUT devuelve 96 bytes. La PPU recibe una señal numerada y emite nueve palabras FIFO desde TOC+272.

Cada cuadro verifica la secuencia y las 24 componentes, expande ocho esquinas a 36 vértices y ejecuta el borrado y DRAW_ARRAYS mediante WebGPU. Las matrices de cámara, la rotación alrededor del centro y los shaders siguen en el navegador. El protocolo es síncrono, con una única tarea activa. No emula el planificador SPURS ni un procesador RSX completo. El contador mide callbacks de animación y continúa activo al pausar solo el giro.
