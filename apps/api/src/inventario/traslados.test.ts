import 'reflect-metadata';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  CENTRAL,
  iniciarApi,
  NORTE,
  producto,
  SAN_MARTIN,
  type ApiDePrueba,
} from '../pruebas/api-de-prueba.js';

const G_7781 = '50000000-0000-0000-0000-000000000003'; // Paracetamol en Central: 900 a 0.07
const L_1700 = '50000000-0000-0000-0000-000000000006'; // vencido

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
  await api.sql(
    `UPDATE consola.cuenta SET plan_codigo = 'cadena' WHERE tenant_id = '${SAN_MARTIN}'`,
  );
}, 180_000);
afterAll(() => api?.cerrar());

interface Guia {
  id: string;
  guia: string;
}
const enviar = (unidades: number, loteId = G_7781) =>
  api.exito<Guia>('DT', 'POST', 'traslados', { destinoId: NORTE, lotes: [{ loteId, unidades }] });
const enNorte = () =>
  api.filas(`SELECT l.vencimiento, l.costo_unitario AS costo, l.stock FROM app.lote l
              WHERE l.sede_id = '${NORTE}' AND l.numero = 'G-7781'`);
const stockDe = async (sede: string) =>
  Number(
    await api.sql(
      `SELECT sum(stock) FROM app.lote WHERE producto_id = '${producto('02')}' AND sede_id = '${sede}'`,
    ),
  );

it('RN-INV-10 el Paracetamol llega con el mismo lote, vencimiento y costo con que salió', async () => {
  const [central, norte] = [await stockDe(CENTRAL), await stockDe(NORTE)];
  const { id, guia } = await enviar(100);
  expect(guia).toMatch(/^TR-\d{5}$/);

  // En camino: ya salió de Central y todavía no se vende en Norte.
  expect(await stockDe(CENTRAL)).toBe(central - 100);
  expect(await stockDe(NORTE)).toBe(norte);
  expect(await enNorte()).toEqual([]);

  // Aunque en Central se compre después a otro precio, llega al costo con que salió.
  await api.exito('DT', 'POST', 'ingresos', {
    productoId: producto('02'),
    lote: 'G-7781',
    vencimiento: await api.sql(`SELECT vencimiento FROM app.lote WHERE id = '${G_7781}'`),
    cantidad: 800,
    costoUnitario: '0.09',
  });
  const recibido = await api.exito('dueñoEnNorte', 'POST', `traslados/${id}/recibir`);
  expect(recibido).toMatchObject({ guia, recibidoPor: 'Jorge Salazar', entrante: true });
  expect(await enNorte()).toEqual([
    {
      vencimiento: await api.sql(`SELECT vencimiento FROM app.lote WHERE id = '${G_7781}'`),
      costo: 0.07,
      stock: 100,
    },
  ]);
  expect(
    await api.filas(`SELECT tipo, cantidad, costo_unitario AS costo, sede_id AS sede
                       FROM app.movimiento_inventario WHERE documento_id = '${id}' ORDER BY cantidad`),
  ).toEqual([
    { tipo: 'traslado_salida', cantidad: -100, costo: 0.07, sede: CENTRAL },
    { tipo: 'traslado_entrada', cantidad: 100, costo: 0.07, sede: NORTE },
  ]);
  expect(
    await api.sql(
      `SELECT count(*) FROM app.traslado_item WHERE traslado_id = '${id}' AND lote_destino_id IS NOT NULL`,
    ),
  ).toBe('1');
});

it('se recibe una sola vez, y solo en el destino', async () => {
  const { id } = await enviar(10);
  await api.rechazo(409, { codigo: 'NO_ES_EL_DESTINO' }, 'DT', 'POST', `traslados/${id}/recibir`);
  const intentos = await Promise.all(
    [1, 2].map(() => api.enviar('dueñoEnNorte', 'POST', `traslados/${id}/recibir`)),
  );
  expect(intentos.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(await enNorte()).toMatchObject([{ stock: 110 }]);
});

it('no sale más de lo que hay, ni lo vencido, ni hacia la misma sede', async () => {
  const antes = await stockDe(CENTRAL);
  const pedir = (cuerpo: object) => ['DT', 'POST', 'traslados', cuerpo] as const;
  const lotes = [{ loteId: G_7781, unidades: 99_999 }];
  await api.rechazo(409, { codigo: 'STOCK_INSUFICIENTE' }, ...pedir({ destinoId: NORTE, lotes }));
  await api.rechazo(
    409,
    { codigo: 'LOTE_VENCIDO' },
    ...pedir({ destinoId: NORTE, lotes: [{ loteId: L_1700, unidades: 1 }] }),
  );
  await api.rechazo(
    400,
    { codigo: 'DATOS_INVALIDOS' },
    ...pedir({ destinoId: CENTRAL, lotes: [{ loteId: G_7781, unidades: 1 }] }),
  );
  expect(await stockDe(CENTRAL)).toBe(antes);
  // Lo que falló no dejó un traslado a medias.
  expect(await api.sql(`SELECT count(*) FROM app.traslado`)).toBe('2');
});

it('las dos sedes lo ven, y el destino lo tiene entre sus pendientes', async () => {
  const { id } = await enviar(5);
  const entrante = async (quien: 'DT' | 'dueñoEnNorte') =>
    (
      await api.exito<{ traslados: { id: string; entrante: boolean }[] }>(quien, 'GET', 'traslados')
    ).traslados.find((t) => t.id === id)?.entrante;
  expect(await entrante('DT')).toBe(false);
  expect(await entrante('dueñoEnNorte')).toBe(true);
  expect(await api.exito('dueñoEnNorte', 'GET', `traslados/${id}`)).toMatchObject({
    items: [{ lote: 'G-7781', unidades: 5 }],
  });
  const { pendientes } = await api.exito<{ pendientes: object[] }>('dueñoEnNorte', 'GET', 'inicio');
  expect(pendientes).toContainEqual(expect.objectContaining({ titulo: '1 traslado por recibir' }));
  await api.rechazo(404, {}, 'otraEmpresa', 'GET', `traslados/${id}`);
});

it('el cajero y el QF no trasladan, y sin el plan Cadena el módulo no responde', async () => {
  const cuerpo = { destinoId: NORTE, lotes: [{ loteId: G_7781, unidades: 1 }] };
  for (const quien of ['cajero', 'QF'] as const) {
    await api.rechazo(
      403,
      { codigo: 'PERMISO_EDITAR_INVENTARIO' },
      quien,
      'POST',
      'traslados',
      cuerpo,
    );
  }
  await api.sql(
    `UPDATE consola.cuenta SET plan_codigo = 'cumplimiento' WHERE tenant_id = '${SAN_MARTIN}'`,
  );
  await api.rechazo(403, { codigo: 'MODULO_CERRADO' }, 'DT', 'GET', 'traslados');
});
