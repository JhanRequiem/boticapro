# 08 · Consola del proveedor

La otra mitad del producto: lo que usa el equipo de BoticaPro (Grupo de Soluciones Creativas), no la botica. Aplicación aparte, otro dominio, sus propios operadores (correo y clave; código del celular opcional, doc 12) y su propio rol de base de datos (`boticapro_consola`), **sin permisos sobre el esquema `app`**.

En el prototipo: rol «Proveedor · BoticaPro».

| Vista | Qué hace | Notas de construcción |
|---|---|---|
| Panel del negocio (`sapanel`) | Ingreso recurrente mensual, cuentas por estado, cobranza, embudo del sitio, alertas («el cumplimiento se vende pero no se usa»). | Métricas derivadas de `consola.cuenta`, `consola.cobro` y del uso por módulo (eventos). |
| Boticas suscritas (`sacuentas`) | Lista de cuentas con plan, sedes, usuarios, estado, señales de riesgo; detalle; cambio de plan; **entrar como soporte**. | Cambio de plan aplica RN-PLA-02. Soporte: doc 05 §5. |
| Puesta en marcha (`saonboarding`) | Pasos hasta que la botica opera: inventario inicial con lotes, primer comprobante, primer reporte. | Hito = evento real en la cuenta, no casilla manual. |
| Migración de datos (`samigracion`) | Importar catálogo e inventario desde el sistema anterior (Excel/CSV), con reconocimiento por nombre y revisión. | Mismas validaciones de RN-INV-07. |
| Planes (`saplanes`) | Botica S/ 79, Botica + Cumplimiento S/ 129, Cadena S/ 99 por sede (desde 3). Módulos por plan. Implementación S/ 350. | Precios confirmar D-08 (IGV incluido o no). |
| Suscripciones y cobros (`sacobranza`) | Cobros del mes, fallidos, tarjetas por vencer, reintento. | Nunca PAN; solo token. |
| Prospección (`saprospeccion`) | Boticas del padrón público de establecimientos y de los informes de cumplimiento de DIGEMID, para contacto comercial. | Datos públicos; respetar opt-out. |
| Canal y gremios (`sacanal`) | Socios que refieren boticas, comisiones. | El socio **no** ve datos de las boticas. |
| Leads del sitio (`saleads`) | Todo lo que entra por el sitio: formulario, chat, blog, campañas; origen (UTM), etapa, responsable. | Doc 11. |
| Soporte (`sasoporte`) | Tickets por cuenta, prioridad, SLA; detectar el mismo problema en varias cuentas. | |
| Catálogo maestro (`sacatalogo`) | Productos, DCI, listado esencial, prohibidos, afectación IGV, códigos OPPF, controlados; publicar una versión a todas las cuentas. | Única fuente de datos regulatorios. Versionado. |
| Comunicados (`sacomunicados`) | Avisos dentro del producto por plan o estado. | |
| Bitácora (`sabitacora`) | Todo acceso del proveedor a una cuenta, con motivo y duración. | |

## Alta de una botica
Dos caminos (decisión **D-05**): el operador la crea desde la consola, o la botica se registra sola desde el sitio (prueba gratuita) y queda en estado `prueba`. En ambos: RUC validado, plan, primera sede, primer usuario DT, series SUNAT de la sede.
