-- =============================================================================
-- BoticaPro · Datos de ejemplo para una botica que YA existe.
-- Lo corre `db/ejemplo/cargar.sh`, dentro de una sola transacción: entra todo o nada.
--
-- Llena la botica de quien tenga el correo `correo` (por defecto demo@boticapro.pe) y la consola:
-- catálogo, inventario, tres meses de compras, ventas y caja, clientes, recetas, temperatura…
-- Solo agrega. No borra nada ni cambia usuarios, claves, productos o ventas que ya estén.
-- Lo único que ajusta de lo existente: la cuenta pasa a «activa» y al plan Cadena, para que se
-- vean todas las pantallas. Correrlo dos veces no duplica: la segunda vez avisa y no hace nada.
--
-- TODO ES INVENTADO: personas, DNI, RUC (con dígito verificador inválido), teléfonos, registros
-- sanitarios, códigos del Observatorio y listas de controlados. No sirve para operar de verdad.
-- =============================================================================
\if :{?correo}
\else
  \set correo 'demo@boticapro.pe'
\endif
SELECT set_config('ejemplo.correo', :'correo', true) \gset _
SET LOCAL client_min_messages = notice;

DO $$
DECLARE v_n int; v_tenant uuid;
BEGIN
  IF NOT (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'Este archivo se corre con el administrador de la base (postgres), no con el usuario de la aplicación.';
  END IF;
  SELECT count(*), min(tenant_id::text)::uuid INTO v_n, v_tenant FROM app.usuario WHERE email = current_setting('ejemplo.correo')::citext AND activo;
  IF v_n = 0 THEN RAISE EXCEPTION 'No hay ningún usuario activo con el correo %. No se cambió nada.', current_setting('ejemplo.correo'); END IF;
  IF v_n > 1 THEN RAISE EXCEPTION 'El correo % está en más de una botica. No se cambió nada.', current_setting('ejemplo.correo'); END IF;
  PERFORM set_config('ejemplo.tenant', v_tenant::text, true);
END $$;

SELECT EXISTS (SELECT 1 FROM app.proveedor WHERE tenant_id = current_setting('ejemplo.tenant')::uuid AND ruc = '20998811230') AS ya_cargado \gset
\if :ya_cargado
  \echo 'Los datos de ejemplo ya estaban cargados en esta botica: no se cambió nada.'
\else

SELECT setseed(0.2027) \gset _

-- ============================================================================ catálogo nacional
CREATE TEMP TABLE _cat (
  n int, nombre text, dci text, conc text, forma text, lab text, gen boolean, cond text, fisc text, lista text, igv text, frio boolean,
  caja text, factor int, precio numeric, suelta text, precio_suelto numeric, costo numeric,  -- costo: por unidad mínima, sin IGV
  peso numeric, tope int, prov int, dx text) ON COMMIT DROP;
INSERT INTO _cat VALUES
 ( 1,'Paracetamol 500 mg','Paracetamol','500 mg','Tableta','Medifarma',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,12.00,'Tableta',0.20,0.06,16,1200,1,NULL),
 ( 2,'Panadol Forte 500 mg','Paracetamol','500 mg','Tableta','GSK',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,58.00,'Tableta',0.80,0.38,12,800,2,NULL),
 ( 3,'Panadol Antigripal','Paracetamol + fenilefrina','500 mg + 5 mg','Tableta','GSK',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,110.00,'Tableta',1.50,0.78,13,600,2,NULL),
 ( 4,'Ibuprofeno 400 mg','Ibuprofeno','400 mg','Tableta','Portugal',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,18.00,'Tableta',0.30,0.09,12,900,1,NULL),
 ( 5,'Dolo-Neurobión Forte','Diclofenaco + complejo B','50 mg','Tableta','Merck',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 30',30,72.00,'Tableta',2.80,1.55,6,240,2,NULL),
 ( 6,'Naproxeno 550 mg','Naproxeno','550 mg','Tableta','Hersil',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,38.00,'Tableta',0.60,0.21,8,500,1,NULL),
 ( 7,'Apronax 550 mg','Naproxeno','550 mg','Tableta','Bayer',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 40',40,96.00,'Tableta',2.90,1.62,7,360,2,NULL),
 ( 8,'Diclofenaco 50 mg','Diclofenaco','50 mg','Tableta','Portugal',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,15.00,'Tableta',0.30,0.08,6,500,1,NULL),
 ( 9,'Amoxicilina 500 mg','Amoxicilina','500 mg','Cápsula','Medifarma',true,'receta',NULL,NULL,'gravado',false,'Caja x 100',100,35.00,'Cápsula',0.50,0.18,9,900,1,'Faringoamigdalitis aguda'),
 (10,'Amoxil 500 mg','Amoxicilina','500 mg','Cápsula','GSK',false,'receta',NULL,NULL,'gravado',false,'Caja x 50',50,88.00,'Cápsula',2.10,1.12,2,300,2,'Otitis media aguda'),
 (11,'Azitromicina 500 mg','Azitromicina','500 mg','Tableta','Medifarma',true,'receta',NULL,NULL,'gravado',false,'Caja x 3',3,9.50,NULL,NULL,1.10,6,90,1,'Bronquitis aguda'),
 (12,'Ciprofloxacino 500 mg','Ciprofloxacino','500 mg','Tableta','Portugal',true,'receta',NULL,NULL,'gravado',false,'Caja x 100',100,42.00,'Tableta',0.60,0.19,5,500,1,'Infección urinaria'),
 (13,'Clindamicina 300 mg','Clindamicina','300 mg','Cápsula','Genfar',true,'receta',NULL,NULL,'gravado',false,'Caja x 50',50,48.00,'Cápsula',1.20,0.44,3,250,3,'Absceso dental'),
 (14,'Omeprazol 20 mg','Omeprazol','20 mg','Cápsula','Hersil',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,24.00,'Cápsula',0.40,0.11,10,300,1,NULL),
 (15,'Nexium 20 mg','Omeprazol','20 mg','Tableta','AstraZeneca',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 28',28,112.00,'Tableta',4.60,2.60,1,980,2,NULL),
 (16,'Losartán 50 mg','Losartán','50 mg','Tableta','Portugal',true,'receta',NULL,NULL,'gravado',false,'Caja x 30',30,9.00,'Tableta',0.40,0.12,9,900,1,'Hipertensión arterial'),
 (17,'Enalapril 10 mg','Enalapril','10 mg','Tableta','Medifarma',true,'receta',NULL,NULL,'gravado',false,'Caja x 30',30,6.50,'Tableta',0.30,0.08,5,600,1,'Hipertensión arterial'),
 (18,'Amlodipino 5 mg','Amlodipino','5 mg','Tableta','Genfar',true,'receta',NULL,NULL,'gravado',false,'Caja x 30',30,8.00,'Tableta',0.40,0.10,4,450,3,'Hipertensión arterial'),
 (19,'Metformina 850 mg','Metformina','850 mg','Tableta','Hersil',true,'receta',NULL,NULL,'gravado',false,'Caja x 30',30,8.50,'Tableta',0.40,0.13,8,450,1,'Diabetes mellitus tipo 2'),
 (20,'Glucophage 850 mg','Metformina','850 mg','Tableta','Merck',false,'receta',NULL,NULL,'gravado',false,'Caja x 30',30,39.00,NULL,NULL,0.78,1,1260,2,'Diabetes mellitus tipo 2'),
 (21,'Atorvastatina 20 mg','Atorvastatina','20 mg','Tableta','Portugal',true,'receta',NULL,NULL,'gravado',false,'Caja x 30',30,19.00,'Tableta',0.80,0.28,5,450,1,'Hipercolesterolemia'),
 (22,'Lantus 100 UI/ml lapicero 3 ml','Insulina glargina','100 UI/ml','Solución inyectable','Sanofi',false,'receta',NULL,NULL,'exonerado',true,'Lapicero',1,98.00,NULL,NULL,66.00,1,16,2,'Diabetes mellitus tipo 2'),
 (23,'Salbutamol 100 mcg inhalador','Salbutamol','100 mcg/dosis','Aerosol','GSK',true,'receta',NULL,NULL,'gravado',false,'Inhalador',1,16.50,NULL,NULL,8.20,3,36,2,'Asma bronquial'),
 (24,'Prednisona 5 mg','Prednisona','5 mg','Tableta','Hersil',true,'receta',NULL,NULL,'gravado',false,'Caja x 100',100,16.00,'Tableta',0.30,0.08,3,400,1,'Dermatitis alérgica'),
 (25,'Cetirizina 10 mg','Cetirizina','10 mg','Tableta','Medifarma',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,17.00,'Tableta',0.30,0.08,8,600,1,NULL),
 (26,'Loratadina 10 mg','Loratadina','10 mg','Tableta','Hersil',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,15.00,'Tableta',0.30,0.07,6,600,1,NULL),
 (27,'Clorfenamina 4 mg','Clorfenamina','4 mg','Tableta','Medifarma',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,9.00,'Tableta',0.20,0.04,6,600,1,NULL),
 (28,'Gravol 50 mg','Dimenhidrinato','50 mg','Tableta','Genfar',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,92.00,'Tableta',1.30,0.66,5,400,3,NULL),
 (29,'Bismutol suspensión 150 ml','Subsalicilato de bismuto','262 mg/15 ml','Suspensión','Medifarma',false,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,17.50,NULL,NULL,10.20,4,36,3,NULL),
 (30,'Sal de Andrews sobre','Bicarbonato + ácido cítrico','5 g','Polvo','GSK',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 50',50,38.00,'Sobre',1.00,0.52,8,400,2,NULL),
 (31,'Loperamida 2 mg','Loperamida','2 mg','Tableta','Portugal',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,18.00,'Tableta',0.40,0.09,4,400,1,NULL),
 (32,'Ambroxol 30 mg/5 ml jarabe 120 ml','Ambroxol','30 mg/5 ml','Jarabe','Hersil',true,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,8.50,NULL,NULL,3.90,6,48,1,NULL),
 (33,'Dextrometorfano 15 mg/5 ml jarabe 120 ml','Dextrometorfano','15 mg/5 ml','Jarabe','Medifarma',true,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,9.00,NULL,NULL,4.20,5,42,1,NULL),
 (34,'Aciclovir 5 % crema 5 g','Aciclovir','5 %','Crema','Genfar',true,'sin_receta',NULL,NULL,'gravado',false,'Tubo',1,6.50,NULL,NULL,2.60,2,24,3,NULL),
 (35,'Clotrimazol 1 % crema 20 g','Clotrimazol','1 %','Crema','Portugal',true,'sin_receta',NULL,NULL,'gravado',false,'Tubo',1,7.00,NULL,NULL,2.70,4,36,1,NULL),
 (36,'Gentamicina 0.3 % gotas oftálmicas','Gentamicina','0.3 %','Solución oftálmica','Medifarma',true,'receta',NULL,NULL,'gravado',false,'Frasco',1,8.00,NULL,NULL,3.40,2,24,1,'Conjuntivitis bacteriana'),
 (37,'Clonazepam 2 mg','Clonazepam','2 mg','Tableta','Roche',false,'receta_especial','psicotropico','IV-B (ejemplo)','gravado',false,'Caja x 30',30,42.00,NULL,NULL,0.70,2.4,360,2,'Trastorno de ansiedad'),
 (38,'Alprazolam 0.5 mg','Alprazolam','0.5 mg','Tableta','Portugal',true,'receta_especial','psicotropico','IV-B (ejemplo)','gravado',false,'Caja x 30',30,14.00,NULL,NULL,0.18,2.2,300,1,'Trastorno de pánico'),
 (39,'Diazepam 10 mg','Diazepam','10 mg','Tableta','Hersil',true,'receta_especial','psicotropico','IV-B (ejemplo)','gravado',false,'Caja x 20',20,12.00,NULL,NULL,0.20,1.4,200,1,'Contractura muscular severa'),
 (40,'Morfina 10 mg','Morfina','10 mg','Tableta','Genfar',true,'receta_especial','estupefaciente','II-A (ejemplo)','gravado',false,'Caja x 20',20,64.00,NULL,NULL,1.70,0.8,120,3,'Dolor oncológico'),
 (41,'Ácido fólico 0.5 mg','Ácido fólico','0.5 mg','Tableta','Hersil',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,10.00,'Tableta',0.20,0.04,3,500,1,NULL),
 (42,'Sulfato ferroso 300 mg','Sulfato ferroso','300 mg','Tableta','Portugal',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,12.00,'Tableta',0.20,0.05,3,500,1,NULL),
 (43,'Redoxon vitamina C 1 g','Ácido ascórbico','1 g','Tableta efervescente','Bayer',false,'sin_receta',NULL,NULL,'gravado',false,'Tubo x 10',10,19.50,'Tableta',2.20,1.15,6,240,2,NULL),
 (44,'Complejo B jarabe 340 ml','Complejo B',NULL,'Jarabe','Medifarma',false,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,22.00,NULL,NULL,12.40,2,24,3,NULL),
 (45,'Alcohol medicinal 70° 1 L',NULL,NULL,'Solución','Alkofarma',false,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,9.50,NULL,NULL,5.10,6,48,4,NULL),
 (46,'Agua oxigenada 10 vol. 120 ml',NULL,NULL,'Solución','Alkofarma',false,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,3.00,NULL,NULL,1.30,4,48,4,NULL),
 (47,'Algodón hidrófilo 100 g',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Bolsa',1,5.50,NULL,NULL,2.80,4,40,4,NULL),
 (48,'Gasa estéril 10 x 10 cm',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,48.00,'Sobre',0.80,0.30,4,500,4,NULL),
 (49,'Curitas surtidas',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,16.00,'Unidad',0.30,0.08,5,500,4,NULL),
 (50,'Mascarilla quirúrgica 3 pliegues',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 50',50,14.00,'Unidad',0.50,0.14,5,600,4,NULL),
 (51,'Jeringa descartable 5 ml',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Caja x 100',100,32.00,'Unidad',0.60,0.19,5,400,4,NULL),
 (52,'Termómetro digital',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Unidad',1,18.00,NULL,NULL,9.20,1,15,4,NULL),
 (53,'Suero oral sabor fresa 500 ml',NULL,NULL,'Solución','Medifarma',false,'sin_receta',NULL,NULL,'gravado',false,'Frasco',1,7.00,NULL,NULL,3.60,7,60,3,NULL),
 (54,'Protector solar FPS 50 60 ml',NULL,NULL,'Crema','Bayer',false,'sin_receta',NULL,NULL,'gravado',false,'Tubo',1,56.00,NULL,NULL,33.00,2,18,5,NULL),
 (55,'Pañales talla G x 48',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Paquete',1,49.90,NULL,NULL,34.50,2,20,5,NULL),
 (56,'Toallitas húmedas x 100',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Paquete',1,11.50,NULL,NULL,6.70,3,30,5,NULL),
 (57,'Crema para escaldaduras 60 g','Óxido de zinc','40 %','Crema','Bayer',false,'sin_receta',NULL,NULL,'gravado',false,'Tubo',1,27.00,NULL,NULL,15.80,2,20,5,NULL),
 (58,'Preservativos x 3',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Caja',1,7.50,NULL,NULL,3.90,4,48,5,NULL),
 (59,'Prueba de embarazo',NULL,NULL,NULL,'CKF',false,'sin_receta',NULL,NULL,'gravado',false,'Unidad',1,8.00,NULL,NULL,2.90,3,30,5,NULL),
 (60,'Levonorgestrel 1.5 mg','Levonorgestrel','1.5 mg','Tableta','Genfar',true,'sin_receta',NULL,NULL,'gravado',false,'Caja x 1',1,14.00,NULL,NULL,5.80,3,30,3,NULL);

CREATE TEMP TABLE _esencial ON COMMIT DROP AS
SELECT unnest(ARRAY['Paracetamol','Ibuprofeno','Naproxeno','Diclofenaco','Amoxicilina','Azitromicina','Ciprofloxacino','Clindamicina','Omeprazol',
  'Losartán','Enalapril','Amlodipino','Metformina','Atorvastatina','Salbutamol','Prednisona','Cetirizina','Loratadina','Clorfenamina',
  'Aciclovir','Clotrimazol','Ácido fólico','Sulfato ferroso']) AS dci;

INSERT INTO catalogo.principio_activo (nombre, en_listado_esencial)
SELECT DISTINCT c.dci, e.dci IS NOT NULL FROM _cat c LEFT JOIN _esencial e USING (dci) WHERE c.dci IS NOT NULL ON CONFLICT (nombre) DO NOTHING;
INSERT INTO catalogo.laboratorio (nombre) SELECT DISTINCT lab FROM _cat ON CONFLICT (nombre) DO NOTHING;

-- La versión del catálogo se publica como lo haría la consola.
CREATE TEMP TABLE _version ON COMMIT DROP AS
SELECT coalesce(max(numero), 0) + 1 AS numero FROM catalogo.version;
CREATE TEMP TABLE _nuevo ON COMMIT DROP AS
SELECT c.* FROM _cat c WHERE NOT EXISTS (SELECT 1 FROM catalogo.producto_maestro m WHERE lower(m.nombre) = lower(c.nombre));
INSERT INTO catalogo.version (numero, operador_id, nota, cambios, publicado_en)
SELECT v.numero, (SELECT id FROM consola.operador WHERE activo AND rol = 'administrador' ORDER BY email LIMIT 1),
       'Catálogo de ejemplo: medicamentos, material médico y productos prohibidos', (SELECT count(*) + 4 FROM _nuevo), now()
  FROM _version v;
INSERT INTO catalogo.producto_maestro (nombre, principio_activo_id, concentracion, forma_farmaceutica, laboratorio_id, registro_sanitario,
  codigo_oppf, es_generico, condicion_venta, tipo_fiscalizado, lista_fiscalizacion, afectacion_igv, requiere_frio, version, publicado_en)
SELECT c.nombre, p.id, c.conc, c.forma, l.id, CASE WHEN c.gen THEN 'EN-9' ELSE 'EE-9' END || lpad((c.n * 37)::text, 4, '0'),
       CASE WHEN c.dci IS NULL OR c.n IN (13, 34, 44) THEN NULL ELSE 'EJ' || lpad((c.n * 53 + 1200)::text, 5, '0') END,
       c.gen, c.cond::catalogo.condicion_venta, c.fisc::catalogo.tipo_fiscalizado, c.lista, c.igv::catalogo.afectacion_igv, c.frio, v.numero, now()
  FROM _nuevo c CROSS JOIN _version v
  LEFT JOIN catalogo.principio_activo p ON p.nombre = c.dci::citext LEFT JOIN catalogo.laboratorio l ON l.nombre = c.lab::citext;
INSERT INTO catalogo.producto_maestro (nombre, prohibido, motivo_prohibicion, version, publicado_en)
SELECT x.nombre, true, x.motivo, v.numero, now()
  FROM (VALUES ('Galletas surtidas 120 g','RM 734-2025/MINSA: alimentos (salvo agua, electrolitos y regímenes especiales)'),
               ('Gaseosa 500 ml','RM 734-2025/MINSA: bebidas (salvo agua y electrolitos)'),
               ('Cigarrillos x 20','RM 734-2025/MINSA: productos de tabaco'),
               ('Chocolate de leche 100 g','RM 734-2025/MINSA: alimentos (salvo agua, electrolitos y regímenes especiales)')) x(nombre, motivo)
 CROSS JOIN _version v WHERE NOT EXISTS (SELECT 1 FROM catalogo.producto_maestro m WHERE lower(m.nombre) = lower(x.nombre));

-- ============================================================================ la botica: cuenta, sedes y personas
CREATE TEMP TABLE _yo ON COMMIT DROP AS
SELECT u.tenant_id AS tenant, u.hash_clave AS clave, u.id AS demo,
       (SELECT us.sede_id FROM app.usuario_sede us JOIN app.sede s ON s.id = us.sede_id AND s.activa
         WHERE us.usuario_id = u.id ORDER BY s.codigo_anexo_sunat, s.nombre LIMIT 1) AS sede1,
       NULL::uuid AS sede2, NULL::uuid AS dt, NULL::uuid AS qf, NULL::uuid AS admin, NULL::uuid AS dueno,
       NULL::uuid AS caja1, NULL::uuid AS caja2, NULL::uuid AS caja3, false AS sede_nueva
  FROM app.usuario u WHERE u.tenant_id = current_setting('ejemplo.tenant')::uuid AND u.email = current_setting('ejemplo.correo')::citext;
CREATE TEMP TABLE _creado (correo text, rol text) ON COMMIT DROP;

DO $$
DECLARE y _yo; x record; v_id uuid; v_correo text; v_antes text;
BEGIN
  SELECT * INTO y FROM _yo;
  IF y.sede1 IS NULL THEN RAISE EXCEPTION 'Ese usuario no tiene una sede activa. No se cambió nada.'; END IF;
  PERFORM set_config('app.tenant_id', y.tenant::text, true), set_config('app.sede_id', y.sede1::text, true), set_config('app.usuario_id', y.demo::text, true);

  SELECT plan_codigo || ', ' || estado INTO v_antes FROM consola.cuenta WHERE tenant_id = y.tenant;
  RAISE NOTICE 'La cuenta estaba en: %. Pasa a: cadena, activa.', coalesce(v_antes, 'sin cuenta');
  INSERT INTO consola.cuenta (tenant_id, plan_codigo, estado) VALUES (y.tenant, 'cadena', 'activa')
  ON CONFLICT (tenant_id) DO UPDATE SET plan_codigo = 'cadena', estado = 'activa';
  UPDATE consola.cuenta SET alta_en = least(alta_en, now() - interval '5 months') WHERE tenant_id = y.tenant;

  SELECT id INTO y.sede2 FROM app.sede WHERE tenant_id = y.tenant AND activa AND id <> y.sede1 ORDER BY codigo_anexo_sunat, nombre LIMIT 1;
  IF y.sede2 IS NULL THEN
    INSERT INTO app.sede (tenant_id, nombre, direccion, codigo_anexo_sunat)
    VALUES (y.tenant, 'Sucursal Los Olivos', 'Av. Las Palmeras 1240, Los Olivos, Lima', '0001') RETURNING id INTO y.sede2;
    y.sede_nueva := true;
  END IF;
  FOREACH v_id IN ARRAY ARRAY[y.sede1, y.sede2] LOOP
    IF (SELECT count(DISTINCT tipo) FROM app.serie WHERE sede_id = v_id) = 0 THEN PERFORM app.crear_series(v_id); END IF;
    PERFORM set_config('app.sede_id', v_id::text, true);
    IF NOT EXISTS (SELECT 1 FROM app.ambiente WHERE sede_id = v_id) THEN
      INSERT INTO app.ambiente (tenant_id, sede_id, nombre, t_min, t_max, h_min, h_max) VALUES
       (y.tenant, v_id, 'Sala de dispensación', 15, 25, 30, 70), (y.tenant, v_id, 'Almacén', 15, 25, 30, 70),
       (y.tenant, v_id, 'Refrigeración (termolábiles)', 2, 8, 30, 80);
    END IF;
  END LOOP;

  -- Una persona por perfil. Si ya hay alguien con ese rol se usa; si falta, se crea con la misma
  -- clave del usuario de ejemplo. El dueño y el director técnico ven las dos sedes.
  FOR x IN SELECT * FROM (VALUES
      ('caja1','cajero','cajero','Lucía Paredes Rojas','90110021',NULL,1), ('caja2','cajero2','cajero','Marco Huamán Soto','90110022',NULL,1),
      ('caja3','cajero3','cajero','Nadia Quispe León','90110023',NULL,2),
      ('qf','quimico','quimico_farmaceutico','QF. Diego Ponce Rivas','90110024','90481',3),
      ('dt','director','director_tecnico','QF. Rosa Mendoza Luna','90110025','90345',3),
      ('admin','administrador','administrador','Carla Ibáñez Torres','90110026',NULL,1),
      ('dueno','dueno','dueno','Jorge Salazar Vega','90110027',NULL,3)) v(puesto, usuario, rol, nombre, documento, colegiatura, sedes) LOOP
    v_id := NULL;
    IF x.puesto NOT IN ('caja2','caja3') THEN
      SELECT u.id INTO v_id FROM app.usuario u JOIN app.usuario_sede us ON us.usuario_id = u.id AND us.sede_id = y.sede1
       WHERE u.tenant_id = y.tenant AND u.activo AND u.rol = x.rol::app.rol_usuario ORDER BY u.creado_en, u.email LIMIT 1;
    END IF;
    IF v_id IS NULL THEN
      v_correo := x.usuario || '@' || split_part(current_setting('ejemplo.correo'), '@', 2);
      IF EXISTS (SELECT 1 FROM app.usuario WHERE email = v_correo::citext) THEN v_correo := 'ejemplo.' || v_correo; END IF;
      INSERT INTO app.usuario (tenant_id, nombre, documento, email, hash_clave, rol, colegiatura, creado_en)
      VALUES (y.tenant, x.nombre, x.documento, v_correo, y.clave, x.rol::app.rol_usuario, x.colegiatura, now() - interval '100 days') RETURNING id INTO v_id;
      INSERT INTO _creado VALUES (v_correo, x.rol);
      INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id)
      SELECT y.tenant, v_id, s FROM unnest(CASE x.sedes WHEN 1 THEN ARRAY[y.sede1] WHEN 2 THEN ARRAY[y.sede2] ELSE ARRAY[y.sede1, y.sede2] END) s;
    END IF;
    CASE x.puesto WHEN 'caja1' THEN y.caja1 := v_id; WHEN 'caja2' THEN y.caja2 := v_id; WHEN 'caja3' THEN y.caja3 := v_id;
      WHEN 'qf' THEN y.qf := v_id; WHEN 'dt' THEN y.dt := v_id; WHEN 'admin' THEN y.admin := v_id; ELSE y.dueno := v_id; END CASE;
  END LOOP;
  -- La sede nueva necesita quien la dirija, aunque el director técnico ya existiera solo en la otra.
  INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id)
  SELECT y.tenant, u, y.sede2 FROM unnest(ARRAY[y.dt, y.dueno]) u WHERE u <> y.demo ON CONFLICT DO NOTHING;
  UPDATE _yo SET (sede2, dt, qf, admin, dueno, caja1, caja2, caja3, sede_nueva) = (y.sede2, y.dt, y.qf, y.admin, y.dueno, y.caja1, y.caja2, y.caja3, y.sede_nueva);
END $$;

-- ---------------------------------------------------------------- productos y precios
CREATE TEMP TABLE _prod ON COMMIT DROP AS
SELECT c.*, m.id AS maestro, NULL::uuid AS id FROM _cat c
  JOIN LATERAL (SELECT id FROM catalogo.producto_maestro m WHERE lower(m.nombre) = lower(c.nombre) AND NOT m.prohibido ORDER BY id LIMIT 1) m ON true;
INSERT INTO app.producto (tenant_id, producto_maestro_id, nombre, creado_en)
SELECT y.tenant, p.maestro, p.nombre, now() - interval '100 days' FROM _prod p CROSS JOIN _yo y ON CONFLICT (tenant_id, producto_maestro_id) DO NOTHING;
UPDATE _prod p SET id = a.id FROM app.producto a, _yo y WHERE a.tenant_id = y.tenant AND a.producto_maestro_id = p.maestro;
DELETE FROM _prod p USING app.producto a WHERE a.id = p.id AND (a.prohibido OR NOT a.activo);
INSERT INTO app.presentacion (tenant_id, producto_id, nombre, factor, codigo_barras, precio)
SELECT y.tenant, p.id, v.nombre, v.factor, v.barras, v.precio
  FROM _prod p CROSS JOIN _yo y
 CROSS JOIN LATERAL (VALUES (p.caja, p.factor, '779900' || lpad((p.n * 1013)::text, 7, '0'), p.precio), (p.suelta, 1, NULL, p.precio_suelto)) v(nombre, factor, barras, precio)
 WHERE v.nombre IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app.presentacion q WHERE q.producto_id = p.id) ON CONFLICT DO NOTHING;
INSERT INTO app.producto_sede (tenant_id, producto_id, sede_id, punto_reposicion)
SELECT y.tenant, p.id, s.id, ceil(p.tope * s.parte * 0.4) FROM _prod p CROSS JOIN _yo y
 CROSS JOIN LATERAL (VALUES (y.sede1, 1.0), (y.sede2, 0.6)) s(id, parte) ON CONFLICT DO NOTHING;
CREATE TEMP TABLE _venta_de ON COMMIT DROP AS   -- con qué frecuencia sale cada producto
SELECT p.*, sum(peso) OVER (ORDER BY n) - peso AS desde, sum(peso) OVER (ORDER BY n) AS hasta FROM _prod p;

-- ---------------------------------------------------------------- droguerías
CREATE TEMP TABLE _prov (n int, id uuid, dias int) ON COMMIT DROP;
WITH x AS (
  INSERT INTO app.proveedor (tenant_id, ruc, razon_social, telefono, dias_credito)
  SELECT y.tenant, v.ruc, v.nombre, v.telefono, v.dias FROM _yo y CROSS JOIN (VALUES
   ('20998811230','Droguería Andina del Norte S.A.C.','01 555 0110',30), ('20998811311','Distribuidora Médica Pacífico S.A.C.','01 555 0120',45),
   ('20998811401','Química Farmacéutica del Sur S.A.','01 555 0130',30), ('20998811591','Insumos Médicos San Gabriel E.I.R.L.','01 555 0140',15),
   ('20998811671','Cuidado y Salud Lima S.A.C.','01 555 0150',15)) v(ruc, nombre, telefono, dias)
  RETURNING id, ruc, dias_credito)
INSERT INTO _prov SELECT row_number() OVER (ORDER BY ruc), id, dias_credito FROM x;
INSERT INTO app.alias_proveedor (tenant_id, proveedor_id, descripcion, producto_id, factor)
SELECT y.tenant, v.id, upper(unaccent(p.nombre)) || ' ' || upper(p.caja), p.id, p.factor FROM _prod p JOIN _prov v ON v.n = p.prov CROSS JOIN _yo y ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- clientes
-- Los DNI empiezan en 90: ese rango no lo tiene nadie. Los teléfonos 900 000 1xx tampoco.
CREATE TEMP TABLE _cli (n int, id uuid, doc text, nombre text, grupo text, limite numeric) ON COMMIT DROP;
WITH x AS (
  SELECT n, nombre, CASE WHEN n <= 24 THEN 'frecuente' WHEN n <= 31 THEN 'dormido' WHEN n <= 38 THEN 'recompra' WHEN n <= 42 THEN 'credito' ELSE 'ruc' END AS grupo
    FROM unnest(ARRAY['Ana Flores Quispe','Bruno Castillo Ramos','Carmen Huerta Díaz','Daniel Rojas Medina','Elsa Mamani Condori','Fidel Vargas Peña',
      'Gina Torres Salas','Hugo Chávez Ríos','Inés Cárdenas Vela','Javier Gutiérrez Lara','Karina Espinoza Poma','Luis Paredes Vega','Milagros Soto Arias',
      'Néstor Campos Tello','Olga Reátegui Pinedo','Pedro Aguilar Núñez','Rosa Quispe Ayala','Santiago Loayza Cruz','Teresa Bravo Molina','Ulises Palomino Rey',
      'Vanessa Yupanqui Lazo','Walter Zegarra Pino','Ximena Cabrera Solís','Yolanda Ticona Apaza',
      'Alberto Núñez Farfán','Beatriz Olivera Rengifo','César Montoya Silva','Diana Villar Meza','Emilio Rosales Tapia','Fabiola Cornejo Ruiz','Gustavo Prado León',
      'Hilda Barrientos Oré','Ismael Tafur Rivera','Julia Alarcón Benites','Kevin Morales Ccori','Leonor Pacheco Mejía','Manuel Sifuentes Haro','Norma Calderón Ureta',
      'Óscar Benavides Luna','Patricia Delgado Roca','Raúl Escobar Nina','Sonia Málaga Tueros',
      'Policlínico Santa Lucía S.A.C.','Colegio Los Jazmines E.I.R.L.','Centro Dental Sonríe S.A.C.','Residencial Los Abuelos S.R.L.','Gimnasio Fuerza Norte S.A.C.']) WITH ORDINALITY t(nombre, n)), y2 AS (
  INSERT INTO app.cliente (tenant_id, tipo_documento, numero_documento, nombre, telefono, limite_credito, cumpleanos, creado_en)
  SELECT y.tenant, CASE x.grupo WHEN 'ruc' THEN 'RUC' ELSE 'DNI' END,
         CASE x.grupo WHEN 'ruc' THEN (ARRAY['20998822010','20998822100','20998822281','20998822360','20998822442'])[x.n - 42] ELSE (90120000 + x.n * 137)::text END,
         x.nombre, '9000001' || lpad(x.n::text, 2, '0'), CASE x.grupo WHEN 'credito' THEN 200 + x.n % 4 * 100 ELSE 0 END,
         -- Cuatro cumplen este mes y cuatro el que viene; los demás, repartidos.
         CASE WHEN x.n IN (2, 9, 17, 23) THEN to_char(app.hoy_lima(), 'MM-') || lpad((x.n + 4)::text, 2, '0')
              WHEN x.n IN (4, 12, 19, 21) THEN to_char(app.hoy_lima() + interval '1 month', 'MM-') || lpad((x.n + 3)::text, 2, '0')
              WHEN x.grupo = 'ruc' OR x.n % 6 = 5 THEN NULL
              ELSE lpad((x.n % 12 + 1)::text, 2, '0') || '-' || lpad((x.n * 7 % 28 + 1)::text, 2, '0') END,
         now() - (100 + x.n) * interval '1 day'
    FROM x CROSS JOIN _yo y ON CONFLICT DO NOTHING RETURNING id, nombre, numero_documento, limite_credito)
INSERT INTO _cli SELECT x.n, y2.id, y2.numero_documento, y2.nombre, x.grupo, y2.limite_credito FROM x JOIN y2 USING (nombre);
INSERT INTO app.consentimiento (tenant_id, cliente_id, finalidad, usuario_id, otorgado_en)
SELECT y.tenant, c.id, 'promociones_whatsapp', y.caja1, now() - (95 + c.n) * interval '1 day' FROM _cli c CROSS JOIN _yo y
 WHERE c.grupo <> 'ruc' AND (c.grupo IN ('dormido', 'recompra') OR c.n % 4 <> 0 OR c.n IN (2, 9, 17, 23));
INSERT INTO app.tratamiento_cliente (tenant_id, cliente_id, producto_id, descripcion, creado_por, creado_en)
SELECT y.tenant, c.id, p.id, t.toma, y.dt, now() - interval '85 days'
  FROM (VALUES (32,16,'Losartán 50 mg, una al día'), (33,19,'Metformina 850 mg, con el almuerzo y la cena'), (34,17,'Enalapril 10 mg, una cada 12 horas'),
               (35,23,'Salbutamol, dos inhalaciones si hay crisis'), (36,21,'Atorvastatina 20 mg, una por la noche'), (37,18,'Amlodipino 5 mg, una al día'),
               (38,19,'Metformina 850 mg, una al día'), (1,16,'Losartán 50 mg, una al día'), (5,14,'Omeprazol 20 mg, en ayunas'), (12,21,'Atorvastatina 20 mg, una por la noche')) t(cli, prod, toma)
  JOIN _cli c ON c.n = t.cli LEFT JOIN _prod p ON p.n = t.prod CROSS JOIN _yo y;

-- ============================================================================ tres meses de trabajo, día por día
-- El número que sigue de un documento interno: OC-00001, E-00001…
CREATE FUNCTION pg_temp.codigo(p_prefijo text, p_tabla text, p_columna text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  EXECUTE format('SELECT coalesce(max(substr(%1$I, %2$s)::int), 0) + 1 FROM app.%3$I WHERE tenant_id = $1 AND %1$I ~ $2', p_columna, length(p_prefijo) + 1, p_tabla)
    INTO n USING app.tenant_actual(), '^' || p_prefijo || '[0-9]{1,9}$';
  RETURN p_prefijo || lpad(n::text, 5, '0');
END $$;
CREATE FUNCTION pg_temp.hora(p_dia date, p_hora interval) RETURNS timestamptz LANGUAGE sql AS $$
  SELECT least(now(), (p_dia + p_hora) AT TIME ZONE 'America/Lima') $$;
-- El último día de un mes: así vienen los vencimientos en el envase.
CREATE FUNCTION pg_temp.fin_de_mes(p_dia date) RETURNS date LANGUAGE sql AS $$
  SELECT (date_trunc('month', p_dia) + interval '1 month - 1 day')::date $$;
CREATE FUNCTION pg_temp.mover(p_lote uuid, p_tipo app.tipo_movimiento, p_cantidad int, p_doc text, p_id uuid, p_motivo text, p_usuario uuid, p_en timestamptz)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo, documento_id, motivo, usuario_id, creado_en)
  SELECT tenant_id, sede_id, id, producto_id, p_tipo, p_cantidad, costo_unitario, p_doc, p_id, p_motivo, p_usuario, p_en FROM app.lote WHERE id = p_lote $$;
CREATE FUNCTION pg_temp.anotar(p_accion text, p_entidad text, p_id uuid, p_detalle jsonb, p_usuario uuid, p_en timestamptz)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO app.bitacora (tenant_id, sede_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle, creado_en)
  VALUES (app.tenant_actual(), app.sede_actual(), 'usuario', p_usuario, p_accion, p_entidad, p_id, p_detalle, p_en) $$;

-- Los lotes que ya estaban no se tocan: las ventas de ejemplo salen solo de los lotes de ejemplo.
CREATE TEMP TABLE _ajeno ON COMMIT DROP AS SELECT id FROM app.lote WHERE tenant_id = (SELECT tenant FROM _yo);
CREATE FUNCTION pg_temp.fefo(p_producto uuid, p_unidades int) RETURNS TABLE (lote_id uuid, unidades int, costo_unitario numeric) LANGUAGE sql AS $$
  SELECT id, least(stock, p_unidades - antes)::int, costo
    FROM (SELECT o.id, o.stock, o.costo_unitario AS costo, sum(o.stock) OVER (ORDER BY o.vencimiento, o.creado_en, o.id) - o.stock AS antes
            FROM app.lote o WHERE o.producto_id = p_producto AND o.sede_id = app.sede_actual() AND o.vencimiento >= app.hoy_lima() AND o.stock > 0
             AND NOT EXISTS (SELECT 1 FROM _ajeno a WHERE a.id = o.id)) x WHERE antes < p_unidades $$;

CREATE TEMP TABLE _carro (producto uuid, presentacion uuid, descripcion text, cantidad int, factor int, precio numeric, igv catalogo.afectacion_igv,
                          total numeric, cond text, fisc catalogo.tipo_fiscalizado, dx text) ON COMMIT DROP;

DO $$
DECLARE
  y _yo; hoy constant date := app.hoy_lima(); d int; v_sede uuid; k int; v_dia date; v_parte numeric;
  p record; pv record; l record; c _cli; f _carro; carro _carro[]; v_ids uuid[];
  v_orden uuid; v_rec uuid; v_lote uuid; v_doc uuid; v_turno uuid; v_comp uuid; v_nota uuid; v_item uuid; v_item2 uuid; v_receta uuid; v_tras uuid; v_canje uuid; v_conteo uuid;
  v_cajero uuid; v_quien uuid; v_serie char(4); v_tipo app.tipo_comprobante; v_medio app.medio_pago; v_num text; v_fact text; v_ref text; v_ref2 numeric;
  v_en timestamptz; v_ini timestamptz; v_total numeric; v_grav numeric; v_base numeric; v_saldo numeric; v_exo numeric; v_deuda numeric; v_dif numeric;
  v_hay int; v_pide int; v_lineas int; v_ventas int; v_cant int; r float8; v_max numeric; n_lote int := 4100; n_doc int := 2310; n_rec int := 5200;
  medicos constant text[] := ARRAY['Dr. Andrés Villalobos Rey','Dra. Mónica Salcedo Ruiz','Dr. Iván Cáceres Polo','Dra. Lourdes Aliaga Vera','Dr. Renzo Pizarro Gil'];
BEGIN
  SELECT * INTO y FROM _yo; SELECT max(hasta) INTO v_max FROM _venta_de;
  PERFORM set_config('app.tenant_id', y.tenant::text, true), set_config('app.usuario_id', y.dt::text, true);

  -- Con qué empezó cada sede. Lo que casi no se vende trae un lote que vence pronto; tres, uno ya vencido.
  FOR k IN 1..2 LOOP
    v_sede := CASE k WHEN 1 THEN y.sede1 ELSE y.sede2 END; v_parte := CASE k WHEN 1 THEN 1.0 ELSE 0.6 END;
    PERFORM set_config('app.sede_id', v_sede::text, true);
    FOR p IN SELECT * FROM _prod ORDER BY n LOOP
      FOR l IN SELECT * FROM (VALUES
          (CASE WHEN p.n IN (10, 22, 34, 44, 52, 54) THEN hoy + 18 + p.n % 7 * 6 ELSE pg_temp.fin_de_mes(hoy + 250 + (p.n * 41) % 400) END, 1.0::numeric),
          (CASE WHEN p.n IN (9, 29, 41) AND k = 1 THEN hoy - 6 - p.n % 5 WHEN p.n = 32 AND k = 1 THEN hoy - 24 WHEN p.n = 26 AND k = 2 THEN hoy - 9 END, 0.08)) v(vence, cuanto) WHERE vence IS NOT NULL LOOP
        n_lote := n_lote + 7;
        INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario, creado_en)
        VALUES (y.tenant, v_sede, p.id, upper(left(unaccent(p.lab), 2)) || '-' || n_lote, l.vence, round(p.costo * 0.96, 4), now() - interval '95 days') RETURNING id INTO v_lote;
        PERFORM pg_temp.mover(v_lote, 'ingreso_inicial', greatest(2, ceil(p.tope * v_parte * l.cuanto)::int), NULL, NULL, 'Inventario inicial', y.dt, pg_temp.hora(hoy - 95, '09:00'));
      END LOOP;
    END LOOP;
  END LOOP;

  FOR d IN REVERSE 90..0 LOOP
   v_dia := hoy - d;
   FOR k IN 1..2 LOOP
    v_sede := CASE k WHEN 1 THEN y.sede1 ELSE y.sede2 END; v_parte := CASE k WHEN 1 THEN 1.0 ELSE 0.6 END;
    PERFORM set_config('app.sede_id', v_sede::text, true);

    -- ------------------------------------------------ llega mercadería: cada nueve días, lo que faltaba
    IF d >= 4 AND d % 9 = (CASE k WHEN 1 THEN 4 ELSE 7 END) THEN
      FOR pv IN SELECT * FROM _prov ORDER BY n LOOP
        v_orden := NULL; v_base := 0;
        FOR p IN SELECT q.*, s.hay FROM _prod q CROSS JOIN LATERAL (SELECT coalesce(sum(stock), 0)::int AS hay FROM app.lote o
                    WHERE o.sede_id = v_sede AND o.producto_id = q.id AND o.vencimiento >= hoy AND o.id NOT IN (SELECT id FROM _ajeno)) s
                  WHERE q.prov = pv.n AND (s.hay < q.tope * v_parte * 0.55 OR (d < 10 AND q.n IN (10, 13, 28, 34, 44, 54))) ORDER BY q.n LOOP
          IF v_orden IS NULL THEN
            n_doc := n_doc + 13; v_fact := 'F00' || pv.n || '-' || lpad(n_doc::text, 7, '0');
            INSERT INTO app.orden_compra (tenant_id, sede_id, numero, proveedor_id, estado, creado_por, creado_en)
            VALUES (y.tenant, v_sede, pg_temp.codigo('OC-', 'orden_compra', 'numero'), pv.id, 'recibida', CASE k WHEN 1 THEN y.admin ELSE y.dt END, pg_temp.hora(v_dia - 2, '16:20')) RETURNING id INTO v_orden;
            INSERT INTO app.recepcion (tenant_id, sede_id, proveedor_id, orden_compra_id, documento_proveedor, desde_xml, recibido_por, confirmado_en)
            VALUES (y.tenant, v_sede, pv.id, v_orden, v_fact, pv.n <= 2, y.dt, pg_temp.hora(v_dia, '07:40')) RETURNING id INTO v_rec;
          END IF;
          v_pide := greatest(1, ceil((p.tope * v_parte * 1.15 - p.hay) / p.factor)::int) * p.factor; n_lote := n_lote + 3;
          INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario, creado_en)
          VALUES (y.tenant, v_sede, p.id, upper(left(unaccent(p.lab), 2)) || '-' || n_lote, -- Lo último que llegó de estos seis vino con el vencimiento cerca: se ve en «por vencer».
                  CASE WHEN d < 10 AND p.n IN (10, 13, 28, 34, 44, 54) THEN hoy + 14 + p.n % 9 * 5 ELSE pg_temp.fin_de_mes(hoy + 300 + (random() * 420)::int) END,
                  round((p.costo * (0.97 + random() * 0.07))::numeric, 4), pg_temp.hora(v_dia, '07:40')) RETURNING id, costo_unitario * v_pide INTO v_lote, v_total;
          v_base := v_base + v_total;
          INSERT INTO app.orden_compra_item (tenant_id, orden_compra_id, producto_id, unidades, costo_estimado) VALUES (y.tenant, v_orden, p.id, v_pide, p.costo);
          INSERT INTO app.recepcion_item (tenant_id, recepcion_id, descripcion_origen, producto_id, lote_numero, vencimiento, unidades, costo_unitario, lote_id, cantidad_origen, costo_origen)
          SELECT y.tenant, v_rec, upper(unaccent(p.nombre)) || ' ' || upper(p.caja), p.id, numero, vencimiento, v_pide, costo_unitario, id, v_pide / p.factor, costo_unitario * p.factor FROM app.lote WHERE id = v_lote;
          PERFORM pg_temp.mover(v_lote, 'ingreso_compra', v_pide, 'recepcion', v_rec, 'Compra ' || v_fact, y.dt, pg_temp.hora(v_dia, '07:40'));
        END LOOP;
        IF v_orden IS NOT NULL THEN
          v_total := round(v_base * 1.18, 2);
          INSERT INTO app.documento_proveedor (tenant_id, proveedor_id, tipo, numero, emitido_el, vence_el, monto)
          VALUES (y.tenant, pv.id, 'factura', v_fact, v_dia, v_dia + pv.dias, v_total) RETURNING id INTO v_doc;
          -- Se paga al vencer; una de la quinta droguería quedó atrasada y otra tiene un pago a cuenta.
          IF v_dia + pv.dias < hoy - 5 OR (v_dia + pv.dias < hoy AND pv.n < 4) THEN
            INSERT INTO app.pago_proveedor (tenant_id, documento_id, pagado_el, monto, medio, usuario_id) VALUES (y.tenant, v_doc, v_dia + pv.dias - 1, v_total, 'Transferencia', y.dueno);
          ELSIF pv.n = 1 THEN
            INSERT INTO app.pago_proveedor (tenant_id, documento_id, pagado_el, monto, medio, usuario_id) VALUES (y.tenant, v_doc, least(hoy, v_dia + 3), round(v_total * 0.4, 2), 'Transferencia', y.dueno);
          END IF;
        END IF;
      END LOOP;
    END IF;

    -- ------------------------------------------------ se abre la caja
    v_cajero := CASE WHEN k = 2 THEN y.caja3 WHEN d % 3 = 1 THEN y.caja2 ELSE y.caja1 END;
    v_turno := NULL; v_ini := (v_dia + time '08:05') AT TIME ZONE 'America/Lima';
    IF d = 0 THEN  -- hoy: si alguien ya abrió la caja se sigue en ese turno; si es muy temprano, desde hace un rato
      v_ini := greatest(v_dia::timestamp AT TIME ZONE 'America/Lima', least(v_ini, now() - interval '100 minutes'));
      SELECT id, abierto_por INTO v_turno, v_quien FROM app.turno_caja WHERE sede_id = v_sede AND estado = 'abierto' ORDER BY abierto_en DESC LIMIT 1;
    END IF;
    IF v_turno IS NULL THEN
      INSERT INTO app.turno_caja (tenant_id, sede_id, estado, monto_inicial, abierto_por, abierto_en, cerrado_por, cerrado_en)
      VALUES (y.tenant, v_sede, CASE d WHEN 0 THEN 'abierto' ELSE 'cerrado' END::app.estado_turno, 100, v_cajero, v_ini - interval '5 minutes',
              CASE WHEN d > 0 THEN v_cajero END, CASE WHEN d > 0 THEN pg_temp.hora(v_dia, '21:40') END) RETURNING id INTO v_turno;
    END IF;

    -- ------------------------------------------------ se vende
    v_ventas := CASE WHEN d = 0 THEN CASE k WHEN 1 THEN 14 ELSE 9 END
                     ELSE CASE k WHEN 1 THEN 24 ELSE 14 END + (random() * 8)::int + (90 - d) / 18 - CASE extract(isodow FROM v_dia) WHEN 7 THEN 9 WHEN 6 THEN -4 ELSE 0 END END;
    FOR v_en IN SELECT t FROM (SELECT CASE WHEN d = 0 THEN v_ini + random() * (now() - v_ini)
                                 -- Más gente a media mañana y al salir del trabajo.
                                 WHEN random() < 0.4 THEN v_ini + interval '2 hours' + random() * interval '3 hours'
                                 WHEN random() < 0.6 THEN v_ini + interval '9 hours 30 minutes' + random() * interval '3 hours 30 minutes'
                                 ELSE v_ini + random() * interval '13 hours' END AS t FROM generate_series(1, v_ventas)) h ORDER BY t LOOP
      carro := '{}'; v_ids := '{}'; v_lineas := 1 + (random() * random() * 4.2)::int;
      FOR i IN 1..v_lineas LOOP
        r := random() * v_max;
        SELECT q.*, pr.id AS pres, pr.nombre AS pres_nombre, pr.factor AS pres_factor, pr.precio AS pres_precio INTO p
          FROM _venta_de q JOIN app.presentacion pr ON pr.producto_id = q.id AND pr.activa
         WHERE r >= q.desde AND r < q.hasta ORDER BY (pr.factor = 1) = (random() < 0.75) DESC LIMIT 1;
        CONTINUE WHEN p.id IS NULL OR p.id = ANY (v_ids) OR (p.cond = 'receta_especial' AND i > 1);
        v_cant := CASE WHEN p.pres_factor > 1 OR p.cond = 'receta_especial' THEN 1 WHEN p.factor = 1 THEN 1 + (random() * 0.8)::int
                       WHEN p.pres_precio >= 1 THEN 2 + (random() * 6)::int ELSE 4 + (random() * 16)::int END;
        SELECT coalesce(sum(stock), 0) INTO v_hay FROM app.lote o WHERE sede_id = v_sede AND producto_id = p.id AND vencimiento >= hoy AND NOT EXISTS (SELECT 1 FROM _ajeno a WHERE a.id = o.id);
        CONTINUE WHEN v_hay < v_cant * p.pres_factor;
        v_ids := v_ids || p.id;
        carro := carro || ROW(p.id, p.pres, p.nombre || ' · ' || p.pres_nombre, v_cant, p.pres_factor, p.pres_precio, p.igv, p.pres_precio * v_cant, p.cond, p.fisc, p.dx)::_carro;
        EXIT WHEN p.cond = 'receta_especial';
      END LOOP;
      CONTINUE WHEN cardinality(carro) = 0;
      SELECT coalesce(sum(total), 0), coalesce(sum(total) FILTER (WHERE igv = 'gravado'), 0), coalesce(sum(total) FILTER (WHERE igv = 'exonerado'), 0) INTO v_total, v_grav, v_exo FROM unnest(carro);
      v_quien := CASE WHEN EXISTS (SELECT 1 FROM unnest(carro) WHERE cond <> 'sin_receta') THEN CASE WHEN k = 2 OR random() < 0.2 THEN y.dt ELSE y.qf END ELSE v_cajero END;

      -- Los dormidos no vienen hace más de dos meses; a los de recompra ya les toca volver.
      c := NULL; r := random();
      IF r < 0.42 THEN
        SELECT * INTO c FROM _cli WHERE (grupo = 'frecuente' AND r < 0.26) OR (grupo = 'dormido' AND d > 63 AND r BETWEEN 0.26 AND 0.30)
           OR (grupo = 'recompra' AND d > 27 AND r BETWEEN 0.30 AND 0.34) OR (grupo = 'credito' AND r BETWEEN 0.34 AND 0.38) OR (grupo = 'ruc' AND r > 0.38) ORDER BY random() LIMIT 1;
      END IF;
      v_tipo := CASE WHEN c.grupo = 'ruc' THEN '01' ELSE '03' END::app.tipo_comprobante;
      SELECT serie INTO v_serie FROM app.serie WHERE sede_id = v_sede AND tipo = v_tipo ORDER BY serie LIMIT 1;
      IF v_serie IS NULL THEN  -- esta sede no emite facturas
        c := NULL; v_tipo := '03'; SELECT serie INTO v_serie FROM app.serie WHERE sede_id = v_sede AND tipo = '03' ORDER BY serie LIMIT 1;
      END IF;
      v_base := round(v_grav / (1 + (SELECT tasa FROM catalogo.tasa_igv WHERE desde <= v_dia ORDER BY desde DESC LIMIT 1)), 2);
      INSERT INTO app.comprobante (tenant_id, sede_id, tipo, serie, numero, emitido_en, fecha_negocio, turno_id, cliente_id, cliente_doc, cliente_nombre,
                                   op_gravada, op_exonerada, igv, total, estado_sunat, usuario_id)
      VALUES (y.tenant, v_sede, v_tipo, v_serie, app.siguiente_numero(v_serie), v_en, v_dia, v_turno, c.id, c.doc, c.nombre, v_base, v_exo, v_grav - v_base, v_total, 'aceptado', v_quien) RETURNING id INTO v_comp;
      FOREACH f IN ARRAY carro LOOP
        INSERT INTO app.comprobante_item (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor, precio_unitario, afectacion_igv, total)
        VALUES (y.tenant, v_comp, f.producto, f.presentacion, f.descripcion, f.cantidad, f.factor, f.precio, f.igv, f.total) RETURNING id INTO v_item;
        FOR l IN SELECT * FROM pg_temp.fefo(f.producto, f.cantidad * f.factor) LOOP
          INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario) VALUES (y.tenant, v_item, l.lote_id, l.unidades, l.costo_unitario);
          PERFORM pg_temp.mover(l.lote_id, 'venta', -l.unidades, 'comprobante', v_comp, NULL, v_quien, v_en);
        END LOOP;
        IF f.cond <> 'sin_receta' THEN
          n_rec := n_rec + 1; v_cant := (random() * 41)::int + 1; v_lineas := (random() * 4)::int + 1;
          SELECT nombre, doc INTO v_num, v_ref FROM _cli WHERE n = CASE WHEN c.grupo <> 'ruc' THEN c.n ELSE v_cant END;
          INSERT INTO app.receta (tenant_id, sede_id, tipo, numero_receta, fecha_emision, paciente_nombre, paciente_documento, diagnostico, prescriptor_nombre, prescriptor_colegiatura,
                                  adquiriente, comprobante_item_id, registrado_por, registrado_en)
          VALUES (y.tenant, v_sede, CASE f.cond WHEN 'receta_especial' THEN 'especial' ELSE 'simple' END::app.tipo_receta, CASE f.cond WHEN 'receta_especial' THEN 'RE-' || lpad(n_rec::text, 7, '0') END,
                  v_dia - (random() * 2)::int, v_num, v_ref, f.dx, medicos[v_lineas], '9' || lpad((v_lineas * 1187)::text, 5, '0'),
                  CASE f.cond WHEN 'receta_especial' THEN v_num END, v_item, v_quien, v_en) RETURNING id INTO v_receta;
          IF f.fisc IS NOT NULL THEN
            INSERT INTO app.dispensacion_controlado (tenant_id, sede_id, libro, correlativo, receta_id, producto_id, unidades, comprobante_id, fecha, qf_usuario_id)
            VALUES (y.tenant, v_sede, f.fisc, app.siguiente_correlativo_libro(f.fisc), v_receta, f.producto, f.cantidad * f.factor, v_comp, v_dia, v_quien);
          END IF;
        END IF;
      END LOOP;

      -- Se paga
      r := random();
      v_medio := CASE WHEN r < 0.44 THEN 'efectivo' WHEN r < 0.72 THEN 'yape' WHEN r < 0.79 THEN 'plin' WHEN r < 0.96 THEN 'tarjeta' ELSE 'transferencia' END::app.medio_pago;
      IF c.grupo = 'credito' THEN
        SELECT coalesce(sum(saldo), 0) INTO v_deuda FROM app.v_saldo_cliente WHERE cliente_id = c.id;
        IF v_deuda + v_total <= c.limite * 0.9 THEN v_medio := 'credito'; END IF;
      END IF;
      v_ref := CASE WHEN v_medio NOT IN ('efectivo', 'credito') THEN lpad((random() * 9999999)::int::text, 8, '0') END;
      v_ref2 := CASE WHEN v_medio IN ('yape', 'plin') AND v_total > 40 AND random() < 0.3 THEN 20 ELSE 0 END;  -- parte en efectivo
      INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto, referencia) VALUES (y.tenant, v_comp, v_medio, v_total - v_ref2, v_ref);
      IF v_ref2 > 0 THEN INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto) VALUES (y.tenant, v_comp, 'efectivo', v_ref2); END IF;

      -- Una de cada setenta se anula enseguida: vuelve al mismo lote y sale el dinero.
      IF random() < 0.014 AND NOT EXISTS (SELECT 1 FROM unnest(carro) WHERE cond = 'receta_especial') THEN
        SELECT serie INTO v_serie FROM app.serie WHERE sede_id = v_sede AND tipo = '07' AND left(serie, 1) = CASE v_tipo WHEN '01' THEN 'F' ELSE 'B' END ORDER BY serie LIMIT 1;
        IF v_serie IS NOT NULL THEN
          v_en := least(now(), v_en + interval '1 second');  -- enseguida: si no, otra venta usaría ese stock antes de volver
          INSERT INTO app.comprobante (tenant_id, sede_id, tipo, serie, numero, emitido_en, fecha_negocio, turno_id, cliente_id, cliente_doc, cliente_nombre, op_gravada, op_exonerada, igv, total,
                                       referencia_id, motivo_codigo, motivo_detalle, estado_sunat, usuario_id)
          SELECT tenant_id, sede_id, '07', v_serie, app.siguiente_numero(v_serie), v_en, v_dia, turno_id, cliente_id, cliente_doc, cliente_nombre, op_gravada, op_exonerada, igv, total,
                 id, x.codigo, x.detalle, 'aceptado', v_cajero
            FROM app.comprobante CROSS JOIN (SELECT * FROM (VALUES ('01','El cliente pidió otra presentación'), ('06','El cliente devolvió el producto sin abrir'), ('01','Se cobró dos veces la misma venta')) q(codigo, detalle) ORDER BY random() LIMIT 1) x
           WHERE id = v_comp RETURNING id INTO v_nota;
          FOR l IN SELECT * FROM app.comprobante_item WHERE comprobante_id = v_comp LOOP
            INSERT INTO app.comprobante_item (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor, precio_unitario, afectacion_igv, total)
            VALUES (y.tenant, v_nota, l.producto_id, l.presentacion_id, l.descripcion, l.cantidad, l.factor, l.precio_unitario, l.afectacion_igv, l.total) RETURNING id INTO v_item2;
            INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario)
            SELECT tenant_id, v_item2, lote_id, unidades, costo_unitario FROM app.comprobante_item_lote WHERE item_id = l.id;
            PERFORM pg_temp.mover(lote_id, 'devolucion_venta', unidades, 'comprobante', v_nota, 'Nota de crédito', v_cajero, v_en) FROM app.comprobante_item_lote WHERE item_id = v_item2;
          END LOOP;
          INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto, referencia) SELECT tenant_id, v_nota, medio, monto, referencia FROM app.pago WHERE comprobante_id = v_comp;
          PERFORM pg_temp.anotar('nota_credito', 'comprobante', v_nota, '{}', v_cajero, v_en);
        END IF;
      END IF;
    END LOOP;

    -- ------------------------------------------------ lo demás que pasa en el día
    IF d % 4 = 1 THEN
      INSERT INTO app.egreso_caja (tenant_id, sede_id, turno_id, monto, motivo, usuario_id, creado_en)
      SELECT y.tenant, v_sede, v_turno, x.monto, x.motivo, v_cajero, pg_temp.hora(v_dia, '15:30')
        FROM (VALUES (12.00,'Movilidad para recoger un pedido'), (18.50,'Útiles de limpieza'), (9.00,'Rollos para la ticketera'), (25.00,'Recarga de agua')) x(monto, motivo) ORDER BY random() LIMIT 1;
    END IF;
    IF k = 1 AND d % 10 = 2 THEN  -- un cliente abona de lo que debe
      SELECT s.cliente_id, s.saldo INTO v_doc, v_deuda FROM app.v_saldo_cliente s JOIN _cli q ON q.id = s.cliente_id WHERE s.saldo > 60 ORDER BY s.saldo DESC LIMIT 1;
      IF v_doc IS NOT NULL AND v_deuda > 60 THEN
        INSERT INTO app.abono_cliente (tenant_id, sede_id, turno_id, cliente_id, medio, monto, referencia, usuario_id, creado_en)
        VALUES (y.tenant, v_sede, v_turno, v_doc, 'yape', round(v_deuda * 0.5), lpad((random() * 9999999)::int::text, 8, '0'), y.admin, pg_temp.hora(v_dia, '17:10'));
      END IF;
    END IF;
    IF k = 1 AND d = 21 THEN  -- canje de lo que ya venció
      SELECT o.id, o.stock, o.numero INTO l FROM app.lote o JOIN _prod q ON q.id = o.producto_id AND q.n = 32 WHERE o.sede_id = v_sede AND o.vencimiento < v_dia AND o.stock > 0 AND o.id NOT IN (SELECT id FROM _ajeno) LIMIT 1;
      IF l.id IS NOT NULL THEN
        v_num := pg_temp.codigo('CJ-', 'canje', 'numero_acta');
        INSERT INTO app.canje (tenant_id, sede_id, proveedor_id, numero_acta, creado_por, creado_en) VALUES (y.tenant, v_sede, (SELECT id FROM _prov WHERE n = 1), v_num, y.dt, pg_temp.hora(v_dia, '21:45')) RETURNING id INTO v_canje;
        INSERT INTO app.canje_item (tenant_id, canje_id, lote_id, unidades) VALUES (y.tenant, v_canje, l.id, l.stock);
        PERFORM pg_temp.mover(l.id, 'canje_salida', -l.stock, 'canje', v_canje, 'Canje, acta ' || v_num, y.dt, pg_temp.hora(v_dia, '21:45'));
        PERFORM pg_temp.anotar('canje', 'canje', v_canje, jsonb_build_object('acta', v_num, 'lotes', 1), y.dt, pg_temp.hora(v_dia, '21:45'));
      END IF;
    END IF;
    IF k = 1 AND d = 16 THEN  -- se rompió un frasco
      SELECT o.id INTO v_lote FROM app.lote o JOIN _prod q ON q.id = o.producto_id AND q.n = 45 WHERE o.sede_id = v_sede AND o.stock > 2 AND o.id NOT IN (SELECT id FROM _ajeno) ORDER BY o.vencimiento LIMIT 1;
      IF FOUND THEN
        PERFORM pg_temp.mover(v_lote, 'baja', -1, NULL, NULL, 'Se rompió el frasco al acomodarlo', y.dt, pg_temp.hora(v_dia, '21:45'));
        PERFORM pg_temp.anotar('baja', 'lote', v_lote, '{"unidades": 1, "motivo": "Se rompió el frasco al acomodarlo"}', y.dt, pg_temp.hora(v_dia, '21:45'));
      END IF;
    END IF;
    IF d IN (40, 11) THEN  -- conteo cíclico: dos lotes no cuadran
      INSERT INTO app.conteo (tenant_id, sede_id, creado_por, creado_en, cerrado_en) VALUES (y.tenant, v_sede, y.dt, pg_temp.hora(v_dia, '21:50'), pg_temp.hora(v_dia, '22:20')) RETURNING id INTO v_conteo;
      FOR l IN SELECT o.id, o.stock, row_number() OVER (ORDER BY o.id) AS i FROM app.lote o JOIN _prod q ON q.id = o.producto_id WHERE o.sede_id = v_sede AND o.stock > 20 AND o.vencimiento >= hoy AND q.cond <> 'receta_especial' AND o.id NOT IN (SELECT id FROM _ajeno) ORDER BY o.id LIMIT 10 LOOP
        v_cant := CASE l.i WHEN 3 THEN -4 WHEN 7 THEN -1 WHEN 9 THEN 2 ELSE 0 END;
        INSERT INTO app.conteo_item (tenant_id, conteo_id, lote_id, stock_sistema, contado) VALUES (y.tenant, v_conteo, l.id, l.stock, l.stock + v_cant);
        IF v_cant <> 0 THEN PERFORM pg_temp.mover(l.id, 'ajuste_conteo', v_cant, 'conteo', v_conteo, 'Conteo cíclico', y.dt, pg_temp.hora(v_dia, '22:20')); END IF;
      END LOOP;
      PERFORM pg_temp.anotar('ajuste_inventario', 'conteo', v_conteo, '{}', y.dt, pg_temp.hora(v_dia, '22:20'));
    END IF;
    IF (k = 1 AND d IN (33, 8, 0)) OR (k = 2 AND d IN (19, 1)) THEN  -- traslado a la otra sede; los dos últimos siguen en camino
      SELECT o.*, q.n AS prod INTO l FROM app.lote o JOIN _prod q ON q.id = o.producto_id AND q.cond = 'sin_receta' AND q.factor > 1
       WHERE o.sede_id = v_sede AND o.stock >= 60 AND o.vencimiento > hoy + 120 AND o.id NOT IN (SELECT id FROM _ajeno) ORDER BY md5(o.id::text || d) LIMIT 1;
      IF l.id IS NOT NULL THEN
        v_num := pg_temp.codigo('TR-', 'traslado', 'numero_guia'); v_en := pg_temp.hora(v_dia, CASE k WHEN 1 THEN '07:10' ELSE '21:42' END::interval);
        INSERT INTO app.traslado (tenant_id, sede_origen_id, sede_destino_id, numero_guia, enviado_por, enviado_en)
        VALUES (y.tenant, v_sede, CASE k WHEN 1 THEN y.sede2 ELSE y.sede1 END, v_num, y.dt, v_en) RETURNING id INTO v_tras;
        PERFORM pg_temp.mover(l.id, 'traslado_salida', -40, 'traslado', v_tras, 'Traslado ' || v_num, y.dt, v_en); v_lote := NULL;
        IF d > 1 THEN
          PERFORM set_config('app.sede_id', (CASE k WHEN 1 THEN y.sede2 ELSE y.sede1 END)::text, true); -- La primera sede ya hizo su día cuando le toca a la segunda: por eso a una llega hoy y a la otra mañana.
          v_en := CASE k WHEN 1 THEN pg_temp.hora(v_dia, '07:55') ELSE pg_temp.hora(v_dia + 1, '07:30') END;
          INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario, creado_en)
          VALUES (y.tenant, app.sede_actual(), l.producto_id, l.numero, l.vencimiento, l.costo_unitario, v_en) RETURNING id INTO v_lote;
          PERFORM pg_temp.mover(v_lote, 'traslado_entrada', 40, 'traslado', v_tras, 'Traslado ' || v_num, y.dt, v_en);
          UPDATE app.traslado SET recibido_por = y.dt, recibido_en = v_en WHERE id = v_tras;
          PERFORM set_config('app.sede_id', v_sede::text, true);
        END IF;
        INSERT INTO app.traslado_item (tenant_id, traslado_id, lote_origen_id, lote_destino_id, unidades) VALUES (y.tenant, v_tras, l.id, v_lote, 40);
      END IF;
    END IF;

    -- ------------------------------------------------ se cierra la caja. A una persona le falta seguido.
    IF d > 0 THEN
      v_dif := CASE WHEN v_cajero = y.caja2 AND d % 4 < 2 THEN -8 - (d % 5) * 1.5 WHEN d % 13 = 0 THEN -0.50 WHEN d % 17 = 0 THEN 1.00 ELSE 0 END;
      INSERT INTO app.arqueo_linea (turno_id, tenant_id, medio, esperado, declarado)
      SELECT v_turno, y.tenant, m, e.esperado, e.esperado + CASE m WHEN 'efectivo' THEN v_dif ELSE 0 END
        FROM unnest(ARRAY['efectivo','yape','plin','tarjeta','transferencia']::app.medio_pago[]) m CROSS JOIN LATERAL (
          SELECT CASE m WHEN 'efectivo' THEN 100 - coalesce((SELECT sum(monto) FROM app.egreso_caja WHERE turno_id = v_turno), 0) ELSE 0 END
               + coalesce((SELECT sum(CASE q.tipo WHEN '07' THEN -g.monto ELSE g.monto END) FROM app.comprobante q JOIN app.pago g ON g.comprobante_id = q.id WHERE q.turno_id = v_turno AND g.medio = m), 0)
               + coalesce((SELECT sum(monto) FROM app.abono_cliente WHERE turno_id = v_turno AND medio = m), 0) AS esperado) e;
      IF v_dif <> 0 THEN PERFORM pg_temp.anotar('cierre_con_diferencia', 'turno_caja', v_turno, jsonb_build_object('diferencia', v_dif::text), v_cajero, pg_temp.hora(v_dia, '21:40')); END IF;
    END IF;
   END LOOP;
  END LOOP;

  -- Dos respuestas de SUNAT que hay que mirar, para que se vea cómo avisa.
  UPDATE app.comprobante SET estado_sunat = 'rechazado', sunat_respuesta = 'El RUC del cliente no está activo (ejemplo)'
   WHERE id = (SELECT q.id FROM app.comprobante q JOIN _cli z ON z.id = q.cliente_id WHERE q.sede_id = y.sede1 AND q.tipo = '01' AND q.fecha_negocio BETWEEN hoy - 6 AND hoy - 1
                  AND NOT EXISTS (SELECT 1 FROM app.comprobante w WHERE w.referencia_id = q.id) ORDER BY q.emitido_en DESC LIMIT 1);
  UPDATE app.comprobante SET estado_sunat = 'observado', sunat_respuesta = 'Aceptado con observación: dirección del cliente incompleta (ejemplo)'
   WHERE id = (SELECT q.id FROM app.comprobante q JOIN _cli z ON z.id = q.cliente_id WHERE q.sede_id = y.sede1 AND q.tipo = '01' AND q.fecha_negocio BETWEEN hoy - 20 AND hoy - 7 ORDER BY q.emitido_en DESC LIMIT 1);
END $$;

-- ============================================================================ compras abiertas y encargos
DO $$
DECLARE y _yo; hoy constant date := app.hoy_lima(); k int; v_sede uuid; o record; v_orden uuid; v_rec uuid; v_lote uuid; v_doc text; p record; i int; v_enviada uuid; v_ultimo int;
BEGIN
  SELECT * INTO y FROM _yo;
  FOR k IN 1..2 LOOP
    v_sede := CASE k WHEN 1 THEN y.sede1 ELSE y.sede2 END; PERFORM set_config('app.sede_id', v_sede::text, true);
    FOR o IN SELECT * FROM (VALUES (1, 'parcial', 3), (2, 'enviada', 1), (3, 'enviada', 0), (5, 'anulada', 12)) v(prov, estado, dias) LOOP
      INSERT INTO app.orden_compra (tenant_id, sede_id, numero, proveedor_id, estado, creado_por, creado_en)
      SELECT y.tenant, v_sede, pg_temp.codigo('OC-', 'orden_compra', 'numero'), id, o.estado::app.estado_orden, CASE k WHEN 1 THEN y.admin ELSE y.dt END, pg_temp.hora(hoy - o.dias, '08:10') FROM _prov WHERE n = o.prov RETURNING id INTO v_orden;
      IF o.prov = 2 THEN v_enviada := v_orden; END IF; i := 0;
      FOR p IN SELECT q.* FROM _prod q WHERE q.prov = o.prov AND (q.cond <> 'receta_especial')
                ORDER BY (SELECT coalesce(sum(stock), 0) FROM app.lote WHERE sede_id = v_sede AND producto_id = q.id AND vencimiento >= hoy) / (q.tope::numeric), q.n LIMIT 4 LOOP
        i := i + 1;
        INSERT INTO app.orden_compra_item (tenant_id, orden_compra_id, producto_id, unidades, costo_estimado) VALUES (y.tenant, v_orden, p.id, ceil(p.tope * 0.5 / p.factor)::int * p.factor, p.costo);
        IF o.estado = 'parcial' AND i <= 2 THEN
          IF i = 1 THEN
            v_doc := 'F001-' || lpad((9040 + k)::text, 7, '0');
            INSERT INTO app.recepcion (tenant_id, sede_id, proveedor_id, orden_compra_id, documento_proveedor, recibido_por, confirmado_en)
            SELECT y.tenant, v_sede, id, v_orden, v_doc, y.dt, pg_temp.hora(hoy - 1, '21:45') FROM _prov WHERE n = 1 RETURNING id INTO v_rec;
          END IF;
          INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario, creado_en)
          VALUES (y.tenant, v_sede, p.id, 'RP-' || 880 + k * 10 + i, pg_temp.fin_de_mes(hoy + 480), p.costo, pg_temp.hora(hoy - 1, '21:45')) RETURNING id INTO v_lote;
          INSERT INTO app.recepcion_item (tenant_id, recepcion_id, descripcion_origen, producto_id, lote_numero, vencimiento, unidades, costo_unitario, lote_id, cantidad_origen, costo_origen)
          SELECT y.tenant, v_rec, upper(unaccent(p.nombre)) || ' ' || upper(p.caja), p.id, numero, vencimiento, p.factor * 2, costo_unitario, id, 2, costo_unitario * p.factor FROM app.lote WHERE id = v_lote;
          PERFORM pg_temp.mover(v_lote, 'ingreso_compra', p.factor * 2, 'recepcion', v_rec, 'Compra ' || v_doc, y.dt, pg_temp.hora(hoy - 1, '21:45'));
        END IF;
      END LOOP;
    END LOOP;
    -- Una factura con dos líneas que alguien debe revisar: a una le falta el vencimiento y la otra no se reconoce.
    INSERT INTO app.recepcion (tenant_id, sede_id, proveedor_id, documento_proveedor, desde_xml, recibido_por)
    SELECT y.tenant, v_sede, id, 'F002-' || lpad((9410 + k)::text, 7, '0'), true, y.dt FROM _prov WHERE n = 2 RETURNING id INTO v_rec;
    INSERT INTO app.recepcion_item (tenant_id, recepcion_id, descripcion_origen, producto_id, lote_numero, vencimiento, unidades, costo_unitario, cantidad_origen, costo_origen)
    SELECT y.tenant, v_rec, 'APRONAX 550MG TAB CAJA X 40', id, 'BA-5590', NULL, 80, 1.6000, 2, 64 FROM _prod WHERE n = 7
    UNION ALL SELECT y.tenant, v_rec, 'PANADOL NINOS JBE 60ML FRESA', NULL, 'GS-7120', hoy + 500, NULL, NULL, 6, 11.20;

    v_ultimo := substr(pg_temp.codigo('E-', 'encargo', 'numero'), 3)::int - 1;
    INSERT INTO app.encargo (tenant_id, sede_id, numero, cliente_id, telefono, descripcion, producto_id, unidades, estado, orden_compra_id, creado_por, creado_en)
    SELECT y.tenant, v_sede, 'E-' || lpad((v_ultimo + row_number() OVER (ORDER BY x.i))::text, 5, '0'), c.id, '9000001' || lpad(c.n::text, 2, '0'), coalesce(q.nombre, x.que), q.id, x.unidades, x.estado::app.estado_encargo,
           CASE x.estado WHEN 'en_orden' THEN v_enviada END, CASE k WHEN 1 THEN y.caja1 ELSE y.caja3 END, pg_temp.hora(hoy - x.dias, '08:20')
      FROM (VALUES (1,3,NULL,'Ensure polvo vainilla 850 g',1,'entregado',34), (2,7,22,NULL,2,'entregado',26), (3,11,NULL,'Media de compresión talla M',1,'cancelado',22), (4,14,54,NULL,1,'entregado',15),
                   (5,18,5,NULL,30,'avisado',6), (6,20,43,NULL,20,'llego',4), (7,22,NULL,'Bloqueador para niños FPS 70',1,'llego',3), (8,6,20,NULL,60,'en_orden',1), (9,8,15,NULL,28,'en_orden',1),
                   (10,13,57,NULL,2,'pendiente',1), (11,16,NULL,'Tiras reactivas para glucómetro x 50',1,'pendiente',0), (12,24,28,NULL,20,'pendiente',0)) x(i, cli, prod, que, unidades, estado, dias)
      JOIN _cli c ON c.n = x.cli + k - 1 LEFT JOIN _prod q ON q.n = x.prod WHERE k = 1 OR x.i % 2 = 0;
  END LOOP;
  -- Una letra que vence esta semana y una nota de crédito por mercadería devuelta.
  INSERT INTO app.documento_proveedor (tenant_id, proveedor_id, tipo, numero, emitido_el, vence_el, monto)
  SELECT y.tenant, v.id, x.tipo, x.numero, hoy - x.hace, hoy + x.en, x.monto
    FROM (VALUES (2,'letra','LT-000218',40,4,850.00), (3,'nota_credito','FC03-0000031',9,21,46.80)) x(prov, tipo, numero, hace, en, monto) JOIN _prov v ON v.n = x.prov;
