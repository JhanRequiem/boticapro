# 12 · Estado y decisiones de construcción

Qué está construido, qué funciona con piezas de prueba y qué se decidió cuando los documentos dejaban la puerta abierta. Todo se puede cambiar; aquí está el porqué.

## Lo que es de prueba

| Pieza | Hoy | Para producción |
|---|---|---|
| Envío a SUNAT | Adaptador falso (`INTEGRACIONES=prueba`): acepta, y rechaza el RUC 20000000001. | Contratar PSE u OSE (D-05) y escribir su adaptador. |
| Consulta de DNI y RUC | Respuestas fijas. | Contratar el padrón (D-05). |
| Archivo del Observatorio | CSV provisional, con aviso en la pantalla. **No lo subas todavía.** | Conseguir el formato oficial de DIGEMID (D-02). |
| Código del celular en la consola | Apagado: se entra con correo y clave. Con `SEGUNDO_FACTOR=si`, en `pnpm demo` vale siempre `000000`; en producción esa puerta no arranca. | Volver a activarlo (ver «Ingreso a la consola»). |
| Catálogo nacional | Productos y listas de demostración, con registros sanitarios inventados. | Cargar el catálogo oficial y sus listas. |
| Lector de facturas XML | Escrito contra el estándar UBL 2.1, con facturas inventadas. | Probarlo con facturas reales de cada droguería (D-04). |
| Cobro de la suscripción | Pasarela falsa: no mueve dinero. Rechaza la tarjeta 4000 0000 0000 0002. | Contratar la pasarela (D-06) y escribir su adaptador y su formulario de tarjeta. |
| Correos | No se envía ninguno. Los avisos salen dentro del sistema. | Contratar un servicio de correo: bienvenida, cobro rechazado, respuesta a reclamos. |
| Textos legales del sitio | Borrador, con aviso en la página. | Revisión de un abogado y datos del titular. |

## Fase 2 · Abastecimiento

- **Contar el inventario** lo hacen el director técnico y el administrador (RN-INV-08). El dueño no, para que quien vigila el resultado no sea quien lo ajusta.
- **Inicio no muestra el efectivo esperado en caja.** El cierre es a ciegas (RN-CAJ-02) y mostrarlo antes lo anula.
- **Encargos:** el cajero ve el teléfono completo, porque tiene que llamar. El mensaje de WhatsApp no nombra el medicamento.
- **Facturas XML:** nunca se adivina qué producto es una descripción. Se vincula una vez, con su presentación, y queda aprendido. El costo sale del valor de la línea, con su descuento. Una factura en otra moneda se registra a mano, en soles.
- **Vencimiento:** nunca viene puesto. Se copia del envase (RN-INV-07).
- **Una orden de compra** nace enviada: no hay paso de borrador.
- **Producto nuevo:** sale del catálogo maestro o lo registra a mano la botica (migración 0010), para que nadie se quede sin vender por un catálogo incompleto. A mano no entran los controlados ni los prohibidos: la base compara el nombre y el principio activo con el maestro. Con el maestro vacío no hay contra qué comparar, así que cargarlo sigue siendo necesario. Lo registrado a mano se vende con IGV y no entra al reporte del Observatorio.

## Fase 3 · Cumplimiento

- **La consola del proveedor empezó aquí.** Las listas del catálogo maestro (prohibidos, genéricos, controlados) se publican desde ella, así que su ingreso y su API aparte se adelantaron de la fase 4.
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
- **Cobro:** una vez por mes calendario. Si la tarjeta rechaza, se reintenta a los días 1, 3 y 7, y al día 10 se suspende. Mientras tanto la botica opera normal. Reintentar a mano no adelanta la suspensión, y una cuenta cancelada no se cobra.
- **Dejar la tarjeta durante la prueba no la acorta:** el primer cobro llega al terminar. Es el mes calendario completo; no se cobra por días. Cancelar se pide desde «Ayuda» y lo hace un operador.
- **Plan Cadena:** se cobran tres sedes como mínimo.
- **Bajar de plan** se rechaza si las sedes o los usuarios no caben. No se desactiva a nadie por su cuenta.
- **Controlados sin el módulo:** una botica del plan Botica puede vender un controlado con su receta, y el asiento del libro se guarda igual. Si después contrata el módulo, no le falta historia.
- **Soporte:** solo lectura y sin datos de paciente. El enlace sirve una vez y vence en cinco minutos; la sesión dura una hora. Tampoco ve los nombres ni los teléfonos de los clientes en el CRM y los encargos. La botica ve quién entró, por qué y cuánto duró.
- **Traer el inventario** lo hace la botica en su pantalla. La consola ve el avance por hitos, no los datos. Una fila sin vencimiento, vencida o con una cantidad que no sea entera y positiva no entra, y la pantalla dice por qué. Volver a subir el archivo no duplica el stock de lo que ya entró.
- **Contactos:** cada uno le toca al comercial con menos pendientes. La prospección y los gremios se registran a mano con su origen. Las comisiones de socios no están construidas.
- **Blog en Markdown** (D-10), con diez artículos. Las normas que citan se revisaron en diciembre de 2026.
- **30 % de genéricos:** al revisar la norma salió que exceptúa a las microempresas. La pantalla lo dice; falta decidir si se apaga el aviso para ellas.

