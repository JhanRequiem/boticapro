import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { CONSULTA, ConsultaDePrueba, type Consulta } from '../integraciones/consulta.js';
import { iniciarApi, type ApiDePrueba, type Quien } from '../pruebas/api-de-prueba.js';

let api: ApiDePrueba;
let consultar: Consulta['consultar'];
beforeAll(async () => {
  api = await iniciarApi([
    [CONSULTA, { consultar: (documento) => consultar(documento) } satisfies Consulta],
  ]);
}, 180_000);
afterAll(() => api?.cerrar());
beforeEach(() => {
  consultar = (documento) => new ConsultaDePrueba().consultar(documento);
});

const consulta = (documento: unknown, quien: Quien = 'DT') =>
  api.exito<{ id: string; nombre: string }>(quien, 'POST', 'clientes/consulta', { documento });
const cuantos = (documento: string) =>
  api.sql(`SELECT count(*) FROM app.cliente WHERE numero_documento = '${documento}'`);

it.each([
  '4123567',
  '412356789',
  '2010007097',
  '201000709701',
  'abcdefgh',
  '',
  41235678,
  '30100070970',
])('F1-16 un documento que no es DNI ni RUC (%s) se rechaza', async (documento) => {
  await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'cajero', 'POST', 'clientes/consulta', {
    documento,
  });
});

it('F1-16 un cliente nuevo se consulta, se crea sin consentimiento y no se repite', async () => {
  const primero = await consulta('40404041');
  expect(primero).toMatchObject({ nombre: 'Ana Lucía Torres Vega', numero_documento: '40404041' });
  expect(
    await api.sql(`SELECT count(*) FROM app.consentimiento WHERE cliente_id = '${primero.id}'`),
  ).toBe('0');

  consultar = () => Promise.reject(new Error('no debería consultar'));
  expect((await consulta('40404041')).id).toBe(primero.id);
  expect(await cuantos('40404041')).toBe('1');
});

it('dos consultas a la vez crean un solo cliente', async () => {
  const [uno, dos] = await Promise.all([consulta('20100070970'), consulta('20100070970', 'QF')]);
  expect(uno.id).toBe(dos.id);
});

it('CA-13 CA-37 el cajero lo recibe enmascarado; QF y DT completo, y queda en la bitácora', async () => {
  const lecturas = () =>
    api.sql(
      `SELECT count(*) FROM app.bitacora WHERE accion = 'ver_paciente' AND entidad = 'cliente'`,
    );
  const antes = Number(await lecturas());
  expect(await consulta('41235678', 'cajero')).toMatchObject({
    nombre: 'R· Q· A·',
    numero_documento: '········',
  });
  expect(Number(await lecturas())).toBe(antes);
  expect(await consulta('41235678', 'QF')).toMatchObject({ nombre: 'Rosa Quispe Ayala' });
  expect(Number(await lecturas())).toBe(antes + 1);
});

it('si no lo encuentra o el servicio falla, se puede escribir a mano', async () => {
  const ruta = ['cajero', 'POST', 'clientes/consulta', { documento: '10101010' }] as const;
  await api.rechazo(404, { codigo: 'DOCUMENTO_NO_ENCONTRADO' }, ...ruta);
  consultar = () => Promise.reject(new Error('caído'));
  await api.rechazo(503, { codigo: 'CONSULTA_NO_DISPONIBLE' }, ...ruta);

  await api.exito('cajero', 'POST', 'clientes', { documento: '10101010', nombre: 'Juan Pérez' });
  expect(await consulta('10101010')).toMatchObject({ nombre: 'Juan Pérez' });
  await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'cajero', 'POST', 'clientes', {
    documento: '10101011',
  });
});
