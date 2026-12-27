-- =============================================================================
-- 0002 · Sesiones de la botica (F0-04, RN-PLA-05, doc 05 §4)
-- -----------------------------------------------------------------------------
-- Al iniciar sesión todavía no se sabe de qué tenant es la persona, y con RLS no se
-- puede leer nada sin tenant. La API no se salta RLS: solo puede llamar a las
-- funciones app.sesion_… de este archivo, que hacen una cosa cada una.
--
-- Las funciones corren con el rol boticapro_sesion: sin BYPASSRLS, sin conexión
-- propia y con permiso solo sobre lo necesario para saber quién entra.
-- No hace falta ser superusuario para aplicarla: basta el dueño de las tablas con
-- CREATEROLE, que es lo que da un PostgreSQL administrado.
-- =============================================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boticapro_sesion') THEN
    CREATE ROLE boticapro_sesion NOLOGIN;
  END IF;
END $$;

-- ---------------------------------------------------------------- tablas
CREATE TABLE app.sesion (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES app.empresa(id),
  usuario_id  uuid NOT NULL REFERENCES app.usuario(id),
  sede_id     uuid,                                -- sede activa; null mientras no elige
  huella      bytea NOT NULL UNIQUE,               -- SHA-256 de la cookie; la cookie no se guarda
  creada_en   timestamptz NOT NULL DEFAULT now(),
  vence_en    timestamptz NOT NULL DEFAULT now() + interval '12 hours',
  cerrada_en  timestamptz,
  -- La sede activa es una de las asignadas al usuario. Si se la quitan, queda sin sede.
  CONSTRAINT sede_asignada FOREIGN KEY (usuario_id, sede_id)
    REFERENCES app.usuario_sede (usuario_id, sede_id) ON DELETE SET NULL (sede_id)
);

