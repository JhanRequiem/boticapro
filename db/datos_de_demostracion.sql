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

-- ---------------------------------------------------------------- más productos en la botica
CREATE TEMP TABLE _nuevos (maestro int, caja text, factor int, precio_caja numeric, suelta text, precio_suelta numeric,
                           central int, norte int, dias int, costo numeric);
INSERT INTO _nuevos VALUES
 (102,'Caja x 100',100, 15.00,'Tableta',   0.30, 480, 260, 420, 0.08),
 (103,'Caja x 100',100, 38.00,'Tableta',   0.60, 360, 180, 510, 0.21),
 (107,'Caja x 30',  30,  7.50,'Tableta',   0.35, 600, 240, 380, 0.12),
 (109,'Caja x 30',  30, 18.00,'Tableta',   0.80, 270, 120, 440, 0.28),
 (110,'Caja x 30',  30,  6.00,'Tableta',   0.30, 420, 210, 300, 0.09),
 (111,'Inhalador',   1, 16.00,NULL,        NULL,  24,  10, 330, 8.40),
 (117,'Frasco',      1,  9.50,NULL,        NULL,  36,  18, 700, 5.10),
 (118,'Frasco',      1,  7.00,NULL,        NULL,  40,  22, 260, 3.60);
INSERT INTO app.producto (id, tenant_id, producto_maestro_id, nombre)
SELECT ('40000000-0000-0000-0000-000000000' || n.maestro)::uuid, '10000000-0000-0000-0000-000000000001', m.id, m.nombre
  FROM _nuevos n JOIN catalogo.producto_maestro m ON m.id = ('00000000-0000-0000-0003-000000000' || n.maestro)::uuid;
INSERT INTO app.presentacion (tenant_id, producto_id, nombre, factor, precio)
SELECT '10000000-0000-0000-0000-000000000001', ('40000000-0000-0000-0000-000000000' || n.maestro)::uuid, v.nombre, v.factor, v.precio
  FROM _nuevos n CROSS JOIN LATERAL (VALUES (n.caja, n.factor, n.precio_caja), (n.suelta, 1, n.precio_suelta)) v(nombre, factor, precio)
 WHERE v.nombre IS NOT NULL;
WITH nuevo AS (
  INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario)
  SELECT '10000000-0000-0000-0000-000000000001', s.sede::uuid, ('40000000-0000-0000-0000-000000000' || n.maestro)::uuid,
         'D-' || n.maestro, app.hoy_lima() + n.dias, n.costo
    FROM _nuevos n CROSS JOIN (VALUES ('20000000-0000-0000-0000-000000000001'), ('20000000-0000-0000-0000-000000000002')) s(sede)
  RETURNING *)
INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, motivo, usuario_id)
SELECT l.tenant_id, l.sede_id, l.id, l.producto_id, 'ingreso_inicial',
       CASE WHEN l.sede_id = '20000000-0000-0000-0000-000000000001' THEN n.central ELSE n.norte END,
       l.costo_unitario, 'Inventario inicial', '30000000-0000-0000-0000-000000000003'
  FROM nuevo l JOIN _nuevos n ON l.producto_id = ('40000000-0000-0000-0000-000000000' || n.maestro)::uuid;
DROP TABLE _nuevos;

