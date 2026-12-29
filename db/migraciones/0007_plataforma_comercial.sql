-- Fase 4: planes en cada operación, acceso de soporte, suscripción, contactos del sitio,
-- soporte y comunicados (docs 08 y 11).
--
-- La consola sigue sin leer el esquema `app`, y la API de la botica sigue sin leer `consola`.
-- Lo que una necesita de la otra pasa por las funciones del final: cada una hace una sola cosa.

-- ---------------------------------------------------------------------------- planes y cuentas
INSERT INTO consola.plan (codigo, nombre, precio, por_sede, min_sedes, max_sedes, max_usuarios, modulos) VALUES
 ('botica','Botica',79,false,1,1,4,'{pos,comprobantes,inventario,encargos,clientes,caja,proveedores,compras,suscripcion}'),
 ('cumplimiento','Botica + Cumplimiento',129,false,1,1,8,'{pos,comprobantes,inventario,encargos,clientes,caja,proveedores,compras,cuentaspagar,controlados,observatorio,genericos,temperatura,expediente,panel,reportes,suscripcion}'),
 ('cadena','Cadena',99,true,3,NULL,NULL,'{pos,comprobantes,inventario,encargos,clientes,caja,proveedores,compras,cuentaspagar,controlados,observatorio,genericos,temperatura,expediente,panel,reportes,crm,traslados,api,suscripcion}')
ON CONFLICT DO NOTHING;

ALTER TABLE consola.cuenta ADD COLUMN prueba_hasta date;   -- el último día de la prueba gratuita

ALTER TABLE consola.medio_pago ADD COLUMN creado_en timestamptz NOT NULL DEFAULT now();
ALTER TABLE consola.medio_pago ADD CONSTRAINT token_no_es_tarjeta CHECK (token_pasarela !~ '[0-9]{12}');

ALTER TABLE consola.cobro
  ADD COLUMN creado_en          timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN proximo_intento_el date,                      -- vacío: ya no se reintenta solo
  ADD COLUMN ultimo_intento_en  timestamptz,
  ADD COLUMN pagado_en          timestamptz,
  ADD COLUMN referencia         text;                      -- la operación en la pasarela

-- ---------------------------------------------------------------------------- soporte
ALTER TABLE consola.acceso_soporte
  ADD COLUMN rol         app.rol_usuario NOT NULL DEFAULT 'administrador',  -- lo que verá ese rol, menos lo sensible
  ADD COLUMN pase_huella bytea UNIQUE,                     -- el enlace que abre la botica: sirve una vez
  ADD COLUMN pase_vence  timestamptz,
  ADD COLUMN usado_en    timestamptz;

ALTER TABLE app.sesion ALTER COLUMN usuario_id DROP NOT NULL;
ALTER TABLE app.sesion ADD COLUMN soporte_id uuid REFERENCES consola.acceso_soporte(id);
ALTER TABLE app.sesion ADD CONSTRAINT usuario_o_soporte CHECK (num_nonnulls(usuario_id, soporte_id) = 1);

