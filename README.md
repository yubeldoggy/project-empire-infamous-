# Project Empire

Proyecto independiente que investiga cómo llevar *inFAMOUS* (PS3, 2009) al navegador mediante recompilación estática, WebAssembly y WebGPU.

**Versión 0.1.0 · Prototipo experimental.** Puedes probar cómo maneja tu navegador la memoria, los gráficos, los controles y el almacenamiento con datos sintéticos. El proyecto aún no ejecuta el juego ni incluye sus archivos.

## Probar el prototipo

Necesitas Python 3.10 o posterior y un navegador como Chrome o Edge. Desde la raíz del repositorio, ejecuta en PowerShell

```powershell
cd Project-Empire
python tools/serve.py
```

Abre [el panel local](http://127.0.0.1:8080) y pulsa **Ejecutar prueba WASM**. Después, selecciona **Probar WebGPU** para dibujar una escena de prueba y comprobar el color de siete píxeles. Para detener el servidor, pulsa Ctrl+C en la terminal.

## Explorar el proyecto

| Carpeta | Contenido |
| --- | --- |
| [src](Project-Empire/src/) | Núcleo en C y pruebas de plataforma |
| [web](Project-Empire/web/) | Interfaz del navegador y módulo WebAssembly |
| [tests](Project-Empire/tests/) | Pruebas automatizadas |
| [tools](Project-Empire/tools/) | Servidor local y herramientas de compilación |
| [docs](Project-Empire/docs/) | Arquitectura, decisiones técnicas y resultados |

[Estado actual](Project-Empire/docs/STATUS.md) · [Hoja de ruta](Project-Empire/docs/ROADMAP.md) · [Guía técnica](Project-Empire/README.md)

Proyecto no oficial, sin afiliación con Sony ni Sucker Punch.
