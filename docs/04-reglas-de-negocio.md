# 04 · Reglas de negocio

Fuente de verdad del **comportamiento**. Cada regla tiene un identificador estable (`RN-…`), el porqué, dónde se garantiza y los criterios de aceptación que la prueban (`CA-…`, en [`tests/criterios-de-aceptacion.md`](../tests/criterios-de-aceptacion.md)).

**Dónde se garantiza:**
- **BD**: lo impone la base de datos (constraint, trigger o RLS, en [`db/schema.sql`](../db/schema.sql)). La API no puede saltárselo aunque se equivoque.
- **API**: lo impone el servidor. El cliente puede ayudar a mostrarlo, pero **nunca** es el único que lo valida.
- **UI**: comportamiento de pantalla, especificado en el prototipo.

Si una regla no se puede escribir como criterio ejecutable, todavía no está clara: se resuelve antes de programar.

---

## 1. Inventario

### RN-INV-01 · El stock vive en el lote
Un producto no tiene stock propio: su stock es la suma de sus lotes en la sede. Un producto sin lote no tiene stock.
- **Por qué:** sin lote no hay vencimiento, ni FEFO, ni trazabilidad ante una inspección.
- **Garantía:** BD (`app.lote.stock`; no hay columna de stock en `producto`).
- **Criterios:** CA-01, CA-02.

### RN-INV-02 · No hay cambio de stock sin movimiento
Toda operación que cambia stock inserta su movimiento de inventario **en la misma transacción**. El stock del lote lo actualiza un trigger al insertar el movimiento; un `UPDATE` directo se rechaza. Un lote nace con stock 0 y recibe un movimiento de ingreso.
- **Por qué:** si el stock puede cambiar sin movimiento, el kardex deja de explicar el estante.
- **Garantía:** BD (`movimiento_aplica`, `lote_protegido`). Kardex de solo inserción.
- **Criterios:** CA-25 · BD T10, T12b, T13.

### RN-INV-03 · La salida es siempre FEFO
Al vender, el sistema asigna las unidades desde el lote **vigente** con stock que vence primero, y pasa al siguiente **solo cuando ese se agota**. Una línea de venta puede quedar repartida en varios lotes. El cajero no elige lote.
- Se compara contra **todo el stock vigente del producto en la sede** menos lo ya comprometido en la venta en curso; no contra el primer lote. (El prototipo original decía «sin stock» si el primer lote tenía menos unidades que la presentación, aunque el siguiente tuviera cientos.)
- La asignación se calcula al cobrar con las filas bloqueadas (`FOR UPDATE`): dos cajas no venden las mismas unidades.
- **Garantía:** BD (`app.fefo_asignar`), API (usarla siempre; no reimplementar FEFO en el cliente).
- **Criterios:** CA-01, CA-02, CA-04, CA-18 · BD T06, T09.

### RN-INV-04 · Un lote vencido está bloqueado para la venta
Vigente = `vencimiento >= hoy` (fecha de Lima). El día del vencimiento todavía se vende; desde el día siguiente no. Un lote vencido sale por canje o por baja, nunca por mostrador.
- Si el envase solo trae mes y año (MM/AAAA), se registra el **último día de ese mes**.
- **Garantía:** BD (FEFO lo excluye; el trigger rechaza un movimiento `venta` de un lote vencido).
- **Criterios:** CA-03, CA-19 · BD T07, T08, T11.

### RN-INV-05 · El costo de la venta es el del lote que salió
Cada línea guarda, por lote asignado, sus unidades y su costo unitario (`comprobante_item_lote`). El margen se calcula contra eso, no contra el último precio de compra ni un promedio general.
- Si un mismo lote recibe un segundo ingreso a otro costo, el costo del lote pasa a ser el promedio ponderado **de ese lote**.
- **Criterios:** CA-05.

### RN-INV-06 · Las fracciones se descuentan en unidades mínimas
Cada presentación tiene un factor (Caja x 100 = 100, Blíster x 10 = 10, Tableta = 1). Vender N presentaciones descuenta N × factor unidades. Todo el inventario se cuenta en unidad mínima (entero).
- **Criterios:** CA-01.

### RN-INV-07 · Ingreso de mercadería: nada se carga a ciegas
Ingreso manual, recepción de orden de compra e importación de XML pasan por **una sola función** con las mismas validaciones:
1. el producto existe y está vinculado (lo no vinculado queda en revisión);
2. lote, **vencimiento**, cantidad entera > 0 y costo son obligatorios — sin vencimiento la línea queda en revisión y **no** genera lote;
3. no se ingresa un lote ya vencido;
4. no se ingresa un producto prohibido;
5. si el lote ya existe con otro vencimiento, se rechaza (se revisa contra lo físico);
6. el formulario **no** precarga vencimiento: se copia de la mercadería física.
- La importación reconoce al proveedor **por RUC** y aprende la equivalencia «descripción del proveedor → producto» al vincular (`alias_proveedor`).
- **Garantía:** API + BD (`recepcion_item.confirmada_completa`).
- **Criterios:** CA-20, CA-21 · BD T22.

