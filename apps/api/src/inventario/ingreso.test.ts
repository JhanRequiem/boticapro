import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CENTRAL,
  iniciarApi,
  NORTE,
  producto,
  SAN_MARTIN,
  usuario,
  type ApiDePrueba,
  type Quien,
} from '../pruebas/api-de-prueba.js';

const ROSA = usuario('03');
const PANADOL = producto('01');
const LOSARTAN = producto('07');
const IBUPROFENO = producto('12');

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
}, 180_000);
afterAll(() => api?.cerrar());

const ingresado = (cuerpo: object, quien: Quien = 'DT') =>
  api.exito<{ loteId: string; stock: number; costoUnitario: string }>(
    quien,
    'POST',
    'ingresos',
    cuerpo,
  );

async function rechazado(cuerpo: object, estado: number, esperado: object, quien: Quien = 'DT') {
  const antes = await inventario();
  await api.rechazo(estado, esperado, quien, 'POST', 'ingresos', cuerpo);
  expect(await inventario()).toBe(antes);
}

/** Todo lo que un ingreso podría haber tocado: lotes, stock, costos y kardex. */
const inventario = () =>
  api.sql(`SELECT (SELECT json_agg(l ORDER BY l.id) FROM app.lote l)::text ||
            (SELECT count(*) FROM app.movimiento_inventario)`);

/** Día de Lima según la base, a `dias` de hoy. */
const dia = (dias: number) => api.sql(`SELECT app.hoy_lima() + (${dias})`);

const lotes = (numero: string) =>
  api.filas(`SELECT tenant_id AS tenant, sede_id AS sede, producto_id AS producto, vencimiento, stock,
                costo_unitario::text AS costo FROM app.lote WHERE numero = '${numero}'`);
const kardex = (numero: string) =>
  api.filas(`SELECT m.sede_id AS sede, m.producto_id AS producto, m.tipo, m.cantidad,
                m.costo_unitario::text AS costo, m.motivo, m.usuario_id AS usuario
           FROM app.movimiento_inventario m JOIN app.lote l ON l.id = m.lote_id
          WHERE l.numero = '${numero}' ORDER BY m.creado_en`);

const linea = (cambios: object = {}) => ({
  productoId: IBUPROFENO,
  lote: 'G-5590',
  vencimiento: '2099-03-31',
  cantidad: 200,
  costoUnitario: '0.088',
  ...cambios,
});

describe('RN-INV-07 · ingreso manual', () => {
  it('RN-INV-02 crea el lote y su stock entra con un movimiento ingreso_compra', async () => {
    const respuesta = await ingresado(linea());

    expect(respuesta).toEqual({
      loteId: expect.any(String) as string,
      productoId: IBUPROFENO,
      lote: 'G-5590',
      vencimiento: '2099-03-31',
      stock: 200,
      costoUnitario: '0.088000',
    });
    expect(await lotes('G-5590')).toEqual([
      {
        tenant: SAN_MARTIN,
        sede: CENTRAL,
        producto: IBUPROFENO,
        vencimiento: '2099-03-31',
        stock: 200,
        costo: '0.088000',
      },
    ]);
    expect(await kardex('G-5590')).toEqual([
      {
        sede: CENTRAL,
        producto: IBUPROFENO,
        tipo: 'ingreso_compra',
        cantidad: 200,
        costo: '0.088000',
        motivo: 'Ingreso manual',
        usuario: ROSA,
      },
    ]);
  });

  it('RN-INV-05 el mismo lote con el mismo vencimiento suma y promedia su costo', async () => {
    const mismo = { lote: 'PROM-1', cantidad: 100, costoUnitario: '0.10' };
    const primero = await ingresado(linea(mismo));
    const segundo = await ingresado(linea({ ...mismo, cantidad: 200, costoUnitario: '0.20' }));

    // (100 × 0,10 + 200 × 0,20) / 300
    expect(segundo).toMatchObject({
      loteId: primero.loteId,
      stock: 300,
      costoUnitario: '0.166667',
    });
    expect(await lotes('PROM-1')).toMatchObject([{ stock: 300, costo: '0.166667' }]);
    // El kardex conserva lo que costó cada compra.
    expect(await kardex('PROM-1')).toMatchObject([
      { cantidad: 100, costo: '0.100000' },
      { cantidad: 200, costo: '0.200000' },
    ]);
  });

  it('un lote agotado que vuelve a entrar toma el costo nuevo', async () => {
    const { loteId } = await ingresado(linea({ lote: 'AGOTADO', cantidad: 10 }));
    await api.sql(`INSERT INTO app.movimiento_inventario
         (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, usuario_id)
       VALUES ('${SAN_MARTIN}', '${CENTRAL}', '${loteId}', '${IBUPROFENO}', 'baja', -10, 0.088, '${ROSA}')`);
    expect(
      await ingresado(linea({ lote: 'AGOTADO', cantidad: 5, costoUnitario: '0.30' })),
    ).toMatchObject({ loteId, stock: 5, costoUnitario: '0.300000' });
  });

  it('dos ingresos del mismo lote a la vez no pierden unidades', async () => {
    await Promise.all(
      Array.from({ length: 8 }, () => ingresado(linea({ lote: 'A-LA-VEZ', cantidad: 10 }))),
    );
    expect(await lotes('A-LA-VEZ')).toMatchObject([{ stock: 80, costo: '0.088000' }]);
  });

  it('el número de lote se reconoce aunque cambien mayúsculas y espacios', async () => {
    const primero = await ingresado(linea({ lote: 'AB 77' }));
    expect(await ingresado(linea({ lote: '  ab  77 ' }))).toMatchObject({
      loteId: primero.loteId,
      lote: 'AB 77',
      stock: 400,
    });
  });

  it('RN-INV-04 si el envase solo dice mes y año, vence el último día de ese mes', async () => {
    expect(await ingresado(linea({ lote: 'BISIESTO', vencimiento: '2096-02' }))).toMatchObject({
      vencimiento: '2096-02-29',
    });
    expect(await ingresado(linea({ lote: 'DICIEMBRE', vencimiento: '2098-12' }))).toMatchObject({
      vencimiento: '2098-12-31',
    });
  });

  it('el costo cero entra: es mercadería bonificada', async () => {
    expect(await ingresado(linea({ lote: 'BONO', costoUnitario: '0' }))).toMatchObject({
      costoUnitario: '0.000000',
    });
  });
});

