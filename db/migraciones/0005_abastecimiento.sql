-- =============================================================================
-- 0005 · Abastecimiento (fase 2: F2-01 a F2-08)
-- =============================================================================

ALTER TABLE app.proveedor ADD COLUMN telefono text;

-- La droguería factura cajas y el inventario cuenta unidades mínimas (RN-INV-06). Al
-- vincular una descripción se aprende también cuántas unidades trae lo que factura.
ALTER TABLE app.alias_proveedor ADD COLUMN factor integer NOT NULL DEFAULT 1 CHECK (factor > 0);

-- Lo que decía la factura, en la medida de la droguería. `unidades` y `costo_unitario`
-- van en unidad mínima y se calculan al vincular.
ALTER TABLE app.recepcion_item
  ADD COLUMN cantidad_origen integer CHECK (cantidad_origen > 0),
  ADD COLUMN costo_origen    numeric(14,6) CHECK (costo_origen >= 0);

-- Una nota de crédito de la droguería baja la deuda; el monto siempre se escribe en positivo.
ALTER TABLE app.documento_proveedor ADD CONSTRAINT monto_positivo CHECK (monto > 0);

CREATE INDEX ON app.orden_compra_item (orden_compra_id);
CREATE INDEX ON app.recepcion_item (recepcion_id);
CREATE INDEX ON app.recepcion_item (producto_id);
CREATE INDEX ON app.recepcion (orden_compra_id);
CREATE INDEX ON app.pago_proveedor (documento_id);
CREATE INDEX ON app.encargo (sede_id, producto_id) WHERE estado IN ('pendiente', 'en_orden');
