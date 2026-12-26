# BoticaPro — Manual de procesos de la botica

Este manual describe cómo opera una botica con el sistema: quién hace cada cosa, cuándo, qué queda registrado y qué se arriesga si se omite. Sirve para tres cosas: capacitar al personal de una botica nueva, sostener la conversación de venta con el dueño, y tener por escrito el funcionamiento que el sistema da por supuesto.

No es un manual de uso de pantallas. Es el orden del trabajo.

## Los roles y lo que cada uno puede hacer

| Rol                        | Qué hace                                                                                                                        | Qué no ve                                                                          |
|----------------------------|---------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------|
| **Cajero**                 | Vende, cobra, cierra su turno, toma encargos y registra clientes.                                                               | Costos, márgenes y datos de paciente. No edita inventario ni dispensa controlados. |
| **Químico farmacéutico**   | Todo lo del cajero, más dispensación de controlados y antibióticos, y la bitácora de temperatura.                               | Costos y márgenes. No edita inventario.                                            |
| **Director Técnico**       | Responsable sanitario del establecimiento. Dispensa, edita inventario, maneja cumplimiento y firma el expediente de inspección. | —                                                                                  |
| **Administrador de local** | Compras, proveedores, precios, reportes y personal de su sede.                                                                  | Datos de paciente. No dispensa.                                                    |
| **Dueño**                  | Todo lo anterior más el panel de dirección, los reportes de rentabilidad y la suscripción.                                      | Datos de paciente. No dispensa controlados.                                        |

La separación no es burocracia: es el control. Un sistema donde todos pueden todo no sirve para detectar de dónde sale una diferencia.

## 1. Apertura del turno

**Quién:** el cajero que entra. **Cuándo:** al abrir.

Se declara el efectivo con el que arranca la caja y se revisa la pantalla de inicio: lo que venció, lo que está por vencer, lo que falta reponer y los encargos que llegaron. Son cinco minutos que evitan la mayoría de los problemas del día.

**Queda registrado:** el monto inicial y quién abrió.

**Si se omite:** el arqueo del cierre no tiene contra qué compararse y toda diferencia se vuelve discutible.

## 2. Venta al público

**Quién:** cajero o químico farmacéutico. **Cuándo:** cada atención.

1.  Se busca el producto por nombre, principio activo, laboratorio o código de barras. El lector escribe el código y la venta avanza sin tocar el mouse.

2.  Se elige la presentación: caja, blíster o unidad suelta. El sistema descuenta las unidades que corresponden, no el empaque.

3.  El sistema asigna solo el lote que vence primero. El cajero no elige lote.

4.  Si el producto es de marca y existe el genérico del mismo principio activo con precio menor, el sistema lo informa con el ahorro calculado. **La decisión es del paciente**; ofrecerlo es obligación de información, no una venta sugerida.

5.  Si no hay stock, el sistema muestra el de la otra sede y ofrece el traslado o el encargo.

6.  Se cobra en efectivo, Yape, Plin, tarjeta o una combinación, y se emite el comprobante.

**Queda registrado:** el comprobante con su detalle, el lote de cada línea, el costo de ese lote, el medio de pago y el vendedor.

**Si se omite el lote correcto:** el inventario deja de cuadrar y el margen se calcula contra un costo que no es el real.

## 3. Dispensación con receta

**Quién:** solo el químico farmacéutico o el Director Técnico.

Hay dos niveles y no se mezclan:

- **Antibióticos.** Se registra paciente, médico prescriptor, colegiatura y fecha de la receta. No lleva correlativo ni libro.

- **Estupefacientes y psicotrópicos.** Receta especial con correlativo, retención de la receta, anotación en el libro de control visado por el gobierno regional y balance trimestral.

**Queda registrado:** la dispensación con su correlativo, el paciente, el prescriptor y el saldo del libro.

**Si se omite:** es la observación más frecuente y más cara en una inspección. El libro de controlados no se puede reconstruir después.

## 4. Encargos

**Quién:** cajero. **Cuándo:** cuando el cliente pide algo que no hay.

Se anota el producto, la cantidad y el contacto. El encargo entra automáticamente a la sugerencia de la próxima orden de compra. Cuando llega la mercadería, el sistema avisa que hay que llamar al cliente.

**Queda registrado:** el encargo con su estado: por comprar, llegó, entregado.

**Si se omite:** es venta perdida que además nunca se mide. Lo que no se anota no aparece en ningún reporte y parece que no existió.

## 5. Orden de compra

**Quién:** administrador o Director Técnico.

El sistema sugiere qué pedir combinando el punto de reposición, la rotación y los encargos pendientes. Se compara el precio entre droguerías antes de confirmar.

**Queda registrado:** la orden con su proveedor, sus ítems y su estado.

## 6. Recepción de mercadería

**Quién:** quien recibe, con el Director Técnico como responsable.

1.  Si la droguería envía la factura electrónica, se importa el archivo XML y el sistema reconoce los productos contra el catálogo. Lo que no reconoce queda en revisión; **nada se carga a ciegas**.

2.  Se confirma lote, fecha de vencimiento y cantidad **contra la mercadería física**, no contra el papel.

3.  Al confirmar, se crean los lotes con su costo y el kardex registra la entrada.

