import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CENTRAL,
  iniciarApi,
  producto,
  SAN_MARTIN,
  usuario,
  type ApiDePrueba,
  type Quien,
} from '../pruebas/api-de-prueba.js';

const lote = (n: string) => `50000000-0000-0000-0000-0000000000${n}`;
const L_2103 = lote('01');
const L_2291 = lote('02');
const L_1700 = lote('06'); // vencido, con 40
const QUIMICA_SUIZA = '80000000-0000-0000-0000-000000000001';

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
}, 180_000);
afterAll(() => api?.cerrar());

const stock = async (id: string) =>
  Number(await api.sql(`SELECT stock FROM app.lote WHERE id = '${id}'`));
const movimientos = (id: string) =>
  api.filas(`SELECT tipo, cantidad, usuario_id AS usuario, documento_tipo AS documento
               FROM app.movimiento_inventario WHERE lote_id = '${id}' AND tipo <> 'ingreso_inicial'
              ORDER BY creado_en`);
const hoy = () => api.sql('SELECT app.hoy_lima()');
const ventaDe = async (presentacion: string, cantidad: number, total: string) => {
  const [p] = await api.filas<{ id: string }>(
    `SELECT id FROM app.presentacion WHERE producto_id = '${producto('01')}' AND nombre = '${presentacion}'`,
  );
  return api.exito('cajero', 'POST', 'ventas/cobrar', {
    sedeId: CENTRAL,
    clave: crypto.randomUUID(),
    lineas: [{ presentacionId: p!.id, cantidad }],
    pagos: [{ medio: 'efectivo', monto: total }],
  });
};

describe('RN-INV-08 · conteo cíclico (F2-05)', () => {
  const contar = (quien: Quien, lotes: object[]) => api.enviar(quien, 'POST', 'conteos', { lotes });

  it('CA-22 contar 400 donde el sistema dice 420 deja un ajuste de −20 en ese lote y no toca los demás', async () => {
    const respuesta = await contar('DT', [{ loteId: L_2291, stockVisto: 420, contado: 400 }]);
    expect(await respuesta.json()).toMatchObject({
      contados: 1,
      ajustes: [{ lote: 'L-2291', antes: 420, contado: 400, diferencia: -20 }],
    });
    expect(await movimientos(L_2291)).toEqual([
      { tipo: 'ajuste_conteo', cantidad: -20, usuario: usuario('03'), documento: 'conteo' },
    ]);
    expect(await stock(L_2291)).toBe(400);
    expect(await movimientos(L_2103)).toEqual([]);
    expect(
      await api.sql(`SELECT count(*) FROM app.bitacora WHERE accion = 'ajuste_inventario'`),
    ).toBe('1');
  });

  it('un lote vencido también se cuenta, y si cuadra no genera movimiento', async () => {
    expect(
      (await contar('administrador', [{ loteId: L_1700, stockVisto: 40, contado: 40 }])).ok,
    ).toBe(true);
    expect(await movimientos(L_1700)).toEqual([]);
  });

  it('si se vendió mientras se contaba, pide contar de nuevo en vez de ajustar mal', async () => {
    await ventaDe('Tableta', 10, '6.00');
    await api.rechazo(
      409,
      { codigo: 'STOCK_CAMBIO', lotes: [{ id: L_2103, stock: 150 }] },
      'DT',
      'POST',
      'conteos',
      {
        lotes: [{ loteId: L_2103, stockVisto: 160, contado: 160 }],
      },
    );
    expect(await stock(L_2103)).toBe(150);
  });

  it.each(['cajero', 'QF', 'dueñoEnNorte'] as const)('el %s no cuenta', async (quien) => {
    await api.rechazo(403, { codigo: 'PERMISO_CONTAR' }, quien, 'POST', 'conteos', {
      lotes: [{ loteId: L_2291, stockVisto: 400, contado: 0 }],
    });
  });

  it('RN-PLA-01 no se cuenta un lote de otra sede, ni el mismo lote dos veces', async () => {
    const uno = { loteId: L_2291, stockVisto: 400, contado: 1 };
    expect((await contar('DT', [{ ...uno, loteId: lote('04') }])).status).toBe(400);
    expect((await contar('DT', [uno, uno])).status).toBe(400);
  });
});

describe('RN-INV-04 · canje y baja (F2-06)', () => {
  it('el lote vencido sale por canje_salida, con su acta', async () => {
    const { lotes } = await api.exito<{ lotes: { lote: string }[] }>(
      'DT',
      'GET',
      'canjes/por-canjear',
    );
    expect(lotes.map((l) => l.lote)).toContain('L-1700');
    expect(lotes.map((l) => l.lote)).not.toContain('L-2291');

    const canje = await api.exito<{ id: string; acta: string }>('DT', 'POST', 'canjes', {
      proveedorId: QUIMICA_SUIZA,
      lotes: [{ loteId: L_1700, unidades: 30 }],
    });
    expect(canje).toMatchObject({
      acta: 'CJ-00001',
      proveedor: { razonSocial: 'Química Suiza' },
      items: [{ lote: 'L-1700', unidades: 30 }],
    });
    expect(await stock(L_1700)).toBe(10);
    expect(await movimientos(L_1700)).toEqual([
      { tipo: 'canje_salida', cantidad: -30, usuario: usuario('03'), documento: 'canje' },
    ]);
  });

  it('no sale más de lo que hay, y si falla una línea no sale ninguna', async () => {
    await api.rechazo(409, { codigo: 'STOCK_INSUFICIENTE' }, 'DT', 'POST', 'canjes', {
      proveedorId: QUIMICA_SUIZA,
      lotes: [
        { loteId: L_2291, unidades: 1 },
        { loteId: L_1700, unidades: 11 },
      ],
    });
    expect(await stock(L_2291)).toBe(400);
    expect(await stock(L_1700)).toBe(10);
  });

  it('la baja exige motivo y queda en bitácora', async () => {
    const baja = { loteId: L_1700, unidades: 10 };
    await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'DT', 'POST', 'bajas', baja);
    await api.exito('DT', 'POST', 'bajas', { ...baja, motivo: 'Frascos rotos' });
    expect(await stock(L_1700)).toBe(0);
    expect(
      await api.filas(
        `SELECT detalle FROM app.bitacora WHERE accion = 'baja' AND tenant_id = '${SAN_MARTIN}'`,
      ),
    ).toEqual([{ detalle: { unidades: 10, motivo: 'Frascos rotos' } }]);
  });

  it('el QF no canjea ni da de baja', async () => {
    for (const ruta of ['canjes', 'bajas']) {
      await api.rechazo(403, { codigo: 'PERMISO_EDITAR_INVENTARIO' }, 'QF', 'POST', ruta, {});
    }
  });
});

