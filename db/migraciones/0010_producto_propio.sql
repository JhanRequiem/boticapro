-- =====================================================================
-- 0010 · Producto propio de la botica
--
-- Lo que no está en el catálogo nacional se registra a mano. Sus datos los escribe la botica y
-- solo se leen cuando el producto no está vinculado al maestro. El catálogo nacional sigue
-- decidiendo qué está prohibido y qué es controlado: ninguno de los dos se registra a mano.
-- Se puede ejecutar más de una vez.
-- =====================================================================

ALTER TABLE app.producto
  ADD COLUMN IF NOT EXISTS principio_activo   text,
  ADD COLUMN IF NOT EXISTS concentracion      text,
  ADD COLUMN IF NOT EXISTS laboratorio        text,
  ADD COLUMN IF NOT EXISTS registro_sanitario text,
  ADD COLUMN IF NOT EXISTS condicion_venta    catalogo.condicion_venta;

ALTER TABLE app.producto DROP CONSTRAINT IF EXISTS producto_propio_sin_controlados;
ALTER TABLE app.producto ADD CONSTRAINT producto_propio_sin_controlados
  CHECK (condicion_venta IS DISTINCT FROM 'receta_especial');

-- « galletas surtidas »: sin tildes, sin signos y con un espacio a cada lado, para comparar palabras enteras.
CREATE OR REPLACE FUNCTION app.palabras(p_texto text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT ' ' || trim(regexp_replace(lower(unaccent(coalesce(p_texto, ''))), '[^a-z0-9]+', ' ', 'g')) || ' '
$$;

-- « galletas surtidas », de «Galletas surtidas 120 g»: con otro tamaño sigue siendo lo mismo.
CREATE OR REPLACE FUNCTION app.sin_medida(p_nombre text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT app.palabras(regexp_replace(p_nombre,
    '\m[0-9]+([.,/][0-9]+)*\s*(mg|mcg|g|gr|kg|ml|l|lt|cc|ui|un|und|unidades)?\M', ' ', 'gi'))
$$;

-- El motivo, si el catálogo nacional prohíbe un producto con ese nombre o ese registro. Si no, null.
CREATE OR REPLACE FUNCTION app.norma_que_prohibe(p_nombre text, p_registro text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT m.motivo_prohibicion FROM catalogo.producto_maestro m
   WHERE m.prohibido
     AND (lower(m.registro_sanitario) = lower(p_registro)
          OR (app.sin_medida(m.nombre) ~ '[a-z]'
              AND strpos(app.sin_medida(p_nombre), app.sin_medida(m.nombre)) > 0))
   ORDER BY m.nombre LIMIT 1
$$;

-- El principio activo controlado que nombra ese texto, según el catálogo nacional. Si no hay, null.
CREATE OR REPLACE FUNCTION app.controlado_que_nombra(p_texto text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(pa.nombre, m.nombre) FROM catalogo.producto_maestro m
    LEFT JOIN catalogo.principio_activo pa ON pa.id = m.principio_activo_id
   WHERE (m.tipo_fiscalizado IS NOT NULL OR m.condicion_venta = 'receta_especial')
     AND strpos(app.palabras(p_texto), app.palabras(coalesce(pa.nombre, m.nombre))) > 0
   ORDER BY 1 LIMIT 1
$$;

-- G5: la base tampoco lo deja pasar, ni al crearlo ni al cambiarle el nombre.
CREATE OR REPLACE FUNCTION app.validar_alta_producto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.prohibido OR EXISTS (
         SELECT 1 FROM catalogo.producto_maestro m WHERE m.id = NEW.producto_maestro_id AND m.prohibido) THEN
      RAISE EXCEPTION 'PRODUCTO_PROHIBIDO: no se puede dar de alta' USING ERRCODE = 'P0003';
    END IF;
  ELSIF (NEW.nombre, NEW.principio_activo, NEW.registro_sanitario, NEW.producto_maestro_id)
        IS NOT DISTINCT FROM (OLD.nombre, OLD.principio_activo, OLD.registro_sanitario, OLD.producto_maestro_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.producto_maestro_id IS NULL THEN
    IF app.norma_que_prohibe(NEW.nombre, NEW.registro_sanitario) IS NOT NULL THEN
      RAISE EXCEPTION 'PRODUCTO_PROHIBIDO: no se puede dar de alta' USING ERRCODE = 'P0003';
    END IF;
    IF app.controlado_que_nombra(concat_ws(' ', NEW.nombre, NEW.principio_activo)) IS NOT NULL THEN
      RAISE EXCEPTION 'CONTROLADO_DEL_CATALOGO: no se registra a mano' USING ERRCODE = 'P0003';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS producto_alta ON app.producto;
CREATE TRIGGER producto_alta BEFORE INSERT OR UPDATE ON app.producto
  FOR EACH ROW EXECUTE FUNCTION app.validar_alta_producto();