## Ingreso a la consola

- **Sin código del celular desde el 29 de diciembre de 2026.** Lo pidió el equipo: escribir seis cifras en cada ingreso era incómodo para los administradores. Se entra con correo y clave, y las cuentas que ya existían conservan la suya.
- **Qué se pierde:** quien consiga la clave de un operador entra a la consola, que es pública en internet. Por eso cada persona usa la suya, larga y distinta de las demás. Sigue el bloqueo por intentos fallidos: desde el quinto, espera de 1 minuto que se duplica hasta 60.
- **Para volver a activarlo:** primero, el secreto de cada operador, que se carga en Google Authenticator u otra aplicación: `DATABASE_URL_CONSOLA=… node apps/api/dist/crear-operador.js correo@empresa.pe --secreto`. Después, arrancar la API de la consola con `SEGUNDO_FACTOR=si`. La pantalla de ingreso muestra el campo sola; no hay que volver a compilar.

## Fase 5 · Varias sedes, clientes y reportes

- **Traslados en dos pasos:** la mercadería sale al enviarla y entra cuando alguien del destino la recibe. Llega al costo con que salió, aunque en el origen se haya comprado después a otro precio. Se recibe la guía completa; lo roto o lo que falte se registra en el destino con una baja o un conteo.
- **La guía es interna.** La guía de remisión electrónica de SUNAT no está construida: va con el PSE u OSE (D-05).
- **El dueño ve todas sus sedes juntas** en el panel y los reportes. El administrador, solo la suya.
- **Qué señala el panel** (últimos 30 días): dos o más cierres con faltante de la misma persona; más de la mitad de las anulaciones en una sola persona, si hay al menos cuatro; faltantes al contar; y lotes vencidos o por vencer. Son avisos para revisar, no acusaciones. El resumen semanal por WhatsApp del prototipo no se envía: falta contratar ese servicio.
- **Crédito de clientes** (RN-CLI-04, regla nueva): la línea empieza en 0 y la fija quien ve costos. El cajero no ve cuánto debe el cliente, y por eso no registra abonos.
- **Quién sigue un tratamiento** es dato de salud aunque no se diga cuál. En «Recompra» solo el director técnico ve los nombres; el administrador y el dueño ven cuántos son. A quien no ve pacientes, la lista y la ficha no le dicen siquiera quién tiene uno.
- **Los mensajes los manda una persona**, uno por uno, desde el WhatsApp de la botica. El texto no nombra medicamentos ni promete descuentos. El sistema anota a quién se escribió y no lo vuelve a sugerir en 15 días. No se cuentan respuestas: se cuenta quién volvió a comprar.
- **Cumpleaños sin año.** Para saludar no hace falta la edad.
- **Reportes:** la nota de crédito resta en su fecha y a quien hizo la venta. No se calculan comisiones: el porcentaje lo decide cada botica.
- **Lista de clientes:** cuando el químico o el director técnico la abren queda un asiento por la lista, no uno por persona.

## Lo que se dejó anotado de la revisión final

- **Dos personas a la vez sobre el mismo lote** (una vende y otra cuenta o traslada) pueden chocar. Los datos quedan bien, pero una verá «Algo falló» y tendrá que repetir. Falta reintentar solo.
- **Los cobros de cada hora van en un solo bloque.** Con la pasarela de prueba no pasa nada. Antes de conectar la real (D-06), cada cobro debe guardarse por su cuenta.
