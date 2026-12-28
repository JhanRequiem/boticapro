-- =============================================================================
-- 0003 · Catálogo de la botica (F1-01, RN-INV-06, RN-CUM-01)
-- =============================================================================

-- Buscar «losartan» y encontrar «Losartán». Es una extensión de confianza: la puede
-- crear el dueño de la base sin ser superusuario.
CREATE EXTENSION IF NOT EXISTS unaccent;

-- El lector escribe un código y la venta avanza: ese código no puede llevar a dos
-- presentaciones con distinto factor o precio. Otra empresa sí puede usarlo.
CREATE UNIQUE INDEX presentacion_codigo_barras_unico
  ON app.presentacion (tenant_id, codigo_barras) WHERE activa AND codigo_barras IS NOT NULL;
