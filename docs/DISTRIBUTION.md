# Distribución y publicación
## Ahora
Repositorio privado/local de infraestructura propia. Las referencias, copias originales y salidas derivadas del juego se mantienen fuera del control de versiones. No distribuir los ZIP de terceros dentro del starter. Auditar código, imágenes, binarios, dependencias y licencias antes de elegir una licencia para nuestras contribuciones. MIT de PS3Recomp exige preservar aviso de copyright y licencia; revisar por separado terceros como codecs. La ausencia de licencia general en un port no otorga permiso de redistribución.

## Futuro
Distribuir solo componentes autorizados: frontend, runtime cuya licencia permita distribución, herramientas de preparación y documentación. Los usuarios aportan su copia compatible localmente. No servir ni subir assets protegidos, firmware, claves, ejecutables o código generado del juego sin permiso adecuado. Una copia legítima no autoriza automáticamente todas las formas de modificación/distribución. Solicitar permisos y asesoría jurídica si se pretende publicar.

## Hosting propuesto
Sitio estático HTTPS con cabeceras COOP: same-origin y COEP: require-corp para habilitar aislamiento cuando se necesiten hilos; MIME application/wasm; recursos same-origin o compatibles con CORS/CORP. El servidor de desarrollo de este paquete NO es un servidor de producción. Probar Chrome/Edge primero; Firefox/Safari solo tras pruebas reales. Sin telemetría por defecto. No subir archivos locales ni procesarlos en backend. Si hace falta una herramienta local de generación, distinguirla claramente de la ejecución final en navegador. No prometer ejecución en un clic hasta demostrarlo.

## Release gates
Auditoría de procedencia y licencias, ausencia de datos de juego, hashes/reproducibilidad, tests, revisión de dependencias, pruebas reales de navegador y documentación honesta. Versionado 0.x mientras experimental. Sin uso de logos oficiales ni apariencia de afiliación.
