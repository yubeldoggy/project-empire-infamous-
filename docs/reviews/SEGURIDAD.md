# PS3Recomp 0.20.0 · Revisión estática de seguridad

**Decisión para PE-001.** Limitar el siguiente paso a compilar la biblioteca en un entorno de desarrollo aislado, sin credenciales, archivos personales ni permisos de administrador. No ejecutar todavía el runtime con entradas externas. No se observó una transferencia de datos durante esta revisión porque el programa no se ejecutó.

## Evidencia y alcance

El SHA-256 de `build/pe001/ps3recomp-master.zip` coincide con [el registro](../source-lock.json) — `7ad10dbc9066b2c12f68eae9da9a51198d8c12c1bb5a668af407a1b21c2b43ee`. Se compararon los bytes de 1.181 archivos con el árbol extraído. Hubo cero diferencias y cero archivos adicionales. El hash identifica la copia, sin certificar su seguridad.

Se buscaron llamadas de red, procesos, carga de bibliotecas, rutas de archivos y referencias a credenciales. Se leyeron las rutas de código siguientes, relativas a la raíz de PS3Recomp. La comparación de archivos fue completa. La revisión manual fue selectiva. No se inspeccionaron todas las dependencias transitivas, el tráfico real ni los ports 0.11.0.

## Qué puede ocurrir y cuándo

| Momento | Evidencia | Medida recomendada |
| --- | --- | --- |
| Configuración y compilación | El script local `tools/build_pe001.py:26` selecciona la biblioteca. En el CMake principal no se localizaron descargas automáticas. Las órdenes Python de `CMakeLists.txt:969–983` generan material para la prueba posterior. | Revisar cualquier cambio del ZIP o del proceso de compilación. Aislar también CMake y los generadores. No ejecutar el objetivo global por comodidad. |
| Identidad en línea | `libs/network/np_psnr.c:62–100,137–141` puede tomar USER o USERNAME como identificador de jugador si se habilita PSNR sin un alias válido. La configuración del servidor puede establecer las variables internamente. | Omitir el servidor y dejar sin definir PS3_NET_ONLINE y PSNR_SERVER. El código comprueba presencia, por lo que asignar «0» no garantiza desactivación. |
| Otras conexiones | `libs/network/cellHttp.c:489–525` resuelve nombres y conecta por TCP. `libs/network/sysNet.c:540` conecta sockets del anfitrión. La opción de PSNR por sí sola no cubre esas rutas. | Para las pruebas locales, bloquear salida de red en el entorno de prueba. No se demostró que el arranque invoque estas funciones. |
| Archivos personales | `runtime/syscalls/sys_fs.c:130–136,213–253,484–525` traduce rutas y permite abrir archivos en escritura. Normalizar separadores no acredita que toda ruta quede dentro del directorio elegido. | Exponer solo un directorio temporal con datos sintéticos. Antes de aceptar entradas externas, comprobar límites de montaje y enlaces simbólicos. No se comprobó una fuga. |
| Procesos opcionales | `tools/regress.py:56,82,291` ejecuta órdenes con intérprete de comandos desde el registro de pruebas. `libs/video/rsx_live_draw.c:9453–9466` arma una orden de FFmpeg si se activa LD_RECORD. | Mantener la grabación desactivada. No ejecutar registros de pruebas sin revisar sus órdenes. Ninguno es necesario para compilar la biblioteca. |
| Bibliotecas y paquetes | `CMakeLists.txt:245–254` desactiva por defecto FFmpeg dinámico. `libs/codec/ffmpeg_runtime.c:17–64` permite seleccionar bibliotecas mediante el entorno. `requirements.txt` usa versiones mínimas. | Mantener la opción desactivada y evitar instalar paquetes Python en bloque. Fijar versiones e integridad si más adelante hacen falta. |

Las búsquedas dirigidas no encontraron referencias evidentes a almacenes de contraseñas de navegador, claves SSH o credenciales AWS en el código revisado. Esto no descarta comportamientos indirectos. Antes de ejecutar, comprobar que el proceso no ve el perfil personal ni OneDrive. Trabajar dentro de WSL por sí solo no demuestra ese aislamiento.
