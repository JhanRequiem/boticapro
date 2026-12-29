# 12 · Estado y decisiones de construcción

Qué está construido, qué funciona con piezas de prueba y qué se decidió cuando los documentos dejaban la puerta abierta. Todo se puede cambiar; aquí está el porqué.

## Lo que es de prueba

| Pieza | Hoy | Para producción |
|---|---|---|
| Envío a SUNAT | Adaptador falso (`INTEGRACIONES=prueba`): acepta, y rechaza el RUC 20000000001. | Contratar PSE u OSE (D-05) y escribir su adaptador. |
| Consulta de DNI y RUC | Respuestas fijas. | Contratar el padrón (D-05). |
| Archivo del Observatorio | CSV provisional, con aviso en la pantalla. **No lo subas todavía.** | Conseguir el formato oficial de DIGEMID (D-02). |
| Código del celular en la consola | En `pnpm demo` vale siempre `000000`. En producción esa puerta no arranca. | Una aplicación de códigos (TOTP) por operador. |
| Catálogo nacional | Productos y listas de demostración, con registros sanitarios inventados. | Cargar el catálogo oficial y sus listas. |
| Lector de facturas XML | Escrito contra el estándar UBL 2.1, con facturas inventadas. | Probarlo con facturas reales de cada droguería (D-04). |
| Cobro de la suscripción | Pasarela falsa: no mueve dinero. Rechaza la tarjeta 4000 0000 0000 0002. | Contratar la pasarela (D-06) y escribir su adaptador y su formulario de tarjeta. |
| Correos | No se envía ninguno. Los avisos salen dentro del sistema. | Contratar un servicio de correo: bienvenida, cobro rechazado, respuesta a reclamos. |
| Textos legales del sitio | Borrador, con aviso en la página. | Revisión de un abogado y datos del titular. |

## Fase 2 · Abastecimiento

- **Contar el inventario** lo hacen el director técnico y el administrador (RN-INV-08). El dueño no, para que quien vigila el resultado no sea quien lo ajusta.
- **Inicio no muestra el efectivo esperado en caja.** El cierre es a ciegas (RN-CAJ-02) y mostrarlo antes lo anula.
- **Encargos:** el cajero ve el teléfono completo, porque tiene que llamar. El mensaje de WhatsApp no nombra el medicamento.
- **Facturas XML:** nunca se adivina qué producto es una descripción. Se vincula una vez, con su presentación, y queda aprendido.
- **Vencimiento:** nunca viene puesto. Se copia del envase (RN-INV-07).
- **Una orden de compra** nace enviada: no hay paso de borrador.
- **Producto nuevo:** sale siempre del catálogo maestro. Si no está, lo agrega el proveedor en su consola.

## Fase 3 · Cumplimiento

- **La consola del proveedor empezó aquí.** Las listas del catálogo maestro (prohibidos, genéricos, controlados) se publican desde ella, así que su ingreso con segundo factor y su API aparte se adelantaron de la fase 4.
- **Un cambio del catálogo maestro rige recién al publicarse**, con su versión y la norma que lo motiva. Hasta entonces ninguna botica lo ve.
- **Libro de controlados:** cada dispensación recibe su correlativo al cobrar. Los ingresos y las demás salidas se leen del kardex, así el saldo del libro siempre es el del estante.
- **Receta especial:** vale tres días desde su emisión. La de hace cuatro se rechaza.
- **El 30 % de genéricos** se mide sobre las unidades en estante que no están vencidas (D-07 sigue abierta: confirmarlo con un director técnico).
- **Código del Observatorio:** si el catálogo maestro no lo tiene, la botica puede poner el suyo.
- **El administrador no ve** el libro de controlados ni el expediente (doc 05 §1).
- **La temperatura** no se edita ni se borra. Un día sin registro queda como hueco y sale en el expediente.

## Fase 4 · Cuentas, consola y sitio

- **El alta tiene los dos caminos** (D-05): la botica se registra sola desde el sitio, o la crea un operador. La prueba dura 14 días y no pide tarjeta.
- **Sin pago nunca se esconden datos.** Una cuenta suspendida o con la prueba vencida queda en solo lectura: ve, exporta y puede pagar.
- **Cobro:** una vez por mes calendario. Si la tarjeta rechaza, se reintenta a los días 1, 3 y 7, y al día 10 se suspende. Mientras tanto la botica opera normal.
- **Plan Cadena:** se cobran tres sedes como mínimo.
- **Bajar de plan** se rechaza si las sedes o los usuarios no caben. No se desactiva a nadie por su cuenta.
- **Controlados sin el módulo:** una botica del plan Botica puede vender un controlado con su receta, y el asiento del libro se guarda igual. Si después contrata el módulo, no le falta historia.
- **Soporte:** solo lectura y sin datos de paciente. El enlace sirve una vez y vence en cinco minutos; la sesión dura una hora. La botica ve quién entró, por qué y cuánto duró.
- **Traer el inventario** lo hace la botica en su pantalla. La consola ve el avance por hitos, no los datos. Una fila sin vencimiento no entra.
- **Contactos:** cada uno le toca al comercial con menos pendientes. La prospección y los gremios se registran a mano con su origen. Las comisiones de socios no están construidas.
- **Blog en Markdown** (D-10), con diez artículos. Las normas que citan se revisaron en diciembre de 2026.
- **30 % de genéricos:** al revisar la norma salió que exceptúa a las microempresas. La pantalla lo dice; falta decidir si se apaga el aviso para ellas.
