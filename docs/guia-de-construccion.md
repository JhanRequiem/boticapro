# BoticaPro — Guía de construcción para el equipo de desarrollo

Este documento es para quien va a escribir el código, trabajando con Claude. No repite el modelo de datos ni las reglas de negocio: esos están en el **documento técnico**. Lo que define aquí es **cómo construir**: qué contexto darle al asistente, cómo partir el trabajo, qué criterio usar para dar un módulo por terminado y qué pruebas no pueden faltar.

No contiene plazos ni dotación. Esas decisiones son del área que gestione el desarrollo.

## Los documentos y cómo se usan

| Documento | Para qué | Dónde |
|---|---|---|
| **Contexto de negocio** | Por qué existe el producto, a quién se vende y qué se dejó fuera. Se lee una vez, completo, antes de escribir nada: explica el porqué de reglas que de otro modo parecen caprichos. | `docs/01-contexto-de-negocio.md` |
| **Documento técnico** | Arquitectura, modelo de datos, reglas con sus criterios, permisos, integraciones, consola, sitio, fases y decisiones. **Es la fuente de verdad del comportamiento.** Si esta guía y el documento técnico se contradicen, manda el documento técnico. | `docs/02` a `docs/11`, `db/schema.sql` |
| **Criterios de aceptación** | Lo que se prueba, con su ID. | `tests/criterios-de-aceptacion.md` |
| **Esta guía** | El método de trabajo. | `docs/guia-de-construccion.md` |
| **Manual de procesos** | Cómo opera la botica: quién hace qué, cuándo y qué queda registrado. | `docs/manual-de-procesos.md` |

Hay además dos **prototipos navegables**: el de la aplicación (`prototipo/`) y el del sitio público (`prototipo-sitio/`). No son la aplicación ni se parecen al código que hay que escribir: son la especificación visual y de comportamiento. Cuando una duda sea «cómo debería comportarse esto», la respuesta está en el prototipo; cuando sea «qué debe garantizar», está en el documento técnico. El prototipo de la app se corrigió en esta versión donde contradecía las reglas: ver `prototipo/CAMBIOS.md`.

## El archivo de contexto del repositorio

El repositorio debe tener en su raíz un archivo de contexto para el asistente, con las reglas que **no se negocian en ninguna tarea**. Sin eso hay que repetirlas en cada conversación y tarde o temprano una se olvida. El contenido mínimo:

### Reglas invariables del dominio

- Toda consulta de operación se resuelve con el **tenant** de la sesión y con la **sede** activa. Las dos, siempre, en una capa que no se pueda omitir desde una consulta nueva.

- El stock vive en el **lote**, nunca en el producto. Un producto sin lote no tiene stock.

- La salida es **siempre FEFO**: primero el lote que vence antes, entre los vigentes y con stock.

- Un lote vencido está **bloqueado para la venta**. Sale por canje o por baja, nunca por mostrador.

- El costo de una venta es el **costo del lote que salió**, no el último precio de compra ni un promedio general.

- **Ningún reporte guarda agregados propios.** Todo se deriva de las ventas y los movimientos. Si dos pantallas muestran cifras distintas del mismo periodo, hay un agregado paralelo que no debería existir.

- Los **datos de paciente** son información sensible de salud. Solo los ven el químico farmacéutico y el Director Técnico, y cada consulta queda registrada.

- Las fracciones se descuentan en **unidades mínimas**: vender un blíster de 10 descuenta 10, no 1.

### Reglas invariables de la plataforma

- La consola del proveedor es una aplicación aparte, con su propia sesión. Ningún token cruza entre las dos.

- El número de tarjeta nunca pasa por el servidor: lo recibe la pasarela y se guardan el token y los cuatro últimos dígitos.

- El acceso de soporte a una cuenta exige motivo escrito, abre con datos de paciente enmascarados y sin edición, y escribe dos asientos de bitácora, al entrar y al salir.

### Convenciones

- Español en el dominio: producto, lote, comprobante, dispensacion. Inglés solo en lo técnico del framework. No mezclar dentro de una misma entidad.

- Montos en decimal con dos posiciones, nunca en punto flotante.

- Fechas de vencimiento como fecha, sin hora.

- Toda operación que cambie stock escribe su movimiento en la misma transacción. No hay cambio de stock sin movimiento.

## Cómo escribir una tarea

Una tarea bien escrita para construir con Claude tiene cuatro partes y cabe en una pantalla:

1.  **Qué se construye**, en una frase.

2.  **Las reglas que aplican**, referenciadas por su ID (`RN-…`) de `docs/04-reglas-de-negocio.md`. No resumidas de memoria.

3.  **El criterio de aceptación**, escrito como algo que se puede ejecutar y verificar: «vender 3 cajas de 100 del producto X descuenta 300 unidades del lote que vence primero y deja un movimiento de tipo venta con ese lote».

4.  **Los datos de prueba** que hacen falta para verificarlo.

Tres hábitos que valen más que cualquier otra cosa:

