import 'reflect-metadata';
import { afterAll, beforeAll, expect, it } from 'vitest';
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

let api: ApiDePrueba;
let hoy: string;
beforeAll(async () => {
  api = await iniciarApi();
  hoy = await api.sql('SELECT app.hoy_lima()');
  await api.exito('cajeroEnNorte', 'POST', 'caja/turno', { montoInicial: '100.00' });
  const vender = async (
    quien: Quien,
    sedeId: string,
    lineas: [string, string, number][],
    pagos: { medio: string; monto: string }[],
    clienteId?: string,
  ) => {
    const pedidas = [];
    for (const [cual, nombre, cantidad] of lineas) {
      const [p] = await api.filas<{ id: string }>(
        `SELECT id FROM app.presentacion WHERE producto_id = '${producto(cual)}' AND nombre = '${nombre}'`,
      );
      pedidas.push({ presentacionId: p!.id, cantidad });
    }
    return api.exito<{ id: string }>(quien, 'POST', 'ventas/cobrar', {
      sedeId,
      clave: crypto.randomUUID(),
      lineas: pedidas,
      pagos,
      clienteId,
    });
  };
  // Central: 121.00 (Nexium y Panadol, pago mixto) y 32.00 que se anula. Norte: 12.00.
  await vender(
    'cajero',
    CENTRAL,
    [
      ['06', 'Caja x 28', 1],
      ['01', 'Caja x 100', 1],
    ],
    [
      { medio: 'efectivo', monto: '100.00' },
      { medio: 'yape', monto: '21.00' },
    ],
    '90000000-0000-0000-0000-000000000001',
  );
  const anulada = await vender(
    'cajero',
    CENTRAL,
    [['01', 'Caja x 100', 1]],
    [{ medio: 'tarjeta', monto: '32.00' }],
  );
  await api.exito('DT', 'POST', `comprobantes/${anulada.id}/nota-credito`, {
    motivo: '01',
    detalle: 'El cliente se arrepintió',
  });
  await vender(
    'cajeroEnNorte',
    NORTE,
    [['02', 'Caja x 100', 1]],
    [{ medio: 'plin', monto: '12.00' }],
  );
}, 180_000);
afterAll(() => api?.cerrar());

interface Reporte {
  resumen: Record<string, string | number>;
  productos: {
    producto: string;
    venta: string;
    clase: string;
    unidades: number;
    ganancia: string;
  }[];
  medios: { medio: string; venta: string }[];
  vendedores: { vendedor: string; venta: string }[];
  laboratorios: { venta: string; ganancia: string }[];
  sedes: { sede: string; venta: string }[];
  sinMovimiento: { producto: string }[];
}
const reporte = (quien: Quien, extra = '') =>
  api.exito<Reporte>(quien, 'GET', `reportes?desde=${hoy}&hasta=${hoy}${extra}`);
const suma = (filas: { venta: string }[]) =>
  filas.reduce((total, { venta }) => total + Number(venta), 0).toFixed(2);

it('RN-REP-01 todos los reportes, el inicio y el panel dan la misma venta del mismo periodo', async () => {
  const r = await reporte('administrador');
  expect(r.resumen).toMatchObject({ venta: '121.00', comprobantes: 2, anulaciones: 1 });
  for (const filas of [r.productos, r.medios, r.vendedores, r.laboratorios, r.sedes]) {
    expect(suma(filas)).toBe('121.00');
  }
  const inicio = await api.exito<{ hoy: object }>('administrador', 'GET', 'inicio');
  const panel = await api.exito<{ hoy: object; dias: { dia: string; venta: string }[] }>(
    'administrador',
    'GET',
    'panel',
  );
  expect(inicio.hoy).toMatchObject({ venta: '121.00', margen: r.resumen.ganancia });
  expect(panel.hoy).toEqual(inicio.hoy);
  expect(panel.dias.at(-1)).toEqual({ dia: hoy, venta: '121.00' });
});

it('la ganancia por producto suma la del periodo, sin IGV y al costo del lote que salió', async () => {
  const { resumen, productos } = await reporte('administrador');
  // Nexium: 89/1.18 − 28 × 2.10. Panadol: 32/1.18 − 100 × 0.21 (lo anulado se compensa solo).
  expect(productos).toMatchObject([
    { venta: '89.00', unidades: 28, ganancia: '16.62', clase: 'A' },
    { venta: '32.00', unidades: 100, ganancia: '6.12', clase: 'A' },
  ]);
  expect(Number(resumen.ganancia)).toBeCloseTo(16.62 + 6.12, 1);
});

it('la nota de crédito resta a quien vendió, no a quien la emitió', async () => {
  const { vendedores } = await reporte('administrador');
  expect(vendedores.map(({ vendedor, venta }) => [vendedor, venta])).toEqual([
    ['Luis Ramos', '121.00'],
  ]);
});

