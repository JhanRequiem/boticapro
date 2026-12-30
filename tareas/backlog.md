# Backlog

Cada tarea tiene el formato de la guía: **qué se construye** en una frase · **reglas** (IDs) · **criterio de aceptación** ejecutable · **datos de prueba**. Una regla por tarea. Con Claude Code: `/tarea F1-07`.

Las tareas de una fase dependen de la anterior salvo que se indique. Las marcadas **[D-xx]** esperan una decisión abierta.

---

## Fase 0 · Cimientos

| ID | Qué se construye | Reglas | Criterio | Datos |
|---|---|---|---|---|
| F0-01 [D-00] | Monorepo (pnpm, TypeScript, NestJS, React, Vitest, lint, CI) con la estructura de doc 02 §3 y `CLAUDE.md` en la raíz. | — | CI corre lint, tipos y pruebas en cada PR. | — |
| F0-02 | Migración 0001 = `db/schema.sql`; base efímera para pruebas cargada con `datos_de_prueba.sql`. | RN-PLA-01, RN-INV-02 | `pruebas_garantias.sql` en CI: 28/28 PASS. | juego difícil |
| F0-03 | Interceptor de contexto: transacción por petición con `SET LOCAL` de tenant, sede y usuario; rol de BD sin BYPASSRLS. | RN-PLA-01 | CA-15 desde la API. | 2 tenants |
| F0-04 | Inicio de sesión (argon2id, cookie httpOnly), selección de sede validada contra `usuario_sede`. | RN-PLA-05 | Usuario desactivado no entra; sede ajena → 403. | usuarios del juego |
| F0-05 | Guard de permisos por rol (doc 05 §2) y serializadores que omiten costos y enmascaran paciente. | RN-CLI-01 | CA-12, CA-13 sobre el JSON. | QF, cajero, DT |
| F0-06 | Servicio de bitácora (solo inserción) usado por los demás módulos. | RN-PLA-06 | Una lectura de receta como QF deja `ver_paciente`. | receta de prueba |
| F0-07 | `packages/dominio`: decimal, fecha de negocio en Lima, cálculo de IGV por afectación, con pruebas. | RN-VEN-07, 09 | CA-30, CA-32 en pruebas unitarias. | — |

## Fase 1 · Vender en regla

| ID | Qué se construye | Reglas | Criterio | Datos |
|---|---|---|---|---|
| F1-01 | Catálogo de la botica: producto vinculado al maestro, presentaciones con factor y precio, búsqueda por nombre/DCI/laboratorio/código de barras/registro. | RN-INV-06, RN-CUM-01 | Alta de producto prohibido → `PRODUCTO_PROHIBIDO` (CA-08). | Galletas |
| F1-02 | Función única de ingreso (manual) que crea lote con stock 0 + movimiento `ingreso_compra`. | RN-INV-07 | CA-21. | lote sin vencimiento, vencido, duplicado |
| F1-03 | Apertura de turno con monto inicial. | RN-CAJ-01 | CA-24. | turno abierto de Central |
| F1-04 | Cobro: FEFO con `fefo_asignar`, comprobante, ítems, `item_lote`, movimientos, correlativo por serie de sede. | RN-INV-03, RN-VEN-06 | CA-01, CA-02, CA-04, CA-18, CA-29. | Panadol, Paracetamol Norte |
| F1-05 | Bloqueo de lote vencido y lote que vence hoy. | RN-INV-04 | CA-03, CA-19. | Amoxicilina L-1700, Loratadina G-HOY |
| F1-06 | Costo de venta por lote y margen (solo con permiso). | RN-INV-05 | CA-05, CA-12. | Panadol |
| F1-07 | Pagos múltiples y cobro mixto. | RN-VEN-05 | CA-28. | — |
| F1-08 | IGV por línea y totales por afectación en el comprobante y el ticket. | RN-VEN-07 | CA-30. | Lantus |
| F1-09 | Receta simple para antibióticos (QF/DT). | RN-DIS-01 | CA-10, CA-34. | Amoxicilina |
| F1-10 | Equivalente genérico (misma DCI y concentración, mismas unidades). | RN-VEN-03 | CA-26. | Nexium/Omeprazol |
| F1-11 | Sin stock: otra sede, equivalentes, encargo con contacto. | RN-VEN-04 | CA-27. | — |
| F1-12 | Rechazar cambio de sede con venta en curso. | RN-VEN-02 | CA-07. | — |
| F1-13 | Cierre de turno a ciegas, egresos del turno, diferencias por persona. | RN-CAJ-02, 03 | CA-33. | — |
| F1-14 | Nota de crédito al mismo lote con motivo, detalle y usuario. | RN-VEN-08 | CA-06, CA-31. | venta de CA-01 |
| F1-15 [D-03] | Adaptador PSE/OSE: envío asíncrono, estados, reintentos (adaptador falso para pruebas). | doc 07 | Comprobante pasa a `aceptado` con el falso; un rechazo queda visible. | — |
| F1-16 | Ticket 80 mm y consulta de DNI/RUC (adaptador). | RN-CLI-03 | DNI de 7 dígitos rechazado. | padrón falso |
| F1-17a | Pantalla de inicio de sesión: correo y clave, empresa si hay más de una, sede y cambio de sede en la cabecera. Adelantada de F1-17 para poder mostrar la app. | RN-PLA-05 | Entra, elige sede y sale solo con teclado; sesión vencida vuelve al ingreso. | usuarios del juego |
| F1-17 | Pantallas del POS, caja y comprobantes según prototipo (teclas F2/F3/F4, Enter agrega). | — | Venta completa solo con teclado. | — |

