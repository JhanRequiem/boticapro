# 07 · Integraciones

Toda integración externa va detrás de una **interfaz propia** en `apps/api/src/integraciones/` con un adaptador real y uno falso para desarrollo y pruebas. Ninguna regla de negocio depende de que el servicio externo responda en línea.

| Integración | Para qué | Modo | Estado |
|---|---|---|---|
| **Comprobantes electrónicos (SUNAT)** | Emitir boletas, facturas y notas de crédito; consultar estado. | Vía un PSE/OSE con API (envío asíncrono por job, reintentos). | Elegir proveedor: **D-03**. |
| **Consulta de DNI y RUC** | Completar cliente al vender. | API de un proveedor de consulta; caché local; si falla, se escribe a mano. | Elegir proveedor. |
| **Factura electrónica de droguerías (XML UBL 2.1)** | Importar ingresos con lote y vencimiento. | Carga de archivo; parser tolerante a variaciones por droguería. | Falta un XML real: **D-04**. |
| **Observatorio Peruano de Productos Farmacéuticos (DIGEMID)** | Reporte mensual de precios. | Generar el archivo del periodo para subirlo. | Formato vigente por obtener: **D-02**. |
| **Yape / Plin** | Cobro con QR por monto. | Fase 1: QR estático + registro del n.º de operación. Fase posterior: QR dinámico si el banco/pasarela lo ofrece. | Evaluar. |
| **POS de tarjeta** | Cobro con tarjeta en mostrador. | Fase 1: registro manual del pago y referencia. | — |
| **Pasarela de pagos (suscripción)** | Cobro mensual de BoticaPro. | Tokenización en el navegador; cobro recurrente con token. | Elegir: **D-06**. |
| **WhatsApp** | Campañas y aviso de encargos. | Fase 1: enlace `wa.me` con mensaje prellenado. Después: API oficial de WhatsApp Business con plantillas aprobadas. | — |
| **Impresora térmica 80 mm** | Ticket. | Impresión del navegador con hoja de estilo de 80 mm. | — |
| **Lector de código de barras** | Venta sin mouse. | Teclado (el lector escribe y envía Enter). | — |
| **Video del sitio** | Demostraciones. | Hoy, un archivo propio (`apps/sitio/public/video`) que se baja al tocarlo. YouTube o Vimeo siguen abiertos (D-11). | Ver doc 11. |

## Normativa que el sistema implementa (para consultar, no para memorizar)
- Ley 29459 y DS 014-2011-SA: establecimientos farmacéuticos.
- DS 023-2001-SA y modificatorias (incluido DS 024-2020-SA): estupefacientes y psicotrópicos, receta especial (vigencia de 3 días), libros de control y balance trimestral.
- Ley 32033 y su listado de medicamentos esenciales genéricos en DCI: stock mínimo de 30 %.
- RM 734-2025/MINSA: productos y servicios prohibidos en farmacias y boticas. Puede cambiar: es dato del catálogo maestro.
- Ley 27450 y decretos supremos con la lista vigente: medicamentos exonerados de IGV.
- RM 040-2010/MINSA y modificatorias: reporte de precios al Observatorio.
- Ley 29733: protección de datos personales.
- Manual de Buenas Prácticas de Oficina Farmacéutica: registro de temperatura y humedad.

Antes de implementar un módulo de cumplimiento, el responsable confirma el texto vigente de su norma. Los números de este paquete son referencia, no asesoría legal.

## Cambio de SUNAT para 2027

SUNAT publicó que en 2027 el plazo de envío de los comprobantes baja de siete a tres días calendario, y que cada nota de crédito modifica un solo comprobante ([cambios para 2027](https://cpe.sunat.gob.pe/cambios-para-2027), revisado el 28 de diciembre de 2026). Aquí cada nota ya corrige un comprobante y el envío sale al cobrar. Al contratar el PSE u OSE hay que confirmar la fecha y los plazos con él.
