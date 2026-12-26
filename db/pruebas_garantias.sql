-- =============================================================================
-- BoticaPro — Pruebas de las garantías de la base de datos
-- -----------------------------------------------------------------------------
-- Uso:  psql -d <base> -f schema.sql -f datos_de_prueba.sql -f pruebas_garantias.sql
-- Corre como boticapro_app (con RLS). Cada prueba va en su transacción y se
-- revierte. Imprime PASS/FAIL; el resumen final cuenta los FAIL.
-- Estas pruebas NO reemplazan las de la API: prueban que la base, por sí sola,
-- no deja romper las reglas aunque el código de la aplicación se equivoque.
-- =============================================================================
\set QUIET on
\set ON_ERROR_STOP off
-- Cada prueba informa con un NOTICE «RESULTADO|PASS|nombre|detalle»; así sobrevive al ROLLBACK.
CREATE OR REPLACE FUNCTION public._r(prueba text, ok boolean, detalle text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN RAISE NOTICE 'RESULTADO|%|%|%', CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END, prueba, left(coalesce(detalle,''), 90); END $f$;
GRANT EXECUTE ON FUNCTION public._r(text, boolean, text) TO boticapro_app;
SET ROLE boticapro_app;

-- Atajos
\set TENANT_A '10000000-0000-0000-0000-000000000001'
\set TENANT_B '10000000-0000-0000-0000-000000000002'
\set CENTRAL  '20000000-0000-0000-0000-000000000001'
\set NORTE    '20000000-0000-0000-0000-000000000002'
\set SEDE_B   '20000000-0000-0000-0000-000000000009'
\set DT       '30000000-0000-0000-0000-000000000003'

-- T01 · Sin tenant ni sede, una consulta de operación FALLA (no devuelve datos de más)
BEGIN;
DO $$ BEGIN
  PERFORM count(*) FROM app.lote;
  PERFORM public._r('T01 sin tenant la consulta falla', false, 'devolvió filas');
EXCEPTION WHEN others THEN
  PERFORM public._r('T01 sin tenant la consulta falla', true, SQLERRM);
END $$;
ROLLBACK;

-- T02 · Con tenant pero sin sede, también falla
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true);
DO $$ BEGIN
  PERFORM count(*) FROM app.lote;
  PERFORM public._r('T02 sin sede la consulta falla', false, 'devolvió filas');
EXCEPTION WHEN others THEN
  PERFORM public._r('T02 sin sede la consulta falla', true, SQLERRM);
END $$;
ROLLBACK;

-- T03 · Con tenant y sede, solo se ven los lotes de esa sede
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
SELECT public._r('T03 solo la sede activa', count(*) = 13, count(*)::text || ' lotes en Central') FROM app.lote;
ROLLBACK;

-- T04 · Otro tenant no ve nada del primero
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_B', true), set_config('app.sede_id', :'SEDE_B', true);
SELECT public._r('T04 aislamiento entre tenants', count(*) = 0, count(*)::text || ' lotes visibles') FROM app.lote;
SELECT public._r('T04b otro tenant no ve clientes ajenos', count(*) = 0, count(*)::text) FROM app.cliente;
ROLLBACK;

-- T05 · No se puede escribir en una sede distinta de la de operación
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.lote (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',
          '40000000-0000-0000-0000-000000000001','X-1', app.hoy_lima() + 100, 0.1);
  PERFORM public._r('T05 escritura fuera de la sede activa', false, 'se insertó');
EXCEPTION WHEN others THEN
  PERFORM public._r('T05 escritura fuera de la sede activa', true, SQLERRM);
END $$;
ROLLBACK;

-- T06 · FEFO: 200 unidades de Panadol = 160 de L-2103 + 40 de L-2291
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
SELECT public._r('T06 FEFO reparte entre dos lotes',
       string_agg(l.numero || ':' || f.unidades, ',' ORDER BY l.vencimiento) = 'L-2103:160,L-2291:40',
       string_agg(l.numero || ':' || f.unidades, ',' ORDER BY l.vencimiento))
  FROM app.fefo_asignar('40000000-0000-0000-0000-000000000001', 200) f JOIN app.lote l ON l.id = f.lote_id;
ROLLBACK;

-- T07 · FEFO nunca toma el lote vencido aunque tenga stock: 230 de Amoxicilina no alcanza (220 vigentes)
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  PERFORM * FROM app.fefo_asignar('40000000-0000-0000-0000-000000000003', 230);
  PERFORM public._r('T07 lote vencido nunca se asigna', false, 'asignó');
EXCEPTION WHEN sqlstate 'P0001' THEN
  PERFORM public._r('T07 lote vencido nunca se asigna', true, SQLERRM);
END $$;
SELECT public._r('T07b con 220 asigna solo L-1842', string_agg(l.numero, ',') = 'L-1842', string_agg(l.numero || ':' || f.unidades, ','))
  FROM app.fefo_asignar('40000000-0000-0000-0000-000000000003', 220) f JOIN app.lote l ON l.id = f.lote_id;
