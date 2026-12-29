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
