-- =============================================================================
-- BoticaPro — Esquema de referencia (PostgreSQL 16)
-- -----------------------------------------------------------------------------
-- Es la referencia del modelo de datos y de las garantías que viven en la base.
-- Validado contra PostgreSQL 16. La primera migración del repositorio puede
-- partir de este archivo; desde ahí, cada cambio va en su propia migración.
--
-- Garantías que este esquema impone (no dependen del código de la aplicación):
--   G1  Aislamiento por tenant y por sede con Row Level Security (RLS). Una
--       consulta sin tenant o sin sede configurados FALLA; no devuelve datos.
--   G2  El stock vive en el lote y SOLO cambia insertando un movimiento de
--       inventario (trigger). Un UPDATE directo al stock se rechaza.
--   G3  El stock de un lote nunca es negativo (CHECK).
--   G4  Un lote vencido no puede tener salida por venta (trigger).
--   G5  Un producto prohibido no se da de alta ni se vende (trigger).
--   G6  Movimientos y bitácora son de solo inserción.
--   G7  Un registro ambiental fuera de rango exige acción correctiva (CHECK).
--   G8  Correlativos de comprobantes y del libro de controlados sin huecos
--       (fila bloqueada por transacción).
--   G9  Un solo turno de caja abierto por caja.
--
-- Convenciones: nombres de dominio en español, snake_case; identificadores uuid;
-- montos numeric(12,2); costos unitarios numeric(14,6); cantidades en UNIDAD
-- MÍNIMA (integer); fechas de vencimiento como date; marcas de tiempo timestamptz;
-- la fecha de negocio es la fecha de Lima (app.hoy_lima()).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid() (en PG16 ya es nativo; se deja por compatibilidad)
CREATE EXTENSION IF NOT EXISTS citext;

-- Roles. En producción se crean fuera de la migración; aquí se dejan como guía.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boticapro_app') THEN
    CREATE ROLE boticapro_app NOLOGIN;          -- la API de la botica (sin BYPASSRLS)
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boticapro_consola') THEN
    CREATE ROLE boticapro_consola NOLOGIN;      -- la consola del proveedor
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS catalogo;   -- catálogo maestro nacional: sin tenant, lo mantiene el proveedor
CREATE SCHEMA IF NOT EXISTS app;        -- datos de cada botica: todo con tenant_id y RLS
CREATE SCHEMA IF NOT EXISTS consola;    -- cuentas, planes, cobros y soporte del proveedor

-- -----------------------------------------------------------------------------
-- Contexto de la sesión (G1)
-- La API, al abrir cada transacción, ejecuta:
--   SET LOCAL app.tenant_id = '<uuid>';
--   SET LOCAL app.sede_id   = '<uuid>';          -- operación: una sede
--   SET LOCAL app.sedes_ids = '{<uuid>,<uuid>}'; -- solo lectura consolidada (panel del dueño)
--   SET LOCAL app.usuario_id = '<uuid>';
-- Si falta tenant o sede, current_setting() lanza error y la consulta falla.
-- -----------------------------------------------------------------------------
CREATE FUNCTION app.hoy_lima() RETURNS date
  LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'America/Lima')::date $$;

CREATE FUNCTION app.tenant_actual() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT current_setting('app.tenant_id')::uuid $$;

-- Sede de OPERACIÓN: siempre una. Las escrituras la usan.
CREATE FUNCTION app.sede_actual() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT current_setting('app.sede_id')::uuid $$;

-- Sedes VISIBLES: la de operación, o la lista de lectura consolidada si se fijó.
CREATE FUNCTION app.sedes_visibles() RETURNS uuid[]
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('app.sedes_ids', true), '')::uuid[],
                    ARRAY[current_setting('app.sede_id')::uuid])
  $$;

CREATE FUNCTION app.usuario_actual() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.usuario_id', true), '')::uuid $$;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
CREATE TYPE app.rol_usuario        AS ENUM ('cajero','quimico_farmaceutico','director_tecnico','administrador','dueno');
CREATE TYPE catalogo.condicion_venta AS ENUM ('sin_receta','receta','receta_especial');
CREATE TYPE catalogo.tipo_fiscalizado AS ENUM ('estupefaciente','psicotropico');
CREATE TYPE catalogo.afectacion_igv  AS ENUM ('gravado','exonerado','inafecto');
CREATE TYPE app.tipo_movimiento    AS ENUM ('ingreso_inicial','ingreso_compra','venta','devolucion_venta',
                                            'ajuste_conteo','canje_salida','baja','traslado_salida','traslado_entrada');
CREATE TYPE app.tipo_comprobante   AS ENUM ('01','03','07');  -- factura, boleta, nota de crédito (catálogo SUNAT)
CREATE TYPE app.estado_sunat       AS ENUM ('pendiente','enviado','aceptado','observado','rechazado','anulado');
CREATE TYPE app.medio_pago         AS ENUM ('efectivo','yape','plin','tarjeta','transferencia','credito');
CREATE TYPE app.tipo_receta        AS ENUM ('simple','especial');
CREATE TYPE app.estado_encargo     AS ENUM ('pendiente','en_orden','llego','avisado','entregado','cancelado');
CREATE TYPE app.estado_orden       AS ENUM ('borrador','enviada','parcial','recibida','anulada');
CREATE TYPE app.estado_turno       AS ENUM ('abierto','cerrado');