ROLLBACK;

-- T08 · El lote que vence HOY todavía se vende y va primero
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
SELECT public._r('T08 lote que vence hoy sale primero',
       string_agg(l.numero || ':' || f.unidades, ',' ORDER BY l.vencimiento) = 'G-HOY:30,G-6612:10',
       string_agg(l.numero || ':' || f.unidades, ',' ORDER BY l.vencimiento))
  FROM app.fefo_asignar('40000000-0000-0000-0000-000000000011', 40) f JOIN app.lote l ON l.id = f.lote_id;
ROLLBACK;

-- T09 · Una caja de 100 en Norte cuando el primer lote tiene 50: 50 + 50, no «sin stock»
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'NORTE', true);
SELECT public._r('T09 primer lote menor que la presentación',
       string_agg(l.numero || ':' || f.unidades, ',' ORDER BY l.vencimiento) = 'N-50:50,N-3102:50',
       string_agg(l.numero || ':' || f.unidades, ',' ORDER BY l.vencimiento))
  FROM app.fefo_asignar('40000000-0000-0000-0000-000000000002', 100) f JOIN app.lote l ON l.id = f.lote_id;
ROLLBACK;

-- T10 · El stock no se edita directo
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  UPDATE app.lote SET stock = 999 WHERE numero = 'L-2103';
  PERFORM public._r('T10 UPDATE directo del stock rechazado', false, 'se actualizó');
EXCEPTION WHEN others THEN
  PERFORM public._r('T10 UPDATE directo del stock rechazado', true, SQLERRM);
END $$;
ROLLBACK;

-- T11 · Venta desde un lote vencido rechazada por la base (aunque la API se equivoque)
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, usuario_id)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000006',
          '40000000-0000-0000-0000-000000000003','venta',-1,0.18,'30000000-0000-0000-0000-000000000003');
  PERFORM public._r('T11 venta de lote vencido rechazada', false, 'se registró');
EXCEPTION WHEN sqlstate 'P0002' THEN
  PERFORM public._r('T11 venta de lote vencido rechazada', true, SQLERRM);
END $$;
ROLLBACK;

-- T12 · Una salida mayor que el stock del lote se rechaza (stock nunca negativo)
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, usuario_id)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',
          '40000000-0000-0000-0000-000000000001','venta',-161,0.21,'30000000-0000-0000-0000-000000000003');
  PERFORM public._r('T12 stock nunca negativo', false, 'quedó negativo');
EXCEPTION WHEN check_violation THEN
  PERFORM public._r('T12 stock nunca negativo', true, SQLERRM);
END $$;
ROLLBACK;

