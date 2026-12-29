# 11 · Sitio público y CRM comercial

BoticaPro es un SaaS: se vende solo si el sitio vende. Este documento especifica **boticapro.com**: sitio de varias páginas con landing, video, beneficios, precios, blog, captura de prospectos y registro de prueba, conectado al **CRM comercial** de la consola (doc 08, vista «Leads del sitio»).

Referencia de estructura: sitios de SaaS como sell-saas.com (hero con promesa + CTA doble, prueba social, video, bloques de producto con capturas, beneficios con cifras, testimonios, CTA final, tira de garantías, pie con artículos recientes, chat/WhatsApp). Se toma la **estructura**, no la marca ni los textos.

Prototipo navegable: [`prototipo-sitio/index.html`](../prototipo-sitio/index.html).

---

## 1. Mapa del sitio

| Ruta | Página | Objetivo |
|---|---|---|
| `/` | Inicio (landing) | Convertir: prueba gratis o demo. |
| `/funcionalidades` | Funcionalidades | Mostrar el producto módulo por módulo con capturas. |
| `/cumplimiento` | Cumplimiento DIGEMID | La página que más vende: controlados, 30 %, Observatorio, temperatura, prohibidos, expediente. |
| `/cadenas` | Para cadenas | Multisede, traslados, panel consolidado. |
| `/precios` | Precios | Los tres planes, comparación de módulos, implementación, preguntas frecuentes. |
| `/demo` | Agendar demo | Formulario corto + calendario. |
| `/registro` | Prueba gratis | Alta de cuenta en prueba (si D-05 = autoservicio). |
| `/blog` | Blog | Artículos por categoría; búsqueda. |
| `/blog/:slug` | Artículo | Contenido + CTA contextual + artículos relacionados. |
| `/recursos/:slug` | Recurso descargable | Guía o plantilla a cambio de correo (imán de prospectos). |
| `/nosotros`, `/contacto` | Empresa | Confianza. |
| `/legal/privacidad`, `/legal/terminos`, `/legal/libro-de-reclamaciones` | Legal | Ley 29733; Libro de Reclamaciones exigido en Perú. |
| `/ingresar` | Enlace a la app | Lleva a `app.boticapro.com`. |

## 2. Landing (`/`), sección por sección

1. **Barra superior**: mensaje corto + CTA («Pruebe 14 días gratis»).
2. **Hero**: promesa («Su botica en regla y con el inventario cuadrado»), 3 viñetas (FEFO automático, listo para la inspección, boletas SUNAT), **dos CTA** (Prueba gratis / Ver demo en 2 min) y captura del punto de venta.
3. **Prueba social**: cantidad de boticas, calificación, logos de boticas clientes (con permiso) y de gremios.
4. **Video**: 1 video principal de 2 minutos (recorrido de una venta + inspección) y 3 cortos por módulo. Carga diferida (miniatura → reproductor al hacer clic), subtítulos, transcripción para SEO.
5. **El problema**: multas y merma (inspección sin libro de controlados, vencidos en estante, 30 % de genéricos).
6. **Módulos** en bloques alternos (texto + captura): Venta y caja · Inventario por lote · Controlados · Cumplimiento · Compras y droguerías · Clientes y WhatsApp. Cada bloque: titular, 4 viñetas, «Ver funcionalidad» y «Probar».
7. **Beneficios con cifras**: «5 minutos para abrir el turno», «0 lotes vencidos vendidos», «1 clic para el expediente», «30 % de genéricos medido cada día». (Cifras reales cuando haya clientes; mientras tanto, compromisos del producto, no estadísticas inventadas.)
8. **Testimonios**: Directores Técnicos y dueños, con nombre, botica y distrito (con autorización escrita). No se publican testimonios inventados.
9. **Precios resumidos** con enlace a `/precios`.
10. **Preguntas frecuentes** (migración, internet, SUNAT, datos, permanencia).
11. **CTA final**: prueba gratis + WhatsApp.
12. **Tira de garantías**: datos en Perú/encargado de tratamiento, respaldos diarios, soporte por WhatsApp, actualizaciones normativas incluidas.
13. **Pie**: columnas (Producto, Cumplimiento, Recursos, Empresa, Legal), últimos artículos del blog, redes, Libro de Reclamaciones.

Botón flotante de **WhatsApp** en todas las páginas (con mensaje prellenado que incluye la página de origen).

## 3. Blog

- **Gestión**: contenido en Markdown versionado en el repositorio (`apps/sitio/contenido/blog/*.md`) o un CMS sin cabeza (decisión D-10). Campos: título, slug, resumen, categoría, etiquetas, autor, fecha, imagen, cuerpo, CTA asociado, `noindex`.
- **Categorías iniciales**: Cumplimiento DIGEMID · Gestión de inventario · Ventas y caja · Novedades normativas · Casos de boticas.
- **Plan editorial de arranque (10 artículos)**: cómo prepararse para una inspección; qué exige el libro de controlados; cómo calcular el 30 % de genéricos; qué productos están prohibidos (RM 734-2025); FEFO explicado para el mostrador; cómo reportar al Observatorio; arqueo de caja que sí controla; cómo reducir la merma por vencimiento; boletas electrónicas para boticas; cómo migrar de un sistema anterior sin perder el histórico.
- Cada artículo termina con un CTA contextual (recurso descargable o prueba).
- **Normativa**: los artículos citan la norma y su fecha; se revisan cuando la norma cambia.