-- ---------------------------------------------------------------- clientes inventados
INSERT INTO app.cliente (id, tenant_id, tipo_documento, numero_documento, nombre, telefono)
SELECT ('90000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '10000000-0000-0000-0000-000000000001',
       'DNI', (70000000 + n * 137)::text, nombre, '9000001' || lpad(n::text, 2, '0')
  FROM unnest(ARRAY['Ana Demostración','Beto Demostración','Carmen Demostración','Daniel Demostración','Elsa Demostración',
                    'Fidel Demostración','Gina Demostración','Hugo Demostración','Inés Demostración','Javier Demostración'])
       WITH ORDINALITY AS c(nombre, n);
INSERT INTO app.consentimiento (tenant_id, cliente_id, finalidad, usuario_id)
SELECT tenant_id, id, 'promociones_whatsapp', '30000000-0000-0000-0000-000000000001'
  FROM app.cliente WHERE nombre LIKE '%Demostración' AND right(id::text, 2)::int % 3 <> 0;

-- ---------------------------------------------------------------- tres meses de ventas
-- Lo vendido se compró justo antes, en lotes que quedan en cero: el stock de hoy sigue siendo
-- el de datos_de_prueba.sql. setseed: siempre salen las mismas ventas.
SELECT setseed(0.2026);
CREATE TEMP TABLE _venta AS
SELECT gen_random_uuid() AS id, s.sede, d.dia, app.hoy_lima() - d.dia AS fecha,
       ((app.hoy_lima() - d.dia) + time '08:10' + random() * interval '12 hours') AT TIME ZONE 'America/Lima' AS en,
       random() AS azar_producto, random() AS azar_cantidad, random() AS azar_medio, random() AS azar_cliente, random() AS azar_quien
  FROM (VALUES ('20000000-0000-0000-0000-000000000001'::uuid, 16), ('20000000-0000-0000-0000-000000000002'::uuid, 9)) s(sede, ventas)
 CROSS JOIN generate_series(1, 89) d(dia)
 CROSS JOIN LATERAL generate_series(1, s.ventas + (random() * 6)::int - (CASE WHEN extract(isodow FROM app.hoy_lima() - d.dia) = 7 THEN 6 ELSE 0 END)) n;

CREATE TEMP TABLE _surtido AS
SELECT pr.id AS presentacion_id, pr.producto_id, p.nombre || ' · ' || pr.nombre AS descripcion, pr.factor, pr.precio,
       m.afectacion_igv, m.condicion_venta, m.tipo_fiscalizado,
       coalesce((SELECT max(costo_unitario) FROM app.lote l WHERE l.producto_id = p.id), 0.09) AS costo,
       sum(w.peso) OVER (ORDER BY pr.id) - w.peso AS desde, sum(w.peso) OVER (ORDER BY pr.id) AS hasta
  FROM app.presentacion pr JOIN app.producto p ON p.id = pr.producto_id
  JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
 CROSS JOIN LATERAL (SELECT CASE WHEN m.condicion_venta = 'receta_especial' THEN 0.4
                                 WHEN pr.precio > 50 THEN 1 WHEN pr.factor = 1 THEN 9 ELSE 4 END::float8 AS peso) w
 WHERE pr.tenant_id = '10000000-0000-0000-0000-000000000001' AND NOT p.prohibido AND NOT m.prohibido;

CREATE TEMP TABLE _linea AS
SELECT v.*, s.*, CASE WHEN s.factor = 1 AND s.precio < 5 THEN 4 + (v.azar_cantidad * 26)::int
                      ELSE 1 + (v.azar_cantidad * 1.4)::int END AS cantidad
  FROM _venta v JOIN _surtido s
    ON v.azar_producto * (SELECT max(hasta) FROM _surtido) >= s.desde AND v.azar_producto * (SELECT max(hasta) FROM _surtido) < s.hasta;
CREATE INDEX ON _linea (sede, dia);

DO $$
DECLARE
  tenant  constant uuid := '10000000-0000-0000-0000-000000000001';
  dt      constant uuid := '30000000-0000-0000-0000-000000000003';
  qf      constant uuid := '30000000-0000-0000-0000-000000000002';
  luis    constant uuid := '30000000-0000-0000-0000-000000000001';
  elena   constant uuid := '30000000-0000-0000-0000-000000000007';
  nadia   constant uuid := '30000000-0000-0000-0000-000000000006';
  sedes   constant uuid[] := ARRAY['20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002'];
  v_sede uuid; v_prov uuid; v_rec uuid; v_doc uuid; v_lote uuid; v_turno uuid; v_item uuid; v_receta uuid; v_nota uuid;
  v_quien uuid; v_cajero uuid; v_total numeric; v_gravada numeric; v_mes int; v_dia int; v_base numeric; v_medio app.medio_pago;
  c record; l record; n int := 0;
BEGIN
  PERFORM set_config('app.tenant_id', tenant::text, true), set_config('app.usuario_id', dt::text, true);
  FOREACH v_sede IN ARRAY sedes LOOP
    PERFORM set_config('app.sede_id', v_sede::text, true);

    -- Una compra al mes con todo lo que se va a vender en él.
    FOR v_mes IN REVERSE 2..0 LOOP
      n := n + 1;
      SELECT id INTO v_prov FROM app.proveedor WHERE tenant_id = tenant ORDER BY (n % 2 = 0), ruc LIMIT 1;
      IF n % 2 = 0 THEN SELECT id INTO v_prov FROM app.proveedor WHERE tenant_id = tenant ORDER BY ruc DESC LIMIT 1; END IF;
      INSERT INTO app.recepcion (tenant_id, sede_id, proveedor_id, documento_proveedor, recibido_por, confirmado_en)
      VALUES (tenant, v_sede, v_prov, 'F002-' || lpad((8100 + n * 37)::text, 7, '0'), dt, now() - (v_mes * 30 + 30) * interval '1 day')
      RETURNING id INTO v_rec;
      v_total := 0;
      FOR c IN SELECT producto_id, max(costo) AS costo, sum(cantidad * factor)::int AS unidades
                 FROM _linea WHERE sede = v_sede AND (dia - 1) / 30 = v_mes GROUP BY producto_id LOOP
        INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario, creado_en)
        VALUES (tenant, v_sede, c.producto_id, 'H-' || n || right(c.producto_id::text, 3), app.hoy_lima() + 200,
                round(c.costo * (1 - 0.03 * v_mes), 4), now() - (v_mes * 30 + 30) * interval '1 day - 1 hour')
        RETURNING id, costo_unitario * c.unidades INTO v_lote, v_base;
        v_total := v_total + v_base;
        INSERT INTO app.recepcion_item (tenant_id, recepcion_id, descripcion_origen, producto_id, lote_numero, vencimiento, unidades, costo_unitario, lote_id)
        SELECT tenant, v_rec, p.nombre, p.id, lo.numero, lo.vencimiento, c.unidades, lo.costo_unitario, lo.id
          FROM app.lote lo JOIN app.producto p ON p.id = lo.producto_id WHERE lo.id = v_lote;
        INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo, documento_id, usuario_id, creado_en)
        SELECT tenant, v_sede, v_lote, c.producto_id, 'ingreso_compra', c.unidades, costo_unitario, 'recepcion', v_rec, dt,
               ((app.hoy_lima() - (v_mes * 30 + 30)) + time '07:30') AT TIME ZONE 'America/Lima' FROM app.lote WHERE id = v_lote;
      END LOOP;
      INSERT INTO app.documento_proveedor (tenant_id, proveedor_id, tipo, numero, emitido_el, vence_el, monto)
      VALUES (tenant, v_prov, 'factura', 'F002-' || lpad((8100 + n * 37)::text, 7, '0'), app.hoy_lima() - (v_mes * 30 + 30),
              app.hoy_lima() - (v_mes * 30) + 4, round(v_total * 1.18, 2)) RETURNING id INTO v_doc;
      IF v_mes > 0 THEN
        INSERT INTO app.pago_proveedor (tenant_id, documento_id, monto, pagado_el, medio, usuario_id)
        VALUES (tenant, v_doc, round(v_total * 1.18, 2), app.hoy_lima() - v_mes * 30, 'Transferencia', dt);
      END IF;
    END LOOP;

    FOR v_dia IN REVERSE 89..1 LOOP
      v_cajero := CASE WHEN v_sede = sedes[2] THEN nadia WHEN v_dia % 3 = 0 THEN elena ELSE luis END;
      INSERT INTO app.turno_caja (tenant_id, sede_id, estado, monto_inicial, abierto_por, abierto_en, cerrado_por, cerrado_en)
      VALUES (tenant, v_sede, 'cerrado', 100, v_cajero, ((app.hoy_lima() - v_dia) + time '08:00') AT TIME ZONE 'America/Lima',
              v_cajero, ((app.hoy_lima() - v_dia) + time '21:00') AT TIME ZONE 'America/Lima') RETURNING id INTO v_turno;
      FOR l IN SELECT * FROM _linea WHERE sede = v_sede AND dia = v_dia ORDER BY en LOOP
        v_quien := CASE WHEN l.condicion_venta = 'sin_receta' THEN v_cajero ELSE qf END;
        v_total := l.precio * l.cantidad;
        v_gravada := round(v_total / 1.18, 2);
        INSERT INTO app.comprobante (id, tenant_id, sede_id, tipo, serie, numero, emitido_en, fecha_negocio, turno_id, cliente_id,
                                     cliente_doc, cliente_nombre, op_gravada, op_exonerada, igv, total, estado_sunat, usuario_id)
        SELECT l.id, tenant, v_sede, '03', x.serie, app.siguiente_numero(x.serie), l.en, l.fecha, v_turno, k.id, k.numero_documento, k.nombre,
               CASE l.afectacion_igv WHEN 'gravado' THEN v_gravada ELSE 0 END, CASE l.afectacion_igv WHEN 'gravado' THEN 0 ELSE v_total END,
               CASE l.afectacion_igv WHEN 'gravado' THEN v_total - v_gravada ELSE 0 END, v_total, 'aceptado', v_quien
          FROM (SELECT CASE WHEN v_sede = sedes[1] THEN 'B001' ELSE 'B002' END::char(4) AS serie) x
          -- Inés y Javier dejaron de venir hace dos meses: salen como clientes por recuperar.
          LEFT JOIN app.cliente k ON l.azar_cliente < 0.4 AND (l.dia > 60 OR l.azar_cliente < 0.28)
               AND k.id = ('90000000-0000-0000-0000-0000000001' || lpad((1 + (l.azar_cliente * 25)::int % 10)::text, 2, '0'))::uuid;
        INSERT INTO app.comprobante_item (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor, precio_unitario, afectacion_igv, total)
        VALUES (tenant, l.id, l.producto_id, l.presentacion_id, l.descripcion, l.cantidad, l.factor, l.precio, l.afectacion_igv, v_total)
        RETURNING id INTO v_item;
        SELECT id INTO v_lote FROM app.lote WHERE sede_id = v_sede AND producto_id = l.producto_id
           AND numero = 'H-' || (n - (v_dia - 1) / 30) || right(l.producto_id::text, 3);
        INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario)
        SELECT tenant, v_item, id, l.cantidad * l.factor, costo_unitario FROM app.lote WHERE id = v_lote;
        INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo, documento_id, usuario_id, creado_en)
        SELECT tenant, v_sede, id, producto_id, 'venta', -l.cantidad * l.factor, costo_unitario, 'comprobante', l.id, v_quien, l.en FROM app.lote WHERE id = v_lote;
        v_medio := CASE WHEN l.azar_medio < 0.46 THEN 'efectivo' WHEN l.azar_medio < 0.76 THEN 'yape'
                        WHEN l.azar_medio < 0.86 THEN 'plin' ELSE 'tarjeta' END::app.medio_pago;
        -- Carmen y Daniel llevan a crédito las últimas semanas.
        IF v_dia <= 25 AND l.azar_cliente < 0.28 AND 1 + (l.azar_cliente * 25)::int % 10 IN (3, 4) THEN v_medio := 'credito'; END IF;
        INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto) VALUES (tenant, l.id, v_medio, v_total);
        IF l.condicion_venta <> 'sin_receta' THEN
          INSERT INTO app.receta (tenant_id, sede_id, tipo, numero_receta, fecha_emision, paciente_nombre, paciente_documento, diagnostico,
                                  prescriptor_nombre, prescriptor_colegiatura, adquiriente, comprobante_item_id, registrado_por, registrado_en)
          SELECT tenant, v_sede, x.tipo::app.tipo_receta, CASE x.tipo WHEN 'especial' THEN 'RE-' || (12000 + v_dia) END, l.fecha - 1,
                 'Paciente Demostración', '70000137', CASE x.tipo WHEN 'especial' THEN 'Diagnóstico de demostración' END,
                 CASE v_dia % 3 WHEN 0 THEN 'Dra. Prueba Uno' ELSE 'Dr. Prueba Dos' END, (90000 + v_dia % 3)::text,
                 CASE x.tipo WHEN 'especial' THEN 'Familiar Demostración' END, v_item, qf, l.en
            FROM (SELECT CASE l.condicion_venta WHEN 'receta_especial' THEN 'especial' ELSE 'simple' END AS tipo) x RETURNING id INTO v_receta;
          IF l.condicion_venta = 'receta_especial' THEN
            INSERT INTO app.dispensacion_controlado (tenant_id, sede_id, libro, correlativo, receta_id, producto_id, unidades, comprobante_id, fecha, qf_usuario_id)
            VALUES (tenant, v_sede, l.tipo_fiscalizado, app.siguiente_correlativo_libro(l.tipo_fiscalizado), v_receta, l.producto_id,
                    l.cantidad * l.factor, l.id, l.fecha, qf);
          END IF;
        END IF;
        -- Elena anuló más que los demás: es la señal que el panel del dueño debe mostrar.
        IF l.condicion_venta = 'sin_receta' AND l.azar_quien < (CASE v_cajero WHEN elena THEN 0.07 ELSE 0.006 END) THEN
          INSERT INTO app.comprobante (tenant_id, sede_id, tipo, serie, numero, emitido_en, fecha_negocio, turno_id, cliente_id, cliente_doc, cliente_nombre,
                                       op_gravada, op_exonerada, igv, total, referencia_id, motivo_codigo, motivo_detalle, estado_sunat, usuario_id)
          SELECT tenant, v_sede, '07', x.serie, app.siguiente_numero(x.serie), l.en + interval '9 minutes', l.fecha, v_turno,
                 c0.cliente_id, c0.cliente_doc, c0.cliente_nombre, c0.op_gravada, c0.op_exonerada,
                 c0.igv, c0.total, c0.id, '01', 'El cliente se arrepintió', 'aceptado', v_cajero
            FROM app.comprobante c0, (SELECT CASE WHEN v_sede = sedes[1] THEN 'BC01' ELSE 'BC02' END::char(4) AS serie) x WHERE c0.id = l.id
          RETURNING id INTO v_nota;
          INSERT INTO app.comprobante_item (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor, precio_unitario, afectacion_igv, total)
          VALUES (tenant, v_nota, l.producto_id, l.presentacion_id, l.descripcion, l.cantidad, l.factor, l.precio, l.afectacion_igv, v_total) RETURNING id INTO v_item;
          INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario)
          SELECT tenant, v_item, id, l.cantidad * l.factor, costo_unitario FROM app.lote WHERE id = v_lote;
          INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo, documento_id, usuario_id, creado_en)
          SELECT tenant, v_sede, id, producto_id, 'devolucion_venta', l.cantidad * l.factor, costo_unitario, 'comprobante', v_nota, v_cajero, l.en + interval '9 minutes'
            FROM app.lote WHERE id = v_lote;
          INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto) VALUES (tenant, v_nota, v_medio, v_total);
        END IF;
      END LOOP;
      INSERT INTO app.arqueo_linea (turno_id, tenant_id, medio, esperado, declarado)
      SELECT v_turno, tenant, m.medio, m.esperado,
             m.esperado - CASE WHEN m.medio = 'efectivo' AND v_cajero = elena AND v_dia % 6 = 0 THEN 12.50
                               WHEN m.medio = 'efectivo' AND v_dia % 17 = 0 THEN 0.50 ELSE 0 END
        FROM (SELECT x.medio, CASE x.medio WHEN 'efectivo' THEN 100 ELSE 0 END
                     + coalesce((SELECT sum(CASE k.tipo WHEN '07' THEN -g.monto ELSE g.monto END) FROM app.pago g JOIN app.comprobante k ON k.id = g.comprobante_id
                                  WHERE k.turno_id = v_turno AND g.medio = x.medio), 0) AS esperado
                FROM unnest(ARRAY['efectivo','yape','plin','tarjeta','transferencia']::app.medio_pago[]) x(medio)) m;
    END LOOP;
  END LOOP;
