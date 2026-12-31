# Criterios de aceptación

Cada criterio debe existir como **prueba automatizada contra PostgreSQL real** (no contra mocks: el aislamiento por tenant y las garantías de la base solo se prueban así). Si falla uno del núcleo, el producto no sirve.

Formato: **Dado** (datos de [`db/datos_de_prueba.sql`](../db/datos_de_prueba.sql)) · **Cuando** · **Entonces**. Columna «Regla» → [`docs/04-reglas-de-negocio.md`](../docs/04-reglas-de-negocio.md).

CA-01 a CA-17 son los de la guía original de construcción, con la misma numeración. CA-18 en adelante salen de la revisión del prototipo.

Además, [`db/pruebas_garantias.sql`](../db/pruebas_garantias.sql) prueba en la base (T01–T23) que estas reglas se sostienen **aunque la API se equivoque**.

---

## Inventario y venta

| ID | Regla | Dado · Cuando · Entonces |
|---|---|---|
| CA-01 | RN-INV-03, 06 | **Dado** Panadol con L-2103 (160 u, vence primero) y L-2291 (420 u). **Cuando** se venden 2 «Caja x 100». **Entonces** se descuentan 200 unidades: 160 de L-2103 y 40 de L-2291, con dos movimientos `venta`. |
| CA-02 | RN-INV-03 | **Dado** stock repartido en dos lotes. **Cuando** se vende menos que el primero. **Entonces** sale todo del de vencimiento más cercano; el siguiente solo se toca cuando el primero se agota. |
| CA-03 | RN-INV-04 | **Dado** Amoxicilina L-1700 vencido con 40 u y L-1842 vigente con 220 u. **Cuando** se piden 230 u. **Entonces** responde `STOCK_INSUFICIENTE` (faltan 10); L-1700 nunca se asigna. |
| CA-04 | RN-INV-03 | **Dado** dos líneas de la misma boleta sobre el mismo producto. **Cuando** su suma supera el stock vigente. **Entonces** la segunda línea se limita al disponible y el cobro revalida con filas bloqueadas. |
| CA-05 | RN-INV-05 | **Dado** CA-01. **Entonces** el costo de la venta es 160 × 0,21 + 40 × 0,22 = 42,40 y queda en `comprobante_item_lote`. |
| CA-06 | RN-VEN-08 | **Dado** la venta de CA-01. **Cuando** se emite nota de crédito. **Entonces** vuelven 160 u a L-2103 y 40 u a L-2291 con movimientos `devolucion_venta`. |
| CA-07 | RN-VEN-02 | **Dado** una venta en curso. **Cuando** se cambia de sede. **Entonces** se rechaza. |

## Cumplimiento

| ID | Regla | Dado · Cuando · Entonces |
|---|---|---|
| CA-08 | RN-CUM-01 | **Dado** «Galletas surtidas» prohibido en el maestro. **Cuando** se intenta dar de alta, ingresar o vender. **Entonces** se rechaza con `PRODUCTO_PROHIBIDO`. |
| CA-09 | RN-CUM-02 | **Dado** Omeprazol 150 u genérico y 560 u marca. **Entonces** cobertura 21,13 %, faltan 90 u; Insulina glargina (fuera del listado) no aparece. |
| CA-10 | RN-DIS-01, 02 | **Dado** el rol cajero o administrador. **Cuando** agrega un controlado o un antibiótico. **Entonces** el servidor responde 403. QF y DT sí pueden, con receta. |
| CA-11 | RN-CUM-03 | **Dado** refrigeración 2–8 °C. **Cuando** se registra 9,4 °C sin acción correctiva. **Entonces** no se guarda; con acción (≥ 10 caracteres) se guarda marcado fuera de rango. |

## Permisos

| ID | Regla | Dado · Cuando · Entonces |
|---|---|---|
| CA-12 | 05 §2 | **Dado** el rol QF o cajero (sin permiso de costos). **Cuando** consulta inventario, kardex, venta o reportes. **Entonces** la respuesta JSON **no contiene** campos de costo ni margen (no basta con ocultarlos en el cliente). |
| CA-13 | RN-CLI-01 | **Dado** el rol cajero, administrador o dueño. **Cuando** pide una ficha de cliente, receta o dispensación. **Entonces** recibe nombre, documento y tratamiento enmascarados desde el servidor. |
| CA-14 | RN-PLA-03 | **Dado** una sesión de soporte entrando con cualquier rol. **Entonces** `paciente`, `dispensar` y `editar_inventario` son falsos, y hay asiento de bitácora al entrar y al salir. |

## Plataforma

| ID | Regla | Dado · Cuando · Entonces |
|---|---|---|
| CA-15 | RN-PLA-01 | **Dado** una transacción sin `app.tenant_id` o sin `app.sede_id`. **Cuando** se consulta una tabla de operación. **Entonces** la consulta falla (no devuelve filas). Otro tenant ve 0 filas del primero. |
| CA-16 | RN-PLA-02 | **Dado** plan «Botica» (1 sede, 4 usuarios). **Cuando** se crea la 2.ª sede o el 5.º usuario. **Entonces** se rechaza con un mensaje que nombra el plan. |
| CA-17 | RN-PLA-02 | **Dado** una cuenta con datos de controlados. **Cuando** baja a «Botica». **Entonces** los datos siguen en la base y se pueden exportar; el módulo queda cerrado. |

## Nuevos (revisión del prototipo)