## 4. SEO y rendimiento

- Generación estática (SSG) de todas las páginas públicas; Core Web Vitals en verde (LCP < 2,5 s en 4G).
- Metadatos por página (título, descripción, Open Graph), `sitemap.xml`, `robots.txt`, URLs canónicas, datos estructurados (`SoftwareApplication`, `Article`, `FAQPage`, `Organization`).
- Imágenes en WebP/AVIF con tamaños; video con miniatura estática.
- Español de Perú; el selector de idioma no es necesario en la fase 1.

## 5. Captura de prospectos → CRM comercial

### Formularios
| Formulario | Campos | Etapa inicial |
|---|---|---|
| Agendar demo | nombre, WhatsApp, botica, distrito, n.º de sedes, sistema actual | `nuevo` |
| Prueba gratis | RUC (validado), razón social (autocompletada), nombre, correo, WhatsApp, n.º de sedes | `prueba` (crea cuenta si D-05) |
| Recurso descargable | nombre, correo, WhatsApp opcional, rol (DT, dueño, otro) | `suscriptor` |
| Contacto | nombre, correo/WhatsApp, mensaje | `nuevo` |
| Chat / WhatsApp | se registra el clic con la página de origen | `conversación` |

Todos: casilla de consentimiento para comunicaciones (no premarcada), enlace a la política de privacidad, protección anti-spam (honeypot + límite por IP), y captura automática de **origen**: UTM (`utm_source`, `utm_medium`, `utm_campaign`), página de entrada, referente y artículo del blog si vino de ahí.

### Modelo del CRM (esquema `consola`)
- **lead**: datos del formulario, RUC si lo dio, origen y UTM, consentimiento con fecha, responsable, etapa, puntaje, fecha del próximo paso.
- **lead_actividad**: llamadas, WhatsApp, correos, demos, notas; con fecha y operador.
- **Etapas**: `nuevo → contactado → demo agendada → demo hecha → prueba → propuesta → ganado | perdido (motivo)`.
- **Puntaje** simple: n.º de sedes, plan probable, si pidió demo, si viene de una página de cumplimiento, si la botica figura en el padrón como no reportante.
- **Conversión**: al ganar, el lead crea la cuenta (o se vincula a la cuenta de prueba) y queda la trazabilidad origen → cuenta → ingreso mensual.
- **Vistas**: tablero por etapas (kanban), lista con filtros, ficha con historial, embudo por fuente y por campaña, tiempo por etapa.
- **Automatizaciones fase 1**: aviso al responsable de un lead nuevo; recordatorio de próximo paso vencido; correo de bienvenida de la prueba con los 3 primeros pasos; aviso al día 10 de la prueba.
- La prospección (padrón público) y los socios del canal alimentan el mismo CRM con su origen.

### Medición
Analítica respetuosa de privacidad (sin datos personales en la herramienta de analítica), eventos: vista de precios, reproducción de video (25/50/100 %), clic en WhatsApp, envío de cada formulario, inicio y fin del registro de prueba. El panel de la consola muestra el embudo visita → lead → demo → prueba → cliente.

## 6. Construcción

- `apps/sitio`: Astro (SSG, contenido en Markdown, islas de React solo para formularios y el video). Alternativa: Next.js con exportación estática.
- Formularios publican a `POST /publico/leads` de la API de la consola (rate limit, validación, consentimiento obligatorio para comunicaciones).
- El sitio no comparte sesión con la app ni con la consola.

### Cómo quedó

- Astro sin islas de React: los formularios y el video son un solo guion de TypeScript (`src/guion/sitio.ts`), más liviano.
- El sitio tutea, igual que la app. El prototipo trataba de usted.
- **No se publican** el bloque de clientes, la calificación ni los testimonios: todavía no hay clientes reales. Tampoco «El más elegido»; dice «Recomendado».
- La medición propia cuenta eventos por página, sin cookies y sin identificar a nadie (`consola.evento_sitio`).
- Antes de publicar: RUC, dirección y correo del titular en `src/datos.ts`, revisión legal de privacidad y términos, número de WhatsApp, y decidir si el precio incluye IGV (D-08).

## 7. Criterios de aceptación del sitio

| ID | Criterio |
|---|---|
| CS-01 | Todas las páginas del mapa existen, con título y descripción propios, y aparecen en `sitemap.xml`. |
| CS-02 | La landing carga con LCP < 2,5 s en móvil 4G simulado; el video no se descarga hasta hacer clic. |
| CS-03 | Un envío de «Agendar demo» con `?utm_source=facebook&utm_campaign=inspeccion` crea un lead con esos UTM, la página de entrada y etapa `nuevo`, y avisa al responsable. |
| CS-04 | Sin consentimiento marcado, el lead se crea solo para responder a su solicitud y queda excluido de campañas. |
| CS-05 | El registro de prueba rechaza un RUC inválido y, con uno válido, crea la cuenta en estado `prueba` con su primera sede y usuario DT. |
| CS-06 | Un artículo del blog publicado en Markdown aparece en `/blog`, en su categoría, en el pie («Últimos artículos») y en el sitemap. |
| CS-07 | El botón de WhatsApp abre el chat con un mensaje que incluye la página de origen, y el clic queda medido. |
| CS-08 | Existe el Libro de Reclamaciones virtual enlazado desde el pie. |
| CS-09 | Ganar un lead lo vincula a una cuenta y la consola muestra su origen en el detalle de la cuenta. |
