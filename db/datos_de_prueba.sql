-- =============================================================================
-- BoticaPro — Juego de datos DIFÍCIL para desarrollo y pruebas
-- -----------------------------------------------------------------------------
-- Cada caso existe porque rompe algo. Un juego de datos limpio esconde
-- exactamente los defectos que importan. Se carga como superusuario (sin RLS)
-- después de schema.sql. Los uuid son fijos para poder citarlos en las pruebas.
--
--   Caso                                              Dónde
--   ------------------------------------------------  ---------------------------------
--   Producto con dos lotes de vencimientos distintos  Panadol Forte (L-2103 y L-2291)
--   Lote vencido CON stock                            Amoxicilina genérico L-1700
--   Lote que vence HOY (todavía se vende)             Loratadina genérico G-HOY
--   Producto prohibido (no se puede dar de alta)      Galletas surtidas (solo en el maestro)
--   Controlado (receta especial, libro)               Clonazepam 2 mg
--   Antibiótico (receta simple)                       Amoxicilina, Amoxil
--   DCI del listado con marca y genérico < 30 %       Omeprazol: 150 genérico vs 560 marca
--   DCI fuera del listado esencial                    Insulina glargina (no entra al 30 %)
--   Producto exonerado de IGV                         Lantus (insulina)
--   Producto sin código del Observatorio              Losartán genérico
--   Dos sedes con stock distinto del mismo producto   Paracetamol genérico (900 / 340)
--   Lote sin fecha de vencimiento                     Ítem de recepción en revisión (Ibuprofeno G-5590)
--   Primer lote con menos unidades que una caja       Paracetamol genérico norte: N-50 (50 u) + N-3102 (290 u)
--   Usuario desactivado (no entra)                    Elena Torres
--   Usuario con una sola de las dos sedes             Nadia Quispe (solo Norte)
-- =============================================================================

-- Fechas relativas a hoy en Lima, para que el juego no envejezca.
CREATE TEMP TABLE _hoy AS SELECT app.hoy_lima() AS d;

-- ---------------------------------------------------------------- catálogo maestro
INSERT INTO catalogo.principio_activo (id, nombre, en_listado_esencial) VALUES
 ('00000000-0000-0000-0001-000000000001','Paracetamol',true),
 ('00000000-0000-0000-0001-000000000002','Amoxicilina',true),
 ('00000000-0000-0000-0001-000000000003','Omeprazol',true),
 ('00000000-0000-0000-0001-000000000004','Losartán',true),
 ('00000000-0000-0000-0001-000000000005','Clonazepam',false),
 ('00000000-0000-0000-0001-000000000006','Insulina glargina',false),
 ('00000000-0000-0000-0001-000000000007','Loratadina',true),
 ('00000000-0000-0000-0001-000000000008','Ibuprofeno',true);

INSERT INTO catalogo.laboratorio (id, nombre) VALUES
 ('00000000-0000-0000-0002-000000000001','GSK'),
 ('00000000-0000-0000-0002-000000000002','Medifarma'),
 ('00000000-0000-0000-0002-000000000003','AstraZeneca'),
 ('00000000-0000-0000-0002-000000000004','Hersil'),
 ('00000000-0000-0000-0002-000000000005','Roche'),
 ('00000000-0000-0000-0002-000000000006','Sanofi'),
 ('00000000-0000-0000-0002-000000000007','Portugal');