### RN-INV-08 · Conteo cíclico por lote
El conteo se hace lote por lote, incluidos los vencidos que siguen en el almacén. Lo que se deja en blanco no se ajusta. Cada diferencia genera un movimiento `ajuste_conteo` en **ese lote**, con usuario, fecha y hora. Solo DT o administrador.
- **Por qué:** contar por producto obliga a adivinar a qué lote cargar la diferencia.
- **Criterios:** CA-22.

### RN-INV-09 · Kardex por sede
Cada movimiento guarda sede, usuario, documento de origen y costo unitario. El kardex de una sede no muestra movimientos de otra. El saldo del kardex incluye los lotes vencidos (siguen físicamente hasta su canje o baja).
- **Criterios:** CA-23.

### RN-INV-10 · Traslado entre sedes conserva lote, vencimiento y costo
Un traslado genera salida en origen y entrada en destino, con el mismo número de lote, vencimiento y costo unitario. El destino crea su lote si no existe. La salida ocurre al enviar y la entrada al recibir: mientras viaja no se vende en ninguna sede. Se recibe una sola vez y solo en el destino. Lo vencido no se traslada.

---

## 2. Venta

### RN-VEN-01 · No se vende sin turno de caja abierto
Si no hay turno abierto en la caja, el punto de venta pide abrirlo (monto inicial) antes de agregar o cobrar.
- **Garantía:** API + BD (`comprobante.venta_con_turno`).
- **Criterios:** CA-24 · BD T21.

### RN-VEN-02 · Cambio de sede con venta en curso
Cambiar la sede activa con una venta a medio armar se rechaza.
- **Criterios:** CA-07.

### RN-VEN-03 · Equivalente genérico: informar, no decidir
Si el producto es de marca y hay un genérico del **mismo principio activo y la misma concentración** con stock y menor precio, se informa el ahorro **comparando el mismo número de unidades** (misma presentación, o la unidad suelta multiplicada). La decisión es del paciente. Si acepta, se reemplaza solo la unidad de marca recién agregada.
- **Por qué:** comparar Nexium x 28 contra Omeprazol x 30 da un ahorro falso.
- **Criterios:** CA-26.

### RN-VEN-04 · Sin stock en la sede: otra sede, equivalente o encargo
Se muestra el stock de la otra sede (traslado), los equivalentes y la opción de encargo. El encargo exige contacto: cliente registrado o teléfono.
- **Criterios:** CA-27.

### RN-VEN-05 · Medios de pago y cobro mixto
Medios: efectivo, Yape, Plin, tarjeta, transferencia, crédito. Una venta guarda **una lista de pagos** `{medio, monto}` que suma el total. Un cobro mixto son varios pagos y cada uno entra a su medio en el arqueo.
- **Criterios:** CA-28.

### RN-VEN-06 · Comprobante, serie y correlativo
Cada sede es un establecimiento anexo ante SUNAT y emite con **su propia serie** (B001, B002…). El correlativo no tiene huecos: se toma con la fila de la serie bloqueada dentro de la transacción de venta.
- **Garantía:** BD (`app.siguiente_numero`).
- **Criterios:** CA-29 · BD T19.

### RN-VEN-07 · IGV por línea según afectación del producto
La afectación (gravado, exonerado, inafecto) viene del catálogo maestro. El IGV se calcula solo sobre lo gravado; lo exonerado (p. ej. medicamentos de la lista de la Ley 27450) se informa aparte. Precios de venta con IGV incluido.
- **Criterios:** CA-30.

### RN-VEN-08 · Nota de crédito
Una devolución o anulación se hace con nota de crédito que referencia al comprobante, con motivo (catálogo SUNAT) y **detalle escrito**, y queda con el usuario que la emitió. Repone el stock **al mismo lote** del que salió cada unidad (aunque la línea se haya repartido entre lotes), con un movimiento `devolucion_venta`.
- **Criterios:** CA-06, CA-31.

### RN-VEN-09 · Fecha de negocio en hora de Lima
Toda fecha de negocio (día de la venta, «hoy», vencido o no, días al vencimiento) se calcula en `America/Lima`. Nunca con la fecha UTC.
- **Por qué:** con UTC, desde las 19:00 de Lima la venta cae en el día siguiente (el prototipo original tenía este defecto).
- **Garantía:** BD (`app.hoy_lima()`), API.
- **Criterios:** CA-32.

