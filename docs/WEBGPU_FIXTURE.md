# Fixture gráfico WebGPU · 0.0.5 (PE-009)
Prueba original e independiente de RSX/PS3Recomp. No traduce comandos, shaders ni recursos del juego. Conserva el ABI WASM y el servidor de M0. No introduce dependencias de terceros.

## Flujo
`web/gpu-scene.mjs` define geometría intercalada (xyz, uv, 20 bytes por vértice), 9 índices u16, textura RGBA8 de 2×2, shader WGSL y oráculo de 7 muestras. `web/gpu.mjs` obtiene un dispositivo, carga recursos, valida compilación del shader, crea un pipeline y renderiza en una textura offscreen RGBA8 de 80×64 con depth24plus. Dibuja primero un triángulo cercano (z=0.2), luego un cuadrado lejano (z=0.8) con depthCompare=less. Se leen los bytes mediante copyTextureToBuffer y mapAsync. Cada fila útil ocupa 320 bytes, con pitch de 512 bytes; el desempaquetado elimina el padding. La vista 2D muestra el readback real, no una reconstrucción simulada. El resultado de validación es independiente de la presentación. Se liberan buffers, texturas y dispositivo en finally. El lanzador permite repetir la prueba.

## Muestras esperadas
Coordenadas (x,y) desde la esquina superior izquierda; RGBA8 exacto, sin tolerancia (colores extremos, sin blending ni MSAA, muestras lejos de bordes).
| Muestra | Coordenada | RGBA |
|---|---|---|
| Clear | 0,0 | 0,0,0,255 |
| Rojo | 20,16 | 255,0,0,255 |
| Verde | 60,16 | 0,255,0,255 |
| Azul | 20,48 | 0,0,255,255 |
| Amarillo | 60,48 | 255,255,0,255 |
| Triángulo cercano (sobre amarillo lejano) | 40,36 | 255,0,0,255 |
| Fuera del triángulo | 51,36 | 255,255,0,255 |

## Reproducción y puerta de aceptación
1. `python tools/check.py`: 11 nuevas pruebas Node cubren layout, padding, validación de píxeles sintéticos, errores y geometría. No ejecutan GPU ni validan WGSL.
2. `python tools/serve.py`, Chrome/Edge compatible, http://127.0.0.1:8080. Ejecutar WASM y luego WebGPU. Se espera `PASS · 7/7 píxeles verificados · 80×64 RGBA8` y una imagen de cuadrantes con un triángulo rojo superpuesto. Ejecutar dos veces y guardar navegador, GPU, errores y resultados. Si falla, no registrar PASS. Ver consola. Sin navegador WebGPU el resto del proyecto sigue funcionando.
3. Para PE-006 (Codex), reutilizar este patrón de lectura/comparación, no asumir compatibilidad RSX. Comparar un conjunto de comandos sintéticos con salida nativa upstream. Investigar traducción de shaders, formatos, texturas swizzled, estados, sincronización y caché. No implementar un segundo emulador ni copiar código sin autorización.

## Evidencia local y límites
Node/Python pasan. La ejecución Chromium 144 fue bloqueada al navegar a loopback por `net::ERR_BLOCKED_BY_ADMINISTRATOR`; por tanto la compilación WGSL, ejecución GPU y los 7 píxeles reales quedan sin verificar. No es un benchmark ni una certificación de hardware. No es una implementación RSX.