-- =============================================================================
-- CATÁLOGO MAESTRO (sin tenant). Solo la consola escribe; la botica lee.
-- =============================================================================
CREATE TABLE catalogo.principio_activo (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              citext NOT NULL UNIQUE,                 -- DCI
  en_listado_esencial boolean NOT NULL DEFAULT false,         -- listado oficial de genéricos esenciales en DCI (RM vigente)
  actualizado_en      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE catalogo.laboratorio (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre citext NOT NULL UNIQUE
);

CREATE TABLE catalogo.producto_maestro (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre              text NOT NULL,
  principio_activo_id uuid REFERENCES catalogo.principio_activo(id),   -- null en no medicamentos
  concentracion       text,
  forma_farmaceutica  text,
  laboratorio_id      uuid REFERENCES catalogo.laboratorio(id),
  registro_sanitario  text UNIQUE,
  codigo_oppf         text,                                   -- código del Observatorio de precios (DIGEMID)
  es_generico         boolean NOT NULL DEFAULT false,          -- genérico en DCI
  condicion_venta     catalogo.condicion_venta NOT NULL DEFAULT 'sin_receta',
  tipo_fiscalizado    catalogo.tipo_fiscalizado,               -- solo controlados
  lista_fiscalizacion text,                                    -- IIA, IIB, IIIA, IIIB, IIIC, IVA, IVB...
  afectacion_igv      catalogo.afectacion_igv NOT NULL DEFAULT 'gravado',
  requiere_frio       boolean NOT NULL DEFAULT false,
  prohibido           boolean NOT NULL DEFAULT false,          -- RM 734-2025/MINSA u otra norma vigente
  motivo_prohibicion  text,
  version             integer NOT NULL DEFAULT 1,
  publicado_en        timestamptz,
  CONSTRAINT controlado_con_lista CHECK (
    (condicion_venta = 'receta_especial') = (tipo_fiscalizado IS NOT NULL AND lista_fiscalizacion IS NOT NULL)),
  CONSTRAINT prohibido_con_motivo CHECK (NOT prohibido OR motivo_prohibicion IS NOT NULL)
);

-- =============================================================================
-- DATOS DE LA BOTICA (tenant)
-- =============================================================================
CREATE TABLE app.empresa (                       -- el tenant: un contribuyente (RUC)
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ruc             char(11) NOT NULL UNIQUE CHECK (ruc ~ '^(10|15|17|20)[0-9]{9}$'),
  razon_social    text NOT NULL,
  nombre_comercial text,
  creado_en       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.sede (                          -- un establecimiento farmacéutico
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              uuid NOT NULL REFERENCES app.empresa(id),
  nombre                 text NOT NULL,
  direccion              text NOT NULL,
  codigo_anexo_sunat     char(4) NOT NULL DEFAULT '0000',
  registro_digemid       text,                    -- N.º de registro del establecimiento
  umbral_vencimiento_dias integer NOT NULL DEFAULT 60 CHECK (umbral_vencimiento_dias IN (30,60,90)),
  activa                 boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, nombre)
);

CREATE TABLE app.usuario (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES app.empresa(id),
  nombre          text NOT NULL,
  documento       text NOT NULL,
  email           citext NOT NULL,
  hash_clave      text NOT NULL,                  -- argon2id
  rol             app.rol_usuario NOT NULL,
  colegiatura     text,                           -- CQFP: obligatoria para QF y DT
  activo          boolean NOT NULL DEFAULT true,
  desactivado_en  timestamptz,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email),
  CONSTRAINT qf_con_colegiatura CHECK (rol NOT IN ('quimico_farmaceutico','director_tecnico') OR colegiatura IS NOT NULL)
);

CREATE TABLE app.usuario_sede (
  tenant_id  uuid NOT NULL REFERENCES app.empresa(id),
  usuario_id uuid NOT NULL REFERENCES app.usuario(id),
  sede_id    uuid NOT NULL REFERENCES app.sede(id),
  PRIMARY KEY (usuario_id, sede_id)
);

-- Producto de la botica: casi siempre vinculado al maestro. Los datos regulatorios
-- se leen del maestro; aquí solo lo propio de la botica.
CREATE TABLE app.producto (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES app.empresa(id),
  producto_maestro_id uuid REFERENCES catalogo.producto_maestro(id),
  nombre              text NOT NULL,
  prohibido           boolean NOT NULL DEFAULT false,   -- copia sincronizada del maestro, o marcado por la botica
  activo              boolean NOT NULL DEFAULT true,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, producto_maestro_id)
);

CREATE TABLE app.presentacion (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES app.empresa(id),
  producto_id   uuid NOT NULL REFERENCES app.producto(id),
  nombre        text NOT NULL,                     -- «Caja x 100», «Blíster x 10», «Tableta»
  factor        integer NOT NULL CHECK (factor > 0),-- unidades mínimas que descuenta
  codigo_barras text,
  precio        numeric(12,2) NOT NULL CHECK (precio >= 0),  -- precio de venta con IGV si es gravado
  activa        boolean NOT NULL DEFAULT true,
  UNIQUE (producto_id, nombre)
);
CREATE INDEX ON app.presentacion (tenant_id, codigo_barras);

CREATE TABLE app.producto_sede (                -- parámetros por sede
  tenant_id          uuid NOT NULL REFERENCES app.empresa(id),
  producto_id        uuid NOT NULL REFERENCES app.producto(id),
  sede_id            uuid NOT NULL REFERENCES app.sede(id),
  punto_reposicion   integer NOT NULL DEFAULT 0 CHECK (punto_reposicion >= 0),
  PRIMARY KEY (producto_id, sede_id)
);

CREATE TABLE app.lote (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES app.empresa(id),
  sede_id        uuid NOT NULL REFERENCES app.sede(id),
  producto_id    uuid NOT NULL REFERENCES app.producto(id),
  numero         text NOT NULL,
  vencimiento    date NOT NULL,                     -- si el envase dice MM/AAAA: último día de ese mes
  stock          integer NOT NULL DEFAULT 0 CHECK (stock >= 0),   -- G3
  costo_unitario numeric(14,6) NOT NULL CHECK (costo_unitario >= 0),-- por unidad mínima
  creado_en      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sede_id, producto_id, numero)
);
CREATE INDEX lote_fefo ON app.lote (sede_id, producto_id, vencimiento) WHERE stock > 0;

CREATE TABLE app.movimiento_inventario (          -- kardex. Solo inserción (G6)
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES app.empresa(id),
  sede_id          uuid NOT NULL REFERENCES app.sede(id),
  lote_id          uuid NOT NULL REFERENCES app.lote(id),
  producto_id      uuid NOT NULL REFERENCES app.producto(id),
  tipo             app.tipo_movimiento NOT NULL,
  cantidad         integer NOT NULL CHECK (cantidad <> 0),   -- + entra, − sale; unidad mínima
  costo_unitario   numeric(14,6) NOT NULL,                   -- costo del lote en ese momento
  documento_tipo   text,                                     -- 'comprobante','recepcion','conteo','canje','traslado'
  documento_id     uuid,
  motivo           text,
  usuario_id       uuid NOT NULL REFERENCES app.usuario(id),
  creado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT signo_por_tipo CHECK (
    (tipo IN ('ingreso_inicial','ingreso_compra','devolucion_venta','traslado_entrada') AND cantidad > 0) OR
    (tipo IN ('venta','canje_salida','baja','traslado_salida') AND cantidad < 0) OR
    (tipo = 'ajuste_conteo'))
);
CREATE INDEX ON app.movimiento_inventario (sede_id, producto_id, creado_en);
CREATE INDEX ON app.movimiento_inventario (documento_tipo, documento_id);