---

## 3. Caja

### RN-CAJ-01 · Apertura con efectivo declarado
El turno abre con el monto inicial declarado y quién lo abrió. Un solo turno abierto por caja.
- **Garantía:** BD (`un_turno_abierto_por_caja`).
- **Criterios:** CA-24 · BD T16.

### RN-CAJ-02 · Cierre con arqueo a ciegas
Quien cierra declara lo contado **por medio de pago sin ver lo esperado**; el sistema muestra la comparación después. Esperado en efectivo = inicial + pagos en efectivo del turno − egresos del turno. Las ventas anuladas no suman. El cierre se registra aunque haya diferencia, con responsable y hora.
- **Por qué:** si el sistema muestra la cifra antes, el arqueo deja de ser un control.
- **Criterios:** CA-33.

### RN-CAJ-03 · Egresos de caja chica
Cada egreso tiene monto, motivo, usuario y turno; se descuenta del efectivo esperado de ese turno. Sin turno abierto no hay egreso.

### RN-CAJ-04 · El patrón importa más que la diferencia
Las diferencias de arqueo se acumulan por persona y se muestran en el panel del dueño.

---

## 4. Dispensación

### RN-DIS-01 · Antibióticos: receta simple
Solo químico farmacéutico o Director Técnico. Se registra paciente, DNI (si lo hay), médico prescriptor, colegiatura y fecha de la receta (no futura). No lleva correlativo ni libro.
- **Criterios:** CA-10 (rol), CA-34.

### RN-DIS-02 · Controlados: receta especial y libro de control
Solo QF o DT. Datos obligatorios: número de receta especial, fecha de emisión, paciente, documento, diagnóstico, prescriptor, colegiatura y adquiriente. La receta especial tiene **vigencia de tres días** desde su emisión (DS 023-2001-SA) y queda retenida.
- La **dispensación (asiento del libro con su correlativo) se registra al cobrar**, en la misma transacción que la venta, con las unidades realmente vendidas. Si la venta se abandona, no queda asiento ni se consume correlativo.
- Correlativo propio por sede y por libro (estupefacientes / psicotrópicos).
- **Garantía:** BD (`validar_dispensacion`, correlativo), API (rol).
- **Criterios:** CA-10, CA-35, CA-36 · BD T18.

### RN-DIS-03 · Libro y balance por establecimiento
El libro de control y el balance trimestral son de cada sede. Saldo del libro = existencias de los lotes del producto en la sede; salidas = dispensaciones de la sede.

---

## 5. Compras, encargos y proveedores

### RN-COM-01 · Encargos entran a la próxima orden
Un encargo pendiente se suma a la sugerencia de la próxima orden de compra. Estados: pendiente → en orden → llegó → avisado → entregado (o cancelado). Cuando llega la mercadería, el sistema avisa que hay que llamar al cliente.

### RN-COM-02 · Sugerencia de compra
Combina punto de reposición por sede, rotación y encargos pendientes. Antes de confirmar se compara el precio entre droguerías.

### RN-COM-03 · Cuentas por pagar
Facturas y letras por proveedor con vencimiento; cada pago se registra contra su documento. El saldo se deriva de documentos y pagos.

---

## 6. Cumplimiento

### RN-CUM-01 · Productos prohibidos
Un producto marcado como prohibido (RM 734-2025/MINSA u otra norma vigente) no se vende ni se da de alta. La lista vive en el catálogo maestro como **dato**, no en el código: cambia cuando cambia la norma.
Lo que la botica registra a mano se compara con el maestro por nombre y principio activo: si coincide con un prohibido o un controlado, no entra.
- **Garantía:** BD (`validar_alta_producto`, `producto_alta`, `aplicar_movimiento`), API.
- **Criterios:** CA-08, CA-39, CA-40 · BD T14.

### RN-CUM-02 · Semáforo del 30 % de genéricos
Por cada principio activo **del listado oficial de medicamentos esenciales genéricos en DCI** del que la sede ofrece versión de marca: cobertura = unidades de genérico / unidades totales (lotes vigentes de la sede). Si es menor que 30 %, faltan = ⌈(0,30 × marca − 0,70 × genérico) / 0,70⌉ unidades de genérico. La corrección es **comprar genérico**, no bajar la marca.
- Los principios activos fuera del listado no se evalúan.
- La forma exacta de medir (stock, ventas o adquisiciones del mes) debe confirmarse contra la norma vigente: ver decisión abierta D-07.
- **Garantía:** BD (`app.v_semaforo_genericos`, calculado siempre desde los lotes).
- **Criterios:** CA-09 · BD T17.

