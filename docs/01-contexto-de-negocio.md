# 01 · Contexto de negocio (resumen)

> El «documento de negocio» completo que menciona la guía no venía en el material recibido. Esto es un resumen armado desde el manual de procesos y el prototipo, suficiente para entender el porqué de las reglas. Si existe el documento completo, reemplaza a este.

**Qué es.** BoticaPro es un SaaS para boticas y farmacias independientes y pequeñas cadenas del Perú: punto de venta, inventario por lote y cumplimiento sanitario en un solo sistema, en la nube. Lo comercializa Grupo de Soluciones Creativas.

**A quién se le vende.** Al dueño de la botica, pero quien lo usa y lo defiende es el **Director Técnico** (químico farmacéutico responsable ante DIGEMID). Dos perfiles: la botica de una sede que hoy lleva cuadernos o un sistema de facturación genérico, y la cadena de 3 o más locales.

**Por qué lo compran.**
1. **Multas y cierres.** Inspecciones sin aviso que buscan el libro de controlados, vencidos en estante, temperatura sin acción correctiva, el 30 % de genéricos, productos prohibidos y el reporte al Observatorio.
2. **Merma.** Vencimientos que nadie vio venir, diferencias de caja, ajustes de inventario sin explicación.
3. **Tiempo.** Doble digitación de compras, reportes armados a mano.

**Planes** (prototipo): Botica S/ 79 al mes (1 sede, 4 usuarios) · Botica + Cumplimiento S/ 129 (1 sede, 8 usuarios, módulos regulatorios) · Cadena S/ 99 por sede (desde 3 sedes). Implementación y carga inicial: S/ 350. ¿Incluyen IGV? D-08.

**Canales.** Sitio web con contenido de cumplimiento (blog), prospección sobre el padrón público de establecimientos y los informes de cumplimiento de DIGEMID, y gremios que refieren boticas.

**Lo que se decidió dejar fuera.**
- Búsqueda por acción terapéutica o por síntoma: acerca el producto a «software sanitario», que exige registro propio.
- Respaldo y restauración desde la interfaz de la botica: es responsabilidad de la plataforma.
- Servidor local y configuración de red.
- Puntos acumulables y app móvil nativa (fuera del alcance inicial).
- Emisión de los comprobantes de la suscripción: sale del facturador del grupo.

**La diferencia que se vende.** No es «tener el documento» para la inspección: es que los procesos se cumplieron durante el año y el sistema lo puede demostrar.