-- Por correo, exista o no: así la respuesta no revela quién tiene cuenta.
CREATE TABLE app.intento_ingreso (
  email           citext PRIMARY KEY,
  fallidos        integer NOT NULL DEFAULT 0,      -- seguidos
  bloqueado_hasta timestamptz,
  ultimo_en       timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- permisos
-- La API (boticapro_app) no recibe permiso sobre estas dos tablas.
ALTER TABLE app.sesion ENABLE ROW LEVEL SECURITY;          ALTER TABLE app.sesion FORCE ROW LEVEL SECURITY;
ALTER TABLE app.intento_ingreso ENABLE ROW LEVEL SECURITY; ALTER TABLE app.intento_ingreso FORCE ROW LEVEL SECURITY;

-- La política de aislamiento falla si no hay tenant, y aquí aún no lo hay: en estas
-- cuatro tablas deja de alcanzar a boticapro_sesion. Para la API no cambia nada.
ALTER POLICY aislamiento ON app.empresa      TO boticapro_app, CURRENT_USER;
ALTER POLICY aislamiento ON app.sede         TO boticapro_app, CURRENT_USER;
ALTER POLICY aislamiento ON app.usuario      TO boticapro_app, CURRENT_USER;
ALTER POLICY aislamiento ON app.usuario_sede TO boticapro_app, CURRENT_USER;

CREATE POLICY sesion ON app.sesion          TO boticapro_sesion USING (true) WITH CHECK (true);
CREATE POLICY sesion ON app.intento_ingreso TO boticapro_sesion USING (true) WITH CHECK (true);
CREATE POLICY sesion ON app.empresa      FOR SELECT TO boticapro_sesion USING (true);
CREATE POLICY sesion ON app.sede         FOR SELECT TO boticapro_sesion USING (true);
CREATE POLICY sesion ON app.usuario      FOR SELECT TO boticapro_sesion USING (true);
CREATE POLICY sesion ON app.usuario_sede FOR SELECT TO boticapro_sesion USING (true);

GRANT USAGE ON SCHEMA app TO boticapro_sesion;
GRANT SELECT, INSERT, UPDATE ON app.sesion, app.intento_ingreso TO boticapro_sesion;
GRANT SELECT (id, ruc, razon_social, nombre_comercial) ON app.empresa TO boticapro_sesion;
GRANT SELECT (id, tenant_id, nombre, activa) ON app.sede TO boticapro_sesion;
GRANT SELECT (id, tenant_id, nombre, email, hash_clave, rol, activo) ON app.usuario TO boticapro_sesion;
GRANT SELECT ON app.usuario_sede TO boticapro_sesion;

-- ---------------------------------------------------------------- funciones

-- Cuenta un intento ANTES de revisar la clave. Devuelve 0 si puede intentar, o los
-- segundos que faltan. Desde el quinto fallo seguido: 1, 2, 4… minutos, hasta 60.
CREATE FUNCTION app.sesion_contar_intento(p_email citext) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE v app.intento_ingreso;
BEGIN
  INSERT INTO app.intento_ingreso (email) VALUES (p_email) ON CONFLICT DO NOTHING;
  SELECT * INTO v FROM app.intento_ingreso WHERE email = p_email FOR UPDATE;
  IF v.bloqueado_hasta > now() THEN
    RETURN ceil(extract(epoch FROM v.bloqueado_hasta - now()));
  END IF;
  IF v.ultimo_en < now() - interval '24 hours' THEN v.fallidos := 0; END IF;
  v.fallidos := v.fallidos + 1;
  UPDATE app.intento_ingreso
     SET fallidos = v.fallidos, ultimo_en = now(),
         bloqueado_hasta = CASE WHEN v.fallidos >= 5
           THEN now() + least(60, 2 ^ least(v.fallidos - 5, 6)) * interval '1 minute' END
   WHERE email = p_email;
  RETURN 0;
END $$;

-- La clave fue correcta. Si ese correo tiene cuentas en otras empresas que esta clave
-- no abre, solo se descuenta este intento: si se pusiera a cero, bastaría crear una
-- cuenta propia con el correo de otra persona para probar claves sin límite.
CREATE FUNCTION app.sesion_perdonar_intento(p_email citext, p_abre_todas boolean) RETURNS void
LANGUAGE sql AS $$
  UPDATE app.intento_ingreso
     SET fallidos = CASE WHEN p_abre_todas THEN 0 ELSE greatest(fallidos - 1, 0) END,
         bloqueado_hasta = NULL
   WHERE email = p_email
$$;

-- Cuentas activas con ese correo: puede haber una por empresa.
CREATE FUNCTION app.sesion_cuentas(p_email citext)
RETURNS TABLE (usuario_id uuid, hash_clave text, ruc text, empresa text)
LANGUAGE sql STABLE AS $$
  SELECT u.id, u.hash_clave, e.ruc::text, coalesce(e.nombre_comercial, e.razon_social)
    FROM app.usuario u JOIN app.empresa e ON e.id = u.tenant_id
   WHERE u.email = p_email AND u.activo
   ORDER BY 4, 3
$$;

-- Sedes donde el usuario puede operar hoy. Única definición: la usan las demás.
CREATE FUNCTION app.sesion_sedes(p_usuario uuid) RETURNS TABLE (id uuid, nombre text)
LANGUAGE sql STABLE AS $$
  SELECT s.id, s.nombre
    FROM app.usuario_sede us
    JOIN app.usuario u ON u.id = us.usuario_id
    JOIN app.sede s ON s.id = us.sede_id AND s.tenant_id = u.tenant_id
   WHERE us.usuario_id = p_usuario AND s.activa
   ORDER BY s.nombre
$$;

-- Con una sola sede, entra con ella ya elegida.
CREATE FUNCTION app.sesion_abrir(p_usuario uuid, p_huella bytea) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO app.sesion (tenant_id, usuario_id, sede_id, huella)
  SELECT u.tenant_id, u.id,
         (SELECT min(s.id::text)::uuid FROM app.sesion_sedes(u.id) s HAVING count(*) = 1),
         p_huella
    FROM app.usuario u WHERE u.id = p_usuario AND u.activo
$$;

-- Se llama en cada petición: usuario activo y sede todavía suya, en este momento.
CREATE FUNCTION app.sesion_leer(p_huella bytea)
RETURNS TABLE (tenant_id uuid, empresa text, usuario_id uuid, nombre text, rol app.rol_usuario, sede_id uuid)
LANGUAGE sql STABLE AS $$
  SELECT u.tenant_id, coalesce(e.nombre_comercial, e.razon_social), u.id, u.nombre, u.rol,
         (SELECT s.id FROM app.sesion_sedes(u.id) s WHERE s.id = se.sede_id)
    FROM app.sesion se
    JOIN app.usuario u ON u.id = se.usuario_id
    JOIN app.empresa e ON e.id = u.tenant_id
   WHERE se.huella = p_huella AND se.cerrada_en IS NULL AND se.vence_en > now() AND u.activo
$$;

-- Falso si la sede no es suya; la sesión conserva la que tenía.
CREATE FUNCTION app.sesion_elegir_sede(p_huella bytea, p_sede uuid) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE app.sesion se SET sede_id = p_sede
   WHERE se.huella = p_huella AND se.cerrada_en IS NULL AND se.vence_en > now()
     AND EXISTS (SELECT 1 FROM app.sesion_sedes(se.usuario_id) s WHERE s.id = p_sede);
  RETURN FOUND;
END $$;

CREATE FUNCTION app.sesion_cerrar(p_huella bytea) RETURNS void
LANGUAGE sql AS $$
  UPDATE app.sesion SET cerrada_en = now() WHERE huella = p_huella AND cerrada_en IS NULL
$$;

-- Todas corren con boticapro_sesion y solo las llama la API. Para entregarlas, quien
-- migra necesita ser miembro del rol, y el rol crear en el esquema; ambas cosas se
-- retiran al final.
GRANT boticapro_sesion TO CURRENT_USER;
GRANT CREATE ON SCHEMA app TO boticapro_sesion;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
            WHERE p.pronamespace = 'app'::regnamespace AND p.proname LIKE 'sesion\_%' LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER
                      SET search_path = app, public, pg_temp', f);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO boticapro_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO boticapro_sesion', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA app FROM boticapro_sesion;
REVOKE boticapro_sesion FROM CURRENT_USER;