-- Las listas de fiscalización de este archivo son de PRUEBA: en producción vienen del
-- catálogo maestro, verificado contra el Anexo 2 del DS 023-2001-SA vigente.
INSERT INTO catalogo.producto_maestro (id, nombre, principio_activo_id, concentracion, forma_farmaceutica, laboratorio_id,
  registro_sanitario, codigo_oppf, es_generico, condicion_venta, tipo_fiscalizado, lista_fiscalizacion,
  afectacion_igv, requiere_frio, prohibido, motivo_prohibicion) VALUES
 ('00000000-0000-0000-0003-000000000001','Panadol Forte 500 mg','00000000-0000-0000-0001-000000000001','500 mg','Tableta','00000000-0000-0000-0002-000000000001','EE-01370','EN02341',false,'sin_receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000002','Paracetamol 500 mg','00000000-0000-0000-0001-000000000001','500 mg','Tableta','00000000-0000-0000-0002-000000000002','EN-01507','EN02342',true,'sin_receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000003','Amoxicilina 500 mg','00000000-0000-0000-0001-000000000002','500 mg','Cápsula','00000000-0000-0000-0002-000000000002','EN-10685','EN01877',true,'receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000004','Amoxil 500 mg','00000000-0000-0000-0001-000000000002','500 mg','Cápsula','00000000-0000-0000-0002-000000000001','EE-10822','EN01878',false,'receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000005','Omeprazol 20 mg','00000000-0000-0000-0001-000000000003','20 mg','Cápsula','00000000-0000-0000-0002-000000000004','EN-10959','EN04455',true,'sin_receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000006','Nexium 20 mg','00000000-0000-0000-0001-000000000003','20 mg','Tableta','00000000-0000-0000-0002-000000000003','EE-11096','EN04456',false,'sin_receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000007','Losartán 50 mg','00000000-0000-0000-0001-000000000004','50 mg','Tableta','00000000-0000-0000-0002-000000000007','EN-11507',NULL,true,'receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000008','Clonazepam 2 mg','00000000-0000-0000-0001-000000000005','2 mg','Tableta','00000000-0000-0000-0002-000000000005','EE-11781','EN07310',false,'receta_especial','psicotropico','IV-B (prueba)','gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000009','Lantus 100 UI/ml lapicero 3 ml','00000000-0000-0000-0001-000000000006','100 UI/ml','Solución inyectable','00000000-0000-0000-0002-000000000006','EE-12466','EN09210',false,'receta',NULL,NULL,'exonerado',true,false,NULL),
 ('00000000-0000-0000-0003-000000000010','Galletas surtidas 120 g',NULL,NULL,NULL,NULL,NULL,NULL,false,'sin_receta',NULL,NULL,'gravado',false,true,'RM 734-2025/MINSA: alimentos (salvo agua, electrolitos y regímenes especiales)'),
 ('00000000-0000-0000-0003-000000000011','Loratadina 10 mg','00000000-0000-0000-0001-000000000007','10 mg','Tableta','00000000-0000-0000-0002-000000000004','EN-11233','EN08120',true,'sin_receta',NULL,NULL,'gravado',false,false,NULL),
 ('00000000-0000-0000-0003-000000000012','Ibuprofeno 400 mg','00000000-0000-0000-0001-000000000008','400 mg','Tableta','00000000-0000-0000-0002-000000000007','EN-11111','EN03118',true,'sin_receta',NULL,NULL,'gravado',false,false,NULL);

-- ---------------------------------------------------------------- empresa, sedes, usuarios
INSERT INTO app.empresa (id, ruc, razon_social, nombre_comercial) VALUES
 ('10000000-0000-0000-0000-000000000001','20601234567','Botica San Martín E.I.R.L.','Botica San Martín'),
 ('10000000-0000-0000-0000-000000000002','20548891203','Boticas Vida Sana S.A.C.','Vida Sana');   -- otro tenant: para probar aislamiento

INSERT INTO app.sede (id, tenant_id, nombre, direccion, codigo_anexo_sunat) VALUES
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Sede Central','Av. Grau 412, San Martín de Porres','0000'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Sucursal Norte','Los Olivos','0001'),
 ('20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000002','Vida Sana Comas','Comas','0000');

-- Todos entran con la clave de prueba «Clave-de-prueba-1» (hash argon2id). Nunca en producción.
\set hash_prueba '$argon2id$v=19$m=19456,t=2,p=1$9pHGU07+fotUSe885FEsAg$oaNBTk+q+B+xds0cX7Huk0ss3q4FTSCqqktuhrDJteY'
INSERT INTO app.usuario (id, tenant_id, nombre, documento, email, hash_clave, rol, colegiatura) VALUES
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Luis Ramos','45678901','luis@sanmartin.pe',:'hash_prueba','cajero',NULL),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','QF. Diego Ponce','41112223','diego@sanmartin.pe',:'hash_prueba','quimico_farmaceutico','CQFP 20481'),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','QF. Rosa Mendoza','40001112','rosa@sanmartin.pe',:'hash_prueba','director_tecnico','CQFP 12345'),
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Carla Ibáñez','43334445','carla@sanmartin.pe',:'hash_prueba','administrador',NULL),
 ('30000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001','Jorge Salazar','08887776','jorge@sanmartin.pe',:'hash_prueba','dueno',NULL),
 ('30000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000002','Martín Salcedo','40404040','martin@vidasana.pe',:'hash_prueba','dueno',NULL);

INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id)
SELECT u.tenant_id, u.id, s.id FROM app.usuario u JOIN app.sede s ON s.tenant_id = u.tenant_id;

-- Después del reparto de sedes: Nadia solo trabaja en Norte; Elena ya no trabaja aquí.
INSERT INTO app.usuario (id, tenant_id, nombre, documento, email, hash_clave, rol, activo, desactivado_en) VALUES
 ('30000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000001','Nadia Quispe','47776665','nadia@sanmartin.pe',:'hash_prueba','cajero',true,NULL),
 ('30000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000001','Elena Torres','46665554','elena@sanmartin.pe',:'hash_prueba','cajero',false,now());
INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id) VALUES
 ('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------- productos de la botica
INSERT INTO app.producto (id, tenant_id, producto_maestro_id, nombre)
SELECT ('40000000-0000-0000-0000-0000000000' || right(m.id::text, 2))::uuid, '10000000-0000-0000-0000-000000000001', m.id, m.nombre
  FROM catalogo.producto_maestro m WHERE NOT m.prohibido;

INSERT INTO app.presentacion (tenant_id, producto_id, nombre, factor, codigo_barras, precio) VALUES
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','Caja x 100',100,'7750001004817',32.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','Blíster x 10',10,NULL,4.50),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','Tableta',1,NULL,0.60),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','Caja x 100',100,'7750001009634',12.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','Tableta',1,NULL,0.20),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003','Caja x 100',100,NULL,28.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003','Cápsula',1,NULL,0.45),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000004','Caja x 50',50,NULL,62.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000005','Caja x 30',30,NULL,11.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000005','Cápsula',1,NULL,0.45),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000006','Caja x 28',28,NULL,89.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000007','Caja x 30',30,NULL,9.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008','Caja x 30',30,NULL,22.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008','Tableta',1,NULL,0.90),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000009','Lapicero',1,NULL,96.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000011','Caja x 30',30,NULL,6.00),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000011','Tableta',1,NULL,0.25),
 ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000012','Tableta',1,NULL,0.25);

-- ---------------------------------------------------------------- lotes + movimiento de ingreso inicial
-- Un lote nace con stock 0; el stock entra con su movimiento (G2).
CREATE TEMP TABLE _lotes (id uuid, sede char(1), prod text, numero text, dias int, unidades int, costo numeric);
INSERT INTO _lotes VALUES
 ('50000000-0000-0000-0000-000000000001','C','01','L-2103',   95, 160, 0.21),   -- Panadol: vence primero
 ('50000000-0000-0000-0000-000000000002','C','01','L-2291',  480, 420, 0.22),   -- Panadol: vence después
 ('50000000-0000-0000-0000-000000000003','C','02','G-7781',  610, 900, 0.07),   -- Paracetamol genérico central
 ('50000000-0000-0000-0000-000000000004','N','02','N-50',     40,  50, 0.07),   -- norte: primer lote con menos de una caja
 ('50000000-0000-0000-0000-000000000005','N','02','N-3102',  610, 290, 0.07),   -- norte: total 340
 ('50000000-0000-0000-0000-000000000006','C','03','L-1700',  -12,  40, 0.18),   -- VENCIDO con stock
 ('50000000-0000-0000-0000-000000000007','C','03','L-1842',  330, 220, 0.18),
 ('50000000-0000-0000-0000-000000000008','C','04','L-9012',  520, 300, 0.95),
 ('50000000-0000-0000-0000-000000000009','C','05','G-3312',  210, 150, 0.22),   -- Omeprazol genérico: 150
 ('50000000-0000-0000-0000-000000000010','C','06','L-6677',  450, 560, 2.10),   -- Nexium: 560 → cobertura 21 %
 ('50000000-0000-0000-0000-000000000011','C','07','G-1199',  260, 330, 0.14),   -- Losartán sin código OPPF
 ('50000000-0000-0000-0000-000000000012','C','08','C-4401',  390, 180, 0.40),   -- Clonazepam
 ('50000000-0000-0000-0000-000000000013','C','09','I-3317',  210,  14, 61.50),  -- Lantus exonerado, frío
 ('50000000-0000-0000-0000-000000000014','C','11','G-HOY',     0,  30, 0.09),   -- Loratadina: vence HOY
 ('50000000-0000-0000-0000-000000000015','C','11','G-6612',   48, 210, 0.09);

INSERT INTO app.lote (id, tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario)
SELECT l.id, '10000000-0000-0000-0000-000000000001',
       CASE l.sede WHEN 'C' THEN '20000000-0000-0000-0000-000000000001'::uuid ELSE '20000000-0000-0000-0000-000000000002'::uuid END,
       ('40000000-0000-0000-0000-0000000000' || l.prod)::uuid, l.numero, (SELECT d FROM _hoy) + l.dias, l.costo
  FROM _lotes l;

INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, motivo, usuario_id)
SELECT lo.tenant_id, lo.sede_id, lo.id, lo.producto_id, 'ingreso_inicial', l.unidades, l.costo, 'Inventario inicial', '30000000-0000-0000-0000-000000000003'
  FROM _lotes l JOIN app.lote lo ON lo.id = l.id;