describe('CA-21 · RN-INV-07: lo que no se puede ingresar se rechaza con el motivo', () => {
  it.each<[string, object, string]>([
    ['CA-21 sin vencimiento', { vencimiento: undefined }, 'vencimiento'],
    ['CA-21 con vencimiento vacío', { vencimiento: '' }, 'vencimiento'],
    ['con un día que no existe', { vencimiento: '2099-02-30' }, 'vencimiento'],
    ['con un mes que no existe', { vencimiento: '2099-13' }, 'vencimiento'],
    ['con la fecha en otro orden', { vencimiento: '31/03/2099' }, 'vencimiento'],
    ['sin lote', { lote: '   ' }, 'lote'],
    ['con lote que no es texto', { lote: 2291 }, 'lote'],
    ['con carácter nulo en el lote', { lote: 'L\0' }, 'lote'],
    ['sin cantidad', { cantidad: undefined }, 'cantidad'],
    ['con cantidad cero', { cantidad: 0 }, 'cantidad'],
    ['con cantidad negativa', { cantidad: -5 }, 'cantidad'],
    ['con cantidad fraccionada', { cantidad: 1.5 }, 'cantidad'],
    ['con un código de barras en la cantidad', { cantidad: 7_750_001_004_817 }, 'cantidad'],
    ['sin costo', { costoUnitario: undefined }, 'costo'],
    ['con costo negativo', { costoUnitario: '-0.10' }, 'costo'],
    ['con costo como número', { costoUnitario: 0.1 }, 'costo'],
    ['con siete decimales de costo', { costoUnitario: '0.1234567' }, 'costo'],
    ['sin producto', { productoId: undefined }, 'producto'],
    ['con un producto que no existe', { productoId: producto('99') }, 'producto'],
  ])('%s: 400', async (_caso, cambios, motivo) => {
    await rechazado(linea({ lote: 'MALO', ...cambios }), 400, {
      codigo: 'DATOS_INVALIDOS',
      message: expect.stringContaining(motivo) as string,
    });
  });

  it('CA-21 un lote ya vencido: LOTE_VENCIDO', async () => {
    await rechazado(linea({ lote: 'MALO', vencimiento: await dia(-1) }), 409, {
      codigo: 'LOTE_VENCIDO',
    });
  });

  it('el que vence hoy todavía se vende, así que entra', async () => {
    const hoy = await dia(0);
    expect(await ingresado(linea({ lote: 'VENCE-HOY', vencimiento: hoy }))).toMatchObject({
      vencimiento: hoy,
    });
  });

  it('CA-21 un lote que ya existe con otro vencimiento, y dice cuál tiene', async () => {
    const vencimiento = await dia(480);
    await rechazado(linea({ productoId: PANADOL, lote: 'L-2291' }), 409, {
      codigo: 'LOTE_CON_OTRO_VENCIMIENTO',
      message: expect.stringContaining(vencimiento.split('-').reverse().join('/')) as string,
    });
    // Con el vencimiento correcto, el lote que ya estaba recibe las unidades.
    expect(
      await ingresado(linea({ productoId: PANADOL, lote: 'L-2291', vencimiento, cantidad: 80 })),
    ).toMatchObject({ stock: 500 });
  });

  it('CA-08 CA-21 un producto que la norma prohibió después del alta: PRODUCTO_PROHIBIDO', async () => {
    const prohibir = (si: boolean) =>
      api.sql(`UPDATE catalogo.producto_maestro SET prohibido = ${si}, motivo_prohibicion = 'RM de prueba'
          WHERE id = (SELECT producto_maestro_id FROM app.producto WHERE id = '${LOSARTAN}')`);
    await prohibir(true);
    try {
      await rechazado(linea({ productoId: LOSARTAN }), 409, {
        codigo: 'PRODUCTO_PROHIBIDO',
        message: expect.stringContaining('RM de prueba') as string,
      });
    } finally {
      await prohibir(false);
    }
  });

  it('CA-08 CA-21 un producto que marcó como prohibido la propia botica', async () => {
    const marcar = (si: boolean) =>
      api.sql(`UPDATE app.producto SET prohibido = ${si} WHERE id = '${LOSARTAN}'`);
    await marcar(true);
    try {
      await rechazado(linea({ productoId: LOSARTAN }), 409, { codigo: 'PRODUCTO_PROHIBIDO' });
    } finally {
      await marcar(false);
    }
  });
});

