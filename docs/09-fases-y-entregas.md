# 09 · Fases y entregas

Sin plazos ni dotación: eso lo decide quien gestione el desarrollo. Las fases ordenan **dependencias**: cada una deja algo que una botica real puede usar. El detalle de tareas está en [`tareas/backlog.md`](../tareas/backlog.md).

| Fase | Objetivo | Incluye | Se da por terminada cuando |
|---|---|---|---|
| **0 · Cimientos** | Que lo crítico ya no se pueda romper. | Repositorio, CI, migración 0001 (= `db/schema.sql`), juego de datos difícil, pruebas de la base en CI, contexto de tenant/sede, sesión, roles y permisos, bitácora. | `pruebas_garantias.sql` corre en CI con 28/28 y CA-15 pasa en la API. |
| **1 · Vender en regla** | Una botica de una sede vende y cierra caja. | Catálogo de la botica (vinculado al maestro), presentaciones, ingreso manual, POS con FEFO, receta simple, turnos y arqueo a ciegas, comprobantes (con PSE/OSE en modo prueba), nota de crédito, ticket. | CA-01 a CA-07, CA-18, CA-19, CA-24, CA-25, CA-28 a CA-33. |
| **2 · Abastecimiento** | Comprar sin digitar dos veces. | Proveedores, órdenes, recepción, importación XML con revisión, encargos, conteo cíclico, canje, cuentas por pagar. | CA-20 a CA-22, CA-27. |
| **3 · Cumplimiento** | Pasar una inspección. | Controlados (receta especial, libro, balance), temperatura, semáforo 30 %, prohibidos, Observatorio, expediente. Catálogo maestro en la consola. | CA-08 a CA-11, CA-35, CA-36. |
| **4 · Plataforma comercial** | Cobrar y crecer. | Consola (cuentas, planes, cobros, soporte, catálogo), límites de plan, suscripción en autoservicio, **sitio público con blog y CRM de leads**, onboarding y migración. | CA-14, CA-16, CA-17, CS-01 a CS-09. |
| **5 · Cadena** | Varias sedes. | Panel consolidado, traslados, CRM de clientes con consentimiento, reportes, API. | CA-23, CA-37, CA-38. |

El sitio público (fase 4) puede adelantarse en paralelo desde la fase 1 con lista de espera y agenda de demos: no depende del producto.