-- ---------------------------------------------------------------- proveedores
CREATE TABLE app.proveedor (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES app.empresa(id),
  ruc            char(11) NOT NULL,
  razon_social   text NOT NULL,
  dias_credito   integer NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, ruc)
);

-- Lo que la droguería escribe en su factura → nuestro producto. Se aprende al vincular.
CREATE TABLE app.alias_proveedor (
  tenant_id      uuid NOT NULL REFERENCES app.empresa(id),
  proveedor_id   uuid NOT NULL REFERENCES app.proveedor(id),
  descripcion    citext NOT NULL,
  producto_id    uuid NOT NULL REFERENCES app.producto(id),
  PRIMARY KEY (proveedor_id, descripcion)
);

CREATE TABLE app.orden_compra (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES app.empresa(id),
  sede_id       uuid NOT NULL REFERENCES app.sede(id),
  numero        text NOT NULL,
  proveedor_id  uuid NOT NULL REFERENCES app.proveedor(id),
  estado        app.estado_orden NOT NULL DEFAULT 'borrador',
  creado_por    uuid NOT NULL REFERENCES app.usuario(id),
  creado_en     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, numero)
);

CREATE TABLE app.orden_compra_item (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES app.empresa(id),
  orden_compra_id uuid NOT NULL REFERENCES app.orden_compra(id),
  producto_id     uuid NOT NULL REFERENCES app.producto(id),
  unidades        integer NOT NULL CHECK (unidades > 0),
  costo_estimado  numeric(14,6)
);

-- Recepción: lo que llegó físicamente. Las líneas no vinculadas o sin vencimiento
-- quedan en revisión y NO generan lote ni movimiento.
CREATE TABLE app.recepcion (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES app.empresa(id),
  sede_id              uuid NOT NULL REFERENCES app.sede(id),
  proveedor_id         uuid NOT NULL REFERENCES app.proveedor(id),
  orden_compra_id      uuid REFERENCES app.orden_compra(id),
  documento_proveedor  text NOT NULL,              -- serie-número de la factura de la droguería
  desde_xml            boolean NOT NULL DEFAULT false,
  recibido_por         uuid NOT NULL REFERENCES app.usuario(id),
  confirmado_en        timestamptz,
  UNIQUE (tenant_id, proveedor_id, documento_proveedor)
);

CREATE TABLE app.recepcion_item (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES app.empresa(id),
  recepcion_id       uuid NOT NULL REFERENCES app.recepcion(id),
  descripcion_origen text NOT NULL,
  producto_id        uuid REFERENCES app.producto(id),
  lote_numero        text,
  vencimiento        date,
  unidades           integer CHECK (unidades > 0),
  costo_unitario     numeric(14,6),
  lote_id            uuid REFERENCES app.lote(id),        -- se llena al confirmar
  CONSTRAINT confirmada_completa CHECK (lote_id IS NULL OR
    (producto_id IS NOT NULL AND lote_numero IS NOT NULL AND vencimiento IS NOT NULL AND unidades IS NOT NULL AND costo_unitario IS NOT NULL))
);

-- ---------------------------------------------------------------- clientes
CREATE TABLE app.cliente (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES app.empresa(id),
  tipo_documento   text NOT NULL CHECK (tipo_documento IN ('DNI','RUC','CE','PAS','SIN')),
  numero_documento text,
  nombre           text NOT NULL,
  telefono         text,
  limite_credito   numeric(12,2) NOT NULL DEFAULT 0,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, tipo_documento, numero_documento)
);

-- Ley 29733: el consentimiento es un hecho con fecha y responsable, no un booleano suelto.
CREATE TABLE app.consentimiento (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES app.empresa(id),
  cliente_id  uuid NOT NULL REFERENCES app.cliente(id),
  finalidad   text NOT NULL CHECK (finalidad IN ('promociones_whatsapp')),
  otorgado_en timestamptz NOT NULL DEFAULT now(),
  usuario_id  uuid NOT NULL REFERENCES app.usuario(id),
  revocado_en timestamptz
);