| ID | Regla | Dado · Cuando · Entonces |
|---|---|---|
| CA-18 | RN-INV-03 | **Dado** Paracetamol genérico en Norte: N-50 (50 u) y N-3102 (290 u). **Cuando** se vende 1 «Caja x 100». **Entonces** se vende (50 + 50), no responde «sin stock». |
| CA-19 | RN-INV-04 | **Dado** Loratadina G-HOY que vence hoy (30 u) y G-6612. **Cuando** se venden 40 u. **Entonces** salen 30 de G-HOY y 10 de G-6612. |
| CA-20 | RN-INV-07 | **Dado** un XML con una línea sin vencimiento y otra no vinculada. **Cuando** se confirma. **Entonces** esas dos quedan en revisión sin lote ni movimiento; el resto entra. Un RUC no registrado bloquea la importación. |
| CA-21 | RN-INV-07 | **Dado** ingreso manual o recepción. **Cuando** falta vencimiento, el lote está vencido, el producto está prohibido o el lote existe con otro vencimiento. **Entonces** se rechaza con el motivo. |
| CA-22 | RN-INV-08 | **Dado** un conteo cíclico. **Cuando** se cuenta L-2291 en 400 (sistema 420). **Entonces** un movimiento `ajuste_conteo` de −20 en L-2291 con usuario y hora; los lotes en blanco no se ajustan. |
| CA-23 | RN-INV-09 | **Dado** ventas en Central. **Cuando** se abre el kardex desde Norte. **Entonces** no aparecen. |
| CA-24 | RN-VEN-01, RN-CAJ-01 | **Dado** la caja sin turno abierto. **Cuando** se intenta vender. **Entonces** se exige abrir turno con monto inicial; un segundo turno abierto en la misma caja se rechaza. |
| CA-25 | RN-INV-02 | **Dado** cualquier lote. **Cuando** se intenta `UPDATE lote SET stock`. **Entonces** se rechaza; solo un movimiento cambia el stock. |
| CA-26 | RN-VEN-03 | **Dado** Nexium Caja x 28 a S/ 89,00. **Entonces** se ofrece Omeprazol 20 mg como 28 cápsulas a S/ 12,60 (ahorro S/ 76,40); al aceptar se quita solo la unidad de Nexium recién agregada. |
| CA-27 | RN-VEN-04 | **Dado** un producto sin stock suficiente. **Cuando** se deja un encargo sin cliente ni teléfono. **Entonces** se rechaza. |
| CA-28 | RN-VEN-05 | **Dado** una venta de S/ 12,00 con S/ 5,00 en efectivo y S/ 7,00 con tarjeta. **Entonces** se guardan dos pagos y el esperado del arqueo suma 5 a efectivo y 7 a tarjeta. |
| CA-29 | RN-VEN-06 | **Dado** dos sedes. **Entonces** Central emite B001 y Norte B002, cada una con correlativo sin huecos, también con ventas concurrentes. |
| CA-30 | RN-VEN-07 | **Dado** una boleta con Lantus (exonerado) a S/ 96,00. **Entonces** op. exonerada 96,00, IGV 0,00. Con una línea gravada de S/ 11,80: op. gravada 10,00, IGV 1,80. |
| CA-31 | RN-VEN-08 | **Dado** una nota de crédito sin detalle escrito. **Entonces** se rechaza; con detalle, queda con el usuario emisor. |
| CA-32 | RN-VEN-09 | **Dado** el reloj a las 21:30 del 5 de diciembre en Lima (02:30 UTC del 6). **Cuando** se vende. **Entonces** `fecha_negocio` = 5 de diciembre. |
| CA-33 | RN-CAJ-02 | **Dado** un turno abierto con S/ 150. **Cuando** se pide la pantalla de cierre. **Entonces** la API no envía lo esperado hasta recibir lo declarado; esperado en efectivo = 150 + efectivo del turno − egresos. |
| CA-34 | RN-DIS-01 | **Dado** un antibiótico. **Cuando** falta prescriptor, colegiatura o la fecha es futura. **Entonces** no se agrega. |
| CA-35 | RN-DIS-02 | **Dado** un controlado agregado con receta especial válida. **Cuando** la venta se abandona. **Entonces** no hay asiento en el libro ni se consume correlativo. **Cuando** se cobra con cantidad 2. **Entonces** el asiento registra 2 unidades, CMP y comprobante. |
| CA-36 | RN-DIS-02 | **Dado** una receta especial emitida hace 4 días. **Entonces** se rechaza con `RECETA_VENCIDA`. |
| CA-37 | RN-CLI-01 | **Dado** QF o DT. **Cuando** lee datos de un paciente. **Entonces** hay asiento `ver_paciente` en bitácora con usuario y entidad. |
| CA-38 | RN-CLI-02 | **Dado** un cliente crónico sin consentimiento. **Entonces** no aparece en el segmento de recompra; el texto del mensaje no menciona el medicamento. |
| CA-39 | RN-CUM-01 | **Dado** un producto que no está en el catálogo nacional. **Cuando** la botica lo registra a mano. **Entonces** aparece en su catálogo con los datos que escribió, y se puede ingresar y vender; el cajero no puede registrarlo. |
| CA-40 | RN-CUM-01 | **Dado** el nombre o el principio activo de un prohibido o de un controlado del catálogo nacional. **Cuando** se intenta registrar a mano. **Entonces** se rechaza con `PRODUCTO_PROHIBIDO` o `CONTROLADO_DEL_CATALOGO`; tampoco vale cambiarle el nombre después. |

---

## Cómo se ejecutan

- **Base de datos:** `psql -f db/schema.sql -f db/datos_de_prueba.sql -f db/pruebas_garantias.sql 2>&1 | grep RESULTADO`. Hoy: 28/28 PASS.
- **API:** pruebas de integración (Vitest) contra una base efímera cargada con el juego difícil. Cada CA es un `it('CA-xx …')` para poder rastrearlo.
- **Prototipo:** los CA marcados en `prototipo/CAMBIOS.md` se verificaron manejando la interfaz con un navegador sin pantalla.
