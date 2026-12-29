# BoticaPro: paquete técnico para el equipo de desarrollo

Para construir BoticaPro trabajando con Claude (Claude Code). Todo está en Markdown y SQL para que el asistente lo lea directamente desde el repositorio.

## Por dónde empezar

1. **`docs/01-contexto-de-negocio.md`**: por qué existe el producto. Una vez, completo.
2. **`docs/guia-de-construccion.md`**: el método de trabajo.
3. **`prototipo/index.html`**: abrir en el navegador y recorrer como Cajero, QF, Director Técnico, Dueño y Proveedor.
4. **`prototipo-sitio/index.html`**: el sitio público (landing, video, blog, precios, registro y CRM).
5. **`docs/04-reglas-de-negocio.md`** y **`tests/criterios-de-aceptacion.md`**: lo que hay que garantizar y cómo se prueba.
6. **`docs/10-decisiones.md`**: lo que falta decidir antes de programar ciertas partes.

## Contenido

```
CLAUDE.md                         → copiar a la raíz del repositorio (contexto permanente para Claude)
.claude/commands/                 → /tarea <ID> y /revisar-reglas para Claude Code
docs/
  00-glosario.md                  → DCI, FEFO, DT, OPPF, CPE, RLS…
  01-contexto-de-negocio.md
  02-arquitectura.md              → principios, stack propuesto, contexto de tenant, flujo de cobro
  03-modelo-de-datos.md           → entidades y para qué existe cada una
  04-reglas-de-negocio.md         → RN-… (fuente de verdad del comportamiento)
  05-permisos-seguridad-y-auditoria.md
  06-modulos-y-pantallas.md       → cada módulo ↔ vista del prototipo ↔ plan
  07-integraciones.md             → SUNAT, DNI/RUC, XML de droguerías, Observatorio, pagos, WhatsApp
  08-consola-del-proveedor.md
  09-fases-y-entregas.md
  10-decisiones.md                → tomadas (T-xx) y abiertas (D-xx)
  11-sitio-publico-y-crm-comercial.md
  12-estado-y-decisiones.md       → qué está construido, qué es de prueba y qué se decidió al construir
  guia-de-construccion.md         → la guía original, actualizada con este paquete
  manual-de-procesos.md           → el manual de la botica
db/
  schema.sql                      → PostgreSQL 16: modelo + RLS + triggers + FEFO (migración 0001)
  datos_de_prueba.sql             → juego de datos difícil
  datos_de_demostracion.sql       → contenido extra que solo carga `pnpm demo`
  pruebas_garantias.sql           → 28 pruebas de la base (28/28 PASS)
  LEEME.md
tests/criterios-de-aceptacion.md  → CA-01…CA-38 y CS-01…CS-09
tareas/backlog.md                 → tareas por fase en formato de 4 partes
prototipo/                        → app (corregida) + CAMBIOS.md con la revisión
prototipo-sitio/                  → sitio público
```

## Cómo usarlo con Claude Code

1. Crear el repositorio y copiar `CLAUDE.md`, `.claude/`, `docs/`, `db/`, `tests/`, `tareas/` y los prototipos.
2. Resolver **D-00** (stack) y **D-01** (fuera de línea) antes de la tarea F0-01.
3. Pedir las tareas una por una: `/tarea F0-02`, `/tarea F0-03`…
4. Antes de cada PR: `/revisar-reglas`.

## Estado de lo verificado
- `db/`: cargado y probado en PostgreSQL 16 → 28/28.
- `prototipo/`: 34 vistas × 6 roles × 2 sedes sin errores de JavaScript; 24/24 pruebas de reglas por la interfaz.
- `prototipo-sitio/`: 15 rutas, formularios, validación de RUC, captura de UTM y CRM de demostración, probados con navegador sin pantalla.

## Lo que este paquete no resuelve
Las decisiones abiertas de `docs/10-decisiones.md`, el formato oficial del Observatorio, un XML real de cada droguería, los textos legales y los testimonios, logos y cifras reales del sitio. Los números de normas son referencia: confirmar el texto vigente antes de implementar cada módulo de cumplimiento.