describe('permisos y aislamiento', () => {
  it.each(['cajero', 'QF'] as const)('el %s no ingresa mercadería', async (rol) => {
    await rechazado(linea(), 403, { codigo: 'PERMISO_EDITAR_INVENTARIO' }, rol);
  });

  it('el administrador sí', async () => {
    await ingresado(linea({ lote: 'DE-CARLA' }), 'administrador');
  });

  it('RN-PLA-01 entra a la sede activa: el mismo número en otra sede es otro lote', async () => {
    await ingresado(linea({ lote: 'DOS-SEDES', cantidad: 10 }));
    await ingresado(
      linea({ lote: 'DOS-SEDES', cantidad: 7, vencimiento: '2098-01-31' }),
      'dueñoEnNorte',
    );
    expect(await lotes('DOS-SEDES')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sede: CENTRAL, stock: 10, vencimiento: '2099-03-31' }),
        expect.objectContaining({ sede: NORTE, stock: 7, vencimiento: '2098-01-31' }),
      ]),
    );
  });

  it('RN-PLA-01 otra empresa no ingresa a un producto de San Martín', async () => {
    await rechazado(
      linea(),
      400,
      { message: expect.stringContaining('producto') as string },
      'otraEmpresa',
    );
  });
});

describe('la lista de lotes', () => {
  interface Lote {
    lote: string;
    producto: string;
    stock: number;
    dias: number;
    estado: string;
    costoUnitario?: string;
  }
  const lista = async (quien: Quien, buscar = '') =>
    (await api.exito<{ lotes: Lote[] }>(quien, 'GET', `lotes?buscar=${buscar}`)).lotes;

  it('dice qué está vencido, qué está por vencer y qué está vigente, solo en esta sede', async () => {
    const encontrados = await lista('DT', 'amoxicilina');
    expect(encontrados).toMatchObject([
      { lote: 'L-1700', producto: 'Amoxicilina 500 mg', stock: 40, dias: -12, estado: 'vencido' },
      { lote: 'L-1842', stock: 220, estado: 'vigente', costoUnitario: '0.180000' },
    ]);
    expect(await lista('DT', 'g-6612')).toMatchObject([{ dias: 48, estado: 'por_vencer' }]);
    expect(await lista('dueñoEnNorte', 'amoxicilina')).toEqual([]);
  });

  it('CA-12 el QF la ve sin costos y el cajero no la ve', async () => {
    expect((await lista('QF', 'l-1842'))[0]).not.toHaveProperty('costoUnitario');
    await api.rechazo(403, { codigo: 'PERMISO_VER_INVENTARIO' }, 'cajero', 'GET', 'lotes');
  });
});
