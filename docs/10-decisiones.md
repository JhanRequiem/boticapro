# 10 · Decisiones

## Tomadas en este paquete

| ID | Decisión | Por qué |
|---|---|---|
| T-01 | Multi-tenant en una base con RLS forzado; contexto con `SET LOCAL`. | La guía exige que tenant y sede no se puedan omitir: así lo impone la base. |
| T-02 | El stock solo cambia por movimiento (trigger); lote nace en 0. | «No hay cambio de stock sin movimiento» deja de depender de la disciplina del programador. |
| T-03 | FEFO en una función de la base con `FOR UPDATE`. | Evita que dos cajas vendan las mismas unidades. |
| T-04 | La dispensación de controlados se registra al cobrar. | El libro no puede tener asientos de ventas que no ocurrieron. |
| T-05 | Arqueo a ciegas. | Mostrar lo esperado anula el control. |
| T-06 | Serie de comprobante por sede. | Cada sede es un establecimiento anexo. |
| T-07 | Costo unitario con 6 decimales; montos con 2. | Costos por tableta menores a un céntimo. |
| T-08 | Equivalente = mismo principio activo **y** concentración; comparación por unidades iguales. | Comparar presentaciones distintas da ahorros falsos. |
| T-09 | El 30 % se evalúa solo sobre DCI del listado oficial. | Así lo plantea la Ley 32033; evita alertas falsas (p. ej. insulina). |
| T-10 | Prohibidos, listado de genéricos, IGV, controlados y códigos OPPF son datos del catálogo maestro. | Las normas cambian; el código no debería. |

## Tomadas por el dueño del producto

| ID | Decisión | Por qué |
|---|---|---|
| D-00 | Stack de doc 02 §2 con versiones al día: TypeScript, Node 26 y React 19 (26-12-2026). | El paquete proponía Node 22, cuyo soporte termina el 30-04-2027; el de Node 26 termina el 30-04-2029. |
| D-01 | Punto de venta en línea con tolerancia a cortes de minutos: cola de reintento y aviso (26-12-2026). | Es lo más simple para empezar. En un corte de horas no se puede cobrar en el sistema hasta recuperar la conexión. |

## Abiertas (bloquean la parte que dependa de ellas)

| ID | Pregunta | Opciones y consecuencias | Bloquea |
|---|---|---|---|
| **D-02** | Formato vigente del archivo del Observatorio. | Obtenerlo de DIGEMID y verificarlo con un archivo aceptado. No deducirlo. | RN-CUM-04 |
| **D-03** | Proveedor PSE/OSE para comprobantes. | Comparar precio por comprobante, API, resumen diario, soporte. | Emisión real |
| **D-04** | XML real de factura de cada droguería principal. | Conseguir 2–3 por droguería; ajustar el parser. | Importación XML |
| **D-05** | ¿El alta la hace el proveedor o la botica desde el sitio? | Autoservicio con prueba gratuita (más volumen, más soporte de puesta en marcha) o alta asistida (implementación de S/ 350). Se pueden combinar. | Registro del sitio, onboarding |
| **D-06** | Pasarela de pagos de la suscripción. | Que tokenice en el navegador y permita cobro recurrente en soles. | Cobro de la suscripción |
| **D-07** | ¿Cómo se mide exactamente el 30 %? | Stock disponible, o «disponibilidad o venta/adquisición mensual» según el texto vigente. Revisado en diciembre de 2026: el DS 020-2024-SA (art. 32-A) lo pide **por cada ítem** del listado, admite sustentarlo con el stock previsto del mes y **exceptúa a las microempresas**. | Semáforo definitivo |
| **D-08** | ¿El precio publicado incluye IGV? | Afecta la página de precios y el comprobante de la suscripción. | Precios |
| **D-09** | ¿La consola es solo de BoticaPro o pieza compartida para otros productos? | Su único módulo específico de farmacias es el catálogo maestro. | Diseño de la consola |
| **D-10** | Blog en Markdown en el repositorio o CMS sin cabeza. | Markdown: simple y versionado; CMS: autonomía de marketing. | Sitio |
| **D-11** | Herramienta de video y de analítica del sitio. | | Sitio |