END $$;
DROP TABLE _linea, _surtido, _venta;

-- El surtido de hoy ya estaba en el estante: así «mercadería que no se movió» tiene de qué hablar.
UPDATE app.lote SET creado_en = now() - interval '100 days' WHERE stock > 0;

-- ---------------------------------------------------------------- crédito, tratamientos y cumpleaños
UPDATE app.cliente SET limite_credito = CASE right(id::text, 1) WHEN '3' THEN 1500 ELSE 1200 END
 WHERE id IN ('90000000-0000-0000-0000-000000000103','90000000-0000-0000-0000-000000000104');
UPDATE app.cliente SET cumpleanos = to_char(app.hoy_lima(), 'MM') || CASE right(id::text, 1) WHEN '2' THEN '-12' ELSE '-27' END
 WHERE id IN ('90000000-0000-0000-0000-000000000102','90000000-0000-0000-0000-000000000107');
INSERT INTO app.tratamiento_cliente (tenant_id, cliente_id, descripcion, creado_por, creado_en)
SELECT '10000000-0000-0000-0000-000000000001', x.cliente::uuid, x.toma, '30000000-0000-0000-0000-000000000002', now() - interval '70 days'
  FROM (VALUES ('90000000-0000-0000-0000-000000000101','Losartán 50 mg, una al día'),
               ('90000000-0000-0000-0000-000000000105','Omeprazol 20 mg, en ayunas')) x(cliente, toma);
