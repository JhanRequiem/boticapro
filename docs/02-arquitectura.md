# 02 · Arquitectura

> **Estado:** stack confirmado (D-00 en [`10-decisiones.md`](10-decisiones.md)). Lo que **no** es negociable, cambie el stack o no, son los principios de §1: están probados en [`db/schema.sql`](../db/schema.sql).

## 1. Principios

1. **La base de datos defiende las reglas críticas.** Aislamiento por tenant y sede (RLS), stock solo por movimiento, lote vencido sin venta, prohibidos, temperatura, recetas, correlativos. Si la API se equivoca, la base rechaza la operación. Ver garantías G1–G9 en el encabezado del esquema.
2. **Multi-tenant en una sola base, con RLS forzado.** Cada fila de la botica lleva `tenant_id`; las de operación, además, `sede_id`. La API fija el contexto con `SET LOCAL` al abrir cada transacción. Sin contexto, la consulta **falla**.
3. **Una transacción por operación de negocio.** Cobrar = FEFO con filas bloqueadas + correlativo + comprobante + ítems + asignación de lotes + movimientos + pagos + dispensaciones + bitácora. Todo o nada.
4. **Los permisos se aplican en el servidor.** El cliente oculta por comodidad; el servidor no envía lo que el rol no puede ver (costos, datos de paciente).
5. **Nada se borra; nada se agrega aparte.** Sin `DELETE`; reportes derivados de las fuentes.
6. **Dos aplicaciones, dos sesiones.** La app de la botica y la consola del proveedor no comparten dominio, sesión, token ni rol de base de datos. Son dos procesos: `apps/api/src/main.ts` (rol `boticapro_app`) y `apps/api/src/main-consola.ts` (rol `boticapro_consola`).
7. **El catálogo maestro es dato del proveedor.** Prohibidos, listado de genéricos, afectación de IGV, listas de controlados y códigos OPPF se mantienen una vez y se publican a todas las cuentas. Nunca en el código.

## 2. Stack

| Capa | Elección | Por qué |
|---|---|---|
| Lenguaje | TypeScript en todo el monorepo (pnpm workspaces) | Tipos compartidos entre API y front; Claude lo maneja bien. |
| API | Node 26 + NestJS | Guards e interceptores encajan con permisos por rol y contexto de tenant. |
| Acceso a datos | Kysely (SQL tipado) + `pg` | SQL explícito: RLS, `SET LOCAL`, `FOR UPDATE` y funciones de la base sin pelear con un ORM. |
| Migraciones | SQL plano numerado (`db/migraciones/0001_…sql`) | Triggers y políticas se leen y revisan tal cual. La 0001 parte de `db/schema.sql`. |
| Base de datos | PostgreSQL 16 administrado | RLS, triggers, `security_invoker`. |
| Colas y tareas | pg-boss (sobre PostgreSQL) | Reportes del mes, avisos. Sin otra infraestructura. Se instala cuando llegue la primera de esas tareas: el envío a SUNAT no la necesita, su cola es la tabla `comprobante` (migración 0004). |
| Front botica | React 19 + Vite + TanStack Query + React Router | En línea con tolerancia a cortes de minutos: cola de reintento y aviso (D-01). |
| Front consola | App React separada, otro dominio | Principio 6. |
| Estilos | Tokens del prototipo (colores, tipografía Plus Jakarta Sans, radios) | El prototipo es la especificación visual. |
| Pruebas | Vitest; integración contra PostgreSQL efímero (Testcontainers o `docker compose`) | RLS y triggers no se prueban con mocks. |
| Autenticación | Sesión propia en cookie httpOnly + argon2id; MFA opcional para DT y dueño | Sin dependencias externas para el núcleo. |

## 3. Estructura del repositorio

