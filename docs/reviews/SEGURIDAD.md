# PS3Recomp 0.20.0 · Revisión estática de seguridad

**Decisión para PE-001.** Limitar el siguiente paso a compilar la biblioteca en un entorno de desarrollo aislado, sin credenciales, archivos personales ni permisos de administrador. No ejecutar todavía el runtime con entradas externas. No se observó una transferencia de datos durante esta revisión porque el programa no se ejecutó.

## Evidencia y alcance

El SHA-256 de `build/pe001/ps3recomp-master.zip` coincide con [el registro](../source-lock.json) — `7ad10dbc9066b2c12f68eae9da9a51198d8c12c1bb5a668af407a1b21c2b43ee`. Se compararon los bytes de 1.181 archivos con el árbol extraído. Hubo cero diferencias y cero archivos adicionales. El hash identifica la copia, sin certificar su seguridad.

Se buscaron llamadas de red, procesos, carga de bibliotecas, rutas de archivos y referencias a credenciales. Se leyeron las rutas de código siguientes, relativas a la raíz de PS3Recomp. La comparación de archivos fue completa. La revisión manual fue selectiva. No se inspeccionaron todas las dependencias transitivas, el tráfico real ni los ports 0.11.0.

## Qué puede ocurrir y cuándo

| Momento | Evidencia | Medida recomendada |
| --- | --- | --- |
| Configuración y compilación | El script local `tools/build_pe001.py` selecciona la biblioteca. En el CMake principal no se localizaron descargas automáticas. Las órdenes Python de `CMakeLists.txt:969–983` generan material para la prueba posterior. | Revisar cualquier cambio del ZIP o del proceso de compilación. Aislar también CMake y los generadores. No ejecutar el objetivo global por comodidad. |
| Identidad en línea | `libs/network/np_psnr.c:62–100,137–141` puede tomar USER o USERNAME como identificador de jugador si se habilita PSNR sin un alias válido. La configuración del servidor puede establecer las variables internamente. | Omitir el servidor y dejar sin definir PS3_NET_ONLINE y PSNR_SERVER. El código comprueba presencia, por lo que asignar «0» no garantiza desactivación. |
| Otras conexiones | `libs/network/cellHttp.c:489–525` resuelve nombres y conecta por TCP. `libs/network/sysNet.c:540` conecta sockets del anfitrión. La opción de PSNR por sí sola no cubre esas rutas. | Para las pruebas locales, bloquear salida de red en el entorno de prueba. No se demostró que el arranque invoque estas funciones. |
| Archivos personales | `runtime/syscalls/sys_fs.c:130–136,213–253,484–525` traduce rutas y permite abrir archivos en escritura. Normalizar separadores no acredita que toda ruta quede dentro del directorio elegido. | Exponer solo un directorio temporal con datos sintéticos. Antes de aceptar entradas externas, comprobar límites de montaje y enlaces simbólicos. No se comprobó una fuga. |
| Procesos opcionales | `tools/regress.py:56,82,291` ejecuta órdenes con intérprete de comandos desde el registro de pruebas. `libs/video/rsx_live_draw.c:9453–9466` arma una orden de FFmpeg si se activa LD_RECORD. | Mantener la grabación desactivada. No ejecutar registros de pruebas sin revisar sus órdenes. Ninguno es necesario para compilar la biblioteca. |
| Bibliotecas y paquetes | `CMakeLists.txt:245–254` desactiva por defecto FFmpeg dinámico. `libs/codec/ffmpeg_runtime.c:17–64` permite seleccionar bibliotecas mediante el entorno. `requirements.txt` usa versiones mínimas. | Mantener la opción desactivada y evitar instalar paquetes Python en bloque. Fijar versiones e integridad si más adelante hacen falta. |

Las búsquedas dirigidas no encontraron referencias evidentes a almacenes de contraseñas de navegador, claves SSH o credenciales AWS en el código revisado. Esto no descarta comportamientos indirectos. Antes de ejecutar, comprobar que el proceso no ve el perfil personal ni OneDrive. Trabajar dentro de WSL por sí solo no demuestra ese aislamiento.
## PE-001 · Revisión preventiva de compilación nativa

Ámbito de esta revisión estática: PS3Recomp 0.20.0, biblioteca de Linux. Mantener aparte los runtimes 0.11.0. El ZIP fijado se busca en `build/pe001/ps3recomp-master.zip`. No se necesita una copia del juego.

| Riesgo y líneas de CMakeLists.txt | Decisión y diagnóstico |
|---|---|
| CMake anterior a 3.20 o compiladores incompletos, 1–17 | Se exige C17 y C++20. Verificar cmake, make, cc y c++ en Linux. Sus versiones no garantizan que los estándares estén disponibles. CMake deberá validar el compilador y el enlazador. |
| Selección del backend de fibras, 25–48 | Usar ucontext en Linux. El backend aarch64 de este árbol está restringido a Apple arm64. Si faltan cabeceras, comprobar la biblioteca de desarrollo del sistema. |
| SDL2 y Threads, 185–216 | Windows enlaza bibliotecas distintas. En Ubuntu comprobar build-essential, pkg-config y libsdl2-dev. La comprobación de sdl2.pc es un requisito del script. CMake busca SDL2 por separado. Si solo falla el segundo paso, revisar SDL2Config.cmake y CMAKE_PREFIX_PATH en el entorno Linux. La detección de Threads se confirma al configurar. |
| Dependencias opcionales, 84–97, 116–121, 245–254 y 289–320 | Mantener desactivados Vulkan, FFmpeg dinámico y ATRAC LGPL. glslang y SPIRV-Cross se buscan opcionalmente. No instalar SDK gráficos para resolver un fallo de SDL2. |
| Opciones de CPU, 418–427 | CMake sondea -msse4.1. No forzar la bandera. Que el compilador la acepte no prueba que la CPU la pueda ejecutar. |
| Objetivos, 154–157 y 960–988 | Construir solo ps3recomp_runtime. El objetivo UNIX de arranque genera archivos mediante Python y se valida por separado. Una biblioteca creada no demuestra que el ejecutable enlace ni arranque. |

### Procedimiento local para una sesión autorizada

1. En una copia de trabajo Linux separada del perfil personal, ejecutar `python3 tools/build_pe001.py`. El modo predeterminado valida el ZIP y consulta versiones sin extraer ni configurar. Windows solo valida el ZIP e informa del bloqueo.
2. Interpretar la salida del proceso. El código 2 indica entorno pendiente, el 1 un error y el 0 éxito del modo elegido. Revisar el registro de cada intento en `build/pe001/run-*/pe001.log`. Puede incluir rutas locales. Mantenerlo privado.
3. Solo con autorización para compilar, usar `python3 tools/build_pe001.py --build`. Se repiten los controles y se extraen los bytes verificados en una carpeta nueva para no mezclar cachés ni sobrescribir otras copias. El script limita el paralelismo a dos trabajos y verifica que exista una biblioteca no vacía en `native/libps3recomp_runtime.a` dentro de ese intento.

El script no instala paquetes, no invoca sudo ni ejecuta la biblioteca. Los directorios nuevos separan intentos, pero no aíslan permisos del proceso. La compilación y sus resultados siguen pendientes.