## Fase 2 · Abastecimiento

| ID | Qué se construye | Reglas | Criterio | Datos |
|---|---|---|---|---|
| F2-01 | Proveedores y órdenes de compra; sugerencia con reposición y encargos. | RN-COM-01, 02 | Encargo pendiente aparece en la sugerencia. | — |
| F2-02 | Recepción contra mercadería física (sin vencimiento precargado). | RN-INV-07 | CA-21. | — |
| F2-03 [D-04] | Importación XML UBL: proveedor por RUC, vinculación, alias aprendido, revisión. | RN-INV-07 | CA-20. | recepción en revisión del juego |
| F2-04 | Encargos y aviso por WhatsApp (`wa.me`). | RN-COM-01 | Estados completos. | — |
| F2-05 | Conteo cíclico por lote. | RN-INV-08 | CA-22. | Panadol L-2291 |
| F2-06 | Canje con acta por proveedor y baja. | RN-INV-04 | El lote vencido sale por `canje_salida`. | Amoxicilina L-1700 |
| F2-07 | Kardex valorizado por sede. | RN-INV-09 | CA-23. | — |
| F2-08 | Cuentas por pagar. | RN-COM-03 | Saldo = documentos − pagos. | — |

## Fase 3 · Cumplimiento

| ID | Qué se construye | Reglas | Criterio | Datos |
|---|---|---|---|---|
| F3-01 | Catálogo maestro en la consola con versiones y publicación. | RN-CUM-01, T-10 | Marcar un producto prohibido lo bloquea en todas las cuentas. | — |
| F3-02 | Receta especial y dispensación al cobrar (libro por sede, correlativo). | RN-DIS-02 | CA-35, CA-36. | Clonazepam |
| F3-03 | Libro de control y balance trimestral por sede (PDF/A4). | RN-DIS-03 | Saldo = lotes de la sede. | — |
| F3-04 | Bitácora de temperatura y humedad. | RN-CUM-03 | CA-11. | ambientes del juego |
| F3-05 [D-07] | Semáforo del 30 % desde `v_semaforo_genericos`. | RN-CUM-02 | CA-09. | Omeprazol, insulina |
| F3-06 [D-02] | Mapeo OPPF y archivo del periodo. | RN-CUM-04 | Losartán aparece como «falta código». | Losartán |
| F3-07 | Expediente de inspección por sede. | RN-CUM-05 | Contiene las 6 secciones con datos de la sede. | — |

## Fase 4 · Plataforma comercial

| ID | Qué se construye | Reglas | Criterio | Datos |
|---|---|---|---|---|
| F4-01 [D-09] | Consola: operadores (MFA opcional, doc 12), cuentas, detalle, estados. | doc 08 | — | — |
| F4-02 | Límites de plan en cada operación; módulos por plan. | RN-PLA-02 | CA-16, CA-17. | plan Botica |
| F4-03 | Acceso de soporte con permisos reducidos y bitácora. | RN-PLA-03 | CA-14. | — |
| F4-04 [D-06] | Suscripción: tokenización, cobro recurrente, reintentos, «Mi suscripción». | RN-PLA-04 | Ninguna tabla guarda PAN. | — |
| F4-05 [D-10, D-11] | Sitio público (Astro): todas las páginas del mapa, SEO, video diferido. | doc 11 | CS-01, CS-02, CS-06, CS-08. | — |
| F4-06 | Formularios → `POST /publico/leads` con UTM, consentimiento y anti-spam. | doc 11 §5 | CS-03, CS-04, CS-07. | — |
| F4-07 | CRM comercial en la consola: kanban por etapas, ficha con actividades, embudo por fuente, recordatorios. | doc 11 §5 | Lead perdido exige motivo; ganado exige cuenta (CS-09). | — |
| F4-08 [D-05] | Registro de prueba desde el sitio: RUC validado, cuenta en `prueba`, sede, DT, series. | doc 11 | CS-05. | — |
| F4-09 | Onboarding con hitos reales y migración desde Excel/CSV. | RN-INV-07 | Hito «primer comprobante» se marca solo. | — |
| F4-10 | Blog: 10 artículos iniciales (plan editorial de doc 11 §3). | — | CS-06. | — |

## Fase 5 · Cadena

| ID | Qué se construye | Reglas | Criterio | Datos |
|---|---|---|---|---|
| F5-01 | Lectura consolidada y panel del dueño (anomalías: arqueos por persona, anulaciones concentradas, ajustes negativos). | RN-REP-02, RN-CAJ-04 | BD T20; el dueño no escribe en otra sede. | 2 sedes |
| F5-02 | Traslados entre sedes. | RN-INV-10 | Lote, vencimiento y costo iguales en destino. | Paracetamol |
| F5-03 | CRM de clientes con consentimiento y mensajes sin medicamento. | RN-CLI-02 | CA-38. | Luis Paredes sin consentimiento |
| F5-04 | Reportes (ABC, medios, mejores clientes, ganancias, stock muerto, exportar Excel). | RN-REP-01 | Dos reportes del mismo periodo dan la misma venta. | — |
| F5-05 | Lectura de datos de paciente con bitácora en todas las pantallas. | RN-CLI-01 | CA-37. | — |