END $$;

-- ============================================================================ temperatura, Observatorio y mensajes
-- Falta un día en el almacén; la refrigeradora se salió de rango una vez y se corrigió. Hoy falta la refrigeradora.
INSERT INTO app.registro_ambiental (tenant_id, sede_id, ambiente_id, tomado_en, temperatura, humedad, fuera_de_rango, accion_correctiva, usuario_id)
SELECT a.tenant_id, a.sede_id, a.id, pg_temp.hora(app.hoy_lima() - d, '08:15'::interval + random() * interval '30 minutes'),
       CASE WHEN x.falla THEN a.t_max + 1.4 ELSE round((a.t_min + (a.t_max - a.t_min) * (0.35 + random() * 0.35))::numeric, 1) END,
       round((a.h_min + (a.h_max - a.h_min) * (0.45 + random() * 0.3))::numeric, 1), false,
       CASE WHEN x.falla THEN 'Se ajustó el termostato; a los 30 minutos volvió al rango' END, CASE WHEN d % 3 = 0 THEN y.qf ELSE y.dt END
  FROM _yo y JOIN app.ambiente a ON a.sede_id IN (y.sede1, y.sede2) CROSS JOIN generate_series(0, 90) d
 CROSS JOIN LATERAL (SELECT a.t_max < 10 AND d IN (12, 47) AS falla) x
 WHERE NOT (a.nombre = 'Almacén' AND d = 9) AND NOT (a.t_max < 10 AND d = 0)
   AND NOT EXISTS (SELECT 1 FROM app.registro_ambiental r WHERE r.ambiente_id = a.id AND (r.tomado_en AT TIME ZONE 'America/Lima')::date = app.hoy_lima() - d);

