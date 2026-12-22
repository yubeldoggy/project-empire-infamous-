# PE-010 · VFS y almacenamiento experimental v1
## Contrato
`ReadOnlyVFS(entries)` monta pares `{path, blob}` en RAM solo como referencias. `fromFiles(FileList)` usa `webkitRelativePath` si existe o `name`; conserva la raíz seleccionada. Rutas relativas sensibles a mayúsculas, sin segmentos vacíos, `.`/`..`, barras inversas, dos puntos ni caracteres de control. Sin normalización Unicode, sin alias ni resolución de enlaces. Máximo 20.000 archivos, 4096 caracteres por ruta, 255 por segmento. No valida formato, región ni identidad del juego. No monta ISO, PKG, archivos cifrados ni formatos internos; no es un adaptador de syscalls PS3.
- `list()` devuelve metadatos ordenados, `stat(path)` devuelve ruta/tamaño, `read(path, offset, length)` devuelve una copia Uint8Array. Offset/longitud enteros seguros, máximo 1 MiB por lectura, exacta o error; cero bytes en EOF permitido. No se carga ni se copia el archivo completo por el VFS. El límite es por llamada, no un límite total de memoria, ni un benchmark de streaming.
- `hashRange` usa SHA-256 de un fragmento acotado. En UI se muestran como máximo 10 rutas y hash de hasta 64 KiB del primer archivo. No es hash integral. Los archivos originales se mantienen intactos; no hay llamadas de red ni backend de carga. Desmontar descarta referencias de la aplicación; no promete borrado seguro en RAM. No publicar nombres/hashes privados sin consentimiento.

## Almacenamiento
`openSaveStore({prefer:'auto'|'opfs'|'idb'})`: OPFS si API disponible, si no IndexedDB. Un fallo de acceso, cuota o escritura se reporta; nunca cambia silenciosamente de backend. Selección manual disponible. OPFS usa directorio privado `empire-fixture-v1`; IndexedDB base del mismo nombre, store `slots`, versión 1. `put(slot,Uint8Array)`, `get(slot)` (null si ausente), `remove(slot)` idempotente, `close()`. Nombres ASCII 1–64 (`A-Z a-z 0-9 _ -`), máximo 1 MiB por slot. Bytes se copian. IndexedDB espera finalización de transacción; OPFS espera cierre de escritor. No promete persistencia frente a eliminación del perfil, cuotas, modo privado o expulsión del almacenamiento. Sin migración, locks multi-tab, backups, journaling ni guardados reales; un fallo puede dejar ranura de prueba residual. No integrar con datos del juego todavía.

## Aceptación en navegador
1. Ejecutar `python tools/serve.py`, entrar en http://127.0.0.1:8080 desde Chrome/Edge. Seleccionar un archivo de prueba con bytes ASCII `abc` (sin salto de línea); tamaño 3 y SHA-256 `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`. Desmontar y verificar ausencia de metadatos. Seleccionar carpeta sintética y comprobar rutas relativas.
2. Ejecutar almacenamiento explícitamente con OPFS y luego IndexedDB. Esperado `PASS · <backend> · lectura parcial: true · reapertura: true · eliminación: true`. El probe crea una ranura UUID, escribe cuatro bytes, cierra y reabre backend, verifica y limpia. Si hay error registrar texto exacto, navegador y versión. No sustituir un error por PASS. El probe verifica reapertura de backend, no persistencia tras reinicio del navegador; probar esto aparte antes de uso real.
3. Probar WASM y WebGPU anteriores; registrar evidencia. Node verifica semántica JS, slices, SHA-256 y adaptadores mediante mocks, no las APIs reales. M3 sigue pendiente.

## Integración futura
Codex debe comparar semántica con el filesystem/HLE upstream, mapeo guest, mount points, descriptores, offsets, async/blocking, DMA, caché y presupuesto de memoria. No sustituir el runtime con este fixture. Definir estrategia de almacenamiento de partidas por edición, exportación/backup y recuperación; revisar licencias antes de incorporar componentes. No copiar assets ni descifrar archivos.

## Perfil de disco y lecturas secuenciales

El perfil de referencia requiere BCUS98119, VERSION 02.00, APP_VER 01.00, categoría DG y firma SCE. Se contrastan los identificadores de PARAM.SFO y PS3_DISC.SFB normalizando el guion. Los metadatos están limitados a 64 KiB por archivo y se leen en bloques de 4 KiB. De EBOOT.BIN se solicitan ocho bytes. Se rechazan raíces ambiguas, tablas fuera de límites, datos obligatorios ausentes e identificadores contradictorios. No se comprueban todos los recursos ni la integridad de la copia.

El navegador enumera los archivos de la carpeta elegida (límite de 20.000). El informe de edición se muestra solo en el panel local. Para limitar el acceso a tres rutas concretas, usar la herramienta Node descrita en el README. Códigos de salida 0 para perfil coincidente, 2 para otro perfil legible y 1 para error de lectura o estructura.

El generador asíncrono ReadOnlyVFS.blocks acepta offset y length en bytes, blockSize de 1 a 1.048.576 (65.536 por defecto) y una señal AbortSignal opcional. Usa enteros seguros de JavaScript sin truncar a 32 bits. La última entrega puede ser menor y una longitud cero no produce entregas. Un break evita solicitar el próximo bloque. Si se cancela durante una lectura, se descarta su resultado al terminar. El consumidor debe procesar y soltar cada bloque para mantener acotada la memoria.

```js
for await (const {offset, bytes} of vfs.blocks(path, {signal})) {
  await consumir(offset, bytes);
}
```

## PE-033 · Índice PSARC y rangos

