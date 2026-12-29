import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { CENTRAL, iniciarApi, producto, type ApiDePrueba } from '../pruebas/api-de-prueba.js';
import { EMISOR, EmisorDePrueba, type Emisor } from './emisor.js';
import { Envios } from './envios.js';

let api: ApiDePrueba;
let envios: Envios;
let enviar: Emisor['enviar'];
const enviados: string[] = [];

beforeAll(async () => {
  api = await iniciarApi([
    [
      EMISOR,
      {
        enviar: (documento) => {
          enviados.push(documento.numero);
          return enviar(documento);
        },
      } satisfies Emisor,
    ],
  ]);
  envios = api.app.get(Envios);
}, 180_000);
afterAll(() => api?.cerrar());
beforeEach(() => {
  enviados.length = 0;
  enviar = (documento) => new EmisorDePrueba().enviar(documento);
});

async function vender(cambios: object = {}) {
  const presentacionId = await api.sql(
    `SELECT id FROM app.presentacion WHERE producto_id = '${producto('01')}' AND factor = 1`,
  );
  return api.exito<{ id: string; numero: string; estadoSunat: string }>(
    'cajero',
    'POST',
    'ventas/cobrar',
    {
      sedeId: CENTRAL,
      clave: crypto.randomUUID(),
      lineas: [{ presentacionId, cantidad: 1 }],
      pagos: [{ medio: 'efectivo', monto: '0.60' }],
      ...cambios,
    },
  );
}
const estado = (id: string) => api.exito<object>('cajero', 'GET', `comprobantes/${id}`);
/** Hace como si ya hubiera pasado la espera. */
const pasaElTiempo = () =>
  api.sql(`UPDATE app.comprobante SET sunat_proximo_en = now() - interval '1 second'`);

it('F1-15 la venta no espera a SUNAT; luego pasa a aceptado', async () => {
  const venta = await vender();
  expect(venta.estadoSunat).toBe('pendiente');

  await envios.enviarPendientes();
  expect(enviados).toEqual([venta.numero]);
  expect(await estado(venta.id)).toMatchObject({ estadoSunat: 'aceptado' });

  await pasaElTiempo();
  await envios.enviarPendientes();
  expect(enviados).toHaveLength(1);
});

it('F1-15 un rechazo queda visible con su motivo', async () => {
  const { id: clienteId } = await api.exito<{ id: string }>('cajero', 'POST', 'clientes', {
    documento: '20000000001',
    nombre: 'Rechazada S.A.C.',
  });
  const { id } = await vender({ tipo: '01', clienteId });
  await envios.enviarPendientes();
  expect(await estado(id)).toMatchObject({
    estadoSunat: 'rechazado',
    respuestaSunat: expect.stringContaining('RUC') as string,
  });
});

it('F1-15 si el servicio no responde, espera cada vez más y reintenta', async () => {
  const { id, numero } = await vender();
  const espera = () =>
    api
      .sql(
        `SELECT round(extract(epoch FROM sunat_proximo_en - now()) / 60) FROM app.comprobante WHERE id = '${id}'`,
      )
      .then(Number);
  enviar = () => Promise.reject(new Error('sin conexión'));
  await envios.enviarPendientes();
  expect(await estado(id)).toMatchObject({ estadoSunat: 'pendiente' });
  expect(await espera()).toBe(1);

  await envios.enviarPendientes();
  expect(enviados).toEqual([numero]);

  await pasaElTiempo();
  await envios.enviarPendientes();
  expect(await espera()).toBe(2);

  enviar = (documento) => new EmisorDePrueba().enviar(documento);
  await pasaElTiempo();
  await envios.enviarPendientes();
  expect(await estado(id)).toMatchObject({ estadoSunat: 'aceptado' });
});

it('dos procesos a la vez no envían el mismo comprobante', async () => {
  await vender();
  await vender();
  await Promise.all([envios.enviarPendientes(), envios.enviarPendientes()]);
  expect(enviados).toHaveLength(2);
  expect(new Set(enviados).size).toBe(2);
});
