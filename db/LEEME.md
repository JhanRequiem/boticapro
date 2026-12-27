# Base de datos de referencia

| Archivo | Qué es |
|---|---|
| `schema.sql` | Esquema completo para PostgreSQL 16: catálogo maestro, datos de la botica con RLS, consola y CRM, triggers de integridad, FEFO, correlativos, vista del 30 %. Es la migración 0001 y ya no se edita. |
| `migraciones/` | Cambios de la base, numerados y aplicados en orden. `0001_esquema_base.sql` es una copia exacta de `schema.sql`; cada cambio nuevo va en su propio archivo (`0002_…sql`). |
| `datos_de_prueba.sql` | Juego de datos **difícil**: cada caso rompe algo (ver su encabezado). Fechas relativas a hoy en Lima. |
| `pruebas_garantias.sql` | 28 pruebas que verifican que la base, sola, no deja romper las reglas. |

## Correr

Automático, con Docker encendido: `pnpm test garantias`. Levanta un PostgreSQL 16 desechable, aplica las migraciones, carga los datos y exige 28/28. El CI lo corre en cada PR.

A mano:

```bash
createdb boticapro_dev
psql -d boticapro_dev -f schema.sql -f datos_de_prueba.sql
psql -d boticapro_dev -f pruebas_garantias.sql 2>&1 | grep RESULTADO
```

Resultado esperado: 28 líneas `RESULTADO|PASS|…`. Validado en PostgreSQL 16.

## Lo importante
- La API se conecta con un rol **sin** `BYPASSRLS` y que no es dueño de las tablas (`boticapro_app`). Si te conectas como superusuario, RLS no aplica y las pruebas de aislamiento no prueban nada. La API lo comprueba al arrancar y se detiene si el rol es superusuario, tiene `BYPASSRLS` o es dueño de las tablas.
- El rol nace sin acceso. Para que la API entre, una sola vez como administrador: `ALTER ROLE boticapro_app LOGIN PASSWORD '<clave>'`. La clave va en `DATABASE_URL`, nunca en el repositorio.
- Contexto por transacción con `SET LOCAL app.tenant_id`, `app.sede_id`, `app.usuario_id` (y `app.sedes_ids` solo para lectura consolidada).
- El stock se mueve solo insertando en `app.movimiento_inventario`.
