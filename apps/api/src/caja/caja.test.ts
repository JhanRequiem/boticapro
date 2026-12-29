import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CENTRAL,
  iniciarApi,
  producto,
  usuario,
  type ApiDePrueba,
  type Quien,
} from '../pruebas/api-de-prueba.js';

let api: ApiDePrueba;
let tabletaPanadol: string;
beforeAll(async () => {
  api = await iniciarApi();
  tabletaPanadol = await api.sql(
    `SELECT id FROM app.presentacion WHERE producto_id = '${producto('01')}' AND factor = 1`,
  );
}, 180_000);
afterAll(() => api?.cerrar());

interface Turno {
  id: string;
  montoInicial: string;
  abiertoPor: string;
  egresos: { motivo: string; monto: string }[];
}
interface Cierre {
  lineas: { medio: string; esperado: string; declarado: string; diferencia: string }[];
  diferencia: string;
}

const turnoDe = async (quien: Quien) =>
  (await api.exito<{ turno: Turno | null }>(quien, 'GET', 'caja/turno')).turno;
const abrir = (quien: Quien, montoInicial: unknown) =>
  api.exito<{ turno: Turno }>(quien, 'POST', 'caja/turno', { montoInicial });
const cerrar = (quien: Quien, cambios: object = {}) =>
  api.exito<Cierre>(quien, 'POST', 'caja/cierre', { declarado: declarado(cambios) });
const declarado = (cambios: object = {}) => ({
  efectivo: '0',
  yape: '0',
  plin: '0',
  tarjeta: '0',
  transferencia: '0',
  ...cambios,
});
/** Vende tabletas de Panadol, a S/ 0,60 cada una. */
const vender = (cantidad: number, pagos: object[]) =>
  api.exito<{ id: string }>('cajero', 'POST', 'ventas/cobrar', {
    sedeId: CENTRAL,
    clave: crypto.randomUUID(),
    lineas: [{ presentacionId: tabletaPanadol, cantidad }],
    pagos,
  });

describe('F1-03 · RN-CAJ-01: apertura con monto inicial', () => {
  it('CA-24 un segundo turno en la misma caja se rechaza', async () => {
    expect(await turnoDe('cajero')).toMatchObject({
      montoInicial: '150.00',
      abiertoPor: 'Luis Ramos',
    });
    await api.rechazo(409, { codigo: 'TURNO_ABIERTO' }, 'QF', 'POST', 'caja/turno', {
      montoInicial: '50.00',
    });
  });

  it.each([undefined, '', '-1', 'abc', 100, '10.555'])(
    'sin un monto inicial válido (%s) no abre',
    async (montoInicial) => {
      await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'cajeroEnNorte', 'POST', 'caja/turno', {
        montoInicial,
      });
      expect(await turnoDe('cajeroEnNorte')).toBeNull();
    },
  );

  it('cada sede tiene su turno, con quién lo abrió; cero también se declara', async () => {
    expect((await abrir('cajeroEnNorte', '0')).turno).toMatchObject({
      montoInicial: '0.00',
      abiertoPor: 'Nadia Quispe',
      egresos: [],
    });
    expect(await turnoDe('cajero')).toMatchObject({ abiertoPor: 'Luis Ramos' });
    await cerrar('cajeroEnNorte');
  });
});

