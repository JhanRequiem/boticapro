---
description: Revisa los cambios actuales contra las reglas invariables del proyecto
---

Revisa el diff actual (`git diff` y `git diff --staged`) contra las reglas de `CLAUDE.md` y `docs/04-reglas-de-negocio.md`. Para cada archivo cambiado, busca específicamente:

- Consultas o conexiones que puedan saltarse tenant o sede (rol con BYPASSRLS, `SET` en vez de `SET LOCAL`, consultas fuera del interceptor de contexto).
- Cambios de stock sin `movimiento_inventario`, o `UPDATE` directo a `lote.stock`.
- Selección de lote que no use `app.fefo_asignar()`.
- Fechas de negocio calculadas en UTC (`toISOString`, `new Date('AAAA-MM-DD')`, `CURRENT_DATE` sin zona).
- Dinero en `number` o `float`.
- Costos o datos de paciente que llegan al cliente sin permiso (revisa los serializadores, no la UI).
- Datos regulatorios escritos como constantes en el código.
- `DELETE`.
- Agregados guardados para reportes.

Informa cada hallazgo con archivo, línea, la regla que rompe y un escenario concreto que lo demuestra. Si no hay hallazgos, dilo en una línea.