INSERT INTO app.reporte_observatorio (tenant_id, sede_id, periodo, archivo_ruta, generado_por, generado_en, contenido, productos, sin_codigo)
SELECT y.tenant, s, to_char(m, 'YYYYMM'), 'observatorio-' || to_char(m, 'YYYYMM') || '.csv', y.dt, ((m::date + 2) + time '10:15') AT TIME ZONE 'America/Lima', t.texto, t.con, t.sin
  FROM _yo y CROSS JOIN LATERAL unnest(ARRAY[y.sede1, y.sede2]) s CROSS JOIN generate_series(1, 3) n CROSS JOIN LATERAL (SELECT date_trunc('month', app.hoy_lima()) - n * interval '1 month' AS m) f
 CROSS JOIN LATERAL (
   SELECT 'codigo;producto;presentacion;unidades;precio;fecha' || E'\r\n' || string_agg(m2.codigo_oppf || ';"' || p.nombre || '";"' || p.caja || '";' || p.factor || ';' || p.precio || ';' || (m::date + 2), E'\r\n' ORDER BY p.nombre)
            FILTER (WHERE m2.codigo_oppf IS NOT NULL) AS texto, count(m2.codigo_oppf)::int AS con, (count(*) - count(m2.codigo_oppf))::int AS sin
     FROM _prod p JOIN catalogo.producto_maestro m2 ON m2.id = p.maestro WHERE p.dci IS NOT NULL) t;

