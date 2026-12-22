# Fase 1 · Compatibilidad del cargador

## PE-037 y PE-043 · Decisión de entrada

La carpeta de la edición BCUS98119 contiene EBOOT.BIN en formato SELF v2. La búsqueda por extensiones ELF, SELF, PRX y SPRX no identificó otro candidato independiente. La búsqueda no inspecciona el interior de archivos de recursos. El inspector leyó únicamente las cabeceras en modo binario de lectura. Hay dos cargas con contenido, tres vacías, una plantilla TLS y dos segmentos de parámetros. La entrada declarada cae en datos escribibles, compatible con la hipótesis de un descriptor. Sus valores, las funciones y las importaciones reales siguen sin verificar.

Para repetir la consulta local usar python -B tools/inspect_elf.py --headers RUTA. El modo predeterminado sigue rechazando SELF. Los desplazamientos internos corresponden al ELF declarado. No se usan para leer el contenido del contenedor. No se valida autenticidad.

**Decisión de arranque**. Detener antes de mapear el archivo. Hace falta una entrada ELF PPC64 BE autorizada y accesible para comprobar primero los segmentos y el descriptor, después inventariar importaciones y verificar que existan traducciones de las funciones de entrada. Un ELF propio permite verificar el mecanismo por separado. La fase no acredita que arranque el juego.

## PE-038 y PE-039 · Líneas de trabajo

| Aspecto | Port US | PS3Recomp independiente |
|---|---|---|
| Evidencia | [Auditoría previa](SOURCE_AUDIT.md) y [registro](source-lock.json), 1008 archivos, ZIP ausente en esta revisión | ZIP local verificado por SHA-256 y 1181 archivos |
| Versión y uso | 0.11.0 integrado, referencia nativa para BCUS98119 | 0.20.0, experimentos de plataforma |
| Entrada | installer/infamous.toml también enumera BCES00220. Conservar la edición US y verificar cada artefacto antes de usarlo | runtime/ppu/ppu_loader.cpp describe OPD y TLS. tools/ppu_loader.py interpreta libstub de ET_EXEC |
| Construcción | infamous-recomp espera unidades traducidas y variantes x86 AVX2/SSE4.1 | El smoke propio y las herramientas de traducción permiten probar funciones aisladas. No hay cobertura medida del binario comercial |
| Reutilización | Sin licencia raíz identificada en la revisión previa. No copiar ni publicar | MIT con avisos y dependencias diferenciadas según [PE-003](reviews/PE-003.md) |

Para cerrar la comparación directa hace falta cotejar el ZIP US original con el registro, revisar CMake, manifiesto, main.cpp y stubs.cpp, y contrastar layout de registros, funciones de memoria, inicialización TLS y resolución de símbolos con la rama experimental. No mezclar runtimes ni asumir equivalencia ABI. No se ejecutaron instaladores.

## PE-040 a PE-042 · Alcance del perfil opcional

En web/ppc-elf.mjs, loadProgram(buffer,{profile:'ps3'}) acepta un subconjunto ET_EXEC. El perfil demo sigue siendo el predeterminado. Para pruebas con entradas propias se mantienen 32 cabeceras como máximo, 16 MiB mapeados y páginas de 64 KiB. Se admiten las dos combinaciones adicionales de permisos observadas y cargas vacías acotadas. Se validan tamaño y firma de parámetros de proceso y PRX. La imagen TLS inicial ocupa hasta una página. La dirección de TLS sigue la convención del diagnóstico, sin validar el ABI de hilos del juego.

La entrada se interpreta como dos palabras BE en datos inicializados. La primera apunta a código RX y la segunda a la tabla de contenidos en RW. El consumidor obtiene entry, entryOPD, thread e imports. Dispatcher.link(imports) exige exportaciones registradas por biblioteca y NID. Un stub es un dato opaco. No se parchea código ni se proporcionan servicios LV2 automáticamente.

El perfil rechaza módulos dinámicos, importaciones de variables o TLS, recuentos implícitos, nombres de más de 15 caracteres, NID repetidos por biblioteca y más de 4096 funciones. La única resolución comprobada usa una función propia. No hay lista verificada de servicios faltantes del juego.