-- Dato de salud: solo QF y DT, con bitácora de cada lectura.
CREATE TABLE app.tratamiento_cliente (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES app.empresa(id),
  cliente_id  uuid NOT NULL REFERENCES app.cliente(id),
  producto_id uuid REFERENCES app.producto(id),
  descripcion text NOT NULL,
  creado_por  uuid NOT NULL REFERENCES app.usuario(id),
  creado_en   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- caja
CREATE TABLE app.turno_caja (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES app.empresa(id),
  sede_id            uuid NOT NULL REFERENCES app.sede(id),
  caja               text NOT NULL DEFAULT 'CAJA-1',
  estado             app.estado_turno NOT NULL DEFAULT 'abierto',
  monto_inicial      numeric(12,2) NOT NULL CHECK (monto_inicial >= 0),
  abierto_por        uuid NOT NULL REFERENCES app.usuario(id),
  abierto_en         timestamptz NOT NULL DEFAULT now(),
  cerrado_por        uuid REFERENCES app.usuario(id),
  cerrado_en         timestamptz,
  CONSTRAINT cierre_completo CHECK ((estado = 'cerrado') = (cerrado_en IS NOT NULL AND cerrado_por IS NOT NULL))
);
CREATE UNIQUE INDEX un_turno_abierto_por_caja ON app.turno_caja (sede_id, caja) WHERE estado = 'abierto';   -- G9

CREATE TABLE app.arqueo_linea (                  -- se escribe al cerrar; esperado se calcula en ese momento
  turno_id   uuid NOT NULL REFERENCES app.turno_caja(id),
  tenant_id  uuid NOT NULL REFERENCES app.empresa(id),
  medio      app.medio_pago NOT NULL,
  esperado   numeric(12,2) NOT NULL,
  declarado  numeric(12,2) NOT NULL,
  diferencia numeric(12,2) GENERATED ALWAYS AS (declarado - esperado) STORED,
  PRIMARY KEY (turno_id, medio)
);

CREATE TABLE app.egreso_caja (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES app.empresa(id),
  sede_id    uuid NOT NULL REFERENCES app.sede(id),
  turno_id   uuid NOT NULL REFERENCES app.turno_caja(id),
  monto      numeric(12,2) NOT NULL CHECK (monto > 0),
  motivo     text NOT NULL,
  usuario_id uuid NOT NULL REFERENCES app.usuario(id),
  creado_en  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- comprobantes
CREATE TABLE app.serie (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES app.empresa(id),
  sede_id       uuid NOT NULL REFERENCES app.sede(id),
  tipo          app.tipo_comprobante NOT NULL,
  serie         char(4) NOT NULL,                 -- B001, F001, BC01...
  ultimo_numero integer NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, serie)
);

CREATE TABLE app.comprobante (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES app.empresa(id),
  sede_id           uuid NOT NULL REFERENCES app.sede(id),
  tipo              app.tipo_comprobante NOT NULL,
  serie             char(4) NOT NULL,
  numero            integer NOT NULL,
  emitido_en        timestamptz NOT NULL DEFAULT now(),
  fecha_negocio     date NOT NULL DEFAULT app.hoy_lima(),
  turno_id          uuid REFERENCES app.turno_caja(id),
  cliente_id        uuid REFERENCES app.cliente(id),
  cliente_doc       text,                         -- copia al emitir: el comprobante no cambia si el cliente cambia
  cliente_nombre    text,
  op_gravada        numeric(12,2) NOT NULL DEFAULT 0,
  op_exonerada      numeric(12,2) NOT NULL DEFAULT 0,
  op_inafecta       numeric(12,2) NOT NULL DEFAULT 0,
  igv               numeric(12,2) NOT NULL DEFAULT 0,
  total             numeric(12,2) NOT NULL,
  referencia_id     uuid REFERENCES app.comprobante(id),   -- la nota de crédito apunta al comprobante que afecta
  motivo_codigo     text,                                  -- catálogo 09 de SUNAT para notas de crédito
  motivo_detalle    text,
  estado_sunat      app.estado_sunat NOT NULL DEFAULT 'pendiente',
  usuario_id        uuid NOT NULL REFERENCES app.usuario(id),
  UNIQUE (tenant_id, serie, numero),
  CONSTRAINT venta_con_turno CHECK (tipo = '07' OR turno_id IS NOT NULL),
  CONSTRAINT nc_con_referencia CHECK (tipo <> '07' OR (referencia_id IS NOT NULL AND motivo_codigo IS NOT NULL AND motivo_detalle IS NOT NULL)),
  CONSTRAINT total_cuadra CHECK (total = op_gravada + op_exonerada + op_inafecta + igv)
);
CREATE INDEX ON app.comprobante (sede_id, fecha_negocio);

CREATE TABLE app.comprobante_item (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES app.empresa(id),
  comprobante_id  uuid NOT NULL REFERENCES app.comprobante(id),
  producto_id     uuid NOT NULL REFERENCES app.producto(id),
  presentacion_id uuid NOT NULL REFERENCES app.presentacion(id),
  descripcion     text NOT NULL,
  cantidad        integer NOT NULL CHECK (cantidad > 0),   -- en presentaciones
  factor          integer NOT NULL CHECK (factor > 0),     -- copia del factor al vender
  precio_unitario numeric(12,2) NOT NULL,                  -- con IGV si gravado
  afectacion_igv  catalogo.afectacion_igv NOT NULL,
  total           numeric(12,2) NOT NULL
);

-- Asignación FEFO de cada línea: de qué lote salió cada unidad y a qué costo.
-- Es lo que permite que la nota de crédito reponga al MISMO lote.
CREATE TABLE app.comprobante_item_lote (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES app.empresa(id),
  item_id          uuid NOT NULL REFERENCES app.comprobante_item(id),
  lote_id          uuid NOT NULL REFERENCES app.lote(id),
  unidades         integer NOT NULL CHECK (unidades > 0),
  costo_unitario   numeric(14,6) NOT NULL
);

CREATE TABLE app.pago (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES app.empresa(id),
  comprobante_id uuid NOT NULL REFERENCES app.comprobante(id),
  medio          app.medio_pago NOT NULL,
  monto          numeric(12,2) NOT NULL CHECK (monto > 0),
  referencia     text                                  -- n.º de operación Yape/Plin/POS
);

-- ---------------------------------------------------------------- recetas y controlados
CREATE TABLE app.receta (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               uuid NOT NULL REFERENCES app.empresa(id),
  sede_id                 uuid NOT NULL REFERENCES app.sede(id),
  tipo                    app.tipo_receta NOT NULL,
  numero_receta           text,                       -- talonario oficial (especial)
  fecha_emision           date NOT NULL,
  paciente_nombre         text NOT NULL,
  paciente_documento      text,
  paciente_telefono       text,
  diagnostico             text,
  prescriptor_nombre      text NOT NULL,
  prescriptor_colegiatura text NOT NULL,
  adquiriente             text,                       -- quien recoge (especial)
  comprobante_item_id     uuid REFERENCES app.comprobante_item(id),
  registrado_por          uuid NOT NULL REFERENCES app.usuario(id),
  registrado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT especial_completa CHECK (tipo <> 'especial' OR
    (numero_receta IS NOT NULL AND paciente_documento IS NOT NULL AND diagnostico IS NOT NULL AND adquiriente IS NOT NULL))
);

CREATE TABLE app.correlativo_libro (             -- un correlativo por sede y libro (G8)
  tenant_id     uuid NOT NULL REFERENCES app.empresa(id),
  sede_id       uuid NOT NULL REFERENCES app.sede(id),
  libro         catalogo.tipo_fiscalizado NOT NULL,
  ultimo_numero integer NOT NULL DEFAULT 0,
  PRIMARY KEY (sede_id, libro)
);

CREATE TABLE app.dispensacion_controlado (       -- asiento del libro de control
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES app.empresa(id),
  sede_id        uuid NOT NULL REFERENCES app.sede(id),
  libro          catalogo.tipo_fiscalizado NOT NULL,
  correlativo    integer NOT NULL,
  receta_id      uuid NOT NULL REFERENCES app.receta(id),
  producto_id    uuid NOT NULL REFERENCES app.producto(id),
  unidades       integer NOT NULL CHECK (unidades > 0),
  comprobante_id uuid NOT NULL REFERENCES app.comprobante(id),
  fecha          date NOT NULL DEFAULT app.hoy_lima(),
  qf_usuario_id  uuid NOT NULL REFERENCES app.usuario(id),
  UNIQUE (sede_id, libro, correlativo)
);

-- ---------------------------------------------------------------- encargos
CREATE TABLE app.encargo (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES app.empresa(id),
  sede_id          uuid NOT NULL REFERENCES app.sede(id),
  numero           text NOT NULL,
  cliente_id       uuid REFERENCES app.cliente(id),
  telefono         text,
  descripcion      text NOT NULL,
  producto_id      uuid REFERENCES app.producto(id),
  unidades         integer NOT NULL DEFAULT 1 CHECK (unidades > 0),
  estado           app.estado_encargo NOT NULL DEFAULT 'pendiente',
  orden_compra_id  uuid REFERENCES app.orden_compra(id),
  creado_por       uuid NOT NULL REFERENCES app.usuario(id),
  creado_en        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, numero),
  CONSTRAINT con_contacto CHECK (cliente_id IS NOT NULL OR telefono IS NOT NULL)
);