INSERT INTO app.contacto_cliente (tenant_id, cliente_id, segmento, usuario_id, creado_en)
SELECT y.tenant, c.id, x.segmento, y.admin, now() - x.dias * interval '1 day'
  FROM (VALUES (25,'dormidos',20), (26,'dormidos',20), (32,'recompra',40), (33,'recompra',38), (34,'recompra',35), (39,'credito',18), (40,'credito',9), (2,'cumpleanos',3), (5,'dormidos',50), (8,'dormidos',48), (10,'dormidos',45)) x(cli, segmento, dias)
  JOIN _cli c ON c.n = x.cli CROSS JOIN _yo y;

-- ============================================================================ la consola del proveedor
-- Seis boticas inventadas. Nadie puede entrar a ellas: su clave es un azar que nadie conoce.
CREATE TEMP TABLE _cuenta ON COMMIT DROP AS
SELECT x.*, consola.botica_crear(jsonb_build_object('ruc', x.ruc, 'razonSocial', x.nombre || ' S.A.C.', 'nombreComercial', x.nombre, 'direccion', x.distrito || ', Lima', 'plan', x.plan,
         'nombre', x.dt, 'documento', x.documento, 'correo', x.correo, 'colegiatura', right(x.documento, 5),
         'hashClave', '$argon2id$v=19$m=19456,t=2,p=1$' || rtrim(encode(uuid_send(gen_random_uuid()), 'base64'), '=') || '$'
                      || rtrim(encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), 'base64'), '='))) AS id
  FROM (VALUES
 ('20998833020','Botica Santa Rosa','Surco','QF. Elena Prado Ruiz','90130001','cumplimiento','santarosa@ejemplo.test',150,'activa'),
 ('20998833100','Botica El Sol','Ate','QF. Raúl Meneses Ortiz','90130002','botica','elsol@ejemplo.test',95,'activa'),
 ('20998833291','Botica Lucero','Callao','QF. Silvia Carranza Neyra','90130003','botica','lucero@ejemplo.test',70,'morosa'),
 ('20998833370','Botica Nueva Vida','Comas','QF. Tomás Arroyo Vidal','90130004','cumplimiento','nuevavida@ejemplo.test',9,'prueba'),
 ('20998833450','Botica La Esquina','Breña','QF. Úrsula Mejía Solano','90130005','botica','laesquina@ejemplo.test',3,'prueba'),
 ('20998833530','Boticas Buen Doctor','San Miguel','QF. Víctor Llanos Peña','90130006','cadena','buendoctor@ejemplo.test',180,'activa')) x(ruc, nombre, distrito, dt, documento, plan, correo, dias, estado);