it('lo que no se vendió en el periodo sale como mercadería quieta, con lo que cuesta', async () => {
  await api.sql(`UPDATE app.lote SET creado_en = now() - interval '90 days'`);
  const { sinMovimiento } = await reporte('administrador');
  expect(sinMovimiento[0]).toMatchObject({
    producto: 'Lantus 100 UI/ml lapicero 3 ml',
    valorizado: '861.00',
    ultimaVenta: null,
  });
  expect(sinMovimiento.map(({ producto }) => producto)).not.toContain('Nexium 20 mg');
});

it('RN-REP-02 el dueño suma todas las sedes; los demás solo la suya', async () => {
  const todas = await reporte('dueñoEnNorte', '&sedes=todas');
  expect(todas.resumen.venta).toBe('133.00');
  expect(todas.sedes).toMatchObject([
    { sede: 'Sede Central', venta: '121.00' },
    { sede: 'Sucursal Norte', venta: '12.00' },
  ]);
  expect((await reporte('dueñoEnNorte')).resumen.venta).toBe('12.00');
  for (const ruta of ['panel?sedes=todas', `reportes?desde=${hoy}&hasta=${hoy}&sedes=todas`]) {
    await api.rechazo(403, { codigo: 'PERMISO_LECTURA_CONSOLIDADA' }, 'administrador', 'GET', ruta);
  }
  await api.rechazo(403, { codigo: 'PERMISO_PANEL' }, 'DT', 'GET', 'panel');
});

it('T20 después de leer todas las sedes, el dueño sigue escribiendo solo en la suya', async () => {
  const { sedes } = await api.exito<{ sedes: { nombre: string; activa: boolean }[] }>(
    'dueñoEnNorte',
    'GET',
    'panel?sedes=todas',
  );
  expect(sedes.map(({ nombre, activa }) => [nombre, activa])).toEqual([
    ['Sede Central', false],
    ['Sucursal Norte', true],
  ]);
  // Un lote de Central no sale desde Norte.
  await api.rechazo(400, {}, 'dueñoEnNorte', 'POST', 'bajas', {
    loteId: '50000000-0000-0000-0000-000000000001',
    unidades: 1,
    motivo: 'Intento desde otra sede',
  });
});

it('RN-CAJ-04 el panel señala a quien le falta dinero seguido, las anulaciones de uno solo y lo que faltó al contar', async () => {
  await api.sql(`
    INSERT INTO app.turno_caja (id, tenant_id, sede_id, monto_inicial, abierto_por, estado, cerrado_por, cerrado_en)
    SELECT ('61000000-0000-0000-0000-00000000000' || n)::uuid, '${SAN_MARTIN}', '${CENTRAL}', 100, '${usuario('01')}',
           'cerrado', '${usuario('01')}', now() - n * interval '2 days' FROM generate_series(1, 3) n;
    INSERT INTO app.arqueo_linea (turno_id, tenant_id, medio, esperado, declarado)
    SELECT ('61000000-0000-0000-0000-00000000000' || n)::uuid, '${SAN_MARTIN}', 'efectivo', 200, 200 - 10 * n
      FROM generate_series(1, 3) n`);
  await api.exito('administrador', 'POST', 'conteos', {
    lotes: [{ loteId: '50000000-0000-0000-0000-000000000008', stockVisto: 300, contado: 290 }],
  });
  const { anomalias, arqueos } = await api.exito<{
    anomalias: { nivel: string; titulo: string; detalle: string }[];
    arqueos: object[];
  }>('dueñoEnNorte', 'GET', 'panel?sedes=todas');
  expect(arqueos).toMatchObject([
    { nombre: 'Luis Ramos', cierres: 3, faltantes: 3, diferencia: '-60.00' },
  ]);
  expect(anomalias[0]).toMatchObject({
    nivel: 'alta',
    titulo: 'A Luis Ramos le falta dinero seguido',
  });
  expect(anomalias.map(({ detalle }) => detalle).join(' ')).toContain(
    'Faltaron 10 unidades de 1 producto en el último mes: S/ 9.50 al costo.',
  );
  // Una sola anulación no es un patrón.
  expect(anomalias.some(({ titulo }) => titulo.includes('anulaciones'))).toBe(false);
});

it('un periodo al revés, incompleto o de más de un año se rechaza', async () => {
  for (const periodo of [
    'desde=2026-02-01&hasta=2026-01-01',
    'desde=2026-02-30&hasta=2026-03-01',
    'desde=2024-01-01&hasta=2026-01-01',
    '',
  ]) {
    await api.rechazo(
      400,
      { codigo: 'DATOS_INVALIDOS' },
      'administrador',
      'GET',
      `reportes?${periodo}`,
    );
  }
});