-- ---------------------------------------------------------------- ambiente (temperatura y humedad)
CREATE TABLE app.ambiente (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.empresa(id),
  sede_id   uuid NOT NULL REFERENCES app.sede(id),
  nombre    text NOT NULL,
  t_min numeric(4,1) NOT NULL, t_max numeric(4,1) NOT NULL,
  h_min numeric(4,1) NOT NULL, h_max numeric(4,1) NOT NULL,
  CHECK (t_min < t_max AND h_min < h_max)
);

CREATE TABLE app.registro_ambiental (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES app.empresa(id),
  sede_id            uuid NOT NULL REFERENCES app.sede(id),
  ambiente_id        uuid NOT NULL REFERENCES app.ambiente(id),
  tomado_en          timestamptz NOT NULL DEFAULT now(),
  temperatura        numeric(4,1) NOT NULL,
  humedad            numeric(4,1) NOT NULL,
  fuera_de_rango     boolean NOT NULL,             -- lo calcula el trigger con los límites del ambiente
  accion_correctiva  text,
  usuario_id         uuid NOT NULL REFERENCES app.usuario(id),
  CONSTRAINT accion_si_fuera CHECK (NOT fuera_de_rango OR char_length(btrim(coalesce(accion_correctiva,''))) >= 10)  -- G7
);

-- ---------------------------------------------------------------- conteo, canje, traslado
CREATE TABLE app.conteo (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES app.empresa(id),
  sede_id    uuid NOT NULL REFERENCES app.sede(id),
  creado_por uuid NOT NULL REFERENCES app.usuario(id),
  creado_en  timestamptz NOT NULL DEFAULT now(),
  cerrado_en timestamptz
);
CREATE TABLE app.conteo_item (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES app.empresa(id),
  conteo_id     uuid NOT NULL REFERENCES app.conteo(id),
  lote_id       uuid NOT NULL REFERENCES app.lote(id),
  stock_sistema integer NOT NULL,
  contado       integer CHECK (contado >= 0),
  UNIQUE (conteo_id, lote_id)
);

CREATE TABLE app.canje (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES app.empresa(id),
  sede_id      uuid NOT NULL REFERENCES app.sede(id),
  proveedor_id uuid NOT NULL REFERENCES app.proveedor(id),
  numero_acta  text NOT NULL,
  creado_por   uuid NOT NULL REFERENCES app.usuario(id),
  creado_en    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, numero_acta)
);
CREATE TABLE app.canje_item (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.empresa(id),
  canje_id  uuid NOT NULL REFERENCES app.canje(id),
  lote_id   uuid NOT NULL REFERENCES app.lote(id),
  unidades  integer NOT NULL CHECK (unidades > 0)
);

CREATE TABLE app.traslado (                     -- salida en origen y entrada en destino conservan lote, vencimiento y costo
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES app.empresa(id),
  sede_origen_id  uuid NOT NULL REFERENCES app.sede(id),
  sede_destino_id uuid NOT NULL REFERENCES app.sede(id),
  numero_guia     text NOT NULL,
  enviado_por     uuid NOT NULL REFERENCES app.usuario(id),
  enviado_en      timestamptz NOT NULL DEFAULT now(),
  recibido_por    uuid REFERENCES app.usuario(id),
  recibido_en     timestamptz,
  CHECK (sede_origen_id <> sede_destino_id)
);
CREATE TABLE app.traslado_item (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES app.empresa(id),
  traslado_id    uuid NOT NULL REFERENCES app.traslado(id),
  lote_origen_id uuid NOT NULL REFERENCES app.lote(id),
  lote_destino_id uuid REFERENCES app.lote(id),
  unidades       integer NOT NULL CHECK (unidades > 0)
);

-- ---------------------------------------------------------------- cuentas por pagar
CREATE TABLE app.documento_proveedor (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES app.empresa(id),
  proveedor_id uuid NOT NULL REFERENCES app.proveedor(id),
  tipo         text NOT NULL CHECK (tipo IN ('factura','letra','nota_credito')),
  numero       text NOT NULL,
  emitido_el   date NOT NULL,
  vence_el     date NOT NULL,
  monto        numeric(12,2) NOT NULL,
  UNIQUE (tenant_id, proveedor_id, tipo, numero)
);
CREATE TABLE app.pago_proveedor (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES app.empresa(id),
  documento_id uuid NOT NULL REFERENCES app.documento_proveedor(id),
  pagado_el    date NOT NULL,
  monto        numeric(12,2) NOT NULL CHECK (monto > 0),
  medio        text NOT NULL,
  usuario_id   uuid NOT NULL REFERENCES app.usuario(id)
);