DELETE FROM _cuenta WHERE id IS NULL;
UPDATE consola.cuenta c SET estado = n.estado, alta_en = now() - n.dias * interval '1 day', prueba_hasta = app.hoy_lima() + 14 - n.dias FROM _cuenta n WHERE n.id = c.tenant_id;

-- Un poco de movimiento en las que ya operan, para que la consola no las muestre abandonadas.
DO $$
DECLARE q record; s record; pr record; hoy constant date := app.hoy_lima(); v_prod uuid; v_pres uuid; v_lote uuid; v_turno uuid; v_comp uuid; v_item uuid; v_en timestamptz; v_dia date; i int; v_base numeric;
BEGIN
  SELECT * INTO pr FROM _prod WHERE n = 1;
  FOR q IN SELECT * FROM _cuenta WHERE ruc <> '20998833450' LOOP
    SELECT o.id AS sede, u.id AS dt INTO s FROM app.sede o JOIN app.usuario u ON u.tenant_id = o.tenant_id WHERE o.tenant_id = q.id;
    PERFORM set_config('app.tenant_id', q.id::text, true), set_config('app.sede_id', s.sede::text, true), set_config('app.usuario_id', s.dt::text, true);
    v_en := now() - least(q.dias - 1, 60) * interval '1 day';
    INSERT INTO app.producto (tenant_id, producto_maestro_id, nombre) VALUES (q.id, pr.maestro, pr.nombre) RETURNING id INTO v_prod;
    INSERT INTO app.presentacion (tenant_id, producto_id, nombre, factor, precio) VALUES (q.id, v_prod, pr.caja, pr.factor, pr.precio) RETURNING id INTO v_pres;
    INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario) VALUES (q.id, s.sede, v_prod, 'ME-1001', pg_temp.fin_de_mes(hoy + 400), pr.costo) RETURNING id INTO v_lote;
    PERFORM pg_temp.mover(v_lote, 'ingreso_inicial', 20000, NULL, NULL, 'Inventario inicial', s.dt, v_en);
    INSERT INTO app.sesion (tenant_id, usuario_id, sede_id, huella, creada_en, vence_en, cerrada_en)
    VALUES (q.id, s.dt, s.sede, uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), now() - q.dias % 7 * interval '9 hours', now() - interval '1 minute', now() - interval '1 minute');
    INSERT INTO app.turno_caja (tenant_id, sede_id, monto_inicial, abierto_por, abierto_en) VALUES (q.id, s.sede, 100, s.dt, v_en) RETURNING id INTO v_turno;
    v_base := round(pr.precio / 1.18, 2);
    FOR i IN 1..60 + q.dias % 40 LOOP
      v_en := v_en + (now() - v_en) * random() * 0.04; v_dia := (v_en AT TIME ZONE 'America/Lima')::date;
      INSERT INTO app.comprobante (tenant_id, sede_id, tipo, serie, numero, emitido_en, fecha_negocio, turno_id, op_gravada, igv, total, estado_sunat, usuario_id)
      VALUES (q.id, s.sede, '03', 'B001', app.siguiente_numero('B001'), v_en, v_dia, v_turno, v_base, pr.precio - v_base, pr.precio, 'aceptado', s.dt) RETURNING id INTO v_comp;
      INSERT INTO app.comprobante_item (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor, precio_unitario, afectacion_igv, total)
      VALUES (q.id, v_comp, v_prod, v_pres, pr.nombre || ' · ' || pr.caja, 1, pr.factor, pr.precio, 'gravado', pr.precio) RETURNING id INTO v_item;
      INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario) VALUES (q.id, v_item, v_lote, pr.factor, pr.costo);
      PERFORM pg_temp.mover(v_lote, 'venta', -pr.factor, 'comprobante', v_comp, NULL, s.dt, v_en);
      INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto) VALUES (q.id, v_comp, 'efectivo', pr.precio);
    END LOOP;
  END LOOP;
