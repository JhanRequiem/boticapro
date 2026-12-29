-- =============================================================================
-- 0004 · Venta, caja y envío a SUNAT (fase 1: F1-04, F1-14, F1-15)
-- =============================================================================

-- ---------------------------------------------------------------- tasa del IGV
-- La tasa la fija una ley y puede cambiar: es un dato con fecha, no una constante.
CREATE TABLE catalogo.tasa_igv (
  desde date PRIMARY KEY,
  tasa  numeric(5,4) NOT NULL CHECK (tasa >= 0 AND tasa < 1)
);
INSERT INTO catalogo.tasa_igv VALUES ('2011-03-01', 0.18);
GRANT SELECT ON catalogo.tasa_igv TO boticapro_app;
GRANT SELECT, INSERT, UPDATE ON catalogo.tasa_igv TO boticapro_consola;

-- ---------------------------------------------------------------- comprobante
-- clave_cobro: la pone la pantalla al cobrar. Si se corta internet y la persona
-- reintenta, la misma clave devuelve la venta ya hecha en vez de cobrar dos veces (D-01).
ALTER TABLE app.comprobante
  ADD COLUMN clave_cobro       uuid,
  ADD COLUMN sunat_intentos    integer NOT NULL DEFAULT 0,
  ADD COLUMN sunat_proximo_en  timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN sunat_respuesta   text;
CREATE UNIQUE INDEX comprobante_clave_cobro ON app.comprobante (tenant_id, clave_cobro);
-- Un comprobante se anula una sola vez.
CREATE UNIQUE INDEX una_nota_por_comprobante ON app.comprobante (referencia_id) WHERE tipo = '07';
CREATE INDEX comprobante_por_enviar ON app.comprobante (sunat_proximo_en)
  WHERE estado_sunat IN ('pendiente', 'enviado');
CREATE INDEX ON app.comprobante (turno_id);
CREATE INDEX ON app.comprobante_item (comprobante_id);
CREATE INDEX ON app.comprobante_item_lote (item_id);
CREATE INDEX ON app.pago (comprobante_id);

-- ---------------------------------------------------------------- cola de envío
-- La cola es la propia tabla de comprobantes: lo que está «pendiente» falta enviar.
-- Quien envía no sabe de qué botica es cada uno hasta tomarlo, y con RLS no puede leer
-- sin tenant. Igual que en 0002, la API solo puede llamar a una función que hace una
-- cosa, y que corre con un rol sin BYPASSRLS ni conexión propia.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boticapro_envios') THEN
    CREATE ROLE boticapro_envios NOLOGIN;
  END IF;
END $$;
ALTER POLICY aislamiento ON app.comprobante TO boticapro_app, CURRENT_USER;
CREATE POLICY envios ON app.comprobante TO boticapro_envios USING (true) WITH CHECK (true);
GRANT USAGE ON SCHEMA app TO boticapro_envios;
GRANT SELECT (id, tenant_id, sede_id, usuario_id, emitido_en, estado_sunat, sunat_intentos, sunat_proximo_en),
      UPDATE (estado_sunat, sunat_intentos, sunat_proximo_en) ON app.comprobante TO boticapro_envios;

-- Toma los que toca enviar y los aparta: si el envío no termina, vuelven a tocar tras
-- 1, 2, 4… minutos, hasta 60. Dos procesos a la vez no toman el mismo.
CREATE FUNCTION app.envios_tomar(p_maximo integer)
RETURNS TABLE (comprobante_id uuid, tenant_id uuid, sede_id uuid, usuario_id uuid)
LANGUAGE sql AS $$
  UPDATE app.comprobante c
     SET estado_sunat = 'enviado', sunat_intentos = c.sunat_intentos + 1,
         sunat_proximo_en = now() + least(60, 2 ^ least(c.sunat_intentos, 6)) * interval '1 minute'
   WHERE c.id IN (SELECT p.id FROM app.comprobante p
                   WHERE p.estado_sunat IN ('pendiente', 'enviado') AND p.sunat_proximo_en <= now()
                   ORDER BY p.emitido_en LIMIT p_maximo FOR UPDATE SKIP LOCKED)
  RETURNING c.id, c.tenant_id, c.sede_id, c.usuario_id
$$;

GRANT boticapro_envios TO CURRENT_USER;
GRANT CREATE ON SCHEMA app TO boticapro_envios;
ALTER FUNCTION app.envios_tomar(integer) SECURITY DEFINER SET search_path = app, public, pg_temp;
REVOKE EXECUTE ON FUNCTION app.envios_tomar(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.envios_tomar(integer) TO boticapro_app;
ALTER FUNCTION app.envios_tomar(integer) OWNER TO boticapro_envios;
REVOKE CREATE ON SCHEMA app FROM boticapro_envios;
REVOKE boticapro_envios FROM CURRENT_USER;