-- ---------------------------------------------------------------- cumplimiento y auditoría
CREATE TABLE app.reporte_observatorio (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES app.empresa(id),
  sede_id       uuid NOT NULL REFERENCES app.sede(id),
  periodo       char(6) NOT NULL CHECK (periodo ~ '^[0-9]{6}$'),   -- AAAAMM
  archivo_ruta  text NOT NULL,
  generado_por  uuid NOT NULL REFERENCES app.usuario(id),
  generado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.bitacora (                     -- solo inserción (G6)
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES app.empresa(id),
  sede_id     uuid REFERENCES app.sede(id),
  actor_tipo  text NOT NULL CHECK (actor_tipo IN ('usuario','soporte','sistema')),
  actor_id    uuid,
  accion      text NOT NULL,                     -- 'ver_paciente','anular','ajuste','acceso_soporte_inicio'...
  entidad     text,
  entidad_id  uuid,
  detalle     jsonb NOT NULL DEFAULT '{}'::jsonb,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.bitacora (tenant_id, creado_en);

-- =============================================================================
-- CONSOLA DEL PROVEEDOR (sin RLS de tenant; rol de base de datos distinto)
-- =============================================================================
CREATE TABLE consola.plan (
  codigo        text PRIMARY KEY,                 -- 'botica','cumplimiento','cadena'
  nombre        text NOT NULL,
  precio        numeric(12,2) NOT NULL,
  por_sede      boolean NOT NULL,
  min_sedes     integer NOT NULL DEFAULT 1,
  max_sedes     integer,                          -- null = sin tope
  max_usuarios  integer,                          -- null = sin tope
  modulos       text[] NOT NULL
);

CREATE TABLE consola.cuenta (
  tenant_id    uuid PRIMARY KEY REFERENCES app.empresa(id),
  plan_codigo  text NOT NULL REFERENCES consola.plan(codigo),
  estado       text NOT NULL CHECK (estado IN ('prueba','activa','morosa','suspendida','cancelada')),
  alta_en      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE consola.medio_pago (               -- nunca el número de tarjeta: token de la pasarela
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES consola.cuenta(tenant_id),
  token_pasarela text NOT NULL,
  marca         text NOT NULL,
  ultimos4      char(4) NOT NULL CHECK (ultimos4 ~ '^[0-9]{4}$'),
  vence_mes     smallint NOT NULL CHECK (vence_mes BETWEEN 1 AND 12),
  vence_anio    smallint NOT NULL
);

CREATE TABLE consola.cobro (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES consola.cuenta(tenant_id),
  periodo     char(6) NOT NULL,
  monto       numeric(12,2) NOT NULL,
  estado      text NOT NULL CHECK (estado IN ('pendiente','pagado','fallido','reintento')),
  intentos    integer NOT NULL DEFAULT 0,
  razon       text,
  UNIQUE (tenant_id, periodo)
);

CREATE TABLE consola.operador (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  email  citext NOT NULL UNIQUE,
  rol    text NOT NULL CHECK (rol IN ('soporte','comercial','catalogo','administrador'))
);

CREATE TABLE consola.acceso_soporte (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operador_id  uuid NOT NULL REFERENCES consola.operador(id),
  tenant_id    uuid NOT NULL REFERENCES consola.cuenta(tenant_id),
  motivo       text NOT NULL,
  detalle      text NOT NULL CHECK (char_length(btrim(detalle)) >= 5),
  autorizado_por_botica boolean NOT NULL CHECK (autorizado_por_botica),
  inicio       timestamptz NOT NULL DEFAULT now(),
  fin          timestamptz
);

-- CRM comercial: prospectos del sitio público, prospección y canal (doc 11)
CREATE TABLE consola.lead (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre          text NOT NULL,
  correo          citext,
  whatsapp        text,
  botica          text,
  ruc             char(11),
  distrito        text,
  sedes           integer,
  sistema_actual  text,
  formulario      text NOT NULL CHECK (formulario IN ('demo','prueba','recurso','contacto','chat','prospeccion','canal')),
  etapa           text NOT NULL DEFAULT 'nuevo' CHECK (etapa IN ('suscriptor','nuevo','contactado','demo_agendada','demo_hecha','prueba','propuesta','ganado','perdido')),
  motivo_perdida  text,
  puntaje         integer NOT NULL DEFAULT 0,
  utm_source text, utm_medium text, utm_campaign text,
  pagina_entrada  text,
  referente       text,
  consiente_comunicaciones boolean NOT NULL DEFAULT false,
  consentimiento_en timestamptz,
  responsable_id  uuid REFERENCES consola.operador(id),
  proximo_paso_el date,
  tenant_id       uuid REFERENCES consola.cuenta(tenant_id),     -- al ganar
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT con_contacto CHECK (correo IS NOT NULL OR whatsapp IS NOT NULL),
  CONSTRAINT perdido_con_motivo CHECK (etapa <> 'perdido' OR motivo_perdida IS NOT NULL),
  CONSTRAINT ganado_con_cuenta CHECK (etapa <> 'ganado' OR tenant_id IS NOT NULL)
);
CREATE TABLE consola.lead_actividad (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id     uuid NOT NULL REFERENCES consola.lead(id),
  tipo        text NOT NULL CHECK (tipo IN ('llamada','whatsapp','correo','demo','nota','cambio_etapa')),
  detalle     text NOT NULL,
  operador_id uuid REFERENCES consola.operador(id),
  creado_en   timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- TRIGGERS DE INTEGRIDAD
-- =============================================================================

-- G2: el stock solo cambia por movimiento. El trigger del movimiento marca la
-- transacción y actualiza el lote; cualquier otro UPDATE del stock se rechaza.
CREATE FUNCTION app.aplicar_movimiento() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_venc date; v_prohibido boolean;
BEGIN
  SELECT l.vencimiento, p.prohibido INTO v_venc, v_prohibido
    FROM app.lote l JOIN app.producto p ON p.id = l.producto_id
   WHERE l.id = NEW.lote_id AND l.tenant_id = NEW.tenant_id AND l.sede_id = NEW.sede_id
     AND l.producto_id = NEW.producto_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El lote % no pertenece al producto, sede o tenant del movimiento', NEW.lote_id;
  END IF;
  IF NEW.tipo = 'venta' AND v_venc < app.hoy_lima() THEN                    -- G4
    RAISE EXCEPTION 'LOTE_VENCIDO: el lote vence el % y no puede salir por venta', v_venc USING ERRCODE = 'P0002';
  END IF;
  IF NEW.tipo = 'venta' AND v_prohibido THEN                                -- G5
    RAISE EXCEPTION 'PRODUCTO_PROHIBIDO' USING ERRCODE = 'P0003';
  END IF;
  PERFORM set_config('app.via_movimiento', 'on', true);
  UPDATE app.lote SET stock = stock + NEW.cantidad WHERE id = NEW.lote_id;   -- el CHECK stock >= 0 cuida G3
  PERFORM set_config('app.via_movimiento', 'off', true);
  RETURN NEW;
END $$;
CREATE TRIGGER movimiento_aplica AFTER INSERT ON app.movimiento_inventario
  FOR EACH ROW EXECUTE FUNCTION app.aplicar_movimiento();

CREATE FUNCTION app.proteger_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.stock <> 0 THEN
    RAISE EXCEPTION 'Un lote nace con stock 0; el ingreso es un movimiento';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.stock IS DISTINCT FROM OLD.stock
     AND coalesce(current_setting('app.via_movimiento', true), 'off') <> 'on' THEN
    RAISE EXCEPTION 'El stock solo cambia insertando en movimiento_inventario';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.vencimiento, NEW.numero, NEW.producto_id, NEW.sede_id)
       IS DISTINCT FROM (OLD.vencimiento, OLD.numero, OLD.producto_id, OLD.sede_id) THEN
    RAISE EXCEPTION 'Lote, vencimiento, producto y sede de un lote no se editan';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lote_protegido BEFORE INSERT OR UPDATE ON app.lote
  FOR EACH ROW EXECUTE FUNCTION app.proteger_stock();

-- G6: solo inserción
CREATE FUNCTION app.solo_insercion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% es de solo inserción', TG_TABLE_NAME; END $$;
CREATE TRIGGER movimiento_inmutable BEFORE UPDATE OR DELETE ON app.movimiento_inventario
  FOR EACH ROW EXECUTE FUNCTION app.solo_insercion();
CREATE TRIGGER bitacora_inmutable BEFORE UPDATE OR DELETE ON app.bitacora
  FOR EACH ROW EXECUTE FUNCTION app.solo_insercion();

-- G5: un producto prohibido en el maestro no se da de alta
CREATE FUNCTION app.validar_alta_producto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.producto_maestro_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM catalogo.producto_maestro m WHERE m.id = NEW.producto_maestro_id AND m.prohibido) THEN
    RAISE EXCEPTION 'PRODUCTO_PROHIBIDO: no se puede dar de alta' USING ERRCODE = 'P0003';
  END IF;
  IF NEW.prohibido THEN
    RAISE EXCEPTION 'PRODUCTO_PROHIBIDO: no se puede dar de alta' USING ERRCODE = 'P0003';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER producto_alta BEFORE INSERT ON app.producto
  FOR EACH ROW EXECUTE FUNCTION app.validar_alta_producto();

-- G7: fuera de rango calculado contra los límites del ambiente
CREATE FUNCTION app.calcular_rango() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a app.ambiente;
BEGIN
  SELECT * INTO a FROM app.ambiente WHERE id = NEW.ambiente_id AND sede_id = NEW.sede_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ambiente % no pertenece a la sede', NEW.ambiente_id; END IF;
  NEW.fuera_de_rango := NEW.temperatura < a.t_min OR NEW.temperatura > a.t_max
                     OR NEW.humedad < a.h_min OR NEW.humedad > a.h_max;
  RETURN NEW;
END $$;
CREATE TRIGGER registro_rango BEFORE INSERT ON app.registro_ambiental
  FOR EACH ROW EXECUTE FUNCTION app.calcular_rango();
CREATE TRIGGER registro_ambiental_inmutable BEFORE UPDATE OR DELETE ON app.registro_ambiental
  FOR EACH ROW EXECUTE FUNCTION app.solo_insercion();

-- Receta especial: vigencia de tres días desde su emisión (DS 023-2001-SA)
CREATE FUNCTION app.validar_dispensacion() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r app.receta;
BEGIN
  SELECT * INTO r FROM app.receta WHERE id = NEW.receta_id;
  IF r.tipo <> 'especial' THEN RAISE EXCEPTION 'Un controlado exige receta especial'; END IF;
  IF NEW.fecha - r.fecha_emision > 3 OR NEW.fecha < r.fecha_emision THEN
    RAISE EXCEPTION 'RECETA_VENCIDA: emitida el %, dispensada el %', r.fecha_emision, NEW.fecha USING ERRCODE = 'P0004';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER dispensacion_valida BEFORE INSERT ON app.dispensacion_controlado
  FOR EACH ROW EXECUTE FUNCTION app.validar_dispensacion();

-- =============================================================================
-- FUNCIONES DE DOMINIO
-- =============================================================================

-- FEFO: asigna unidades a los lotes vigentes de la sede de operación, del que
-- vence primero al siguiente. Bloquea las filas (FOR UPDATE): dos cajas no
-- pueden vender las mismas unidades. Lanza STOCK_INSUFICIENTE si no alcanza.
-- «Vigente» = vencimiento >= hoy (Lima). El día del vencimiento todavía se vende.
CREATE FUNCTION app.fefo_asignar(p_producto uuid, p_unidades integer)
RETURNS TABLE (lote_id uuid, unidades integer, costo_unitario numeric)
LANGUAGE plpgsql AS $$
DECLARE r record; v_falta integer := p_unidades;
BEGIN
  IF p_unidades IS NULL OR p_unidades <= 0 THEN
    RAISE EXCEPTION 'unidades debe ser mayor que cero';
  END IF;
  FOR r IN
    SELECT l.id, l.stock, l.costo_unitario
      FROM app.lote l
     WHERE l.producto_id = p_producto
       AND l.sede_id = app.sede_actual()
       AND l.vencimiento >= app.hoy_lima()
       AND l.stock > 0
     ORDER BY l.vencimiento, l.creado_en, l.id
     FOR UPDATE
  LOOP
    EXIT WHEN v_falta = 0;
    lote_id := r.id;
    unidades := least(r.stock, v_falta);
    costo_unitario := r.costo_unitario;
    v_falta := v_falta - unidades;
    RETURN NEXT;
  END LOOP;
  IF v_falta > 0 THEN
    RAISE EXCEPTION 'STOCK_INSUFICIENTE: faltan % unidades', v_falta USING ERRCODE = 'P0001';
  END IF;
END $$;

-- Siguiente número de una serie, sin huecos: la fila queda bloqueada hasta el COMMIT.
CREATE FUNCTION app.siguiente_numero(p_serie char(4)) RETURNS integer
LANGUAGE sql AS $$
  UPDATE app.serie SET ultimo_numero = ultimo_numero + 1
   WHERE tenant_id = app.tenant_actual() AND serie = p_serie AND sede_id = app.sede_actual()
  RETURNING ultimo_numero
$$;

CREATE FUNCTION app.siguiente_correlativo_libro(p_libro catalogo.tipo_fiscalizado) RETURNS integer
LANGUAGE sql AS $$
  INSERT INTO app.correlativo_libro (tenant_id, sede_id, libro, ultimo_numero)
  VALUES (app.tenant_actual(), app.sede_actual(), p_libro, 1)
  ON CONFLICT (sede_id, libro) DO UPDATE SET ultimo_numero = app.correlativo_libro.ultimo_numero + 1
  RETURNING ultimo_numero
$$;

-- Semáforo del 30 %: por principio activo del listado esencial del que la sede
-- ofrece marca, unidades de genérico sobre el total y unidades que faltan.
-- Se calcula siempre desde los lotes: ningún agregado guardado.
CREATE VIEW app.v_semaforo_genericos WITH (security_invoker = true) AS
WITH stock AS (
  SELECT l.sede_id, m.principio_activo_id, m.es_generico, sum(l.stock) AS unidades
    FROM app.lote l
    JOIN app.producto p ON p.id = l.producto_id
    JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
   WHERE l.vencimiento >= app.hoy_lima()
   GROUP BY 1, 2, 3
)
SELECT s.sede_id, pa.nombre AS principio_activo,
       coalesce(sum(s.unidades) FILTER (WHERE s.es_generico), 0)     AS genericos,
       coalesce(sum(s.unidades) FILTER (WHERE NOT s.es_generico), 0) AS marca,
       round(coalesce(sum(s.unidades) FILTER (WHERE s.es_generico), 0)::numeric
             / nullif(sum(s.unidades), 0), 4)                         AS cobertura,
       greatest(0, ceil((0.30 * coalesce(sum(s.unidades) FILTER (WHERE NOT s.es_generico), 0)
             - 0.70 * coalesce(sum(s.unidades) FILTER (WHERE s.es_generico), 0)) / 0.70))::integer AS faltan
  FROM stock s JOIN catalogo.principio_activo pa ON pa.id = s.principio_activo_id
 WHERE pa.en_listado_esencial
 GROUP BY s.sede_id, pa.nombre
HAVING coalesce(sum(s.unidades) FILTER (WHERE NOT s.es_generico), 0) > 0;

-- Receta con datos de paciente enmascarados para roles sin permiso.
CREATE VIEW app.v_receta_enmascarada WITH (security_invoker = true) AS
SELECT id, tenant_id, sede_id, tipo, numero_receta, fecha_emision,
       regexp_replace(paciente_nombre, '(\S)\S*', '\1·', 'g') AS paciente_nombre,
       '········'::text AS paciente_documento,
       NULL::text AS paciente_telefono, NULL::text AS diagnostico,
       prescriptor_nombre, prescriptor_colegiatura, registrado_en
  FROM app.receta;

-- =============================================================================
-- ROW LEVEL SECURITY (G1)
-- =============================================================================
DO $$
DECLARE t text;
  -- tablas con tenant y SEDE
  con_sede text[] := ARRAY['lote','movimiento_inventario','orden_compra','recepcion','turno_caja',
    'egreso_caja','serie','comprobante','receta','correlativo_libro','dispensacion_controlado','encargo',
    'ambiente','registro_ambiental','conteo','canje','reporte_observatorio','producto_sede'];
  -- tablas con tenant, sin sede propia
  solo_tenant text[] := ARRAY['usuario','usuario_sede','producto','presentacion','proveedor','alias_proveedor',
    'orden_compra_item','recepcion_item','cliente','consentimiento','tratamiento_cliente','arqueo_linea',
    'comprobante_item','comprobante_item_lote','pago','conteo_item','canje_item','traslado_item',
    'documento_proveedor','pago_proveedor','bitacora'];
BEGIN
  FOREACH t IN ARRAY con_sede LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY aislamiento ON app.%I
      USING (tenant_id = (SELECT app.tenant_actual()) AND sede_id = ANY (app.sedes_visibles()))
      WITH CHECK (tenant_id = (SELECT app.tenant_actual()) AND sede_id = (SELECT app.sede_actual()))$p$, t);
  END LOOP;
  FOREACH t IN ARRAY solo_tenant LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY aislamiento ON app.%I
      USING (tenant_id = (SELECT app.tenant_actual()))
      WITH CHECK (tenant_id = (SELECT app.tenant_actual()))$p$, t);
  END LOOP;