END $$;

CREATE TEMP TABLE _paga ON COMMIT DROP AS
SELECT q.*, p.precio * CASE WHEN p.por_sede THEN p.min_sedes ELSE 1 END AS monto
  FROM (SELECT id, plan, dias, estado FROM _cuenta WHERE estado <> 'prueba' UNION ALL SELECT tenant, 'cadena', 120, 'activa' FROM _yo) q JOIN consola.plan p ON p.codigo = q.plan;
INSERT INTO consola.medio_pago (tenant_id, token_pasarela, marca, ultimos4, vence_mes, vence_anio)
SELECT q.id, 'ejemplo_' || left(q.id::text, 8) || CASE q.estado WHEN 'morosa' THEN '_rechaza' ELSE '' END, CASE WHEN q.dias % 2 = 0 THEN 'Visa' ELSE 'Mastercard' END,
       CASE q.estado WHEN 'morosa' THEN '0002' ELSE '4242' END, extract(month FROM v.f), extract(year FROM v.f)
  FROM _paga q CROSS JOIN LATERAL (SELECT app.hoy_lima() + CASE q.dias WHEN 95 THEN 35 ELSE 700 END AS f) v WHERE NOT EXISTS (SELECT 1 FROM consola.medio_pago m WHERE m.tenant_id = q.id);