CREATE TABLE consola.ticket (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero      integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  tenant_id   uuid NOT NULL REFERENCES consola.cuenta(tenant_id),
  asunto      text NOT NULL,
  categoria   text NOT NULL CHECK (categoria IN ('comprobantes','inventario','caja','cumplimiento','configuracion','otro')),
  prioridad   text NOT NULL DEFAULT 'media' CHECK (prioridad IN ('alta','media','baja')),
  estado      text NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto','respondido','cerrado')),
  autor       text NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  respondido_en timestamptz                                -- la primera respuesta
);
CREATE TABLE consola.ticket_mensaje (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES consola.ticket(id),
  de_botica   boolean NOT NULL,
  autor       text NOT NULL,
  texto       text NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON consola.ticket (tenant_id);
CREATE INDEX ON consola.ticket_mensaje (ticket_id);

CREATE TABLE consola.comunicado (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo       text NOT NULL,
  cuerpo       text NOT NULL,
  plan_codigo  text REFERENCES consola.plan(codigo),       -- vacío: todos los planes
  hasta        date NOT NULL,
  operador_id  uuid NOT NULL REFERENCES consola.operador(id),
  publicado_en timestamptz NOT NULL DEFAULT now(),
  retirado_en  timestamptz
);

-- Todo lo que el proveedor hace sobre una cuenta. Solo se agrega.
CREATE TABLE consola.bitacora (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  operador_id uuid REFERENCES consola.operador(id),        -- vacío: lo hizo el sistema
  accion      text NOT NULL,
  tenant_id   uuid REFERENCES consola.cuenta(tenant_id),
  detalle     text NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------- contactos del sitio
ALTER TABLE consola.lead
  ADD COLUMN mensaje      text,
  ADD COLUMN cargo        text,
  ADD COLUMN recurso      text,                            -- qué guía pidió
  ADD COLUMN etapa_desde  timestamptz NOT NULL DEFAULT now();

CREATE TABLE consola.aviso (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operador_id uuid NOT NULL REFERENCES consola.operador(id),
  lead_id     uuid NOT NULL REFERENCES consola.lead(id),
  texto       text NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  visto_en    timestamptz
);
CREATE INDEX ON consola.aviso (operador_id) WHERE visto_en IS NULL;
CREATE INDEX ON consola.lead_actividad (lead_id);

-- Lo que pasa en el sitio, contado sin datos de la persona.
CREATE TABLE consola.evento_sitio (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo         text NOT NULL CHECK (tipo IN ('visita','precios','video','whatsapp','registro_inicio','registro_fin')),
  pagina       text NOT NULL,
  utm_source   text,
  utm_campaign text,
  creado_en    timestamptz NOT NULL DEFAULT now()
);

-- Libro de Reclamaciones virtual: hoja numerada, con su respuesta.
CREATE TABLE consola.reclamo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  tipo          text NOT NULL CHECK (tipo IN ('reclamo','queja')),
  nombre        text NOT NULL,
  documento     text NOT NULL,
  domicilio     text NOT NULL,
  telefono      text,
  correo        citext NOT NULL,
  apoderado     text,                                      -- si quien reclama es menor de edad
  monto         numeric(12,2),
  servicio      text NOT NULL,
  detalle       text NOT NULL,
  pedido        text NOT NULL,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  respuesta     text,
  respondido_en timestamptz,
  operador_id   uuid REFERENCES consola.operador(id),
  CONSTRAINT respuesta_completa CHECK (num_nonnulls(respuesta, respondido_en, operador_id) IN (0, 3))
);

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA consola TO boticapro_consola;
REVOKE UPDATE ON consola.bitacora, consola.evento_sitio, consola.ticket_mensaje, consola.lead_actividad FROM boticapro_consola;

-- ---------------------------------------------------------------------------- la sesión sabe de su plan
-- Las mismas funciones de la 0002, ahora con plan, estado de la cuenta y soporte.
GRANT USAGE ON SCHEMA consola TO boticapro_sesion;
GRANT SELECT ON consola.cuenta, consola.plan TO boticapro_sesion;
GRANT SELECT (id, nombre) ON consola.operador TO boticapro_sesion;
GRANT SELECT, UPDATE ON consola.acceso_soporte TO boticapro_sesion;
GRANT INSERT ON app.bitacora TO boticapro_sesion;
CREATE POLICY sesion ON app.bitacora FOR INSERT TO boticapro_sesion WITH CHECK (actor_tipo = 'soporte');

GRANT boticapro_sesion TO CURRENT_USER;
DROP FUNCTION app.sesion_leer(bytea);
DROP FUNCTION app.sesion_elegir_sede(bytea, uuid);
DROP FUNCTION app.sesion_cerrar(bytea);

-- Las sedes que puede elegir una sesión: las del usuario o, si es soporte, las de la cuenta.
CREATE FUNCTION app.sesion_sedes_de(p_huella bytea) RETURNS TABLE (id uuid, nombre text)
LANGUAGE sql STABLE AS $$
  SELECT s.id, s.nombre
    FROM app.sesion se JOIN app.sede s ON s.tenant_id = se.tenant_id
   WHERE se.huella = p_huella AND s.activa
     AND (se.soporte_id IS NOT NULL OR EXISTS (
           SELECT 1 FROM app.usuario_sede us WHERE us.usuario_id = se.usuario_id AND us.sede_id = s.id))
   ORDER BY s.nombre
$$;

CREATE FUNCTION app.sesion_leer(p_huella bytea)
RETURNS TABLE (tenant_id uuid, empresa text, usuario_id uuid, nombre text, rol app.rol_usuario, sede_id uuid,
               soporte boolean, plan text, modulos text[], cuenta text, prueba_hasta date)
LANGUAGE sql STABLE AS $$
  SELECT se.tenant_id, coalesce(e.nombre_comercial, e.razon_social), coalesce(u.id, o.id),
         coalesce(u.nombre, o.nombre), coalesce(u.rol, a.rol),
         (SELECT s.id FROM app.sesion_sedes_de(p_huella) s WHERE s.id = se.sede_id),
         se.soporte_id IS NOT NULL, p.nombre, p.modulos,
         CASE WHEN c.estado = 'prueba' AND c.prueba_hasta < (now() AT TIME ZONE 'America/Lima')::date
              THEN 'vencida' ELSE c.estado END,
         c.prueba_hasta
    FROM app.sesion se
    JOIN app.empresa e ON e.id = se.tenant_id
    JOIN consola.cuenta c ON c.tenant_id = se.tenant_id
    JOIN consola.plan p ON p.codigo = c.plan_codigo
    LEFT JOIN app.usuario u ON u.id = se.usuario_id AND u.activo
    LEFT JOIN consola.acceso_soporte a ON a.id = se.soporte_id AND a.fin IS NULL
    LEFT JOIN consola.operador o ON o.id = a.operador_id
   WHERE se.huella = p_huella AND se.cerrada_en IS NULL AND se.vence_en > now()
     AND coalesce(u.id, o.id) IS NOT NULL
$$;

CREATE FUNCTION app.sesion_elegir_sede(p_huella bytea, p_sede uuid) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE app.sesion se SET sede_id = p_sede
   WHERE se.huella = p_huella AND se.cerrada_en IS NULL AND se.vence_en > now()
     AND EXISTS (SELECT 1 FROM app.sesion_sedes_de(p_huella) s WHERE s.id = p_sede);
  RETURN FOUND;
END $$;

-- El fin de un acceso de soporte y su asiento, se cierre por donde se cierre (RN-PLA-03).
CREATE FUNCTION app.sesion_fin_soporte(p_acceso uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE a consola.acceso_soporte;
BEGIN
  UPDATE consola.acceso_soporte SET fin = now(), pase_vence = NULL WHERE id = p_acceso AND fin IS NULL RETURNING * INTO a;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE app.sesion SET cerrada_en = now() WHERE soporte_id = p_acceso AND cerrada_en IS NULL;
  IF a.usado_en IS NOT NULL THEN
    PERFORM set_config('app.tenant_id', a.tenant_id::text, true);
    INSERT INTO app.bitacora (tenant_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
    VALUES (a.tenant_id, 'soporte', a.operador_id, 'acceso_soporte_fin', 'acceso_soporte', a.id,
            jsonb_build_object('minutos', ceil(extract(epoch FROM now() - a.usado_en) / 60)));
  END IF;
END $$;

CREATE FUNCTION app.sesion_cerrar(p_huella bytea) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE v_acceso uuid;
BEGIN
  UPDATE app.sesion SET cerrada_en = now() WHERE huella = p_huella AND cerrada_en IS NULL RETURNING soporte_id INTO v_acceso;
  PERFORM app.sesion_fin_soporte(v_acceso);
END $$;

-- Al cambiarle la clave a alguien, sus sesiones abiertas se cierran. Solo dentro de la empresa.
CREATE FUNCTION app.sesion_cerrar_de(p_usuario uuid) RETURNS void
LANGUAGE sql AS $$
  UPDATE app.sesion SET cerrada_en = now()
   WHERE usuario_id = p_usuario AND tenant_id = app.tenant_actual() AND cerrada_en IS NULL
$$;

-- El enlace que dio la consola se cambia por una sesión de una hora. Sirve una sola vez.
CREATE FUNCTION app.sesion_abrir_soporte(p_pase bytea, p_huella bytea) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE a consola.acceso_soporte;
BEGIN
  UPDATE consola.acceso_soporte SET usado_en = now()
   WHERE pase_huella = p_pase AND usado_en IS NULL AND fin IS NULL AND pase_vence > now() RETURNING * INTO a;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO app.sesion (tenant_id, soporte_id, huella, vence_en, sede_id)
  VALUES (a.tenant_id, a.id, p_huella, now() + interval '1 hour',
          (SELECT min(s.id::text)::uuid FROM app.sede s WHERE s.tenant_id = a.tenant_id AND s.activa HAVING count(*) = 1));
  PERFORM set_config('app.tenant_id', a.tenant_id::text, true);
  INSERT INTO app.bitacora (tenant_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  VALUES (a.tenant_id, 'soporte', a.operador_id, 'acceso_soporte_inicio', 'acceso_soporte', a.id,
          jsonb_build_object('motivo', a.motivo, 'detalle', a.detalle));
  RETURN true;
END $$;

GRANT CREATE ON SCHEMA app TO boticapro_sesion;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
            WHERE p.pronamespace = 'app'::regnamespace AND p.proname LIKE 'sesion\_%' LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = app, public, pg_temp', f);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO boticapro_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO boticapro_sesion', f);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION app.sesion_fin_soporte(uuid) FROM boticapro_app;
REVOKE CREATE ON SCHEMA app FROM boticapro_sesion;

-- ---------------------------------------------------------------------------- puentes
-- Corren como el dueño de las tablas, que también está sujeto a RLS: cada una fija la empresa
-- antes de leer. Las de `app` usan siempre la empresa de la sesión.
CREATE POLICY propietario ON app.sesion FOR SELECT TO CURRENT_USER USING (tenant_id = app.tenant_actual());

-- Cuánto usa una botica el producto y qué le falta para operar. Cuentas y fechas, nunca datos suyos.
CREATE FUNCTION app.puente_uso(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  antes text[] := ARRAY[coalesce(current_setting('app.tenant_id', true), ''), coalesce(current_setting('app.sedes_ids', true), '')];
  r jsonb;
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  PERFORM set_config('app.sedes_ids', coalesce((SELECT array_agg(id)::text FROM app.sede WHERE tenant_id = p_tenant), '{}'), true);
  SELECT jsonb_build_object(
    'ruc', e.ruc, 'razonSocial', e.razon_social, 'nombre', coalesce(e.nombre_comercial, e.razon_social),
    'sedes', (SELECT count(*) FROM app.sede WHERE tenant_id = p_tenant AND activa),
    'usuarios', (SELECT count(*) FROM app.usuario WHERE tenant_id = p_tenant AND activo),
    'ultimoAcceso', (SELECT max(creada_en) FROM app.sesion WHERE tenant_id = p_tenant AND soporte_id IS NULL),
    'comprobantesMes', (SELECT count(*) FROM app.comprobante WHERE tenant_id = p_tenant AND fecha_negocio >= date_trunc('month', app.hoy_lima())),
    'hitos', jsonb_build_object(
      'director', (SELECT min(creado_en) FROM app.usuario WHERE tenant_id = p_tenant AND rol = 'director_tecnico' AND activo),
      'series', (SELECT e.creado_en FROM app.serie WHERE tenant_id = p_tenant LIMIT 1),
      'inventario', (SELECT min(creado_en) FROM app.movimiento_inventario WHERE tenant_id = p_tenant AND cantidad > 0),
      'turno', (SELECT min(abierto_en) FROM app.turno_caja WHERE tenant_id = p_tenant),
      'comprobante', (SELECT min(emitido_en) FROM app.comprobante WHERE tenant_id = p_tenant),
      'temperatura', (SELECT min(tomado_en) FROM app.registro_ambiental WHERE tenant_id = p_tenant),
      'observatorio', (SELECT min(generado_en) FROM app.reporte_observatorio WHERE tenant_id = p_tenant)))
    INTO r FROM app.empresa e WHERE e.id = p_tenant;
  PERFORM set_config('app.tenant_id', antes[1], true), set_config('app.sedes_ids', antes[2], true);
  RETURN r;
END $$;

CREATE FUNCTION app.puesta_en_marcha() RETURNS jsonb
LANGUAGE sql AS $$ SELECT app.puente_uso(app.tenant_actual()) -> 'hitos' $$;

CREATE FUNCTION consola.botica_uso(p_tenant uuid) RETURNS jsonb
LANGUAGE sql AS $$ SELECT app.puente_uso(tenant_id) FROM consola.cuenta WHERE tenant_id = p_tenant $$;

-- Alta de una botica: empresa, cuenta, primera sede con sus series y director técnico (doc 08).
CREATE FUNCTION consola.botica_crear(p jsonb) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE v_tenant uuid := gen_random_uuid(); v_sede uuid := gen_random_uuid(); v_usuario uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('app.tenant_id', v_tenant::text, true), set_config('app.sede_id', v_sede::text, true);
  INSERT INTO app.empresa (id, ruc, razon_social, nombre_comercial)
  VALUES (v_tenant, p->>'ruc', p->>'razonSocial', p->>'nombreComercial') ON CONFLICT (ruc) DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO consola.cuenta (tenant_id, plan_codigo, estado, prueba_hasta)
  VALUES (v_tenant, p->>'plan', 'prueba', (now() AT TIME ZONE 'America/Lima')::date + 14);
  INSERT INTO app.sede (id, tenant_id, nombre, direccion) VALUES (v_sede, v_tenant, 'Sede principal', p->>'direccion');
  INSERT INTO app.usuario (id, tenant_id, nombre, documento, email, hash_clave, rol, colegiatura)
  VALUES (v_usuario, v_tenant, p->>'nombre', p->>'documento', p->>'correo', p->>'hashClave', 'director_tecnico', p->>'colegiatura');
  INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id) VALUES (v_tenant, v_usuario, v_sede);
  PERFORM app.crear_series(v_sede);
  RETURN v_tenant;
END $$;

-- El cambio de plan aplica sus límites, venga de la botica o de la consola (RN-PLA-02).
-- Devuelve qué lo impide; vacío si se hizo.
CREATE FUNCTION consola.plan_cambiar(p_tenant uuid, p_plan text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_plan consola.plan; v_uso jsonb;
BEGIN
  SELECT * INTO v_plan FROM consola.plan WHERE codigo = p_plan;
  IF NOT FOUND THEN RETURN 'plan'; END IF;
  PERFORM 1 FROM consola.cuenta WHERE tenant_id = p_tenant FOR UPDATE;
  v_uso := app.puente_uso(p_tenant);
  IF (v_uso->>'sedes')::int > v_plan.max_sedes THEN RETURN 'sedes'; END IF;
  IF (v_uso->>'usuarios')::int > v_plan.max_usuarios THEN RETURN 'usuarios'; END IF;
  UPDATE consola.cuenta SET plan_codigo = p_plan WHERE tenant_id = p_tenant;
  RETURN NULL;
END $$;

-- Lo que la botica ve de su propia cuenta. Bloquea la fila: dos altas a la vez no pasan el límite.
CREATE FUNCTION app.mi_cuenta() RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
  PERFORM 1 FROM consola.cuenta WHERE tenant_id = app.tenant_actual() FOR UPDATE;
  SELECT jsonb_build_object(
    'plan', p.codigo, 'planNombre', p.nombre, 'modulos', p.modulos, 'maxSedes', p.max_sedes, 'maxUsuarios', p.max_usuarios,
    'estado', c.estado, 'pruebaHasta', c.prueba_hasta,
    'tarjeta', (SELECT jsonb_build_object('marca', m.marca, 'ultimos4', m.ultimos4, 'venceMes', m.vence_mes, 'venceAnio', m.vence_anio)
                  FROM consola.medio_pago m WHERE m.tenant_id = c.tenant_id ORDER BY m.creado_en DESC LIMIT 1),
    'cobros', coalesce((SELECT jsonb_agg(jsonb_build_object('periodo', k.periodo, 'monto', k.monto::text, 'estado', k.estado, 'razon', k.razon,
                                          'pagadoEn', k.pagado_en, 'proximoIntento', k.proximo_intento_el) ORDER BY k.periodo DESC)
                         FROM consola.cobro k WHERE k.tenant_id = c.tenant_id), '[]'),
    'planes', (SELECT jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'precio', x.precio::text, 'porSede', x.por_sede,
                                 'minSedes', x.min_sedes, 'maxSedes', x.max_sedes, 'maxUsuarios', x.max_usuarios, 'modulos', x.modulos) ORDER BY x.precio * x.min_sedes)
                 FROM consola.plan x))
    INTO r FROM consola.cuenta c JOIN consola.plan p ON p.codigo = c.plan_codigo WHERE c.tenant_id = app.tenant_actual();
  RETURN r;
END $$;

CREATE FUNCTION app.mi_plan_cambiar(p_plan text) RETURNS text
LANGUAGE sql AS $$ SELECT consola.plan_cambiar(app.tenant_actual(), p_plan) $$;

-- Con tarjeta, la prueba pasa a ser una suscripción y lo que se debía se vuelve a cobrar hoy.
CREATE FUNCTION app.mi_tarjeta_guardar(p_token text, p_marca text, p_ultimos4 text, p_mes int, p_anio int) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO consola.medio_pago (tenant_id, token_pasarela, marca, ultimos4, vence_mes, vence_anio)
  VALUES (app.tenant_actual(), p_token, p_marca, p_ultimos4, p_mes, p_anio);
  UPDATE consola.cobro SET estado = 'reintento', proximo_intento_el = (now() AT TIME ZONE 'America/Lima')::date
   WHERE tenant_id = app.tenant_actual() AND estado IN ('fallido', 'reintento');
  UPDATE consola.cuenta SET estado = 'activa' WHERE tenant_id = app.tenant_actual() AND estado = 'prueba';
END $$;

-- Las sedes de una persona, exactamente estas. Quitar una es quitar un permiso, no borrar un dato.
CREATE FUNCTION app.asignar_sedes(p_usuario uuid, p_sedes uuid[]) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  DELETE FROM app.usuario_sede
   WHERE usuario_id = p_usuario AND tenant_id = app.tenant_actual() AND NOT sede_id = ANY (p_sedes);
  INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id)
  SELECT u.tenant_id, u.id, s.id FROM app.usuario u JOIN app.sede s ON s.tenant_id = u.tenant_id
   WHERE u.id = p_usuario AND u.tenant_id = app.tenant_actual() AND s.id = ANY (p_sedes) ON CONFLICT DO NOTHING;
  SELECT count(*) INTO n FROM app.usuario_sede WHERE usuario_id = p_usuario;
  RETURN n;
END $$;

-- Las series de una sede: B001, B002… El número que sigue en la empresa, uno por sede.
CREATE FUNCTION app.crear_series(p_sede uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE n integer; antes text := current_setting('app.sede_id', true);
BEGIN
  PERFORM 1 FROM app.empresa WHERE id = app.tenant_actual() FOR UPDATE;
  PERFORM set_config('app.sedes_ids', (SELECT array_agg(id)::text FROM app.sede WHERE tenant_id = app.tenant_actual()), true);
  SELECT coalesce(max(right(serie, 3)::int) FILTER (WHERE serie ~ '^B[0-9]{3}$'), 0) + 1 INTO n FROM app.serie WHERE tenant_id = app.tenant_actual();
  PERFORM set_config('app.sede_id', p_sede::text, true);
  INSERT INTO app.serie (tenant_id, sede_id, tipo, serie)
  SELECT s.tenant_id, s.id, x.tipo::app.tipo_comprobante, x.letras || lpad(n::text, x.cifras, '0')
    FROM app.sede s, (VALUES ('03', 'B', 3), ('01', 'F', 3), ('07', 'BC', 2), ('07', 'FC', 2)) x(tipo, letras, cifras)
   WHERE s.id = p_sede AND s.tenant_id = app.tenant_actual();
  PERFORM set_config('app.sede_id', coalesce(antes, ''), true), set_config('app.sedes_ids', '', true);
END $$;

CREATE FUNCTION app.mis_comunicados() RETURNS TABLE (titulo text, cuerpo text, publicado_en timestamptz)
LANGUAGE sql STABLE AS $$
  SELECT k.titulo, k.cuerpo, k.publicado_en FROM consola.comunicado k JOIN consola.cuenta c ON c.tenant_id = app.tenant_actual()
   WHERE k.retirado_en IS NULL AND k.hasta >= (now() AT TIME ZONE 'America/Lima')::date
     AND (k.plan_codigo IS NULL OR k.plan_codigo = c.plan_codigo)
   ORDER BY k.publicado_en DESC LIMIT 3
$$;

CREATE FUNCTION app.mis_tickets() RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'numero', t.numero, 'asunto', t.asunto, 'categoria', t.categoria,
           'estado', t.estado, 'creadoEn', t.creado_en,
           'mensajes', (SELECT jsonb_agg(jsonb_build_object('deBotica', m.de_botica, 'autor', m.autor, 'texto', m.texto, 'creadoEn', m.creado_en) ORDER BY m.creado_en)
                          FROM consola.ticket_mensaje m WHERE m.ticket_id = t.id)) ORDER BY t.numero DESC), '[]')
    FROM consola.ticket t WHERE t.tenant_id = app.tenant_actual()
