# 03 · Modelo de datos

La definición exacta (tipos, restricciones, triggers, políticas) está en [`db/schema.sql`](../db/schema.sql), validado en PostgreSQL 16. Este documento explica **para qué** existe cada entidad y las relaciones que importan.

## Esquemas

| Esquema | Contenido | Quién escribe |
|---|---|---|
| `catalogo` | Catálogo maestro nacional: principios activos, laboratorios, productos con su registro sanitario, código OPPF, condición de venta, lista de controlado, afectación de IGV, cadena de frío y prohibición. También la tasa del IGV con su fecha de inicio (`tasa_igv`). | Solo la consola del proveedor. |
| `app` | Todo lo de cada botica. Cada tabla tiene `tenant_id`; las de operación, `sede_id`. RLS forzado. | La API de la botica. |
| `consola` | Planes, cuentas, medios de pago (token), cobros, operadores, accesos de soporte. | La consola. |

## Entidades de la botica (`app`)

### Estructura
- **empresa**: el tenant. Un contribuyente con RUC.
- **sede**: un establecimiento farmacéutico, con código de anexo SUNAT y umbral de aviso de vencimiento (30/60/90 días).
- **usuario** y **usuario_sede**: una persona, un rol, y las sedes donde trabaja. QF y DT exigen colegiatura.
- **sesion**: quién está dentro y en qué sede. Dura 12 horas; guarda la huella de la cookie, no la cookie. La sede activa es siempre una de `usuario_sede`.
- **intento_ingreso**: fallos seguidos por correo y hasta cuándo espera. La API no lee ni escribe estas dos tablas: llama a las funciones `app.sesion_…` (migración 0002).

### Catálogo de la botica
- **producto**: lo que vende la botica, normalmente vinculado a un `producto_maestro`. Los datos regulatorios se leen del maestro. Si la botica lo registró a mano, sus datos (principio activo, concentración, laboratorio, registro sanitario y condición de venta) van en la misma fila.
- **presentacion**: Caja x 100, Blíster x 10, Tableta. Con su **factor** a unidad mínima, código de barras y precio (con IGV si es gravado). Un código de barras identifica una sola presentación activa de la empresa (migración 0003).
- **producto_sede**: punto de reposición por sede.

### Inventario
- **lote**: donde vive el stock. Número, vencimiento (date), stock en unidad mínima, costo unitario. Único por (sede, producto, número). Nace con stock 0.
- **alias_proveedor**: lo que la droguería escribe en su factura → producto y cuántas unidades trae (`factor`). Se aprende al vincular la primera vez.
- **movimiento_inventario**: el kardex. Cada entrada y salida, con signo, costo, documento de origen y usuario. Solo inserción; el trigger actualiza el lote.

| Tipo de movimiento | Signo | Origen |
|---|---|---|
| `ingreso_inicial` | + | carga inicial / migración |
| `ingreso_compra` | + | recepción confirmada |
| `venta` | − | comprobante (uno por lote asignado) |
| `devolucion_venta` | + | nota de crédito (al mismo lote) |
| `ajuste_conteo` | ± | conteo cíclico |
| `canje_salida`, `baja` | − | canje con proveedor, destrucción |
| `traslado_salida` / `traslado_entrada` | − / + | traslado entre sedes |

### Venta
- **serie**: serie y último número por sede y tipo (B001, F001, BC01…).
- **comprobante**: boleta (03), factura (01) o nota de crédito (07). Copia del cliente al emitir, totales por afectación, IGV, estado SUNAT, turno y usuario. La NC referencia al comprobante y lleva motivo; un comprobante se anula una sola vez. `clave_cobro` evita cobrar dos veces al reintentar, y `sunat_*` lleva los intentos de envío y la respuesta (migración 0004).
- **comprobante_item**: línea en presentaciones, con el factor y la afectación al momento de vender.
- **comprobante_item_lote**: de qué lotes salió la línea, cuántas unidades y a qué costo. Base del margen real y de la devolución al mismo lote.
- **pago**: uno o varios por comprobante (`medio`, `monto`, referencia de operación).

### Caja
- **turno_caja**: apertura con monto inicial; un solo turno abierto por caja.
- **arqueo_linea**: al cerrar, por medio de pago: esperado, declarado y diferencia (columna calculada).
- **egreso_caja**: salida de caja chica del turno.

### Dispensación
- **receta**: simple (antibióticos) o especial (controlados). Datos del paciente y del prescriptor. Información sensible de salud.
- **correlativo_libro** y **dispensacion_controlado**: el asiento del libro de control por sede y libro, con correlativo sin huecos, receta, unidades y comprobante.

### Compras
- **proveedor**, **alias_proveedor** (descripción del proveedor → producto, se aprende al vincular).
- **orden_compra** e **orden_compra_item**.
- **recepcion** y **recepcion_item**: lo que llegó. Una línea sin producto o sin vencimiento queda en revisión; al confirmarse se llena `lote_id`.
- **documento_proveedor** y **pago_proveedor**: cuentas por pagar.

### Clientes
- **cliente**, **consentimiento** (finalidad, fecha, usuario, revocación) y **tratamiento_cliente** (dato de salud).
- **traslado** y **traslado_item**: lotes de una sede a otra, con quién envió y quién recibió. La base solo deja recibirlo una vez y en su destino.
- **abono_cliente**: lo que un cliente paga de su crédito, atado al turno de caja. **contacto_cliente**: a quién se le escribió y por qué segmento, sin el texto.
- **v_venta**, **v_venta_linea**, **v_saldo_cliente**: vistas de las que salen Inicio, panel, reportes y saldos (migración 0008).
- **encargo**: lo que el cliente pidió y no había. Exige cliente o teléfono.

### Cumplimiento y control
- **ambiente** y **registro_ambiental**: rangos por ambiente; el trigger marca fuera de rango y la restricción exige acción correctiva.
- **conteo** / **conteo_item**, **canje** / **canje_item**, **traslado** / **traslado_item**.
- **reporte_observatorio**: el archivo generado por periodo.
- **bitacora**: solo inserción. Accesos a datos de paciente, anulaciones, ajustes, cambios de permisos, accesos de soporte.

## Vistas
- `app.v_semaforo_genericos`: el 30 % por principio activo del listado, calculado desde los lotes.
- `app.v_receta_enmascarada`: recetas sin datos identificables, para roles sin permiso de paciente.

## Tipos y unidades

| Dato | Tipo | Nota |
|---|---|---|
| Montos | `numeric(12,2)` | Nunca punto flotante. En TypeScript, como string o con una librería decimal. |
| Costo unitario | `numeric(14,6)` | Hay costos por tableta de S/ 0,065: dos decimales no alcanzan. |
| Cantidades | `integer` en unidad mínima | |
| Vencimiento | `date` | MM/AAAA → último día del mes. |
| Momentos | `timestamptz` (UTC) | La fecha de negocio se deriva en Lima. |
| RUC | `char(11)` con validación de prefijo | El dígito verificador se valida en la API. |

## Lo que el prototipo guarda distinto
El prototipo usa arreglos en memoria (`p.lotes = [[numero, venc, stock, costo]]`) por simplicidad. **No es el modelo**: cuando el prototipo y este documento difieran en estructura, manda este documento; cuando difieran en comportamiento visible, ver [`prototipo/CAMBIOS.md`](../prototipo/CAMBIOS.md).