-- T12b · Una venta válida descuenta el lote por el movimiento
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
INSERT INTO app.movimiento_inventario (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, usuario_id)
VALUES (:'TENANT_A', :'CENTRAL', '50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'venta', -100, 0.21, :'DT');
SELECT public._r('T12b el movimiento descuenta el lote', stock = 60, stock::text) FROM app.lote WHERE numero = 'L-2103';
ROLLBACK;

-- T13 · El kardex no se edita ni se borra
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  UPDATE app.movimiento_inventario SET cantidad = 1;
  PERFORM public._r('T13 kardex inmutable', false, 'se editó');
EXCEPTION WHEN others THEN
  PERFORM public._r('T13 kardex inmutable', true, SQLERRM);
END $$;
ROLLBACK;

-- T14 · Un producto prohibido no se da de alta
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.producto (tenant_id, producto_maestro_id, nombre)
  VALUES ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0003-000000000010','Galletas');
  PERFORM public._r('T14 prohibido no se da de alta', false, 'se creó');
EXCEPTION WHEN sqlstate 'P0003' THEN
  PERFORM public._r('T14 prohibido no se da de alta', true, SQLERRM);
END $$;
ROLLBACK;

-- T15 · Fuera de rango sin acción correctiva no se guarda; con acción, sí
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.registro_ambiental (tenant_id, sede_id, ambiente_id, temperatura, humedad, usuario_id, fuera_de_rango)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000003',9.4,55,'30000000-0000-0000-0000-000000000003', false);
  PERFORM public._r('T15 fuera de rango exige acción', false, 'se guardó');
EXCEPTION WHEN check_violation THEN
  PERFORM public._r('T15 fuera de rango exige acción', true, SQLERRM);
END $$;
INSERT INTO app.registro_ambiental (tenant_id, sede_id, ambiente_id, temperatura, humedad, usuario_id, fuera_de_rango, accion_correctiva)
VALUES (:'TENANT_A', :'CENTRAL', '70000000-0000-0000-0000-000000000003', 9.4, 55, :'DT', false, 'Se ajustó el termostato y se verificó a los 30 min.');
SELECT public._r('T15b con acción se guarda y queda marcado', fuera_de_rango, fuera_de_rango::text) FROM app.registro_ambiental;
ROLLBACK;

-- T16 · Un solo turno abierto por caja
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.turno_caja (tenant_id, sede_id, monto_inicial, abierto_por)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',100,'30000000-0000-0000-0000-000000000001');
  PERFORM public._r('T16 un turno abierto por caja', false, 'abrió otro');
EXCEPTION WHEN unique_violation THEN
  PERFORM public._r('T16 un turno abierto por caja', true, SQLERRM);
END $$;
ROLLBACK;

-- T17 · Semáforo del 30 %: Omeprazol 150/710 = 21,1 %, faltan 90; la insulina no entra
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
SELECT public._r('T17 semáforo de genéricos', cobertura = 0.2113 AND faltan = 90, cobertura::text || ' / faltan ' || faltan)
  FROM app.v_semaforo_genericos WHERE principio_activo = 'Omeprazol';
SELECT public._r('T17b DCI fuera del listado no se evalúa', count(*) = 0, count(*)::text)
  FROM app.v_semaforo_genericos WHERE principio_activo = 'Insulina glargina';
ROLLBACK;

-- T18 · Receta especial con más de tres días no se dispensa
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
INSERT INTO app.comprobante (id, tenant_id, sede_id, tipo, serie, numero, turno_id, op_gravada, igv, total, usuario_id)
VALUES ('a0000000-0000-0000-0000-000000000001', :'TENANT_A', :'CENTRAL', '03', 'B001', 99999, '60000000-0000-0000-0000-000000000001', 1.53, 0.27, 1.80, :'DT');
INSERT INTO app.receta (id, tenant_id, sede_id, tipo, numero_receta, fecha_emision, paciente_nombre, paciente_documento, diagnostico,
  prescriptor_nombre, prescriptor_colegiatura, adquiriente, registrado_por)
VALUES ('b0000000-0000-0000-0000-000000000001', :'TENANT_A', :'CENTRAL', 'especial', 'RE-1', app.hoy_lima() - 4, 'Paciente', '12345678', 'Dx',
  'Dra. X', 'CMP 1', 'Paciente', :'DT');
DO $$ BEGIN
  INSERT INTO app.dispensacion_controlado (tenant_id, sede_id, libro, correlativo, receta_id, producto_id, unidades, comprobante_id, qf_usuario_id)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','psicotropico', app.siguiente_correlativo_libro('psicotropico'),
          'b0000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008',2,'a0000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003');
  PERFORM public._r('T18 receta especial vencida', false, 'se dispensó');
EXCEPTION WHEN sqlstate 'P0004' THEN
  PERFORM public._r('T18 receta especial vencida', true, SQLERRM);
END $$;
ROLLBACK;

-- T19 · Correlativo de serie sin huecos
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
SELECT public._r('T19 siguiente número de B001', n = 4518, n::text) FROM app.siguiente_numero('B001') n;
ROLLBACK;

-- T20 · Lectura consolidada del dueño: ve las dos sedes, pero no puede escribir en otra
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true),
       set_config('app.sedes_ids', '{' || :'CENTRAL' || ',' || :'NORTE' || '}', true);
SELECT public._r('T20 lectura consolidada de dos sedes', count(*) = 15, count(*)::text) FROM app.lote;
ROLLBACK;

-- T21 · Una boleta sin turno de caja se rechaza
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  INSERT INTO app.comprobante (tenant_id, sede_id, tipo, serie, numero, op_gravada, igv, total, usuario_id)
  VALUES ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','03','B001',1,1,0.18,1.18,'30000000-0000-0000-0000-000000000001');
  PERFORM public._r('T21 venta sin turno rechazada', false, 'se emitió');
EXCEPTION WHEN check_violation THEN
  PERFORM public._r('T21 venta sin turno rechazada', true, SQLERRM);
END $$;
ROLLBACK;

-- T22 · El lote de una recepción no se confirma sin vencimiento
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  UPDATE app.recepcion_item SET lote_id = '50000000-0000-0000-0000-000000000003' WHERE lote_numero = 'G-5590';
  PERFORM public._r('T22 recepción sin vencimiento no se confirma', false, 'se confirmó');
EXCEPTION WHEN check_violation THEN
  PERFORM public._r('T22 recepción sin vencimiento no se confirma', true, SQLERRM);
END $$;
ROLLBACK;

-- T23 · El rol de la aplicación no puede borrar
BEGIN;
SELECT set_config('app.tenant_id', :'TENANT_A', true), set_config('app.sede_id', :'CENTRAL', true);
DO $$ BEGIN
  DELETE FROM app.cliente;
  PERFORM public._r('T23 la app no borra', false, 'borró');
EXCEPTION WHEN insufficient_privilege THEN
  PERFORM public._r('T23 la app no borra', true, SQLERRM);
END $$;
ROLLBACK;

RESET ROLE;
DROP FUNCTION public._r(text, boolean, text);
-- Resumen: psql ... -f pruebas_garantias.sql 2>&1 | grep RESULTADO