-- Rosa toma lo suyo hace meses y no compró este mes: le toca volver.
UPDATE app.tratamiento_cliente SET creado_en = now() - interval '40 days' WHERE cliente_id = '90000000-0000-0000-0000-000000000001';
INSERT INTO app.abono_cliente (tenant_id, sede_id, turno_id, cliente_id, medio, monto, referencia, usuario_id, creado_en)
SELECT tenant_id, sede_id, id, '90000000-0000-0000-0000-000000000103', 'yape', 20, '004417', '30000000-0000-0000-0000-000000000004', now() - interval '3 days'
  FROM app.turno_caja WHERE sede_id = '20000000-0000-0000-0000-000000000001' AND estado = 'cerrado' ORDER BY cerrado_en DESC LIMIT 1;

-- ---------------------------------------------------------------- traslados
-- Uno ya recibido en Norte y otro que viene en camino a Central.
DO $$
DECLARE
  tenant  constant uuid := '10000000-0000-0000-0000-000000000001';
  central constant uuid := '20000000-0000-0000-0000-000000000001';
  norte   constant uuid := '20000000-0000-0000-0000-000000000002';
  dt      constant uuid := '30000000-0000-0000-0000-000000000003';
  t record; o app.lote; v_id uuid; v_llega uuid;
BEGIN
  PERFORM set_config('app.tenant_id', tenant::text, true), set_config('app.usuario_id', dt::text, true);
  FOR t IN SELECT * FROM (VALUES
      ('TR-00001', central, norte, '40000000-0000-0000-0000-000000000005'::uuid, 60, 6, true),
      ('TR-00002', norte, central, '40000000-0000-0000-0000-000000000002'::uuid, 40, 0, false)) x(guia, sale, llega, producto, unidades, dias, recibido) LOOP
    PERFORM set_config('app.sede_id', t.sale::text, true);
    SELECT * INTO o FROM app.lote WHERE sede_id = t.sale AND producto_id = t.producto AND stock >= t.unidades ORDER BY vencimiento DESC LIMIT 1;
    INSERT INTO app.traslado (tenant_id, sede_origen_id, sede_destino_id, numero_guia, enviado_por, enviado_en)
    VALUES (tenant, t.sale, t.llega, t.guia, dt, now() - t.dias * interval '1 day' - interval '2 hours') RETURNING id INTO v_id;
    INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo, documento_id, motivo, usuario_id, creado_en)
    VALUES (tenant, t.sale, o.id, o.producto_id, 'traslado_salida', -t.unidades, o.costo_unitario, 'traslado', v_id, 'Traslado ' || t.guia, dt, now() - t.dias * interval '1 day' - interval '2 hours');
    IF t.recibido THEN
      PERFORM set_config('app.sede_id', t.llega::text, true);
      INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario)
      VALUES (tenant, t.llega, o.producto_id, o.numero, o.vencimiento, o.costo_unitario) RETURNING id INTO v_llega;
      INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo, documento_id, motivo, usuario_id, creado_en)
      VALUES (tenant, t.llega, v_llega, o.producto_id, 'traslado_entrada', t.unidades, o.costo_unitario, 'traslado', v_id, 'Traslado ' || t.guia, dt, now() - t.dias * interval '1 day');
      UPDATE app.traslado SET recibido_por = dt, recibido_en = now() - t.dias * interval '1 day' WHERE id = v_id;
    END IF;
    INSERT INTO app.traslado_item (tenant_id, traslado_id, lote_origen_id, lote_destino_id, unidades)
    VALUES (tenant, v_id, o.id, CASE WHEN t.recibido THEN v_llega END, t.unidades);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- temperatura del último mes
