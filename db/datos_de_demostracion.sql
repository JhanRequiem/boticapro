-- =============================================================================
-- BoticaPro · Datos de DEMOSTRACIÓN. Solo los carga `pnpm demo`, después de datos_de_prueba.sql.
-- Aquí nada es difícil ni lo usa una prueba: es para que las pantallas se vean con contenido.
-- Los registros sanitarios «DE-…» y las listas de fiscalización son inventados.
-- =============================================================================

-- ---------------------------------------------------------------- más catálogo nacional
CREATE TEMP TABLE _demo (id, nombre, principio, concentracion, forma, laboratorio, registro, generico, condicion, fiscalizado, lista) AS
SELECT v.id::uuid, v.nombre, v.principio, v.concentracion, v.forma, v.laboratorio, v.registro, v.generico, v.condicion, v.fiscalizado, v.lista
  FROM (VALUES
 ('00000000-0000-0000-0003-000000000101','Cetirizina 10 mg','Cetirizina','10 mg','Tableta','Medifarma','DE-00101',true,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000102','Diclofenaco 50 mg','Diclofenaco','50 mg','Tableta','Portugal','DE-00102',true,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000103','Naproxeno 550 mg','Naproxeno','550 mg','Tableta','Hersil','DE-00103',true,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000104','Apronax 550 mg','Naproxeno','550 mg','Tableta','Bayer','DE-00104',false,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000105','Azitromicina 500 mg','Azitromicina','500 mg','Tableta','Medifarma','DE-00105',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000106','Ciprofloxacino 500 mg','Ciprofloxacino','500 mg','Tableta','Portugal','DE-00106',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000107','Metformina 850 mg','Metformina','850 mg','Tableta','Hersil','DE-00107',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000108','Glucophage 850 mg','Metformina','850 mg','Tableta','Merck','DE-00108',false,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000109','Atorvastatina 20 mg','Atorvastatina','20 mg','Tableta','Portugal','DE-00109',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000110','Enalapril 10 mg','Enalapril','10 mg','Tableta','Medifarma','DE-00110',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000111','Salbutamol 100 mcg inhalador','Salbutamol','100 mcg/dosis','Aerosol','GSK','DE-00111',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000112','Alprazolam 0.5 mg','Alprazolam','0.5 mg','Tableta','Portugal','DE-00112',true,'receta_especial','psicotropico','IV-B (prueba)'),
 ('00000000-0000-0000-0003-000000000113','Prednisona 5 mg','Prednisona','5 mg','Tableta','Hersil','DE-00113',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000114','Clorfenamina 4 mg','Clorfenamina','4 mg','Tableta','Medifarma','DE-00114',true,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000115','Gravol 50 mg','Dimenhidrinato','50 mg','Tableta','Genfar','DE-00115',false,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000116','Aciclovir 400 mg','Aciclovir','400 mg','Tableta','Genfar','DE-00116',true,'receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000117','Alcohol medicinal 70° 1 L',NULL,NULL,'Solución','Alkofarma','DE-00117',false,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000118','Suero oral sabor fresa 500 ml',NULL,NULL,'Solución','Medifarma','DE-00118',false,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000119','Termómetro digital',NULL,NULL,NULL,NULL,'DE-00119',false,'sin_receta',NULL,NULL),
 ('00000000-0000-0000-0003-000000000120','Protector solar FPS 50 60 ml',NULL,NULL,'Crema','Bayer','DE-00120',false,'sin_receta',NULL,NULL)
  ) AS v(id, nombre, principio, concentracion, forma, laboratorio, registro, generico, condicion, fiscalizado, lista);

INSERT INTO catalogo.principio_activo (nombre)
SELECT DISTINCT principio FROM _demo WHERE principio IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO catalogo.laboratorio (nombre)
SELECT DISTINCT laboratorio FROM _demo WHERE laboratorio IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO catalogo.producto_maestro (id, nombre, principio_activo_id, concentracion, forma_farmaceutica,
  laboratorio_id, registro_sanitario, es_generico, condicion_venta, tipo_fiscalizado, lista_fiscalizacion)
SELECT d.id, d.nombre, p.id, d.concentracion, d.forma, l.id, d.registro, d.generico,
       d.condicion::catalogo.condicion_venta, d.fiscalizado::catalogo.tipo_fiscalizado, d.lista
  FROM _demo d
  LEFT JOIN catalogo.principio_activo p ON p.nombre = d.principio::citext
  LEFT JOIN catalogo.laboratorio l ON l.nombre = d.laboratorio::citext;
DROP TABLE _demo;

-- ---------------------------------------------------------------- otra droguería, para comparar
INSERT INTO app.proveedor (tenant_id, ruc, razon_social, telefono, dias_credito) VALUES
 ('10000000-0000-0000-0000-000000000001','20555555556','Droguería Los Andes (demostración)','01 555 0101',15);
