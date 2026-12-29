# 12 · Estado y decisiones de construcción

Qué está construido, qué funciona con piezas de prueba y qué se decidió cuando los documentos dejaban la puerta abierta. Todo se puede cambiar; aquí está el porqué.

## Lo que es de prueba

| Pieza | Hoy | Para producción |
|---|---|---|
| Envío a SUNAT | Adaptador falso (`INTEGRACIONES=prueba`): acepta, y rechaza el RUC 20000000001. | Contratar PSE u OSE (D-05) y escribir su adaptador. |
| Consulta de DNI y RUC | Respuestas fijas. | Contratar el padrón (D-05). |
| Lector de facturas XML | Escrito contra el estándar UBL 2.1, con facturas inventadas. | Probarlo con facturas reales de cada droguería (D-04). |

## Fase 2 · Abastecimiento

- **Contar el inventario** lo hacen el director técnico y el administrador (RN-INV-08). El dueño no, para que quien vigila el resultado no sea quien lo ajusta.
- **Inicio no muestra el efectivo esperado en caja.** El cierre es a ciegas (RN-CAJ-02) y mostrarlo antes lo anula.
- **Encargos:** el cajero ve el teléfono completo, porque tiene que llamar. El mensaje de WhatsApp no nombra el medicamento.
- **Facturas XML:** nunca se adivina qué producto es una descripción. Se vincula una vez, con su presentación, y queda aprendido.
- **Vencimiento:** nunca viene puesto. Se copia del envase (RN-INV-07).
- **Una orden de compra** nace enviada: no hay paso de borrador.
- **Producto nuevo:** sale siempre del catálogo maestro. Si no está, lo agrega el proveedor en su consola.