-- Falta un día en el almacén y la refrigeradora se salió de rango una vez, con su corrección.
INSERT INTO app.registro_ambiental (tenant_id, sede_id, ambiente_id, tomado_en, temperatura, humedad, fuera_de_rango, accion_correctiva, usuario_id)
SELECT a.tenant_id, a.sede_id, a.id, ((app.hoy_lima() - d) + time '08:20' + random() * interval '40 minutes') AT TIME ZONE 'America/Lima',
       CASE WHEN a.t_max < 10 THEN CASE d WHEN 12 THEN 9.4 ELSE 3.5 + round(random()::numeric * 3, 1) END ELSE 19 + round(random()::numeric * 4, 1) END,
       50 + round(random()::numeric * 12, 1), false,
       CASE WHEN a.t_max < 10 AND d = 12 THEN 'Se ajustó el termostato y a los 30 minutos marcó 5.1 °C' END,
       '30000000-0000-0000-0000-000000000003'
  FROM app.ambiente a CROSS JOIN generate_series(1, 40) d
 WHERE NOT (a.nombre = 'Almacén' AND d = 9);

-- ---------------------------------------------------------------- la consola del proveedor
-- Cuentas, contactos y pedidos de ayuda inventados: todos dicen «Demostración».
UPDATE consola.cuenta SET alta_en = now() - interval '7 months';
-- Dos sedes no caben en el plan de una: San Martín pasa a Cadena, que además trae los traslados.
UPDATE consola.cuenta SET plan_codigo = 'cadena' WHERE tenant_id = '10000000-0000-0000-0000-000000000001';