-- ---------------------------------------------------------------- caja, series, ambientes
INSERT INTO app.serie (tenant_id, sede_id, tipo, serie, ultimo_numero) VALUES
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','03','B001',4517),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','01','F001',61),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','07','BC01',139),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','03','B002',1799),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','07','BC02',0),
 -- La nota de crédito de una factura lleva una serie que empieza con F, como la factura.
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','07','FC01',0);

INSERT INTO app.turno_caja (id, tenant_id, sede_id, monto_inicial, abierto_por) VALUES
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',150.00,'30000000-0000-0000-0000-000000000001');

INSERT INTO app.ambiente (id, tenant_id, sede_id, nombre, t_min, t_max, h_min, h_max) VALUES
 ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Sala de dispensación',15,25,30,70),
 ('70000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Almacén',15,25,30,70),
 ('70000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Refrigeración (termolábiles)',2,8,30,80);

-- ---------------------------------------------------------------- proveedor y recepción en revisión
INSERT INTO app.proveedor (id, tenant_id, ruc, razon_social, dias_credito) VALUES
 ('80000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20100085225','Química Suiza',30);

INSERT INTO app.recepcion (id, tenant_id, sede_id, proveedor_id, documento_proveedor, desde_xml, recibido_por) VALUES
 ('81000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',
  '80000000-0000-0000-0000-000000000001','F001-0008452',true,'30000000-0000-0000-0000-000000000003');

-- Dos líneas que NO pueden cargarse: una sin vencimiento, otra sin vincular.
INSERT INTO app.recepcion_item (tenant_id, recepcion_id, descripcion_origen, producto_id, lote_numero, vencimiento, unidades, costo_unitario) VALUES
 ('10000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','Ibuprofeno 400 mg genérico','40000000-0000-0000-0000-000000000012','G-5590',NULL,200,0.088),
 ('10000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','LORATADINA 10MG TAB X 30 MEDIF',NULL,'G-7120',(SELECT d FROM _hoy) + 500,90,0.085);

-- ---------------------------------------------------------------- clientes
INSERT INTO app.cliente (id, tenant_id, tipo_documento, numero_documento, nombre, telefono) VALUES
 ('90000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','DNI','41235678','Rosa Quispe Ayala','987654321'),
 ('90000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','DNI','08765432','Luis Paredes Vega','986112330');
INSERT INTO app.consentimiento (tenant_id, cliente_id, finalidad, usuario_id) VALUES
 ('10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','promociones_whatsapp','30000000-0000-0000-0000-000000000001');
INSERT INTO app.tratamiento_cliente (tenant_id, cliente_id, producto_id, descripcion, creado_por) VALUES
 ('10000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001',NULL,'Metformina 850 mg · continuo','30000000-0000-0000-0000-000000000002');

-- Consola
INSERT INTO consola.plan (codigo, nombre, precio, por_sede, min_sedes, max_sedes, max_usuarios, modulos) VALUES
 ('botica','Botica',79,false,1,1,4,'{pos,comprobantes,inventario,encargos,clientes,caja,proveedores,compras,suscripcion}'),
 ('cumplimiento','Botica + Cumplimiento',129,false,1,1,8,'{pos,comprobantes,inventario,encargos,clientes,caja,proveedores,compras,cuentaspagar,controlados,observatorio,genericos,temperatura,expediente,panel,reportes,suscripcion}'),
 ('cadena','Cadena',99,true,3,NULL,NULL,'{pos,comprobantes,inventario,encargos,clientes,caja,proveedores,compras,cuentaspagar,controlados,observatorio,genericos,temperatura,expediente,panel,reportes,crm,traslados,api,suscripcion}');
INSERT INTO consola.cuenta (tenant_id, plan_codigo, estado) VALUES
 ('10000000-0000-0000-0000-000000000001','cumplimiento','activa'),
 ('10000000-0000-0000-0000-000000000002','cadena','activa');

-- Operadores de la consola, con la misma clave de prueba. El secreto del segundo factor también
-- es de prueba y es el mismo para todos: nunca en producción.
INSERT INTO consola.operador (id, nombre, email, rol, hash_clave, mfa_secreto)
SELECT o.id::uuid, o.nombre, o.email, o.rol, u.hash_clave, 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
  FROM (VALUES ('60000000-0000-0000-0000-000000000001','Administración de prueba','admin@consola.test','administrador'),
               ('60000000-0000-0000-0000-000000000002','Soporte de prueba','soporte@consola.test','soporte'),
               ('60000000-0000-0000-0000-000000000003','Catálogo de prueba','catalogo@consola.test','catalogo'),
               ('60000000-0000-0000-0000-000000000004','Comercial de prueba','comercial@consola.test','comercial')) AS o(id, nombre, email, rol)
 CROSS JOIN (SELECT hash_clave FROM app.usuario ORDER BY id LIMIT 1) u;