### RN-CUM-03 · Temperatura y humedad
Registro diario por ambiente (sala, almacén, refrigeración) por sede. Fuera de rango, la acción correctiva es obligatoria (mínimo 10 caracteres) antes de guardar. El registro no se edita ni se borra; un día sin registro queda como hueco.
- **Garantía:** BD (`accion_si_fuera`, `registro_rango`).
- **Criterios:** CA-11 · BD T15.

### RN-CUM-04 · Reporte mensual al Observatorio
Cada producto necesita su código del catálogo oficial (OPPF). El sistema señala los que faltan por mapear y genera el archivo del periodo; queda registrado el archivo y la fecha. El formato exacto está pendiente (D-02).

### RN-CUM-05 · Expediente de inspección
Junta, **para la sede inspeccionada**: libro de controlados con saldos, estado del 30 %, bitácora de temperatura con acciones correctivas, prohibidos bloqueados, vencimientos y último reporte al Observatorio. Se imprime en A4.

---

## 7. Clientes y datos personales

### RN-CLI-01 · Datos de paciente son información sensible de salud
Tratamientos, recetas y dispensaciones solo los ven QF y DT. Los demás roles reciben los datos **enmascarados desde el servidor**. Cada lectura de datos de paciente queda en bitácora.
- **Criterios:** CA-13, CA-37.

### RN-CLI-02 · Consentimiento para mensajes promocionales
Los segmentos de campañas promocionales (recompra, dormidos, cumpleaños) solo incluyen clientes con consentimiento vigente, registrado con fecha y usuario (Ley 29733). El recordatorio de deuda no es publicidad. Los mensajes **no nombran el medicamento** ni la condición del paciente.
- **Criterios:** CA-38.

### RN-CLI-04 · Crédito de clientes
Cada cliente tiene una línea de crédito, que empieza en 0. Una venta a crédito cabe en la línea menos lo que ya debe en **todas** las sedes; si no cabe, no se cobra a crédito. Lo que debe se deriva: ventas a crédito, menos notas de crédito, menos abonos. Un abono no pasa de la deuda, exige turno abierto y se cuenta en el arqueo de esa caja.
- **Garantía:** BD (`app.v_saldo_cliente`), API (con el cliente bloqueado durante el cobro).

### RN-CLI-03 · Consulta de DNI o RUC
Valida longitud (8 u 11 dígitos), consulta el servicio y crea el cliente si no existe (sin consentimiento por defecto).

---

## 8. Reportes

### RN-REP-01 · Ningún reporte guarda agregados propios
Todo se deriva de comprobantes, pagos y movimientos. Si dos pantallas muestran cifras distintas del mismo periodo, hay un agregado paralelo que no debería existir. (Se permiten vistas materializadas **solo** como caché con fecha de refresco visible y derivadas de las mismas fuentes.)

### RN-REP-02 · Panel del dueño consolidado
El dueño puede leer varias sedes a la vez (lectura consolidada), nunca escribir en una sede que no es la de operación.
- **Garantía:** BD (`app.sedes_ids` solo amplía lectura).
- **Criterios:** BD T20.

---

## 9. Plataforma

### RN-PLA-01 · Tenant y sede en toda consulta de operación
Toda consulta se resuelve con el tenant de la sesión y la sede activa, en una capa que no se puede omitir. Sin tenant o sin sede, la consulta **falla**.
- **Garantía:** BD (RLS con `FORCE`).
- **Criterios:** CA-15 · BD T01–T05.

### RN-PLA-02 · Límites del plan
Superar el límite de sedes o usuarios del plan se rechaza con un mensaje que nombra el plan. Un módulo fuera del plan no se muestra ni responde en la API. Bajar de plan no borra datos del módulo que se cierra: quedan en solo lectura o exportables.
- **Criterios:** CA-16, CA-17.

### RN-PLA-03 · Acceso de soporte
Exige motivo, detalle escrito y autorización registrada de la botica; abre con datos de paciente enmascarados y sin edición de inventario ni dispensación; escribe asiento de bitácora al entrar y al salir. Fuerza a falso los permisos sensibles (paciente, dispensar, editar inventario) sea cual sea el rol de origen.
- **Criterios:** CA-14.

### RN-PLA-04 · Tarjetas
El número de tarjeta nunca pasa por el servidor: lo tokeniza la pasarela en el navegador y se guardan el token, la marca y los cuatro últimos dígitos.

### RN-PLA-05 · Usuarios personales
Cada persona entra con su propio usuario; nunca se comparte una cuenta. Al irse, se desactiva el mismo día (no se borra ni se reasigna).

### RN-PLA-06 · Nada se borra
La aplicación no tiene permiso de `DELETE`. Lo que se equivoca se anula, se revierte con su documento o se desactiva.
- **Criterios:** BD T23.
