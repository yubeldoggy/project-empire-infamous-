# Reglas para Codex y otros agentes
Objetivo: portar el juego original al navegador; no crear un clon ni afirmar compatibilidad sin evidencia.
1. Lee README, ARCHITECTURE, ROADMAP, SOURCE_AUDIT, DISTRIBUTION, WORK_QUEUE y STATUS antes de editar. Inspecciona las referencias localmente; no vuelvas a descargar todo ni pegues archivos enteros en el chat.
2. Una tarea pequeña de WORK_QUEUE por sesión. Indica archivos a modificar, criterio de aceptación y bloqueos antes de editar. No mezclar refactors con cambios funcionales.
3. No tocar references/, local/ ni el trabajo de otro agente. No push, publicación, instalación global ni ejecución de binarios externos sin permiso explícito del usuario.
4. Mantener dos líneas separadas: upstream 0.20.0 para experimentos de plataforma y runtime fijado de cada port 0.11.0 para baseline nativo. No sustituir una por otra sin pruebas de compatibilidad.
5. No copiar código de los ports sin permiso/licencia verificada. Auditar dependencias (incluyendo terceros dentro del upstream), no asumir que MIT cubre todo. Sin distribución de assets, claves, ejecutables del juego ni outputs derivados no autorizados.
6. Pruebas mínimas dirigidas al cambio; ejecutar suite completa en integración. No inventar resultados. Mantener cambios pequeños, revisar diff y registrar comandos/resultados en STATUS. No ocultar fallos ni cambiar pruebas para hacerlas pasar.
7. Las pruebas sintéticas no son pruebas del juego. Mantener la interfaz de diagnóstico separada de cualquier función real de juego.
8. No cambiar el contrato ABI v1 sin actualizar pruebas y documentación. El núcleo actual es un ejemplo original, no un emulador.
9. Para esta entrega, leer primero `docs/HANDOFF.md`. No ampliar los fixtures sin una necesidad comprobada; priorizar gates A–F. Los servicios privados y scheduler sintético no son LV2. Revisar el manifiesto antes de empaquetar; nunca incluir datos del juego.