CREATE TEMP TABLE _cuenta AS
SELECT x.ruc, x.dias, x.estado, consola.botica_crear(jsonb_build_object(
         'ruc', x.ruc, 'razonSocial', x.nombre || ' S.A.C.', 'nombreComercial', x.nombre, 'direccion', x.distrito, 'plan', x.plan,
         'nombre', 'QF. ' || x.distrito || ' Demostración', 'documento', x.documento, 'correo', x.correo,
         'colegiatura', 'CQFP 9' || x.documento,
         'hashClave', (SELECT hash_clave FROM app.usuario ORDER BY id LIMIT 1))) AS id
  FROM (VALUES
 ('20609988771','Botica Demostración Rosales','Surco','71110001','cumplimiento','rosales@demostracion.test',9,'prueba'),
 ('20612233447','Botica Demostración El Sol','Ate','71110002','botica','elsol@demostracion.test',1,'prueba'),
 ('20554433228','Botica Demostración Lucero','Callao','71110003','botica','lucero@demostracion.test',95,'activa'))
    AS x(ruc, nombre, distrito, documento, plan, correo, dias, estado);
UPDATE consola.cuenta c SET estado = n.estado, alta_en = now() - n.dias * interval '1 day',
       prueba_hasta = app.hoy_lima() + 14 - n.dias
  FROM _cuenta n WHERE n.id = c.tenant_id;

