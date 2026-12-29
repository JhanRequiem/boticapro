-- Dejar la tarjeta durante la prueba no la acorta: el primer cobro llega cuando termina, y ese paso
-- lo da la consola. Si la prueba ya venció, la cuenta vuelve a operar en el acto.
CREATE OR REPLACE FUNCTION app.mi_tarjeta_guardar(p_token text, p_marca text, p_ultimos4 text, p_mes int, p_anio int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, public, pg_temp AS $$
DECLARE v_hoy date := (now() AT TIME ZONE 'America/Lima')::date;
BEGIN
  INSERT INTO consola.medio_pago (tenant_id, token_pasarela, marca, ultimos4, vence_mes, vence_anio)
  VALUES (app.tenant_actual(), p_token, p_marca, p_ultimos4, p_mes, p_anio);
  UPDATE consola.cobro SET estado = 'reintento', proximo_intento_el = v_hoy
   WHERE tenant_id = app.tenant_actual() AND estado IN ('fallido', 'reintento');
  UPDATE consola.cuenta SET estado = 'activa'
   WHERE tenant_id = app.tenant_actual() AND estado = 'prueba' AND prueba_hasta < v_hoy;
END $$;
