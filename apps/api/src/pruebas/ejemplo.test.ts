import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ejecutarOrden, ejecutarSql, iniciarBaseEfimera } from './base-efimera.js';

const CARGAR = ['-q', '-1', '-v', 'ON_ERROR_STOP=1', '-v', 'correo=carla@sanmartin.pe'];
const EMPRESA = "tenant_id = '10000000-0000-0000-0000-000000000001'";

describe('datos de ejemplo (db/ejemplo/datos.sql)', () => {
  let base: StartedPostgreSqlContainer;
  const contar = async (consulta: string) => Number(await ejecutarOrden(base, consulta));

  beforeAll(async () => {
    base = await iniciarBaseEfimera();
    await ejecutarOrden(base, 'CREATE TABLE lote_antes AS SELECT id, stock FROM app.lote');
    await ejecutarOrden(base, 'CREATE TABLE usuario_antes AS SELECT * FROM app.usuario');
    await ejecutarSql(base, 'ejemplo/datos.sql', CARGAR);
  }, 180_000);
  afterAll(() => base?.stop());

  it.each([
    'comprobante',
    'encargo',
    'cliente',
    'orden_compra',
    'documento_proveedor',
    'receta',
    'dispensacion_controlado',
    'registro_ambiental',
    'traslado',
    'canje',
    'conteo',
    'reporte_observatorio',
    'contacto_cliente',
  ])('deja contenido en %s', async (tabla) => {
    expect(await contar(`SELECT count(*) FROM app.${tabla} WHERE ${EMPRESA}`)).toBeGreaterThan(0);
  });

  it('no toca el stock ni los usuarios que ya estaban', async () => {
    expect(
      await contar(
        'SELECT count(*) FROM lote_antes a JOIN app.lote l USING (id) WHERE l.stock <> a.stock',
      ),
    ).toBe(0);
    expect(
      await contar(
        'SELECT count(*) FROM (SELECT * FROM usuario_antes EXCEPT SELECT * FROM app.usuario) x',
      ),
    ).toBe(0);
  });

  it('el kardex cuadra con el stock y nunca pasa por debajo de cero', async () => {
    expect(
      await contar(`SELECT count(*) FROM app.lote l WHERE stock <>
        (SELECT coalesce(sum(cantidad), 0) FROM app.movimiento_inventario WHERE lote_id = l.id)`),
    ).toBe(0);
    expect(
      await contar(`SELECT count(*) FROM (SELECT sum(cantidad) OVER (PARTITION BY lote_id
        ORDER BY creado_en, cantidad DESC) AS saldo FROM app.movimiento_inventario) x WHERE saldo < 0`),
    ).toBe(0);
  });

  it('cada comprobante está pagado completo, con su fecha de Lima y sin huecos en la serie', async () => {
    expect(
      await contar(`SELECT count(*) FROM app.comprobante c WHERE emitido_en > now()
        OR fecha_negocio <> (emitido_en AT TIME ZONE 'America/Lima')::date
        OR total <> (SELECT sum(monto) FROM app.pago WHERE comprobante_id = c.id)`),
    ).toBe(0);
    expect(
      await contar(`SELECT count(*) FROM (SELECT 1 FROM app.comprobante GROUP BY tenant_id, serie
        HAVING max(numero) - min(numero) + 1 <> count(*)) x`),
    ).toBe(0);
  });

  it('la segunda vez no agrega nada', async () => {
    const antes = await contar('SELECT count(*) FROM app.comprobante');
    expect(await ejecutarSql(base, 'ejemplo/datos.sql', CARGAR)).toContain('ya estaban cargados');
    expect(await contar('SELECT count(*) FROM app.comprobante')).toBe(antes);
  });
});
