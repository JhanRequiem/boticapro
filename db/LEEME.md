# Base de datos de referencia

| Archivo | Qué es |
|---|---|
| `schema.sql` | Esquema completo para PostgreSQL 16: catálogo maestro, datos de la botica con RLS, consola y CRM, triggers de integridad, FEFO, correlativos, vista del 30 %. Es la migración 0001. |
| `datos_de_prueba.sql` | Juego de datos **difícil**: cada caso rompe algo (ver su encabezado). Fechas relativas a hoy en Lima. |
| `pruebas_garantias.sql` | 28 pruebas que verifican que la base, sola, no deja romper las reglas. |

## Correr

```bash
createdb boticapro_dev
psql -d boticapro_dev -f schema.sql -f datos_de_prueba.sql
psql -d boticapro_dev -f pruebas_garantias.sql 2>&1 | grep RESULTADO
```

Resultado esperado: 28 líneas `RESULTADO|PASS|…`. Validado en PostgreSQL 16.

## Lo importante
- La API se conecta con un rol **sin** `BYPASSRLS` y que no es dueño de las tablas (`boticapro_app`). Si te conectas como superusuario, RLS no aplica y las pruebas de aislamiento no prueban nada.
- Contexto por transacción con `SET LOCAL app.tenant_id`, `app.sede_id`, `app.usuario_id` (y `app.sedes_ids` solo para lectura consolidada).
- El stock se mueve solo insertando en `app.movimiento_inventario`.
