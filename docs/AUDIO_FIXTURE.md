# Audio experimental · PE-017 (0.0.10)

## Base upstream revisada
PS3Recomp 0.20.0, ZIP fijado en `docs/source-lock.json`. `libs/audio/cellAudio.h` define 48 kHz y 256 frames por bloque (5,333… ms). `cellAudio.c` lee PCM guest float32 big-endian, mezcla puertos (estéreo y 8 canales) y envía estéreo float al backend SDL2 o WASAPI. `audio_pace.h` establece reloj racional, marcas de cola de 2 y 6 bloques y reanclaje ante stalls. Nuestro código no copia el mixer ni sustituye su HLE.

## Contrato experimental
- `decodeGuestStereo(Uint8Array)` interpreta pares L/R de float32 IEEE big-endian, respeta byteOffset, rechaza longitud inválida y valores no finitos. Máximo 65.536 frames.
- `StereoRing(capacity)` cola local de un solo hilo; `push(Float32Array)` acepta todo el bloque o lo rechaza sin cambiar datos; `pull(frames)` devuelve interleaved L/R, completa faltantes con cero y registra frames faltantes. `stats()` expone capacidad, ocupación, frames aceptados, consumidos, faltantes y rechazados. No comparte memoria, no es apto para un callback de tiempo real (asigna y valida arrays).
- `resampleStereo` interpolación lineal de buffer finito, frecuencias enteras entre 8 y 192 kHz. Redondea longitud de salida, limita al último frame y rechaza más de 65.536 frames. No preserva fase entre llamadas, no tiene filtro anti-alias; no usar como resampler definitivo.
- `gainStereo` aplica ganancia 0..1 y limita muestras a [-1,1]. `frameTimeUs` calcula tiempo racional por posición con BigInt, sin acumular error de truncado por bloque. No sincroniza audio/video real.
- `prepareAudioFixture` pasa 8 bloques sintéticos por la cola y recupera 2.048 frames. `runAudioProbe` utiliza OfflineAudioContext a 48 kHz, ganancia 0,5, compara 4.096 muestras con tolerancia 1e-5. No requiere altavoces. La interfaz impone timeout de 10 s, sin cancelar un render ya iniciado.
- `playAudioTone` crea AudioContext solo al pulsar el botón, reproduce 250 ms de tono original con envolvente y amplitud máxima 0,2, espera finalización y cierra el contexto. El navegador se encarga de la conversión al sample rate del dispositivo. No prueba audibilidad automáticamente. No integra el ring en el callback de audio real.
- El informe JSON incluye solamente métricas escalares permitidas: frames, samplesOK, samplesTotal, maxError (si finito), sampleRate, underrun. Sin PCM ni contenido original.

## Evidencia y reproducción
`python tools/check.py` : 15 Python + 86 Node = 101 aprobadas (16 nuevas). Incluye 1.024 operaciones diferenciales de cola, conversión BE, clipping, remuestreo, reloj y un render offline simulado incorrecto que debe fallar. Node no valida el motor real de Web Audio.

En Linux/WSL con Clang y ZIP original de confianza: `python tools/audio_upstream.py --zip references/ps3recomp-master.zip`. Extrae solo `audio_pace.h` y `test_audio_pace.c` a un directorio temporal, compila y ejecuta simulaciones originales (no binarios precompilados, no modo smoke con sleeps). Resultado de este entorno: 8/8 (steady, cold, slower, faster, faster_pairs, stall, nodevice, bounds). No mide latencia real ni integra SDL/WASAPI.

`python tools/audit_sources.py --dir /mnt/data`: 3 ZIP coinciden con SHA-256 y conteo. WASM de Empire idéntico al 0.0.9.

## Handoff y criterios de aceptación
| ID | Responsable | Pendiente |
|---|---|---|
| PE-018 | Codex | Adaptar frontera de envío estéreo de cellAudio, tras PE-001/002/003. Definir transporte Worker→AudioWorklet con cola acotada, backpressure, gestión de suspensión y limpieza; prueba de datos reales sintéticos sin bloquear UI. |
| PE-019 | Claude | Revisar endianess, mezcla multicanal, saturación, sincronización con reloj guest, discontinuidad, resampling con fase y filtros, underrun/overrun, política de latencia y concurrencia. No modificar código de Codex. |
| PE-012 | Usuario/Codex | Abrir Chrome/Edge, pulsar prueba offline y comprobar 4.096/4.096 muestras; reproducir tono a volumen cómodo, exportar JSON. Registrar fallos y versión del navegador. |

No se verificó el navegador en esta iteración; bloqueo loopback documentado en versiones anteriores. No se implementó AudioWorklet, audio continuo, mezcla de 8 canales, APIs cellAudio/HLE, decodificación de formatos del juego ni sincronización A/V. No se ejecutó inFAMOUS. Los pendientes no se marcan aprobados. Prioridad global: reproducir smoke upstream y cerrar M0/M1.
## PE-018 · Transporte experimental posterior

En la portada, «Probar audio compartido» inicia un segundo de tono sintético estéreo a 48 kHz. Requiere aislamiento de origen y AudioWorklet. Se puede ajustar el volumen de la prueba y elegir 1024, 2048 o 4096 cuadros de cola. Su duración inicial no mide la latencia física del dispositivo.

El Worker publica bloques de 256 cuadros en un búfer circular compartido y espera espacio mediante Atomics. AudioWorklet lee sin esperar, rellena faltantes con silencio y avisa al productor. Los contadores son para un clip finito. Se liberan los recursos al terminar o vencer el plazo. No se integró cellAudio ni se verificó sincronización audiovisual.
