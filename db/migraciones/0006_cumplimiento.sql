-- =============================================================================
-- 0006 · Cumplimiento y catálogo maestro (fase 3)
-- =============================================================================

-- ---------------------------------------------------------------- libro de control
-- Un asiento no se corrige: si hubo un error, se anota otro movimiento.
CREATE TRIGGER dispensacion_inmutable BEFORE UPDATE OR DELETE ON app.dispensacion_controlado
  FOR EACH ROW EXECUTE FUNCTION app.solo_insercion();
REVOKE UPDATE ON app.dispensacion_controlado FROM boticapro_app;
CREATE INDEX ON app.dispensacion_controlado (sede_id, fecha);
CREATE INDEX ON app.dispensacion_controlado (comprobante_id);
CREATE INDEX ON app.receta (comprobante_item_id);
CREATE INDEX ON app.registro_ambiental (sede_id, tomado_en);

-- ---------------------------------------------------------------- Observatorio
-- El código viene del catálogo maestro. Si ahí falta, la botica puede poner el suyo sin esperar.
ALTER TABLE app.producto ADD COLUMN codigo_oppf text;
-- El archivo se guarda entero: lo que se subió a DIGEMID se puede volver a bajar igual.
ALTER TABLE app.reporte_observatorio
  ADD COLUMN contenido text NOT NULL DEFAULT '',
  ADD COLUMN productos integer NOT NULL DEFAULT 0,
  ADD COLUMN sin_codigo integer NOT NULL DEFAULT 0;
CREATE INDEX ON app.reporte_observatorio (sede_id, generado_en);

-- ---------------------------------------------------------------- operadores de la consola
ALTER TABLE consola.operador
  ADD COLUMN hash_clave      text,
  ADD COLUMN mfa_secreto     text,                       -- base32; sin él no se puede entrar
  ADD COLUMN mfa_ultimo_paso bigint NOT NULL DEFAULT 0,  -- un código no sirve dos veces
  ADD COLUMN activo          boolean NOT NULL DEFAULT true,
  ADD COLUMN fallos          integer NOT NULL DEFAULT 0,
  ADD COLUMN bloqueado_hasta timestamptz;
CREATE TABLE consola.sesion (
  huella      bytea PRIMARY KEY,
  operador_id uuid NOT NULL REFERENCES consola.operador(id),
  creado_en   timestamptz NOT NULL DEFAULT now(),
  vence_en    timestamptz NOT NULL DEFAULT now() + interval '8 hours',
  cerrada_en  timestamptz
);
GRANT SELECT, INSERT, UPDATE ON consola.sesion TO boticapro_consola;

-- ---------------------------------------------------------------- versiones del catálogo maestro
-- Lo que se edita en la consola espera como «cambio» y no lo ve ninguna botica. Al publicar,
-- todos los cambios pasan juntos al catálogo, que es la única tabla que leen las boticas.
CREATE TABLE catalogo.version (
  numero       integer PRIMARY KEY,
  publicado_en timestamptz NOT NULL DEFAULT now(),
  operador_id  uuid REFERENCES consola.operador(id),
  nota         text NOT NULL,
  cambios      integer NOT NULL DEFAULT 0
);
INSERT INTO catalogo.version (numero, nota) VALUES (1, 'Catálogo inicial');
CREATE TABLE catalogo.cambio (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo          text NOT NULL CHECK (tipo IN ('producto', 'principio')),
  referencia_id uuid,                               -- vacío: es nuevo
  datos         jsonb NOT NULL,
  operador_id   uuid NOT NULL REFERENCES consola.operador(id),
  creado_en     timestamptz NOT NULL DEFAULT now(),
  version       integer REFERENCES catalogo.version(numero),
  descartado_en timestamptz
);
CREATE UNIQUE INDEX un_cambio_pendiente ON catalogo.cambio (tipo, referencia_id)
  WHERE version IS NULL AND descartado_en IS NULL AND referencia_id IS NOT NULL;
GRANT SELECT ON catalogo.version TO boticapro_app;
GRANT SELECT, INSERT, UPDATE ON catalogo.version, catalogo.cambio TO boticapro_consola;