**Queda registrado:** los lotes nuevos, el costo promedio móvil actualizado y el movimiento de ingreso.

**Si se omite el vencimiento:** ese producto no entra al FEFO ni al aviso de vencidos. Es la puerta por donde entra la merma.

## 7. Control de vencimientos y canje

**Quién:** Director Técnico. **Cuándo:** semanal.

Se revisa la lista de lotes por vencer dentro del plazo configurado (30, 60 o 90 días). Lo que todavía se puede canjear se arma como acta por proveedor; lo que no, se mueve con promoción antes de que sea pérdida.

**Queda registrado:** el canje con su acta y la salida del stock.

**Si se omite:** la merma no avisa. Aparece el día del inventario, cuando ya no hay nada que hacer.

## 8. Toma de inventario cíclica

**Quién:** Director Técnico o administrador. **Cuándo:** por grupos, todas las semanas. No una vez al año.

El sistema propone los productos de mayor rotación y valor. Se cuenta sin cerrar la botica. Cada diferencia genera un ajuste con el usuario y la fecha.

**Queda registrado:** el ajuste en el kardex y la diferencia en el resumen semanal del dueño.

**Si se omite:** el stock del sistema y el del estante se separan despacio hasta que el sistema deja de servir para comprar.

## 9. Cierre de turno y arqueo

**Quién:** el cajero que sale. **Cuándo:** al terminar el turno.

Se declara lo contado por cada medio de pago y el sistema lo compara con lo esperado, ya descontados los egresos de caja chica del turno.

**Queda registrado:** el arqueo con su diferencia y el responsable.

**Lo que importa no es la diferencia de un turno**, que casi siempre es un error de vuelto, sino el patrón: la misma persona con faltantes todas las semanas es otra cosa, y el panel del dueño lo muestra acumulado.

## 10. Reporte mensual al Observatorio de precios

**Quién:** Director Técnico. **Cuándo:** en el plazo que fija la norma, todos los meses.

Se revisa que cada producto tenga su código del catálogo oficial y se genera el archivo del periodo. El sistema señala los que faltan por mapear.

**Queda registrado:** el archivo generado y la fecha.

**Si se omite:** es incumplimiento de una obligación expresa y queda registrado del lado de la autoridad, que publica mes a mes quién reporta y quién no.

## 11. Stock mínimo de genéricos

**Quién:** Director Técnico. **Cuándo:** revisión semanal y antes de cada compra.

El semáforo muestra, por principio activo, qué porcentaje del stock es genérico y cuántas unidades faltan para llegar al mínimo exigido.

**La corrección es comprar genérico**, no bajar el stock de marca. Bajar la marca cumple el porcentaje y destruye la venta.

## 12. Bitácora de temperatura y humedad

**Quién:** químico farmacéutico o Director Técnico. **Cuándo:** diario, por ambiente.

Se registra sala de dispensación, almacén y refrigeración. Fuera de rango, el sistema **exige la acción correctiva antes de guardar**.

**Si se omite un día:** queda un hueco en la bitácora que no se puede llenar después. Y una salida de rango sin acción correctiva es lo primero que busca un inspector.

## 13. Pagos a droguerías

**Quién:** administrador o dueño. **Cuándo:** semanal.

Se revisan facturas y letras por vencer, y se registra cada pago contra su documento.

**Si se omite:** una letra protestada no complica la relación con una droguería, complica el crédito con toda la plaza.

## 14. Inspección

**Quién:** Director Técnico. **Cuándo:** cuando llega el inspector, sin aviso.

Se genera el expediente, que arma en un documento el libro de controlados con sus saldos, el estado del 30 % de genéricos, la bitácora de temperatura con sus acciones correctivas, los productos prohibidos bloqueados, los vencimientos y el último reporte al Observatorio. Se imprime en A4 y se firma.

**Lo que hace la diferencia no es el documento**, es que todos los procesos anteriores se hayan cumplido durante el año. El expediente solo los junta.

## 15. Personal y permisos

**Quién:** Director Técnico o dueño.

Cada persona entra con su propio usuario. **Nunca se comparte una cuenta.** Es la única forma de que las ventas por vendedor, las anulaciones y las diferencias de arqueo signifiquen algo.

Cuando alguien deja la botica, se desactiva su usuario el mismo día. No se reutiliza ni se le presta a quien lo reemplaza: el historial quedaría a nombre equivocado.

## El ritmo de trabajo, resumido

**Cada turno:** apertura, ventas, cierre con arqueo.

**Cada día:** registro de temperatura por ambiente, revisión de la pantalla de inicio, aviso de los encargos que llegaron.

**Cada semana:** lotes por vencer y canje, conteo cíclico de un grupo de productos, semáforo de genéricos, pagos a droguerías, revisión de diferencias de arqueo acumuladas.

**Cada mes:** archivo del Observatorio, revisión de rentabilidad por producto y laboratorio, revisión de stock muerto.

**Cada trimestre:** balance de controlados.

Un sistema no hace cumplir estos procesos por sí solo. Lo que hace es dejar registro de cuándo se cumplieron y avisar cuando no, que es exactamente lo que no se puede demostrar con un cuaderno.