```
/
├── CLAUDE.md                  ← reglas que no se negocian (copiar de este paquete)
├── docs/                      ← este paquete
├── db/
│   ├── migraciones/           ← 0001_esquema_base.sql = db/schema.sql
│   ├── datos_de_prueba.sql
│   └── pruebas_garantias.sql
├── apps/
│   ├── api/                   ← NestJS
│   │   └── src/
│   │       ├── plataforma/    ← contexto de tenant, sesión, permisos, plan, bitácora
│   │       ├── catalogo/      ← productos de la botica, presentaciones, precios, búsqueda
│   │       ├── inventario/    ← lotes, movimientos, ingreso, conteo, canje, traslado
│   │       ├── venta/         ← carrito servidor, cobro, comprobante, nota de crédito
│   │       ├── caja/          ← turnos, arqueo, egresos
│   │       ├── dispensacion/  ← recetas, libro de control, balance
│   │       ├── compras/       ← órdenes, recepción, XML, proveedores, cuentas por pagar
│   │       ├── clientes/      ← clientes, consentimiento, tratamientos, encargos, CRM
│   │       ├── cumplimiento/  ← semáforo, temperatura, Observatorio, expediente
│   │       ├── reportes/
│   │       └── integraciones/ ← SUNAT (PSE/OSE), consulta DNI/RUC, pasarela
│   ├── web/                   ← React, app de la botica
│   ├── consola/               ← React, app del proveedor
│   └── sitio/                 ← Astro, sitio público y blog
└── packages/
    ├── dominio/               ← tipos, enums, cálculos puros (IGV, semáforo, arqueo) con pruebas
    └── ui/                    ← componentes con los tokens del prototipo
```

## 4. Contexto de tenant y sede

Cada petición autenticada trae: usuario, tenant, rol y **sede activa** (elegida en la cabecera de la pantalla, guardada en la sesión y validada contra `usuario_sede` en cada petición). Un interceptor abre la transacción y ejecuta:

```sql
SET LOCAL app.tenant_id  = $1;
SET LOCAL app.sede_id    = $2;
SET LOCAL app.usuario_id = $3;
-- solo en endpoints de lectura consolidada con permiso (panel del dueño):
SET LOCAL app.sedes_ids  = '{…}';
```

- **Siempre `SET LOCAL`**, nunca `SET`: con un pool de conexiones, un `SET` filtra el tenant a la siguiente petición.
- La API se conecta con un rol **sin** `BYPASSRLS` y que no es dueño de las tablas.
- Ninguna consulta de operación se hace fuera de ese interceptor. Los jobs de pg-boss fijan el contexto con el tenant y la sede del trabajo. El envío a SUNAT hace lo mismo: `app.envios_tomar` solo le dice qué comprobantes tocan y de quién son; los lee ya dentro de su contexto.

## 5. Flujo de cobro (referencia)

```
POST /ventas/cobrar  { sedeId, clave, tipo, lineas:[{presentacionId, cantidad, receta?}],
                       pagos:[{medio, monto, referencia?}], clienteId? }
  BEGIN + contexto
  0. si `clave` ya se cobró, devuelve ese comprobante (reintento tras un corte, D-01)
  1. turno abierto de la caja                            → si no, 409 TURNO_CERRADO
  2. por línea: permisos (receta/controlado → QF/DT), prohibido, receta válida
  3. por línea: app.fefo_asignar(producto, cantidad × factor)  (filas bloqueadas)
  4. totales por afectación de IGV; pagos suman el total
  5. app.siguiente_numero(serie de la sede)
  6. INSERT comprobante, items, item_lote, pagos
  7. INSERT movimientos 'venta' por cada lote asignado   (el trigger descuenta)
  8. controlados: receta + app.siguiente_correlativo_libro + dispensacion_controlado
  9. bitácora; el comprobante nace «pendiente» y el envío a SUNAT lo toma después
  COMMIT → respuesta sin costos si el rol no tiene permiso
```

El carrito puede vivir en el cliente; la asignación de lotes que se muestra en pantalla es informativa. **La que vale es la del paso 3.**

## 6. Comprobantes electrónicos

El comprobante se emite en la base (estado `pendiente`) y un job lo envía al PSE/OSE (D-03). Reintentos con espera creciente; estados `enviado → aceptado | observado | rechazado`. La venta no espera a SUNAT para entregar el ticket. Las boletas pueden ir por resumen diario según lo que exija el proveedor elegido.

## 7. Seguridad y operación

- HTTPS en todo; cookies `Secure`, `HttpOnly`, `SameSite=Lax`; CSRF en formularios.
- Respaldos automáticos del proveedor de la base con restauración probada (no hay respaldo desde la interfaz de la botica).
- Registros (logs) sin datos de paciente ni de tarjeta.
- Zona horaria del servidor: UTC. Fecha de negocio: siempre `app.hoy_lima()` o su equivalente en `packages/dominio`.
- Región de hosting cercana a Lima; latencia del punto de venta < 300 ms p95 en las operaciones de mostrador.