INSERT INTO consola.cobro (tenant_id, periodo, monto, estado, intentos, razon, creado_en, pagado_en, ultimo_intento_en, proximo_intento_el, referencia)
SELECT q.id, to_char(f.m AT TIME ZONE 'America/Lima', 'YYYYMM'), q.monto, CASE WHEN x.debe THEN 'reintento' ELSE 'pagado' END, CASE WHEN x.debe THEN 2 ELSE 1 END, CASE WHEN x.debe THEN 'Fondos insuficientes (ejemplo)' END,
       CASE WHEN x.debe THEN now() - interval '2 days' ELSE f.m END, CASE WHEN NOT x.debe THEN f.m + interval '9 hours' END, CASE WHEN x.debe THEN now() - interval '1 day' ELSE f.m + interval '9 hours' END,
       CASE WHEN x.debe THEN app.hoy_lima() + 1 END, CASE WHEN NOT x.debe THEN 'EJEMPLO-' || to_char(f.m AT TIME ZONE 'America/Lima', 'YYYYMM') END
  FROM _paga q CROSS JOIN generate_series(0, 6) n CROSS JOIN LATERAL (SELECT (date_trunc('month', app.hoy_lima()::timestamp) - n * interval '1 month') AT TIME ZONE 'America/Lima' AS m) f
 CROSS JOIN LATERAL (SELECT q.estado = 'morosa' AND n = 0 AS debe) x WHERE n * 30 < q.dias ON CONFLICT (tenant_id, periodo) DO NOTHING;

