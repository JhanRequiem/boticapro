# 06 · Módulos y pantallas

Cada módulo corresponde a una vista del prototipo (`prototipo/index.html`, selector «Sesión» para cambiar de rol). El prototipo es la especificación **visual y de comportamiento**; las reglas que cada pantalla debe garantizar están en [`04-reglas-de-negocio.md`](04-reglas-de-negocio.md).

## App de la botica

| Módulo | Vista del prototipo | Qué hace | Reglas principales | Plan |
|---|---|---|---|---|
| Inicio | `inicio` | Venta del día, margen (si hay costos), pendientes ordenados por costo/multa (vencidos, 30 %, documentos por vencer, temperatura de hoy, encargos que llegaron). | RN-CUM-*, RN-CAJ-02 | todos |
| Punto de venta | `pos` | Buscar por nombre, DCI, laboratorio, código de barras o registro sanitario (Enter agrega, F2 cobra, F3 busca, F4 inventario). Presentación, asignación FEFO visible, receta, equivalente genérico, sin stock, cliente, DNI/RUC, medios de pago, ticket 80 mm. | RN-INV-03/04/06, RN-VEN-*, RN-DIS-* | todos |
| Comprobantes | `comprobantes` | Boletas y facturas de la sede, ticket, nota de crédito con motivo y detalle. | RN-VEN-06/08 | todos |
| Caja | `caja` | Apertura con monto inicial, cierre a ciegas por medio de pago, egresos del turno. | RN-CAJ-* | todos |
| Inventario y lotes | `inventario` | Lotes con vencimiento y estado, filtro por vencer, kardex valorizado por sede, ingreso manual, conteo cíclico por lote, canje, gráficos. | RN-INV-* | todos |
| Controlados | `controlados` | Libro de control por sede, dispensaciones, balance trimestral. Datos enmascarados sin permiso. | RN-DIS-02/03 | Cumplimiento, Cadena |
| Productos | (sin vista) | Alta desde el catálogo maestro o a mano, con su primer lote opcional; filtros, presentaciones, precios y punto de reposición por sede. | RN-CUM-01 | todos |
| Encargos | `encargos` | Pendiente → llegó → avisar → entregado. | RN-COM-01 | todos |
| Traslados | `traslados` | Envío de lotes a otra sede con su guía interna, y recepción en el destino. | RN-INV-10 | Cadena |
| Clientes | `clientes` | Ficha, crédito, tratamiento continuo (enmascarado), consentimiento, línea y abonos. | RN-CLI-* | todos |
| CRM y campañas | `crm` | Segmentos (recompra, dormidos, cumpleaños, crédito) solo con consentimiento; mensaje por WhatsApp sin medicamento. | RN-CLI-02 | Cadena |
| Proveedores | `proveedores` | Droguerías, deuda, comparador de precios de compra. | RN-COM-02 | todos |
| Cuentas por pagar | `cuentaspagar` | Facturas y letras por vencer, pagos contra documento. | RN-COM-03 | Cumplimiento, Cadena |
| Órdenes de compra | `compras` | Sugerencia (reposición + encargos), recepción con lote y vencimiento físicos, importación XML con revisión. | RN-INV-07, RN-COM-* | todos |
| Observatorio | `observatorio` | Mapeo de códigos OPPF y archivo del periodo. | RN-CUM-04 | Cumplimiento, Cadena |
| Genéricos | `genericos` | Semáforo del 30 % por DCI del listado. | RN-CUM-02 | Cumplimiento, Cadena |
| Temperatura | `temperatura` | Registro por ambiente y sede; acción correctiva obligatoria fuera de rango. | RN-CUM-03 | Cumplimiento, Cadena |
| Expediente | `expediente` | Carpeta A4 de la sede para la inspección. | RN-CUM-05 | Cumplimiento, Cadena |
| Panel del dueño | `panel` | Ventas, margen, anomalías (arqueos por persona, anulaciones concentradas, ajustes negativos), consolidado de sedes. | RN-CAJ-04, RN-REP-02 | Cumplimiento, Cadena |
| Reportes | `reportes` | ABC, medios de pago, mejores clientes, ganancias por rango, stock muerto, exportar a Excel. | RN-REP-01 | Cumplimiento, Cadena |
| Usuarios | `usuarios` | Altas, rol, sedes, desactivación. | RN-PLA-05 | todos |
| Mi suscripción | `suscripcion` | Plan, uso contra límites, medio de pago, comprobantes, exportar datos, cambiar de plan. | RN-PLA-02/04 | todos |
| Configuración | `config` | Datos del establecimiento, series, ambientes, umbral de vencimiento. | | todos |

## Consola del proveedor
Ver [`08-consola-del-proveedor.md`](08-consola-del-proveedor.md) (vistas `sa*` del prototipo, rol «Proveedor · BoticaPro»).

## Sitio público
Ver [`11-sitio-publico-y-crm-comercial.md`](11-sitio-publico-y-crm-comercial.md) y `prototipo-sitio/index.html`.

## Lo que se ve igual en todas las pantallas
- Cabecera con sede activa y usuario; banda roja de **sesión de soporte** cuando aplica.
- Columnas de costo ocultas sin permiso: **en producción no llegan del servidor**.
- Paleta: azul profundo `#0b3a72` / `#071f3d`, turquesa `#10a2a2`; estados ok `#128a5a`, aviso `#b7791f`, error `#c0392b`. Tipografía Plus Jakarta Sans. Radios 12 px.
- Modo oscuro: botón de luna o sol en la cabecera de la botica y de la consola. Se recuerda en ese navegador, no en la cuenta. Tickets, documentos e impresiones salen siempre claros. Los colores se toman de `packages/ui/src/tokens.css`: un color escrito a mano no cambia de modo.
- Accesible con teclado; `prefers-reduced-motion` respetado.
