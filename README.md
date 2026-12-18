# Project Empire

Proyecto independiente que investiga cómo llevar *inFAMOUS* (PS3, 2009) al navegador mediante recompilación estática, WebAssembly y WebGPU.

**Versión 0.1.0 · Prototipo experimental.** Puedes probar cómo maneja tu navegador la memoria, los gráficos, los controles y el almacenamiento con datos sintéticos. El proyecto aún no ejecuta el juego ni incluye sus archivos.

## Probar el prototipo

Necesitas Python 3.10 o posterior y un navegador como Chrome o Edge. Desde la raíz del repositorio, ejecuta en PowerShell

```powershell
python tools/serve.py
```

Abre [el panel local](http://127.0.0.1:8080) y pulsa **Ejecutar prueba WASM**. Después, selecciona **Probar WebGPU** para dibujar una escena de prueba y comprobar el color de siete píxeles. Para detener el servidor, pulsa Ctrl+C en la terminal.

### Identificar una edición en modo de solo lectura

En «Archivos locales», usa «Carpeta» y selecciona el directorio que contiene PS3_DISC.SFB y PS3_GAME. Pulsa «Desmontar» para descartar la selección. También puedes ejecutar `node tools/disc.mjs "ruta a la carpeta del disco"` con Node 24. El [verificador](docs/STORAGE_FIXTURE.md) contrasta la edición y las versiones sin iniciar el juego. Una coincidencia no demuestra compatibilidad de ejecución.

### Explorar Distrito nocturno

Con el servidor activo abre [la escena WebGPU](http://127.0.0.1:8080/city.html). Arrastra para girar, usa la rueda para ajustar la distancia o activa el giro automático. Con el lienzo enfocado también funcionan las flechas y las teclas + y −. La maqueta es original y se genera localmente.

### Probar el cargador ELF

Con el servidor activo, abre [el diagnóstico ELF](http://127.0.0.1:8080/elf.html) y pulsa **Ejecutar prueba**. Un Worker comprueba tres imágenes sintéticas, permisos por región, contextos de ejecución e importaciones por biblioteca y NID. Pulsa «Comparar en WebGPU» para verificar el dibujo indexado y ver cuántas transferencias evita la caché de texturas. Pulsa «Probar shaders» para comparar el color original con la textura invertida e iluminada. No necesitas seleccionar archivos. Consulta [el diseño y los resultados](docs/PAGED_MEMORY.md).

## Explorar el proyecto

| Carpeta | Contenido |
| --- | --- |
| [src](src/) | Núcleo en C y pruebas de plataforma |
| [web](web/) | Interfaz del navegador y módulo WebAssembly |
| [tests](tests/) | Pruebas automatizadas |
| [tools](tools/) | Servidor local y herramientas de compilación |
| [docs](docs/) | Arquitectura, decisiones técnicas y resultados |

[Estado actual](docs/STATUS.md) · [Hoja de ruta](docs/ROADMAP.md) · [Guía técnica](#desarrollo)

Proyecto no oficial, sin afiliación con Sony ni Sucker Punch.

## Desarrollo
- Controles experimentales: teclado/ratón, mandos estándar, zonas muertas y paquete BE de 132 bytes. Ver `docs/INPUT_FIXTURE.md`; `python tools/input_upstream.py --zip references/ps3recomp-master.zip` valida constantes de la cabecera original. No integra cellPad.
- Audio experimental: cola PCM estéreo, decodificación big-endian, remuestreo finito, reloj y pruebas Web Audio offline/tono opcional. Ver `docs/AUDIO_FIXTURE.md`. No reproduce audio del juego.
- Baseline de temporización original: `python tools/audio_upstream.py --zip references/ps3recomp-master.zip` (Linux/WSL, Clang).
- Sonda CPU upstream: `python tools/cpu_probe.py --source references/ps3recomp-master --simd` compara operaciones enteras reales PPU/SPU nativas y WASM contra oráculo JS. Ver `docs/CPU_UPSTREAM.md`. No ejecuta funciones del juego.
- Puente upstream: `python tools/upstream_probe.py --source references/ps3recomp-master` genera una cabecera real de PS3Recomp y compara accesos de memoria nativos y WASM. Ver `docs/UPSTREAM_INTEGRATION.md`; no es el smoke completo.
- Diagnóstico local v1: historial acotado, capacidades, memoria lineal WASM, estimaciones opcionales y microbenchmark sintético; exportación JSON sin archivos privados. Ver `docs/DIAGNOSTICS.md`.
- VFS de solo lectura y ranuras sintéticas independientes OPFS/IndexedDB; lectura acotada a 1 MiB. No es un filesystem PS3. OPFS e IndexedDB validados con datos sintéticos en Chrome y Edge.
- Fixture WebGPU: geometría indexada, textura, profundidad y readback RGBA8; ver `docs/WEBGPU_FIXTURE.md`. Las pruebas Node validan el oráculo, no la GPU.
- Fixture PPU v1: 13 operaciones seleccionadas, registros y control de flujo sintético. Contrato en `docs/PPU_FIXTURE.md`; no es un emulador.
- Memoria sintética de 64 KiB, accesos big-endian de 8/16/32/64 bits y fachada JS comprobada. Contrato y límites: `docs/MEMORY_API.md`.
- `python tools/check.py`: suite Python + Node, sin instalar dependencias.
- `python tools/inspect_elf.py local/archivo.elf`: inspección local de metadatos de un ELF PPC64 BE ya disponible, sin ejecución ni descifrado. Consulta `docs/TEST_PLAN.md`.
- `node --test tests/*.test.mjs` (Node 20+): comprueba WASM y contrato de JS.
- `python -m unittest discover -s tests -p "test_*.py"` : comprueba el servidor.
- `python tools/build_wasm.py` : recompila con Clang 17+ y wasm-ld disponibles en PATH. También admite `--clang C:/ruta/clang.exe`. No requiere Emscripten para este módulo freestanding; el runtime real sí deberá evaluar Emscripten.
- `python tools/audit_sources.py --dir references` : registra ZIP originales, si los guardas allí. No ejecuta ni extrae contenido.
- La aplicación usa módulos JS, Worker, WASM y una prueba WebGPU opcional. El servidor solo publica `web/` y se enlaza a loopback. No recibe archivos del usuario en el servidor ni usa servicios remotos. El navegador puede leer archivos seleccionados localmente.

## Lectura obligatoria antes de modificar
`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/SOURCE_AUDIT.md`, `docs/DISTRIBUTION.md`, `docs/WORK_QUEUE.md`. Claude lee también `CLAUDE.md`. Actualizar `docs/STATUS.md` al concluir cada tarea.

La licencia de nuestro futuro código abierto queda pendiente de decisión del propietario. No concedemos permisos sobre el juego ni sobre código externo. No publicar hasta cerrar auditoría legal y técnica.

## Entrega final de infraestructura (0.1.0)
Empieza por **[docs/HANDOFF.md](docs/HANDOFF.md)**. Contiene los primeros encargos de Codex/Claude, dependencias y criterios de aceptación. `python tools/preflight.py` comprueba herramientas; `python tools/check.py` ejecuta regresión; «Probar integración» conecta fixtures en Worker (validado en Chrome y Edge); `python tools/plan_load.py local/archivo.elf` genera solo metadatos; `python tools/package.py` empaqueta exclusivamente el starter enumerado en `docs/package-files.json` en dist/. No publicar este paquete. Ver `docs/SESSION_FIXTURE.md`. No hay port jugable todavía.
