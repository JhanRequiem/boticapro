# Prototipo de la app: revisión y cambios

El prototipo es la «especificación de comportamiento» del producto, así que cada error suyo se copiaría tal cual. Se revisó contra las reglas de la guía y se corrigió donde las contradecía. Abrir `index.html` en el navegador; el selector «Sesión» cambia de rol y el de sede cambia de local.

## Correcciones (contradecían una regla)

| # | Antes | Ahora | Regla / criterio |
|---|---|---|---|
| 1 | Si el primer lote tenía menos unidades que la presentación, decía «sin stock» aunque el siguiente lote tuviera cientos. Una línea no podía pasar al lote siguiente. | Asignación FEFO del carrito completo, recalculada en cada cambio; una línea puede repartirse en dos lotes («L-2103 (160) + L-2291 (40)»). Se compara contra todo el stock vigente. | RN-INV-03 · CA-01, CA-18 |
| 2 | La dispensación de controlados se anotaba en el libro **al agregar al carrito**: si se abandonaba la venta, quedaba un asiento falso y un correlativo consumido; si se cambiaba la cantidad, el libro no se enteraba. No guardaba prescriptor ni CMP. | Se valida la receta al agregar y el asiento se registra **al cobrar**, con las unidades reales, CMP, n.º de receta, lotes, QF y comprobante. | RN-DIS-02 · CA-35 |
| 3 | El cobro mixto se sumaba completo a efectivo en el arqueo (el propio prototipo advertía que eso descuadra). | La venta guarda una lista de pagos; cada parte va a su medio en arqueo, reportes, inicio y ticket. | RN-VEN-05 · CA-28 |
| 4 | El arqueo precargaba lo esperado en los campos a declarar. | Arqueo **a ciegas**: campos vacíos; lo esperado se muestra después de declarar. Se guarda en el historial de arqueos que ve el dueño. | RN-CAJ-02 · CA-33 |
| 5 | No existía la apertura de turno (paso 1 del manual). | Apertura con monto inicial; sin turno no se vende; el esperado en efectivo incluye el inicial; egresos atados al turno. | RN-CAJ-01 · CA-24 |
| 6 | Fechas con `toISOString()` (UTC): desde las 19:00 de Lima, «hoy» era mañana. | Fechas de negocio en hora local; vencimientos comparados como fecha local. | RN-VEN-09 · CA-32 |
| 7 | El cajero y el administrador veían el tratamiento del paciente en la ficha y en el CRM; el mensaje de WhatsApp nombraba el medicamento. | Tratamiento enmascarado sin permiso de paciente; mensaje sin medicamento; campañas solo a clientes con consentimiento registrado. | RN-CLI-01, 02 · CA-13, CA-38 |
| 8 | La importación XML cargaba líneas sin vencimiento con un vencimiento inventado (+400 días), asumía el proveedor y descartaba en silencio lo no vinculado. | Proveedor por RUC; líneas editables para confirmar contra lo físico; vincular a mano; lo no vinculado o sin vencimiento queda en revisión con su motivo. | RN-INV-07 · CA-20 |
| 9 | Ingreso manual y recepción precargaban un vencimiento y permitían dar de alta el producto prohibido o duplicar un lote con otro vencimiento. | Una sola función de ingreso con todas las validaciones; vencimiento vacío obligatorio; prohibidos excluidos. | RN-INV-07 · CA-21 |
| 10 | El equivalente genérico comparaba presentaciones distintas (Nexium x 28 contra Omeprazol x 30), solo por DCI, y al aceptar borraba la última línea del carrito aunque la marca se hubiera sumado a otra. | Mismo DCI y concentración; mismas unidades (28 cápsulas, S/ 12,60); quita solo la unidad de marca. | RN-VEN-03 · CA-26 |
| 11 | «Sin stock» tenía los nombres de sede fijos y el encargo se asignaba siempre al primer cliente de la lista. | Nombres según la sede activa; el encargo pide cliente o teléfono. | RN-VEN-04 · CA-27 |
| 12 | Movimientos sin sede: el kardex de Norte mostraba las ventas de Central. Libro de controlados, bitácora de temperatura y expediente mezclaban sedes. | Todo movimiento lleva sede, usuario, hora, documento y costo; kardex, libro, temperatura y expediente por sede. | RN-INV-09, RN-DIS-03 · CA-23 |
| 13 | Conteo cíclico por producto: la diferencia se cargaba al lote FEFO y, si era mayor, se perdía. | Conteo por lote (incluye vencidos); en blanco no ajusta; solo roles con permiso. | RN-INV-08 · CA-22 |
| 14 | La nota de crédito reponía a un solo lote, sin detalle ni usuario; el KPI contaba dos veces las anuladas. | Repone a cada lote del que salió, exige detalle y guarda el usuario. | RN-VEN-08 · CA-06, CA-31 |
| 15 | Temperatura: aceptaba guardar sin lectura (NaN); la tabla mostraba los 36 registros **más antiguos**; sin sede. | Lectura obligatoria, más recientes primero, por sede. | RN-CUM-03 · CA-11 |
| 16 | Ticket con IGV del 18 % sobre todo. | IGV solo sobre lo gravado; operación exonerada aparte (se agregó Lantus como ejemplo). | RN-VEN-07 · CA-30 |
| 17 | Semáforo del 30 % sobre cualquier DCI con marca. | Solo DCI del listado esencial (insulina no se evalúa). | RN-CUM-02 · CA-09 |
| 18 | Una sola serie B001 para las dos sedes; ventas de hoy con horas futuras; últimas ventas desordenadas. | B001 Central, B002 Norte; ventas de demostración solo hasta la hora actual y en orden. | RN-VEN-06 · CA-29 |

## Mejoras menores
- La columna «Venta en curso» del punto de venta ya no se comprime (mínimo 320 px).
- La clave de almacenamiento local pasó a `v3`: no se restaura un estado guardado con el formato anterior.

## Cómo se verificó
Navegador sin pantalla (Chrome + Playwright, zona `America/Lima`, reloj fijo a las 21:30): 34 vistas × 6 roles × 2 sedes sin errores de JavaScript, y 24 pruebas de reglas por la interfaz (FEFO, vencidos, controlados, prohibidos, mixto, arqueo a ciegas, apertura, cambio de sede, nota de crédito, temperatura, permisos de cajero, equivalentes, IGV exonerado, series): **24/24**.

## Lo que el prototipo sigue sin hacer (a propósito)
Es JavaScript en memoria: no hay servidor, ni concurrencia, ni envío real a SUNAT o DIGEMID, ni RLS. Esas garantías están en `db/schema.sql` y en la API.