describe('RN-INV-09 · kardex (F2-07)', () => {
  interface Kardex {
    stock: number;
    valorizado?: string;
    movimientos: {
      tipo: string;
      saldo: number;
      documento: string | null;
      saldoValorizado?: string;
    }[];
  }
  const kardex = async (quien: Quien, n: string) =>
    api.exito<Kardex>(
      quien,
      'GET',
      `productos/${producto(n)}/kardex?desde=${await hoy()}&hasta=${await hoy()}`,
    );

  it('cada movimiento lleva su documento y el saldo que dejó; el último es el stock', async () => {
    const { stock: actual, movimientos: filas, valorizado } = await kardex('DT', '01');
    expect(filas[0]!.saldo).toBe(actual);
    expect(filas.find((f) => f.tipo === 'venta')!.documento).toMatch(/^B001-\d{8}$/);
    expect(filas.some((f) => f.tipo === 'ajuste_conteo')).toBe(true);
    // 150 × 0,21 + 400 × 0,22
    expect(valorizado).toBe('119.50');
    expect(filas[0]!.saldoValorizado).toBe('119.50');
  });

  it('CA-23 las ventas de Central no aparecen en Norte', async () => {
    await api.exito('DT', 'GET', 'inventario/resumen');
    const { movimientos: filas, stock: enNorte } = await kardex('dueñoEnNorte', '01');
    expect(filas).toEqual([]);
    expect(enNorte).toBe(0);
  });

  it('CA-12 el QF lo ve sin costos y el cajero no lo ve', async () => {
    const respuesta = await kardex('QF', '01');
    expect(JSON.stringify(respuesta)).not.toMatch(/costo|valorizado/i);
    expect(respuesta.movimientos.length).toBeGreaterThan(0);
    await api.rechazo(
      403,
      { codigo: 'PERMISO_VER_INVENTARIO' },
      'cajero',
      'GET',
      'inventario/resumen',
    );
  });
});

describe('inicio', () => {
  it('muestra lo pendiente según el rol, sin decir el efectivo esperado', async () => {
    const deDT = await api.exito<{ hoy: object; pendientes: { vista: string }[] }>(
      'DT',
      'GET',
      'inicio',
    );
    expect(deDT.hoy).toMatchObject({
      venta: '6.00',
      comprobantes: 1,
      margen: expect.any(String) as string,
    });
    expect(deDT.pendientes.map((p) => p.vista)).toContain('compras');
    const deCajero = await api.exito<{ hoy: object; pendientes: { vista: string }[] }>(
      'cajero',
      'GET',
      'inicio',
    );
    expect(deCajero.hoy).not.toHaveProperty('margen');
    expect(deCajero.pendientes.map((p) => p.vista)).not.toContain('compras');
  });

  it('trae lo último vendido y el estado del local; el cajero no ve el inventario', async () => {
    interface Tablero {
      mes: { venta: string };
      ultimas: { numero: string; total: string; medios: string[] }[];
      local: { unidades: number; valorizado?: string } | null;
      pendientes: { vista: string; cuantos: number }[];
    }
    const deDT = await api.exito<Tablero>('DT', 'GET', 'inicio');
    expect(deDT.ultimas[0]).toMatchObject({ total: '6.00', medios: ['efectivo'] });
    expect(deDT.mes.venta).toBe('6.00');
    expect(deDT.local!.valorizado).toMatch(/^\d+\.\d\d$/);
    expect((await api.exito<Tablero>('QF', 'GET', 'inicio')).local).not.toHaveProperty(
      'valorizado',
    );
    expect((await api.exito<Tablero>('cajero', 'GET', 'inicio')).local).toBeNull();

    // El menú cuenta lo mismo que la lista.
    const menu = await api.exito<Record<string, number>>('DT', 'GET', 'inicio/pendientes');
    expect(menu.inicio).toBe(deDT.pendientes.length);
    expect(menu.compras).toBe(
      deDT.pendientes.filter((p) => p.vista === 'compras').reduce((n, p) => n + p.cuantos, 0),
    );
  });

  it('la venta arranca con lo que más sale en esta sede, no en otra', async () => {
    interface AlEmpezar {
      frecuentes: { producto: string }[];
      ultimos: { numero: string }[];
    }
    const central = await api.exito<AlEmpezar>('cajero', 'GET', 'ventas/mostrador');
    expect(central.frecuentes).toHaveLength(1);
    expect(central.ultimos[0]!.numero).toMatch(/^B001-/);
    expect(await api.exito<AlEmpezar>('dueñoEnNorte', 'GET', 'ventas/mostrador')).toEqual({
      frecuentes: [],
      ultimos: [],
    });
  });
});