CREATE TEMP TABLE _op ON COMMIT DROP AS SELECT id, nombre FROM consola.operador WHERE activo AND rol = 'administrador' ORDER BY email LIMIT 1;

CREATE TEMP TABLE _lead ON COMMIT DROP AS
WITH x AS (
  INSERT INTO consola.lead (nombre, correo, whatsapp, botica, distrito, sedes, sistema_actual, formulario, etapa, motivo_perdida, puntaje, utm_source, utm_campaign, pagina_entrada,
                            consiente_comunicaciones, consentimiento_en, responsable_id, proximo_paso_el, tenant_id, mensaje, recurso, creado_en, etapa_desde)
  SELECT x.nombre, lower(split_part(unaccent(x.nombre), ' ', 1)) || '@ejemplo.test', x.whatsapp, x.botica, x.distrito, x.sedes, x.usa, x.formulario, x.etapa, x.perdida, x.puntaje, x.fuente, x.campana, x.pagina,
         true, now() - x.dias * interval '1 day', (SELECT id FROM _op), app.hoy_lima() + x.paso, (SELECT id FROM _cuenta WHERE ruc = x.ruc), x.mensaje, x.recurso, now() - x.dias * interval '1 day', now() - least(x.dias, 6) * interval '1 day'
    FROM (VALUES
   ('Aldo Rivera','900 000 201','Botica Primavera','Comas',1,'Cuaderno y Excel','demo','nuevo',NULL,70,'google','observatorio-precios','/cumplimiento',NULL::int,0,NULL,NULL,NULL),
   ('Brenda Solís','900 000 202','Botica San Judas','Puente Piedra',1,'Cuaderno','contacto','nuevo',NULL,45,'facebook','lanzamiento','/precios',NULL,1,'¿Puedo traer mi inventario desde Excel?',NULL,NULL),
   ('Ciro Medina','900 000 203','Boticas Medina','Villa El Salvador',4,'Otro sistema','demo','demo_agendada',NULL,90,'google','cadenas','/cadenas',1,4,NULL,NULL,NULL),
   ('Delia Rosas','900 000 204','Botica Central','Breña',1,'Excel','contacto','contactado',NULL,55,'facebook','lanzamiento','/precios',2,3,'Quiero saber si emite facturas',NULL,NULL),
   ('Edgar Quiroz','900 000 205','Botica Los Ángeles','Lurín',2,'Otro sistema','demo','propuesta',NULL,80,'google','cadenas','/cadenas',3,12,NULL,NULL,NULL),
   ('Fanny Ugarte',NULL,NULL,'Arequipa',NULL,NULL,'recurso','suscriptor',NULL,15,'google',NULL,'/blog/observatorio-precios',NULL,8,NULL,'checklist-inspeccion',NULL),
   ('Tomás Arroyo','900 000 207','Botica Nueva Vida','Comas',1,'Ninguno','prueba','prueba',NULL,80,NULL,NULL,'/',3,9,NULL,NULL,'20998833370'),
   ('Raúl Meneses','900 000 208','Botica El Sol','Ate',1,'Excel','demo','ganado',NULL,75,'google','observatorio-precios','/precios',NULL,97,NULL,NULL,'20998833100'),
   ('Gladys Pinto','900 000 209','Botica Oeste','San Miguel',2,'Otro sistema','prospeccion','demo_hecha',NULL,65,NULL,NULL,NULL,-1,10,NULL,NULL,NULL),
   ('Héctor Lazo','900 000 210','Botica del Pueblo','Ate',1,'Otro sistema','demo','perdido','Se queda con su sistema por el precio',50,'facebook','lanzamiento','/precios',NULL,20,NULL,NULL,NULL))
     x(nombre, whatsapp, botica, distrito, sedes, usa, formulario, etapa, perdida, puntaje, fuente, campana, pagina, paso, dias, mensaje, recurso, ruc)
   WHERE x.etapa <> 'ganado' OR EXISTS (SELECT 1 FROM _cuenta WHERE ruc = x.ruc)
  RETURNING id, etapa, botica, nombre, creado_en)
SELECT * FROM x;
INSERT INTO consola.lead_actividad (lead_id, tipo, detalle, operador_id, creado_en)
SELECT l.id, a.tipo, a.detalle, (SELECT id FROM _op), l.creado_en + a.tras FROM _lead l CROSS JOIN (VALUES ('whatsapp','Se le escribió para coordinar',interval '20 minutes'), ('llamada','Contó cómo trabaja hoy y qué le preocupa',interval '5 hours')) a(tipo, detalle, tras)
 WHERE l.etapa NOT IN ('nuevo', 'suscriptor') AND l.creado_en + a.tras < now();
INSERT INTO consola.aviso (operador_id, lead_id, texto) SELECT o.id, l.id, 'Contacto nuevo: ' || coalesce(l.botica, l.nombre) FROM _lead l CROSS JOIN _op o WHERE l.etapa = 'nuevo';
INSERT INTO consola.evento_sitio (tipo, pagina, utm_source, creado_en)
SELECT CASE WHEN n % 9 = 0 THEN 'whatsapp' WHEN n % 5 = 1 THEN 'precios' WHEN n % 23 = 2 THEN 'registro_inicio' WHEN n % 47 = 3 THEN 'registro_fin' ELSE 'visita' END, (ARRAY['/', '/precios', '/cumplimiento', '/cadenas'])[1 + n % 4],
       (ARRAY['google', 'facebook', NULL])[1 + n % 3], now() - n * interval '100 minutes' FROM generate_series(1, 420) n;

WITH t AS (
  INSERT INTO consola.ticket (tenant_id, asunto, categoria, prioridad, estado, autor, creado_en, respondido_en)
  SELECT x.cuenta, x.asunto, x.categoria, x.prioridad, x.estado, x.autor, now() - x.hace, now() - x.hace + x.demora
    FROM (SELECT y.tenant, 'Cómo anulo una boleta de ayer', 'comprobantes', 'media', 'respondido', u.nombre, interval '2 days', interval '40 minutes' FROM _yo y JOIN app.usuario u ON u.id = y.dt
          UNION ALL SELECT y.tenant, 'La ticketera imprime muy claro', 'configuracion', 'baja', 'abierto', u.nombre, interval '3 hours', NULL FROM _yo y JOIN app.usuario u ON u.id = y.admin
          UNION ALL SELECT id, 'No me deja cerrar la caja', 'caja', 'alta', 'abierto', dt, interval '50 minutes', NULL FROM _cuenta WHERE ruc = '20998833100'
          UNION ALL SELECT id, 'Quiero importar mi inventario desde Excel', 'inventario', 'media', 'respondido', dt, interval '26 hours', interval '2 hours' FROM _cuenta WHERE ruc = '20998833370'
          UNION ALL SELECT id, 'Dónde veo el balance trimestral', 'cumplimiento', 'media', 'cerrado', dt, interval '9 days', interval '35 minutes' FROM _cuenta WHERE ruc = '20998833020') x(cuenta, asunto, categoria, prioridad, estado, autor, hace, demora)
  RETURNING id, asunto, autor, creado_en, respondido_en)
INSERT INTO consola.ticket_mensaje (ticket_id, de_botica, autor, texto, creado_en)
SELECT id, true, autor, asunto || '. ¿Me ayudan, por favor?', creado_en FROM t
UNION ALL SELECT id, false, (SELECT nombre FROM _op), CASE WHEN asunto LIKE 'Cómo anulo%' THEN 'Entra a Comprobantes, abre la boleta y elige «Anular».' WHEN asunto LIKE 'Quiero importar%' THEN 'En Configuración está «Traer inventario»: ahí descargas la plantilla.'
         ELSE 'Está en Controlados, en la pestaña «Balance».' END, respondido_en FROM t WHERE respondido_en IS NOT NULL AND EXISTS (SELECT 1 FROM _op);
INSERT INTO consola.comunicado (titulo, cuerpo, hasta, operador_id)
SELECT 'Bienvenida a BoticaPro', 'Aquí verás las novedades del sistema. Los datos de esta botica son de ejemplo.', app.hoy_lima() + 60, id FROM _op;
INSERT INTO consola.acceso_soporte (operador_id, tenant_id, motivo, detalle, autorizado_por_botica, inicio, usado_en, fin)
SELECT o.id, c.id, 'Consulta de la botica', 'Revisar por qué no cuadraba el cierre de caja', true, now() - interval '8 days', now() - interval '8 days' + interval '2 minutes', now() - interval '8 days' + interval '19 minutes' FROM _op o JOIN _cuenta c ON c.ruc = '20998833100';
INSERT INTO consola.bitacora (creado_en, operador_id, accion, tenant_id, detalle)
SELECT now() - c.dias * interval '1 day', o.id, 'alta_cuenta', c.id, 'Plan ' || c.plan FROM _cuenta c CROSS JOIN _op o
UNION ALL SELECT now() - interval '8 days', o.id, 'acceso_soporte', c.id, 'Consulta de la botica' FROM _cuenta c CROSS JOIN _op o WHERE c.ruc = '20998833100'
UNION ALL SELECT now() - interval '1 day', NULL, 'cobro_fallido', c.id, 'Fondos insuficientes (ejemplo)' FROM _cuenta c WHERE c.estado = 'morosa'
UNION ALL SELECT now(), o.id, 'publicacion_catalogo', NULL, 'Versión ' || v.numero FROM _version v CROSS JOIN _op o ORDER BY 1;
INSERT INTO consola.reclamo (tipo, nombre, documento, domicilio, telefono, correo, monto, servicio, detalle, pedido, creado_en, respuesta, respondido_en, operador_id)
SELECT x.tipo, x.nombre, x.doc, 'Lima', NULL, x.correo::citext, x.monto, 'Suscripción a BoticaPro', x.detalle, x.pedido, now() - x.dias * interval '1 day', CASE WHEN x.respuesta IS NOT NULL THEN x.respuesta END,
       CASE WHEN x.respuesta IS NOT NULL THEN now() - (x.dias - 2) * interval '1 day' END, CASE WHEN x.respuesta IS NOT NULL THEN o.id END
  FROM _op o CROSS JOIN (VALUES ('reclamo','Silvia Carranza','90130003','lucero@ejemplo.test',79.00,'Me cobraron con una tarjeta que ya había cambiado','Que usen la tarjeta nueva',16,'Se actualizó la tarjeta y no hubo un segundo cobro.'),
                                ('queja','Ernesto Vilca','90130017','ernesto@ejemplo.test',NULL,'Demoraron en contestar mi consulta','Que respondan el mismo día',2,NULL)) x(tipo, nombre, doc, correo, monto, detalle, pedido, dias, respuesta);
-- Dos cambios del catálogo que esperan ser publicados.
INSERT INTO catalogo.cambio (tipo, referencia_id, datos, operador_id)
SELECT 'producto', NULL, jsonb_build_object('nombre', x.nombre, 'principioActivo', x.dci, 'concentracion', x.conc, 'formaFarmaceutica', 'Tableta', 'laboratorio', 'Medifarma', 'registroSanitario', x.registro, 'codigoOppf', NULL,
       'esGenerico', true, 'condicionVenta', 'receta', 'tipoFiscalizado', NULL, 'listaFiscalizacion', NULL, 'afectacionIgv', 'gravado', 'requiereFrio', false, 'prohibido', false, 'motivoProhibicion', NULL), o.id
  FROM _op o CROSS JOIN (VALUES ('Levotiroxina 100 mcg','Levotiroxina','100 mcg','EN-99001'), ('Furosemida 40 mg','Furosemida','40 mg','EN-99002')) x(nombre, dci, conc, registro);

-- ============================================================================ qué quedó
\pset footer off
\echo
\echo 'DATOS DE EJEMPLO CARGADOS'
SELECT q.que AS "En la botica", q.n AS "Cuántos" FROM _yo y CROSS JOIN LATERAL (VALUES
  (1,'Productos',(SELECT count(*) FROM app.producto WHERE tenant_id = y.tenant)), (2,'Lotes con stock',(SELECT count(*) FROM app.lote WHERE tenant_id = y.tenant AND stock > 0)),
  (3,'Comprobantes',(SELECT count(*) FROM app.comprobante WHERE tenant_id = y.tenant)), (4,'Encargos',(SELECT count(*) FROM app.encargo WHERE tenant_id = y.tenant)),
  (5,'Clientes',(SELECT count(*) FROM app.cliente WHERE tenant_id = y.tenant)), (6,'Proveedores',(SELECT count(*) FROM app.proveedor WHERE tenant_id = y.tenant)),
  (7,'Compras',(SELECT count(*) FROM app.orden_compra WHERE tenant_id = y.tenant)), (8,'Recetas',(SELECT count(*) FROM app.receta WHERE tenant_id = y.tenant)),
  (9,'Productos en el catálogo nacional',(SELECT count(*) FROM catalogo.producto_maestro))) q(orden, que, n) ORDER BY q.orden;
SELECT correo AS "Usuarios nuevos (misma clave que el usuario de ejemplo)", rol AS "Perfil" FROM _creado;
\endif
