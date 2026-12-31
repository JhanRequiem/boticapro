# BoticaPro — contexto para Claude

SaaS para boticas y farmacias del Perú: punto de venta, inventario por lote y cumplimiento sanitario (DIGEMID, SUNAT). Multi-tenant: cada cuenta es una empresa (RUC) con una o varias sedes.

## Dónde está cada cosa
- `docs/04-reglas-de-negocio.md`: **fuente de verdad del comportamiento** (IDs `RN-…`). Léela antes de tocar inventario, venta, caja, dispensación o cumplimiento.
- `tests/criterios-de-aceptacion.md`: criterios `CA-…` (app) y `CS-…` (sitio). Cada uno es una prueba automatizada.
- `db/schema.sql`: modelo y garantías de la base (RLS, triggers). `db/pruebas_garantias.sql` las prueba. El esquema es la migración 0001 y ya no se edita: cada cambio va en un archivo nuevo de `db/migraciones/`.
- `docs/02-arquitectura.md` (stack, contexto de tenant, flujo de cobro) · `docs/05-permisos…` · `docs/07-integraciones.md` · `docs/11-sitio-publico…`.
- `prototipo/index.html` (app) y `prototipo-sitio/index.html` (sitio): especificación visual. **No copiar su código**: es JavaScript en memoria para demostrar.
- `docs/10-decisiones.md`: lo decidido y lo abierto. Si una tarea depende de una decisión abierta (D-xx), **detente y pregunta**.

## Reglas que no se negocian en ninguna tarea

**Dominio**
1. Toda consulta de operación lleva tenant **y** sede. La base lo impone con RLS: nunca te conectes con un rol que tenga `BYPASSRLS`, nunca uses `SET` (solo `SET LOCAL` dentro de la transacción). En la API, consulta siempre con `BaseDatos.tx` (`apps/api/src/plataforma/`): el interceptor ya abrió la transacción con su contexto. Toda ruta nueva exige sesión y sede; `@SinSede()` y `@SinContexto()` son la excepción y no pueden leer datos de la botica.
2. El stock vive en el **lote**. Nunca hagas `UPDATE lote SET stock`: inserta un `movimiento_inventario` y el trigger actualiza el lote. Todo ingreso, venga de donde venga, pasa por la función única de `apps/api/src/inventario/ingreso.ts`.
3. Salida **siempre FEFO** con `app.fefo_asignar()` dentro de la transacción del cobro. No reimplementes FEFO en el cliente ni en la API.
4. Lote vencido (`vencimiento < hoy en Lima`) bloqueado para venta. El día del vencimiento todavía se vende.
5. Costo de la venta = costo del lote que salió (`comprobante_item_lote`).
6. Ningún reporte guarda agregados propios: todo se deriva de comprobantes, pagos y movimientos. La venta se suma siempre desde `app.v_venta` y `app.v_venta_linea`.
7. Datos de paciente (recetas, tratamientos, dispensaciones): solo QF y DT, enmascarados para los demás **desde el servidor**, y cada lectura escribe bitácora.
8. Fracciones en unidad mínima: vender un blíster de 10 descuenta 10.
9. Controlados: la dispensación (libro, correlativo) se registra **al cobrar**, en la misma transacción.
10. Prohibidos, listado de genéricos, afectación de IGV, listas de controlados y códigos OPPF son **datos del catálogo maestro**, nunca constantes en el código.

**Plataforma**
11. La consola del proveedor es otra aplicación, otro dominio, otro rol de base de datos. Ningún token cruza.
12. El número de tarjeta nunca pasa por el servidor: token de la pasarela + últimos 4.
13. Soporte: motivo escrito, autorización de la botica, datos de paciente enmascarados, sin edición; bitácora al entrar y al salir.
14. Nada se borra (`DELETE` revocado): se anula, se revierte con su documento o se desactiva.

## Convenciones
- Español en el dominio (`producto`, `lote`, `comprobante`, `dispensacion`); inglés solo en lo técnico del framework. No mezclar dentro de una entidad.
- Montos `numeric(12,2)`, costos unitarios `numeric(14,6)`; en TypeScript con `decimal()` y `aMonto()` de `packages/dominio`, **nunca `number` para dinero**. IGV: `calcularIgv`.
- Fechas de vencimiento como `date`. «Hoy» = `app.hoy_lima()` / `fechaNegocio()` de `packages/dominio`, zona `America/Lima`, nunca UTC.
- Toda operación que cambia stock escribe su movimiento en la misma transacción.
- Los permisos se aplican en el servidor (guard + serializador). El plan también: `@Modulo('<módulo>')`; `@Siempre()` deja pasar una ruta aunque la cuenta esté suspendida. Ocultar en el cliente no cuenta. Ruta con permiso: `@Exige('<permiso>')`. Costos y paciente se filtran solos por el nombre del campo: usa los nombres de doc 05 §2.
- Bitácora: `Bitacora.registrar` (`apps/api/src/plataforma/bitacora.ts`) en la misma petición que lee o cambia. Toda ruta que entrega datos de paciente sin máscara la llama con `ver_paciente`. En `detalle` nunca van datos del paciente.
- Errores de dominio con código estable: `STOCK_INSUFICIENTE`, `LOTE_VENCIDO`, `PRODUCTO_PROHIBIDO`, `RECETA_VENCIDA`, `TURNO_CERRADO`, `PERMISO_<nombre>`, `LIMITE_PLAN`, `MODULO_CERRADO`, `CUENTA_SUSPENDIDA`. Lista completa: `packages/dominio/src/errores.ts`.