INSERT INTO consola.medio_pago (tenant_id, token_pasarela, marca, ultimos4, vence_mes, vence_anio)
SELECT t.id, t.token, t.marca, t.ultimos4, extract(month FROM t.vence), extract(year FROM t.vence)
  FROM (SELECT '10000000-0000-0000-0000-000000000001'::uuid AS id, 'demo_a' AS token, 'Visa' AS marca, '4242' AS ultimos4, now() + interval '2 years' AS vence
        UNION ALL SELECT '10000000-0000-0000-0000-000000000002', 'demo_b', 'Mastercard', '5454', now() + interval '1 month'
        UNION ALL SELECT id, 'demo_c_rechaza', 'Visa', '0002', now() + interval '1 year' FROM _cuenta WHERE estado = 'activa') t;
-- Los meses anteriores. El de este mes lo cobra la propia consola al arrancar.
INSERT INTO consola.cobro (tenant_id, periodo, monto, estado, intentos, creado_en, pagado_en, ultimo_intento_en, referencia)
SELECT x.id, to_char(m, 'YYYYMM'), x.monto, 'pagado', 1, m, m, m, 'DEMO-' || to_char(m, 'YYYYMM')
  FROM (SELECT '10000000-0000-0000-0000-000000000001'::uuid AS id, 297 AS monto, 6 AS meses
        UNION ALL SELECT '10000000-0000-0000-0000-000000000002', 297, 5
        UNION ALL SELECT id, 79, 2 FROM _cuenta WHERE estado = 'activa') x
 CROSS JOIN generate_series(1, 6) n
 CROSS JOIN LATERAL (SELECT date_trunc('month', app.hoy_lima()) - n * interval '1 month' AS m) f
 WHERE n <= x.meses;

INSERT INTO consola.lead (nombre, correo, whatsapp, botica, distrito, sedes, sistema_actual, formulario, etapa, motivo_perdida, puntaje,
                          utm_source, utm_campaign, pagina_entrada, consiente_comunicaciones, consentimiento_en, responsable_id,
                          proximo_paso_el, tenant_id, mensaje, recurso, creado_en, etapa_desde)