En Archivos locales, elegir un solo archivo .psarc o .psarc_s con el selector Archivos. El panel muestra el códec, entradas, bloques y tamaño de cabecera más índice. La extensión no garantiza compatibilidad. El panel no extrae contenido ni guarda nombres en diagnósticos.

El módulo web/psarc.mjs expone openArchive(vfs, path). El resultado permite stat(id) y read(id, inicio, longitud) por número de entrada. La lectura usa sumas acumuladas para localizar el bloque sin recorrer el contenido anterior. Los bloques sin comprimir se leen por rango y los zlib se descomprimen de uno en uno. La integridad de datos comprimidos solo se comprueba al leer los bloques solicitados.

Subconjunto experimental basado en la [descripción de PSARC](https://www.psdevwiki.com/ps3/PlayStation_archive_%28PSARC%29). Versiones 1.3 y 1.4, cabecera de 32 bytes, entradas de 30, campos de 40 bits, bloques de 64 KiB y tabla de tamaños de 16 bits. Límite de 100.000 entradas, 8 MiB de índice con cabecera y 1 MiB por lectura. Se excluyen tablas cifradas, LZMA y resolución de nombres. El índice auxiliar ocupa memoria adicional. Solo se probaron muestras generadas en memoria.

## Verificación local de índices PSARC

Ejecutar con Node 24 mediante `node tools/audit-psarc.mjs "directorio de paquetes"`. Recorre subdirectorios, omite enlaces simbólicos y muestra resultados en la terminal sin guardar informes. El lector recibe una vista limitada al índice. El tamaño total del archivo se usa para validar límites sin leer los bloques de recursos. Un código de salida distinto de cero indica archivos rechazados o ausencia de paquetes.

En la copia BCUS98119 se aceptaron las estructuras de dos paquetes .psarc_s y nueve .psarc. Las once cabeceras indican versión 1.3, zlib y bloques de 64 KiB. Total de 80.969 entradas de índice y 2.650.900 bytes de cabeceras e índices. El recuento incluye entradas internas y no equivale a recursos únicos. No se comprobó la descompresión ni la integridad de cada recurso.

## Caché de bloques PSARC

openArchive(vfs, path, {cacheBytes}) conserva bloques zlib ya descomprimidos por archivo abierto. El límite predeterminado es 4 MiB. Cero desactiva la retención. Los bloques sin compresión conservan la lectura directa por rango. Una clave combina desplazamiento, tamaño almacenado y tamaño esperado. Las solicitudes concurrentes de la misma clave comparten una operación y reciben copias independientes.

El límite se aplica a los datos retenidos. Índice, resultados y descompresiones en curso consumen memoria adicional. Al llenarse, se descarta el bloque usado menos recientemente. Los fallos no se guardan. clearCache() descarta los bloques sin cancelar lecturas activas e impide que una descompresión anterior repueble la caché. cacheStats muestra contadores acumulados y ocupación actual.

La prueba sintética de tests/cache-camera.test.mjs solicita los bloques 0, 1, 0, 1, 0, 2, 0, 2. Sin retención hay ocho lecturas de datos y con 128 KiB hay tres, cinco aciertos y una expulsión. Se excluyen las lecturas de cabeceras. El resultado no estima tiempos del juego.
## PE-033 · Historial local del monitor

Desde el monitor, ejecutar un diagnóstico completo, elegir una de las tres ranuras y pulsar «Guardar resumen». Para recuperarlo, abrir el mismo origen (protocolo, host y puerto) con el mismo perfil y pulsar «Recuperar resumen». Solo se guardan fecha, pico de memoria, tiempo de lectura y recuento de cuadros. No son partidas.

Cada ranura alterna dos registros con generación y SHA-256. Se verifica el contenido al leer y después de escribir. Un bloqueo Web Locks serializa las operaciones de la interfaz por ranura. Si una copia está dañada se ofrece la válida. Los fallos de acceso se propagan sin cambiar de almacén. El resumen de integridad detecta daños accidentales y no autentica al autor. Ambas copias comparten origen y pueden perderse al borrar datos del navegador. El usuario no necesita seleccionar archivos.

## PE-033 · Lectura desde el programa PPC64 propio

La prueba de memoria incluye file.elf y file.wasm. Reproducir con `python3 tools/build_memory.py --build` en Ubuntu aislado y servir únicamente build/pe031-memory en localhost como indica PAGED_MEMORY.md. El generador crea message.txt con siete bytes propios. Un Worker monta demo/message.txt y un Blob sintético de 8 MiB más cuatro bytes. FileReaderSync lee segmentos de hasta 64 KiB bajo demanda.

El programa traducido usa sc con 801, 802, 804 y 818. El despachador de PS3Recomp deriva las cuatro operaciones a un adaptador JS privado de solo lectura. Lee la ruta desde la memoria del invitado y escribe el descriptor, cuatro bytes y el contador de 64 bits en big-endian. El programa devuelve EMPI en r8. El diagnóstico repite con montaje vacío y comprueba ENOENT, EBADF, cierre y ausencia de descriptores pendientes. No utiliza sys_fs.c completo, almacenamiento persistente ni rutas del equipo.

La PPU mantiene dos descriptores y solicita ocho bytes desde cuatro bytes antes del final. Recibe TAIL y lee EMPI desde el primer archivo. El adaptador admite posiciones absolutas, relativas y desde el final dentro del recurso. También se ensayan EOF, desplazamiento negativo inválido y 65.540 bytes en dos bloques. Se limita cada solicitud a 1 MiB. La prueba usa recursos sintéticos montados en memoria. No mide el consumo total del navegador ni abre rutas del equipo.