describe('F1-13 · cierre a ciegas y egresos', () => {
  it('CA-28 CA-33 lo esperado no se envía antes; luego cuadra por medio de pago', async () => {
    await vender(20, [
      { medio: 'efectivo', monto: '5.00' },
      { medio: 'tarjeta', monto: '7.00' },
    ]);
    await vender(10, [{ medio: 'yape', monto: '6.00', referencia: '123456' }]);
    // Una venta anulada no suma.
    const { id } = await vender(5, [{ medio: 'efectivo', monto: '3.00' }]);
    await api.exito('cajero', 'POST', `comprobantes/${id}/nota-credito`, {
      motivo: '01',
      detalle: 'El cliente se arrepintió',
    });
    // RN-CAJ-03
    expect(
      (
        await api.exito<{ turno: Turno }>('cajero', 'POST', 'caja/egresos', {
          monto: '12.50',
          motivo: 'Taxi por mercadería',
        })
      ).turno.egresos,
    ).toMatchObject([{ monto: '12.50', motivo: 'Taxi por mercadería', usuario: 'Luis Ramos' }]);

    const antes = await (await api.enviar('cajero', 'GET', 'caja/turno')).text();
    expect(antes).not.toMatch(/esperado|diferencia/i);

    // 150 + 5 − 12,50 = 142,50; declara 2 soles menos.
    const cierre = await cerrar('cajero', { efectivo: '140.50', tarjeta: '7', yape: '6.00' });
    expect(cierre).toMatchObject({
      diferencia: '-2.00',
      lineas: [
        { medio: 'efectivo', esperado: '142.50', declarado: '140.50', diferencia: '-2.00' },
        { medio: 'yape', esperado: '6.00', declarado: '6.00', diferencia: '0.00' },
        { medio: 'plin', esperado: '0.00', declarado: '0.00', diferencia: '0.00' },
        { medio: 'tarjeta', esperado: '7.00', declarado: '7.00', diferencia: '0.00' },
        { medio: 'transferencia', esperado: '0.00', declarado: '0.00', diferencia: '0.00' },
      ],
    });
    expect(await turnoDe('cajero')).toBeNull();
    expect(
      await api.filas(
        `SELECT actor_id AS actor, detalle->>'diferencia' AS diferencia FROM app.bitacora
          WHERE accion = 'cierre_con_diferencia'`,
      ),
    ).toEqual([{ actor: usuario('01'), diferencia: '-2.00' }]);
  });

  it('CA-24 con la caja cerrada no se vende, no hay egresos ni segundo cierre', async () => {
    const cerrada = { codigo: 'TURNO_CERRADO' };
    await api.rechazo(409, cerrada, 'cajero', 'POST', 'ventas/cobrar', {
      sedeId: CENTRAL,
      clave: crypto.randomUUID(),
      lineas: [{ presentacionId: tabletaPanadol, cantidad: 1 }],
      pagos: [{ medio: 'efectivo', monto: '0.60' }],
    });
    await api.rechazo(409, cerrada, 'cajero', 'POST', 'caja/egresos', {
      monto: '1',
      motivo: 'Pasaje',
    });
    await api.rechazo(409, cerrada, 'cajero', 'POST', 'caja/cierre', { declarado: declarado() });
  });

  it('anular una venta de un turno anterior descuenta del turno que devuelve el dinero', async () => {
    await abrir('cajero', '100.00');
    const { id } = await vender(10, [{ medio: 'efectivo', monto: '6.00' }]);
    expect(await cerrar('cajero', { efectivo: '106' })).toMatchObject({ diferencia: '0.00' });

    await abrir('cajero', '50.00');
    await api.exito('cajero', 'POST', `comprobantes/${id}/nota-credito`, {
      motivo: '06',
      detalle: 'Devolvió el blíster cerrado',
    });
    const { lineas } = await cerrar('cajero', { efectivo: '44' });
    expect(lineas[0]).toMatchObject({ esperado: '44.00', diferencia: '0.00' });
  });

  it('hay que declarar todos los medios, y el egreso lleva monto y motivo', async () => {
    await abrir('cajero', '10');
    const invalidos = { codigo: 'DATOS_INVALIDOS' };
    await api.rechazo(400, invalidos, 'cajero', 'POST', 'caja/cierre', {
      declarado: declarado({ plin: undefined }),
    });
    await api.rechazo(400, invalidos, 'cajero', 'POST', 'caja/egresos', { monto: '5' });
    await api.rechazo(400, invalidos, 'cajero', 'POST', 'caja/egresos', {
      monto: '0',
      motivo: 'Nada',
    });
    await cerrar('cajero', { efectivo: '15' });
  });

  it('RN-CAJ-04 las diferencias se acumulan por persona, para administrador y dueño', async () => {
    expect(await api.exito('administrador', 'GET', 'caja/diferencias')).toEqual({
      personas: [{ nombre: 'Luis Ramos', cierres: 4, conDiferencia: 2, diferencia: '3.00' }],
    });
    for (const quien of ['cajero', 'QF', 'DT'] as const) {
      await api.rechazo(403, { codigo: 'PERMISO_PANEL' }, quien, 'GET', 'caja/diferencias');
    }
  });
});