SELECT x.nombre || ' Demostración', lower(replace(x.nombre, ' ', '')) || '@demostracion.test', x.whatsapp, x.botica, x.distrito, x.sedes, x.usa,
       x.formulario, x.etapa, x.perdida, x.puntaje, x.fuente, x.campana, x.pagina, x.consiente, CASE WHEN x.consiente THEN now() END,
       '60000000-0000-0000-0000-000000000004', app.hoy_lima() + x.paso, CASE WHEN x.etapa = 'prueba' THEN (SELECT id FROM _cuenta WHERE ruc = '20609988771')
       WHEN x.etapa = 'ganado' THEN (SELECT id FROM _cuenta WHERE estado = 'activa') END,
       x.mensaje, x.recurso, now() - x.dias * interval '1 day', now() - least(x.dias, 5) * interval '1 day'
  FROM (VALUES
 ('Ana','900 000 001','Botica Demostración Norte','Comas',1,'Cuaderno y Excel','demo','nuevo',NULL,70,'google','observatorio-precios','/cumplimiento',true,NULL::int,1,NULL,NULL),
 ('Beto','900 000 002','Botica Demostración Sur','Villa El Salvador',4,'Otro sistema','demo','demo_agendada',NULL,90,'google','cadenas','/cadenas',true,0,4,NULL,NULL),
 ('Carmen','900 000 003','Botica Demostración Centro','Breña',1,'Cuaderno','contacto','contactado',NULL,55,'facebook','lanzamiento','/precios',false,2,3,'¿Puedo traer mi inventario desde Excel?',NULL),
 ('Dora',NULL,NULL,'Arequipa',NULL,NULL,'recurso','suscriptor',NULL,15,'google',NULL,'/blog/observatorio-precios',true,NULL,8,NULL,'checklist-inspeccion'),
 ('Elio','900 000 005','Botica Demostración Rosales','Surco',1,'Ninguno','prueba','prueba',NULL,80,NULL,NULL,'/',true,3,9,NULL,NULL),
 ('Fina','900 000 006','Botica Demostración Lucero','Callao',1,'Excel','demo','ganado',NULL,75,'google','observatorio-precios','/precios',true,NULL,40,NULL,NULL),
 ('Gino','900 000 007','Botica Demostración Oeste','San Miguel',2,'Otro sistema','prospeccion','demo_hecha',NULL,65,NULL,NULL,NULL,false,-1,12,NULL,NULL),
 ('Hilda','900 000 008','Botica Demostración Este','Ate',1,'Otro sistema','demo','perdido','Se queda con su sistema por el precio',50,'facebook','lanzamiento','/precios',true,NULL,20,NULL,NULL))
   AS x(nombre, whatsapp, botica, distrito, sedes, usa, formulario, etapa, perdida, puntaje, fuente, campana, pagina, consiente, paso, dias, mensaje, recurso);
INSERT INTO consola.lead_actividad (lead_id, tipo, detalle, operador_id, creado_en)
SELECT id, 'whatsapp', 'Se le escribió para coordinar', '60000000-0000-0000-0000-000000000004', creado_en + interval '20 minutes'
  FROM consola.lead WHERE etapa NOT IN ('nuevo', 'suscriptor');
INSERT INTO consola.aviso (operador_id, lead_id, texto)
SELECT responsable_id, id, 'Contacto nuevo: ' || botica FROM consola.lead WHERE etapa = 'nuevo';
INSERT INTO consola.evento_sitio (tipo, pagina, creado_en)
SELECT CASE n % 9 WHEN 0 THEN 'whatsapp' WHEN 1 THEN 'precios' ELSE 'visita' END, '/', now() - n * interval '3 hours' FROM generate_series(1, 220) n;

WITH t AS (
  INSERT INTO consola.ticket (tenant_id, asunto, categoria, prioridad, estado, autor, creado_en, respondido_en) VALUES
   ('10000000-0000-0000-0000-000000000001','¿Cómo anulo una boleta de ayer?','comprobantes','media','respondido','QF. Rosa Mendoza',now() - interval '2 days',now() - interval '47 hours 20 minutes'),
   ('10000000-0000-0000-0000-000000000001','La ticketera imprime muy claro','configuracion','baja','abierto','Carla Ibáñez',now() - interval '3 hours',NULL)
  RETURNING id, asunto, autor, creado_en, respondido_en)
INSERT INTO consola.ticket_mensaje (ticket_id, de_botica, autor, texto, creado_en)
SELECT id, true, autor, asunto, creado_en FROM t
UNION ALL
SELECT id, false, 'Soporte de prueba', 'Entra a la venta, abre el comprobante y elige «Anular».', respondido_en
  FROM t WHERE respondido_en IS NOT NULL;
INSERT INTO consola.comunicado (titulo, cuerpo, hasta, operador_id) VALUES
 ('Bienvenida a BoticaPro','Este es un aviso de demostración: aquí llegan las novedades del sistema.', app.hoy_lima() + 30, '60000000-0000-0000-0000-000000000001');
DROP TABLE _cuenta;
