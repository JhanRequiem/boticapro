-- Fase 5: la venta en un solo lugar (RN-REP-01), crédito de clientes, tratamientos y mensajes
-- (RN-CLI-01, RN-CLI-02, RN-CLI-04), y traslados entre sedes (RN-INV-10).

-- ---------------------------------------------------------------------------- clientes
ALTER TABLE app.cliente
  ADD COLUMN cumpleanos text CHECK (cumpleanos ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),  -- MM-DD: el año no hace falta
  ADD CONSTRAINT limite_no_negativo CHECK (limite_credito >= 0);
ALTER TABLE app.tratamiento_cliente
  ADD COLUMN terminado_en  timestamptz,
  ADD COLUMN terminado_por uuid REFERENCES app.usuario(id);
-- Un consentimiento vigente por persona: dos toques seguidos no dejan dos.
CREATE UNIQUE INDEX un_consentimiento_vigente ON app.consentimiento (cliente_id, finalidad) WHERE revocado_en IS NULL;
CREATE INDEX ON app.comprobante (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX ON app.pago (comprobante_id);

-- Lo que un cliente paga de su crédito. Entra a la caja del turno, como una venta.
CREATE TABLE app.abono_cliente (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES app.empresa(id),
  sede_id    uuid NOT NULL REFERENCES app.sede(id),
  turno_id   uuid NOT NULL REFERENCES app.turno_caja(id),
  cliente_id uuid NOT NULL REFERENCES app.cliente(id),
  medio      app.medio_pago NOT NULL CHECK (medio <> 'credito'),
  monto      numeric(12,2) NOT NULL CHECK (monto > 0),
  referencia text,
  usuario_id uuid NOT NULL REFERENCES app.usuario(id),
  creado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.abono_cliente (cliente_id);
CREATE INDEX ON app.abono_cliente (turno_id);

-- A quién se le escribió, por qué segmento y quién. Sin el texto ni el medicamento.
CREATE TABLE app.contacto_cliente (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES app.empresa(id),
  cliente_id uuid NOT NULL REFERENCES app.cliente(id),
  segmento   text NOT NULL CHECK (segmento IN ('recompra','dormidos','cumpleanos','credito')),
  usuario_id uuid NOT NULL REFERENCES app.usuario(id),
  creado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.contacto_cliente (cliente_id, creado_en);

ALTER TABLE app.abono_cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.abono_cliente FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON app.abono_cliente
  USING (tenant_id = (SELECT app.tenant_actual()) AND sede_id = ANY (app.sedes_visibles()))
  WITH CHECK (tenant_id = (SELECT app.tenant_actual()) AND sede_id = (SELECT app.sede_actual()));
ALTER TABLE app.contacto_cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.contacto_cliente FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON app.contacto_cliente
  USING (tenant_id = (SELECT app.tenant_actual()))
  WITH CHECK (tenant_id = (SELECT app.tenant_actual()));
GRANT SELECT, INSERT ON app.abono_cliente, app.contacto_cliente TO boticapro_app;   -- no se editan

-- ---------------------------------------------------------------------------- la venta, en un solo lugar
-- Inicio, panel y reportes suman esto y nada más: por eso dos pantallas no pueden dar cifras
-- distintas del mismo periodo. Una nota de crédito es una venta en negativo, en su fecha.
CREATE VIEW app.v_venta WITH (security_invoker = true) AS
SELECT c.id, c.tenant_id, c.sede_id, c.fecha_negocio, c.emitido_en, c.cliente_id, c.cliente_nombre,
       coalesce(o.usuario_id, c.usuario_id) AS vendedor_id,    -- la devolución resta a quien vendió
       c.usuario_id, s.signo, s.signo * c.total AS venta, s.signo * c.igv AS igv,
       s.signo * coalesce((SELECT sum(il.unidades * il.costo_unitario)
                             FROM app.comprobante_item i JOIN app.comprobante_item_lote il ON il.item_id = i.id
                            WHERE i.comprobante_id = c.id), 0) AS costo
  FROM app.comprobante c
  LEFT JOIN app.comprobante o ON o.id = c.referencia_id
 CROSS JOIN LATERAL (SELECT CASE WHEN c.tipo = '07' THEN -1 ELSE 1 END AS signo) s;

-- Lo mismo, por línea. El IGV de cada línea es su parte del IGV del comprobante.
CREATE VIEW app.v_venta_linea WITH (security_invoker = true) AS
SELECT c.id AS comprobante_id, c.tenant_id, c.sede_id, c.fecha_negocio, i.producto_id,
       s.signo * i.cantidad * i.factor AS unidades, s.signo * i.total AS venta,
       s.signo * CASE WHEN i.afectacion_igv = 'gravado' AND c.op_gravada + c.igv > 0
                      THEN i.total * c.igv / (c.op_gravada + c.igv) ELSE 0 END AS igv,
       s.signo * coalesce((SELECT sum(il.unidades * il.costo_unitario)
                             FROM app.comprobante_item_lote il WHERE il.item_id = i.id), 0) AS costo
  FROM app.comprobante c JOIN app.comprobante_item i ON i.comprobante_id = c.id
 CROSS JOIN LATERAL (SELECT CASE WHEN c.tipo = '07' THEN -1 ELSE 1 END AS signo) s;

-- Lo que debe cada cliente: lo que llevó a crédito, menos lo devuelto y lo abonado. Es de toda la
-- empresa: se lee con todas las sedes a la vista.
CREATE VIEW app.v_saldo_cliente WITH (security_invoker = true) AS
SELECT cliente_id, sum(monto) AS saldo
  FROM (SELECT c.cliente_id, CASE WHEN c.tipo = '07' THEN -p.monto ELSE p.monto END AS monto
          FROM app.pago p JOIN app.comprobante c ON c.id = p.comprobante_id
         WHERE p.medio = 'credito' AND c.cliente_id IS NOT NULL
        UNION ALL
        SELECT cliente_id, -monto FROM app.abono_cliente) m
 GROUP BY cliente_id;
GRANT SELECT ON app.v_venta, app.v_venta_linea, app.v_saldo_cliente TO boticapro_app;

-- ---------------------------------------------------------------------------- traslados
CREATE INDEX ON app.traslado_item (traslado_id);
CREATE UNIQUE INDEX traslado_numero ON app.traslado (tenant_id, numero_guia);
ALTER TABLE app.traslado ADD CONSTRAINT recibido_completo CHECK ((recibido_en IS NULL) = (recibido_por IS NULL));

-- Se envía desde la sede activa y se recibe en la de destino, una sola vez.
CREATE FUNCTION app.traslado_en_su_sede() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.sede_origen_id <> app.sede_actual() OR NEW.recibido_en IS NOT NULL THEN
      RAISE EXCEPTION 'Un traslado se envía desde la sede activa y nace sin recibir';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM app.sede WHERE id = NEW.sede_destino_id AND tenant_id = NEW.tenant_id) THEN
      RAISE EXCEPTION 'La sede de destino no es de la empresa';
    END IF;
  ELSIF OLD.recibido_en IS NOT NULL OR NEW.sede_destino_id <> app.sede_actual()
     OR (NEW.id, NEW.tenant_id, NEW.sede_origen_id, NEW.sede_destino_id, NEW.numero_guia, NEW.enviado_por, NEW.enviado_en)
        IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.sede_origen_id, OLD.sede_destino_id, OLD.numero_guia, OLD.enviado_por, OLD.enviado_en) THEN
    RAISE EXCEPTION 'Un traslado solo se recibe, una vez y en su destino';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER traslado_en_su_sede BEFORE INSERT OR UPDATE ON app.traslado
  FOR EACH ROW EXECUTE FUNCTION app.traslado_en_su_sede();
