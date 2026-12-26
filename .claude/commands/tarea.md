---
description: Implementa una tarea del backlog siguiendo el método del proyecto (prueba primero, una regla por tarea)
argument-hint: <ID de la tarea, p. ej. F1-07>
---

Implementa la tarea **$ARGUMENTS** de `tareas/backlog.md`.

1. Lee la tarea completa. Abre `docs/04-reglas-de-negocio.md` y lee **textualmente** cada regla `RN-…` que cita, y los criterios `CA-…` en `tests/criterios-de-aceptacion.md`.
2. Si la tarea depende de una decisión abierta (`D-xx` en `docs/10-decisiones.md`), detente y dime qué falta decidir.
3. Revisa el prototipo (`prototipo/index.html`) solo para el comportamiento visible de la pantalla. No copies su código.
4. Escribe primero las pruebas de los criterios (`it('CA-xx …')`) contra PostgreSQL con `db/datos_de_prueba.sql`. Ejecútalas y muéstrame que fallan.
5. Implementa lo mínimo para que pasen, respetando todas las reglas de `CLAUDE.md`.
6. Ejecuta las pruebas de la tarea, `pnpm test` completo y `db/pruebas_garantias.sql` (28/28).
7. Termina con: archivos cambiados, criterios que pasan, y cualquier punto donde la regla te pareció ambigua.