- **Una regla por tarea.** «Implementar el punto de venta» es una tarea que vuelve con sorpresas. «Descontar por FEFO al cobrar, con su movimiento» es una tarea que se revisa en cinco minutos.

- **El criterio de aceptación se escribe antes del código**, no después. Si no se puede escribir, la regla no está clara todavía y hay que resolverla con el documento técnico en la mano.

- **Revisar la salida contra la regla, no contra la impresión.** Código que parece correcto y descuenta del lote equivocado se ve bien hasta el primer inventario.

## Criterios de aceptación que debe cumplir el núcleo

Estos son los que, si fallan, hacen que el producto no sirva. Deben existir como prueba automatizada, no como verificación manual. La lista completa, con datos de prueba y los nuevos CA-18 a CA-38, está en `tests/criterios-de-aceptacion.md`; aquí se mantiene la numeración original.

### Inventario y venta

1.  Vender una presentación de N unidades descuenta N × cantidad del lote vigente que vence primero.

2.  Con stock repartido en dos lotes, la venta toma primero el de vencimiento más cercano y pasa al siguiente solo cuando el primero se agota.

3.  Un lote vencido nunca se selecciona, aunque tenga stock.

4.  Dos líneas de la misma boleta sobre el mismo lote no pueden sumar más que el stock de ese lote.

5.  El costo registrado en la venta es el del lote que salió.

6.  Una nota de crédito repone al **mismo lote** del que salió y deja un movimiento de devolución.

7.  Cambiar de sede con una venta a medio armar se rechaza.

### Cumplimiento

8.  Un producto marcado como prohibido no se puede vender ni dar de alta.

9.  El semáforo del 30 % calcula, por principio activo, unidades de genérico sobre el total, y señala cuántas unidades faltan para llegar.

10. Un producto controlado no se dispensa sin receta especial registrada, y solo por el químico farmacéutico o el Director Técnico.

11. Un registro de temperatura fuera de rango no se guarda sin acción correctiva.

### Permisos

12. Un rol sin permiso de costos no recibe los costos **del servidor**, no se le ocultan en el cliente.

13. Un rol sin permiso de paciente recibe los datos de paciente enmascarados desde el servidor.

14. El acceso de soporte fuerza los tres permisos sensibles a falso, sea cual sea el rol de origen.

### Plataforma

15. Una consulta de operación sin sede o sin tenant falla en desarrollo, no devuelve datos de más.

16. Superar el límite de sedes o usuarios del plan se rechaza con un mensaje que nombra el plan.

17. Bajar de plan no borra datos del módulo que se cierra.

## Datos de prueba

El juego de datos de desarrollo ya está escrito en `db/datos_de_prueba.sql` y contiene, desde el primer día: un producto con dos lotes de vencimientos distintos, un producto con un lote vencido y stock, un producto prohibido, un controlado, un antibiótico, un principio activo con genérico y marca que no llegue al 30 %, un producto sin código del Observatorio, dos sedes con stock distinto del mismo producto, y un producto sin fecha de vencimiento en un lote.

Cada uno de esos casos existe porque rompe algo. Un juego de datos limpio esconde exactamente los defectos que importan.

## Definición de terminado

Un módulo está terminado cuando: cumple sus criterios de aceptación con prueba automatizada; respeta tenant y sede en todas sus consultas; sus permisos se aplican en el servidor; escribe los movimientos y asientos de bitácora que le corresponden; y funciona con el juego de datos difícil, no solo con el limpio.

No cuenta como terminado si la validación vive solo en el navegador.

## Qué no se construye

- **Respaldo y restauración desde la interfaz del cliente.** Es responsabilidad de la plataforma.

- **Configuración de red.** No hay servidor local ni terminales que apuntar a una IP.

- **Búsqueda por acción terapéutica.** Sugerir un medicamento a partir de un síntoma acerca el producto a la definición de software sanitario, que exige registro propio. Es una decisión de alcance, no una tarea pendiente.

- **Puntos acumulables y aplicación móvil nativa.** Fuera del alcance inicial.

- **Emisión de los comprobantes de la suscripción.** Sale del facturador del grupo.

## Decisiones abiertas que bloquean

Ninguna de estas se puede resolver escribiendo código. Hay que decidirlas antes de empezar la parte que dependa de ellas. La lista vigente, con opciones y consecuencias, está en `docs/10-decisiones.md` (D-00 a D-11); esta es la original:

1.  **Si el punto de venta funciona sin internet.** Define la arquitectura del front, el modelo de sincronización y el costo. Es la primera.

2.  **El formato vigente del archivo del Observatorio.** Hay que obtenerlo y verificarlo, no deducirlo.

3.  **El esquema real de la factura electrónica de las droguerías.** Hace falta un XML real para la importación.

4.  **Si la consola del proveedor se construye solo para este producto o como pieza compartida.** De sus módulos, el único específico de farmacias es el catálogo maestro.

5.  **Si el alta la hace el proveedor o la botica desde el sitio.**

6.  **Si el precio publicado incluye IGV.**