$$;

-- Escribe en un pedido de ayuda propio, o abre uno. Escribir en uno cerrado lo reabre.
CREATE FUNCTION app.mi_ticket_escribir(p_ticket uuid, p_asunto text, p_categoria text, p_autor text, p_texto text) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE v_id uuid;
BEGIN
  IF p_ticket IS NULL THEN
    INSERT INTO consola.ticket (tenant_id, asunto, categoria, autor)
    VALUES (app.tenant_actual(), p_asunto, p_categoria, p_autor) RETURNING id INTO v_id;
  ELSE
    UPDATE consola.ticket SET estado = 'abierto' WHERE id = p_ticket AND tenant_id = app.tenant_actual() RETURNING id INTO v_id;
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;
  INSERT INTO consola.ticket_mensaje (ticket_id, de_botica, autor, texto) VALUES (v_id, true, p_autor, p_texto);
  RETURN true;
END $$;

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS firma, p.pronamespace = 'consola'::regnamespace AS de_consola, p.proname LIKE 'puente%' AS interna
             FROM pg_proc p
            WHERE p.pronamespace = 'consola'::regnamespace
               OR (p.pronamespace = 'app'::regnamespace AND (p.proname LIKE 'mi\_%' OR p.proname LIKE 'mis\_%'
                   OR p.proname IN ('puente_uso', 'puesta_en_marcha', 'asignar_sedes', 'crear_series'))) LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = app, public, pg_temp', f.firma);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f.firma);
    IF NOT f.interna THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', f.firma, CASE WHEN f.de_consola THEN 'boticapro_consola' ELSE 'boticapro_app' END);
    END IF;
  END LOOP;
END $$;

-- Cierra un acceso de soporte desde la consola, y los que se quedaron abiertos.
CREATE FUNCTION consola.soporte_cerrar(p_acceso uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = app, public, pg_temp AS $$
  SELECT app.sesion_fin_soporte(a.id) FROM consola.acceso_soporte a
   WHERE a.fin IS NULL AND (a.id = p_acceso OR (p_acceso IS NULL AND now() > coalesce(a.usado_en + interval '1 hour', a.pase_vence)))
$$;
GRANT CREATE ON SCHEMA consola TO boticapro_sesion;
REVOKE EXECUTE ON FUNCTION consola.soporte_cerrar(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consola.soporte_cerrar(uuid) TO boticapro_consola;
ALTER FUNCTION consola.soporte_cerrar(uuid) OWNER TO boticapro_sesion;
REVOKE CREATE ON SCHEMA consola FROM boticapro_sesion;
REVOKE boticapro_sesion FROM CURRENT_USER;