END $$;

-- empresa y sede: el tenant solo se ve a sí mismo
ALTER TABLE app.empresa ENABLE ROW LEVEL SECURITY;  ALTER TABLE app.empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON app.empresa USING (id = (SELECT app.tenant_actual()));
ALTER TABLE app.sede ENABLE ROW LEVEL SECURITY;     ALTER TABLE app.sede FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON app.sede USING (tenant_id = (SELECT app.tenant_actual()))
  WITH CHECK (tenant_id = (SELECT app.tenant_actual()));

-- traslado: visible desde origen o destino
ALTER TABLE app.traslado ENABLE ROW LEVEL SECURITY; ALTER TABLE app.traslado FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON app.traslado
  USING (tenant_id = (SELECT app.tenant_actual())
         AND (sede_origen_id = ANY (app.sedes_visibles()) OR sede_destino_id = ANY (app.sedes_visibles())))
  WITH CHECK (tenant_id = (SELECT app.tenant_actual()));

-- =============================================================================
-- PERMISOS DE BASE DE DATOS
-- =============================================================================
GRANT USAGE ON SCHEMA app, catalogo TO boticapro_app;
GRANT SELECT ON ALL TABLES IN SCHEMA catalogo TO boticapro_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA app TO boticapro_app;
REVOKE UPDATE, DELETE ON app.movimiento_inventario, app.bitacora, app.registro_ambiental FROM boticapro_app;
REVOKE DELETE ON ALL TABLES IN SCHEMA app FROM boticapro_app;    -- nada se borra: se anula o se desactiva
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO boticapro_app;

GRANT USAGE ON SCHEMA consola, catalogo TO boticapro_consola;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA consola, catalogo TO boticapro_consola;
-- La consola NO tiene permisos sobre el esquema app. El acceso de soporte pasa por
-- la API de la botica con una sesión de soporte (ver docs/05).