## Cómo trabajar una tarea
1. Lee la tarea (`tareas/backlog.md`) y las reglas `RN-…` que cita, en el documento, no de memoria.
2. Escribe primero la prueba del criterio (`it('CA-xx …')`) contra PostgreSQL con `db/datos_de_prueba.sql`. Debe fallar.
3. Implementa lo mínimo para que pase. **Una regla por tarea.**
4. Verifica: la prueba pasa, `db/pruebas_garantias.sql` sigue 28/28, y revisaste la salida **contra la regla**, no contra la impresión.

## Definición de terminado
Cumple sus criterios con prueba automatizada · respeta tenant y sede · permisos en el servidor · escribe sus movimientos y asientos de bitácora · funciona con el juego de datos difícil. No cuenta si la validación vive solo en el navegador.

## Qué no se construye
Respaldo/restauración desde la interfaz · servidor local o configuración de red · búsqueda por acción terapéutica o síntoma (sería software sanitario) · puntos acumulables · app móvil nativa · emisión de los comprobantes de la suscripción.

## Comandos
- Requisitos: Node 26, pnpm 12 y Docker encendido (las pruebas levantan un PostgreSQL 16 desechable). Instalar: `pnpm install`
- Garantías de la base (28/28): `pnpm test garantias` · A mano: `psql -f db/schema.sql -f db/migraciones/0002_sesiones.sql -f db/migraciones/0003_catalogo_de_la_botica.sql -f db/migraciones/0004_venta.sql -f db/migraciones/0005_abastecimiento.sql -f db/migraciones/0006_cumplimiento.sql -f db/migraciones/0007_plataforma_comercial.sql -f db/migraciones/0008_cadena_y_clientes.sql -f db/migraciones/0009_la_prueba_dura_entera.sql -f db/migraciones/0010_producto_propio.sql -f db/datos_de_prueba.sql -f db/pruebas_garantias.sql 2>&1 | grep RESULTADO`
- Pruebas: `pnpm test` · Lint: `pnpm lint` · Tipos: `pnpm typecheck` · Compilar: `pnpm build` · Formato: `pnpm format`
- API: `pnpm build && DATABASE_URL=postgres://boticapro_app:<clave>@localhost/boticapro_dev pnpm --filter @boticapro/api start` (rol y clave: `db/LEEME.md`) · Botica: `pnpm --filter @boticapro/web dev` · Consola: `pnpm --filter @boticapro/consola dev`
- API de la consola: `DATABASE_URL_CONSOLA=postgres://boticapro_consola:<clave>@localhost/boticapro_dev PORT=3001 node apps/api/dist/main-consola.js`. Rutas en `apps/api/src/consola/`: quién entra a cada una lo dice `@Para(...roles)`; la base la consultan con `BaseConsola.tx`.
- Ver la app con datos de prueba, sin Docker ni configuración: `pnpm demo` (en Windows, doble clic en `ver-boticapro.bat`). Levanta su propio PostgreSQL, las dos API, la botica (5173), la consola (5174) y el sitio (4321).
- Sitio: `pnpm --filter @boticapro/sitio dev` (Astro, puerto 4321). Páginas en `src/pages`, datos de la empresa y planes en `src/datos.ts`, artículos en `contenido/blog/*.md`: su nombre es su dirección. Los formularios van a `/api/publico/…`, que es la API de la consola. Al publicar: `SITIO_URL`, `PUBLIC_URL_APP` y `PUBLIC_WHATSAPP`.
- La consola necesita su primer operador: `node apps/api/dist/crear-operador.js`. Entra con correo y clave; `SEGUNDO_FACTOR=si` pide además el código del celular (doc 12). `TAREAS=si` en **un solo** proceso de la consola cobra las suscripciones y cierra los soportes vencidos, cada hora. `VITE_URL_BOTICA` le dice dónde está la app de la botica.
- SUNAT y la consulta de DNI/RUC: sin `INTEGRACIONES` no hay proveedor y los comprobantes quedan «pendiente»; con `INTEGRACIONES=prueba` (la usa `pnpm demo`) contestan adaptadores falsos. En producción, `prueba` impide arrancar.
- La web llama a la API en `/api/…`, en su mismo origen. En desarrollo lo resuelve Vite (`API_URL`, por defecto `http://localhost:3000`); en producción, el proxy debe quitar el prefijo `/api`.
- TypeScript se queda en 6.0 hasta que `typescript-eslint` admita la 7.
