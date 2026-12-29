import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CENTRAL,
  iniciarApi,
  NORTE,
  producto,
  usuario,
  type ApiDePrueba,
  type Quien,
} from '../pruebas/api-de-prueba.js';

const PANADOL = producto('01');
const PARACETAMOL = producto('02');
const AMOXICILINA = producto('03');
const OMEPRAZOL = producto('05');
const NEXIUM = producto('06');
const CLONAZEPAM = producto('08');
const LANTUS = producto('09');
const LORATADINA = producto('11');
const ROSA_QUISPE = '90000000-0000-0000-0000-000000000001';

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
  await api.exito('cajeroEnNorte', 'POST', 'caja/turno', { montoInicial: '100' });
}, 180_000);
afterAll(() => api?.cerrar());

interface Comprobante {
  id: string;
  numero: string;
  total: string;
  costo?: string;
  margen?: string;
  items: { descripcion: string; lotes: { numero: string; unidades: number }[] }[];
  [campo: string]: unknown;
}
interface Linea {
  presentacionId: string;
  cantidad: number;
  receta?: object;
}

const presentacion = (productoId: string, factor: number) =>
  api.sql(
    `SELECT id FROM app.presentacion WHERE producto_id = '${productoId}' AND factor = ${factor}`,
  );
const linea = async (productoId: string, factor: number, cantidad: number, receta?: object) => ({
  presentacionId: await presentacion(productoId, factor),
  cantidad,
  receta,
});
const sedeDe = (quien: Quien) => (quien.endsWith('EnNorte') ? NORTE : CENTRAL);
const venta = (lineas: Linea[], monto: string, quien: Quien = 'cajero', cambios: object = {}) => ({
  sedeId: sedeDe(quien),
  clave: crypto.randomUUID(),
  lineas,
  pagos: [{ medio: 'efectivo', monto }],
  ...cambios,
});
const cobrar = (lineas: Linea[], monto: string, quien: Quien = 'cajero', cambios: object = {}) =>
  api.exito<Comprobante>(quien, 'POST', 'ventas/cobrar', venta(lineas, monto, quien, cambios));
const noCobra = async (
  estado: number,
  esperado: object,
  lineas: Linea[],
  monto: string,
  quien: Quien = 'cajero',
  cambios: object = {},
) => {
  const antes = await todo();
  await api.rechazo(
    estado,
    esperado,
    quien,
    'POST',
    'ventas/cobrar',
    venta(lineas, monto, quien, cambios),
  );
  expect(await todo()).toBe(antes);
};
/** Lo que una venta a medias dejaría: stock, correlativos, comprobantes, recetas. */
const todo = () =>
  api.sql(`SELECT concat_ws('|',
    (SELECT sum(stock * 1.0 * ('x' || left(md5(id::text), 6))::bit(24)::int) FROM app.lote),
    (SELECT string_agg(serie || ultimo_numero, ',' ORDER BY serie) FROM app.serie),
    (SELECT count(*) FROM app.comprobante), (SELECT count(*) FROM app.pago),
    (SELECT count(*) FROM app.receta), (SELECT count(*) FROM app.movimiento_inventario))`);
const stock = async (numero: string) =>
  Number(await api.sql(`SELECT stock FROM app.lote WHERE numero = '${numero}'`));
const cotizar = (lineas: Linea[], quien: Quien = 'cajero') =>
  api.exito<{
    lineas: { cantidad: number; faltan: number; total: string }[];
    lotes: { numero: string; unidades: number }[];
    total: string;
  }>(quien, 'POST', 'ventas/cotizar', { lineas });
const hoy = (dias = 0) => api.sql(`SELECT app.hoy_lima() + (${dias})`);
const receta = async (cambios: object = {}) => ({
  pacienteNombre: 'Ana Torres',
  pacienteDocumento: '41112223',
  prescriptorNombre: 'Dr. Raúl Peña',
  prescriptorColegiatura: '54321',
  fechaEmision: await hoy(),
  ...cambios,
});

describe('F1-04 · cobro con FEFO', () => {
  let deCa01: Comprobante;

  it('CA-01 CA-05 dos cajas de Panadol: 160 de L-2103 y 40 de L-2291, con su costo', async () => {
    deCa01 = await cobrar([await linea(PANADOL, 100, 2)], '64.00', 'DT');

    expect(deCa01).toMatchObject({
      numero: 'B001-00004518',
      total: '64.00',
      items: [
        {
          descripcion: 'Panadol Forte 500 mg · Caja x 100',
          lotes: [
            { numero: 'L-2103', unidades: 160 },
            { numero: 'L-2291', unidades: 40 },
          ],
        },
      ],
      // 160 × 0,21 + 40 × 0,22
      costo: '42.40',
      // Lo que queda después del IGV y del costo: 54,24 − 42,40
      margen: '11.84',
    });
    expect([await stock('L-2103'), await stock('L-2291')]).toEqual([0, 380]);
    expect(
      await api.filas(
        `SELECT l.numero, m.cantidad, m.costo_unitario::float AS costo, m.usuario_id AS usuario
           FROM app.movimiento_inventario m JOIN app.lote l ON l.id = m.lote_id
          WHERE m.tipo = 'venta' AND m.documento_tipo = 'comprobante' AND m.documento_id = '${deCa01.id}'
          ORDER BY l.numero`,
      ),
    ).toEqual([
      { numero: 'L-2103', cantidad: -160, costo: 0.21, usuario: usuario('03') },
      { numero: 'L-2291', cantidad: -40, costo: 0.22, usuario: usuario('03') },
    ]);
  });

  it('F1-06 CA-12 el cajero y el QF ven la venta sin ningún costo ni margen', async () => {
    for (const quien of ['cajero', 'QF'] as const) {
      for (const ruta of [`comprobantes/${deCa01.id}`, 'comprobantes']) {
        const texto = await (await api.enviar(quien, 'GET', ruta)).text();
        expect(texto).toContain('B001-00004518');
        expect(texto).not.toMatch(/costo|margen/i);
      }
    }
    expect(await api.exito('dueñoEnNorte', 'GET', 'comprobantes')).toMatchObject({
      comprobantes: [],
    });
  });

  it('F1-14 CA-06 CA-31 la nota de crédito exige detalle y repone cada lote', async () => {
    const ruta = `comprobantes/${deCa01.id}/nota-credito`;
    for (const cuerpo of [{ motivo: '01' }, { motivo: '01', detalle: '  ' }, { detalle: 'x' }]) {
      await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'cajero', 'POST', ruta, cuerpo);
    }

    const nota = await api.exito<Comprobante>('cajero', 'POST', ruta, {
      motivo: '01',
      detalle: 'Se cobró dos veces',
    });
    expect(nota).toMatchObject({
      tipo: '07',
      numero: 'BC01-00000140',
      total: '64.00',
      motivo: 'Anulación de la operación',
      motivoDetalle: 'Se cobró dos veces',
      afecta: 'B001-00004518',
      vendedor: 'Luis Ramos',
    });
    expect([await stock('L-2103'), await stock('L-2291')]).toEqual([160, 420]);
    expect(
      await api.filas(
        `SELECT l.numero, m.tipo, m.cantidad FROM app.movimiento_inventario m
           JOIN app.lote l ON l.id = m.lote_id WHERE m.documento_id = '${nota.id}' ORDER BY l.numero`,
      ),
    ).toEqual([
      { numero: 'L-2103', tipo: 'devolucion_venta', cantidad: 160 },
      { numero: 'L-2291', tipo: 'devolucion_venta', cantidad: 40 },
    ]);
    expect(
      await api.filas(`SELECT actor_id AS actor, entidad_id AS entidad FROM app.bitacora
                        WHERE accion = 'nota_credito'`),
    ).toEqual([{ actor: usuario('01'), entidad: nota.id }]);
    expect(await api.exito('cajero', 'GET', `comprobantes/${deCa01.id}`)).toMatchObject({
      anuladoPor: 'BC01-00000140',
    });

    // Una sola vez, y una nota no se anula con otra.
    const otra = { motivo: '01', detalle: 'Otra vez' };
    await api.rechazo(409, { codigo: 'COMPROBANTE_ANULADO' }, 'DT', 'POST', ruta, otra);
    await api.rechazo(
      409,
      { codigo: 'COMPROBANTE_ANULADO' },
      'DT',
      'POST',
      `comprobantes/${nota.id}/nota-credito`,
      otra,
    );
    expect(await stock('L-2103')).toBe(160);
  });

  it('CA-02 menos que el primer lote: sale todo de él', async () => {
    await cobrar([await linea(PANADOL, 10, 1)], '4.50');
    expect([await stock('L-2103'), await stock('L-2291')]).toEqual([150, 420]);
  });

  it('CA-18 en Norte, una caja de 100 sale de dos lotes; CA-29 con la serie B002', async () => {
    const vendido = await cobrar([await linea(PARACETAMOL, 100, 1)], '12.00', 'cajeroEnNorte');
    expect(vendido).toMatchObject({
      numero: 'B002-00001800',
      items: [
        {
          lotes: [
            { numero: 'N-50', unidades: 50 },
            { numero: 'N-3102', unidades: 50 },
          ],
        },
      ],
    });
  });

  it('CA-29 ventas a la vez: correlativo sin huecos y sin vender de más', async () => {
    const lineas = [await linea(OMEPRAZOL, 30, 1), await linea(PANADOL, 1, 1)];
    const alReves = [...lineas].reverse();
    // Hay 150 omeprazoles: alcanza para 5 de las 8.
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        api.enviar(
          i % 2 ? 'cajero' : 'QF',
          'POST',
          'ventas/cobrar',
          venta(i % 2 ? lineas : alReves, '11.60'),
        ),
      ),
    );
    expect(respuestas.map(({ status }) => status).sort()).toEqual([
      201, 201, 201, 201, 201, 409, 409, 409,
    ]);
    expect(await stock('G-3312')).toBe(0);
    expect(
      await api.sql(`SELECT max(numero) - min(numero) + 1 - count(*) FROM app.comprobante
                      WHERE serie = 'B001'`),
    ).toBe('0');
    expect(
      await api.sql(`SELECT s.ultimo_numero - max(c.numero) FROM app.serie s
                       JOIN app.comprobante c USING (tenant_id, serie)
                      WHERE serie = 'B001' GROUP BY s.ultimo_numero`),
    ).toBe('0');
  });

  it('CA-04 dos líneas del mismo producto: la segunda se limita y el cobro revalida', async () => {
    // Clon de caso: Loratadina tiene 240 vigentes.
    const lineas = [await linea(LORATADINA, 30, 7), await linea(LORATADINA, 1, 50)];
    const cotizada = await cotizar(lineas);
    expect(cotizada.lineas).toMatchObject([
      { cantidad: 7, faltan: 0 },
      { cantidad: 30, faltan: 20 },
    ]);
    expect(cotizada.lotes).toMatchObject([
      { numero: 'G-HOY', unidades: 30 },
      { numero: 'G-6612', unidades: 210 },
    ]);
    expect(cotizada.total).toBe('49.50');

    await noCobra(
      409,
      { codigo: 'STOCK_INSUFICIENTE', faltan: 20, message: expect.stringContaining('Loratadina') },
      lineas,
      '54.50',
    );
  });

  it('D-01 reintentar el mismo cobro devuelve la misma venta, no cobra dos veces', async () => {
    const cuerpo = venta([await linea(PANADOL, 1, 5)], '3.00');
    const antes = await stock('L-2103');
    const respuestas = await Promise.all(
      [1, 2, 3].map(() => api.exito<Comprobante>('cajero', 'POST', 'ventas/cobrar', cuerpo)),
    );
    expect(new Set(respuestas.map(({ id }) => id)).size).toBe(1);
    expect(await stock('L-2103')).toBe(antes - 5);
  });

  it('CA-08 lo que la norma prohibió después no se vende', async () => {
    const lineas = [await linea(PANADOL, 1, 1)];
    const prohibir = (si: boolean) =>
      api.sql(`UPDATE catalogo.producto_maestro SET prohibido = ${si}, motivo_prohibicion = 'RM X'
                WHERE id = (SELECT producto_maestro_id FROM app.producto WHERE id = '${PANADOL}')`);
    await prohibir(true);
    try {
      await noCobra(409, { codigo: 'PRODUCTO_PROHIBIDO' }, lineas, '0.60');
      await api.rechazo(409, { codigo: 'PRODUCTO_PROHIBIDO' }, 'cajero', 'POST', 'ventas/cotizar', {
        lineas,
      });
    } finally {
      await prohibir(false);
    }
  });

  it('una venta mal armada se rechaza entera', async () => {
    const una = await linea(PANADOL, 1, 1);
    const invalido = { codigo: 'DATOS_INVALIDOS' };
    await noCobra(400, invalido, [], '0.60');
    await noCobra(400, invalido, [{ ...una, cantidad: 0 }], '0.60');
    await noCobra(400, invalido, [{ ...una, cantidad: 1.5 }], '0.60');
    await noCobra(400, invalido, [{ ...una, presentacionId: producto('01') }], '0.60');
    await noCobra(400, invalido, [una], '0.60', 'cajero', { clave: undefined });
    await noCobra(400, invalido, [una], '0.60', 'cajero', { pagos: [] });
    await noCobra(400, invalido, [una], '0.60', 'cajero', {
      pagos: [{ medio: 'cheque', monto: '0.60' }],
    });
  });

  it('RN-PLA-01 otra empresa no vende ni ve lo de San Martín', async () => {
    const id = await api.sql(`SELECT id FROM app.comprobante LIMIT 1`);
    await api.rechazo(404, {}, 'otraEmpresa', 'GET', `comprobantes/${id}`);
    await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'otraEmpresa', 'POST', 'ventas/cotizar', {
      lineas: [await linea(PANADOL, 1, 1)],
    });
  });
});

describe('F1-05 · lotes vencidos', () => {
  it('CA-03 230 de Amoxicilina: faltan 10 y el lote vencido nunca se toca', async () => {
    await noCobra(
      409,
      { codigo: 'STOCK_INSUFICIENTE', faltan: 10 },
      [await linea(AMOXICILINA, 1, 230, await receta())],
      '103.50',
      'QF',
    );
    expect(await stock('L-1700')).toBe(40);
  });

  it('CA-19 el que vence hoy se vende y sale primero', async () => {
    expect(await cobrar([await linea(LORATADINA, 1, 40)], '10.00')).toMatchObject({
      items: [
        {
          lotes: [
            { numero: 'G-HOY', unidades: 30 },
            { numero: 'G-6612', unidades: 10 },
          ],
        },
      ],
    });
  });
});

describe('F1-07 · pagos', () => {
  it('CA-28 un cobro mixto guarda dos pagos', async () => {
    const vendido = await cobrar([await linea(PANADOL, 1, 20)], '', 'cajero', {
      pagos: [
        { medio: 'efectivo', monto: '5.00' },
        { medio: 'tarjeta', monto: '7.00', referencia: '009812' },
      ],
    });
    expect(vendido.pagos).toEqual([
      { medio: 'efectivo', monto: '5.00', referencia: null },
      { medio: 'tarjeta', monto: '7.00', referencia: '009812' },
    ]);
  });

  it('si los pagos no suman el total, no se cobra y dice cuánto es', async () => {
    const lineas = [await linea(PANADOL, 1, 20)];
    for (const monto of ['11.99', '12.01']) {
      await noCobra(409, { codigo: 'PAGOS_NO_CUADRAN', total: '12.00' }, lineas, monto);
    }
  });

  it('a crédito solo con un cliente', async () => {
    const lineas = [await linea(PANADOL, 1, 1)];
    const pagos = [{ medio: 'credito', monto: '0.60' }];
    await noCobra(409, { codigo: 'CLIENTE_REQUERIDO' }, lineas, '', 'cajero', { pagos });
    await cobrar(lineas, '', 'cajero', { pagos, clienteId: ROSA_QUISPE });
  });
});

describe('F1-08 · IGV por línea', () => {
  it('CA-30 Lantus exonerado aparte; lo gravado separa su IGV', async () => {
    const lantus = await linea(LANTUS, 1, 1, await receta());
    expect(await cobrar([lantus], '96.00', 'QF')).toMatchObject({
      opGravada: '0.00',
      opExonerada: '96.00',
      igv: '0.00',
      total: '96.00',
    });

    await api.sql(
      `INSERT INTO app.presentacion (tenant_id, producto_id, nombre, factor, precio)
       SELECT tenant_id, id, 'Tira x 7', 7, 11.80 FROM app.producto WHERE id = '${NEXIUM}'`,
    );
    expect(await cobrar([lantus, await linea(NEXIUM, 7, 1)], '107.80', 'QF')).toMatchObject({
      opGravada: '10.00',
      opExonerada: '96.00',
      igv: '1.80',
      total: '107.80',
      tasaIgv: '18',
    });
  });

  it('una factura lleva RUC y su propia serie', async () => {
    const lineas = [await linea(PANADOL, 1, 1)];
    await noCobra(409, { codigo: 'CLIENTE_REQUERIDO' }, lineas, '0.60', 'cajero', { tipo: '01' });
    await noCobra(409, { codigo: 'CLIENTE_REQUERIDO' }, lineas, '0.60', 'cajero', {
      tipo: '01',
      clienteId: ROSA_QUISPE,
    });
    const { id: clienteId } = await api.exito<{ id: string }>('cajero', 'POST', 'clientes', {
      documento: '20100070970',
      nombre: 'Supermercados de Prueba S.A.',
    });
    const factura = await cobrar(lineas, '0.60', 'cajero', { tipo: '01', clienteId });
    expect(factura).toMatchObject({
      numero: 'F001-00000062',
      clienteDoc: '20100070970',
      clienteNombre: 'Supermercados de Prueba S.A.',
    });
    expect(
      await api.exito('cajero', 'POST', `comprobantes/${factura.id}/nota-credito`, {
        motivo: '02',
        detalle: 'RUC equivocado',
      }),
    ).toMatchObject({ numero: 'FC01-00000001' });
    // Norte no tiene serie de factura.
    await noCobra(
      409,
      { codigo: 'SERIE_NO_CONFIGURADA' },
      [await linea(PARACETAMOL, 1, 1)],
      '0.20',
      'cajeroEnNorte',
      { tipo: '01', clienteId },
    );
  });
});

describe('F1-09 · receta', () => {
  it('CA-10 el cajero y el administrador no venden con receta; el QF y el DT sí', async () => {
    const lineas = [await linea(AMOXICILINA, 1, 2, await receta())];
    for (const quien of ['cajero', 'administrador'] as const) {
      await noCobra(403, { codigo: 'PERMISO_DISPENSAR' }, lineas, '0.90', quien);
      await api.rechazo(403, { codigo: 'PERMISO_DISPENSAR' }, quien, 'POST', 'ventas/cotizar', {
        lineas,
      });
      await noCobra(
        403,
        { codigo: 'PERMISO_DISPENSAR' },
        [await linea(CLONAZEPAM, 1, 1)],
        '0.90',
        quien,
      );
    }
    for (const quien of ['QF', 'DT'] as const) await cobrar(lineas, '0.90', quien);
    expect(
      await api.filas(`SELECT r.tipo, r.paciente_nombre AS paciente, r.prescriptor_colegiatura AS cmp,
                              r.registrado_por AS quien, i.descripcion
                         FROM app.receta r JOIN app.comprobante_item i ON i.id = r.comprobante_item_id
                        WHERE i.producto_id = '${AMOXICILINA}' ORDER BY r.registrado_en`),
    ).toEqual(
      ['02', '03'].map((n) => ({
        tipo: 'simple',
        paciente: 'Ana Torres',
        cmp: '54321',
        quien: usuario(n),
        descripcion: 'Amoxicilina 500 mg · Cápsula',
      })),
    );
  });

  it('CA-34 sin prescriptor, sin colegiatura, sin paciente o con fecha futura no se agrega', async () => {
    const casos = [
      { prescriptorNombre: '' },
      { prescriptorColegiatura: undefined },
      { pacienteNombre: ' ' },
      { fechaEmision: await hoy(1) },
      { fechaEmision: '2026-02-30' },
      { pacienteDocumento: '1234567' },
    ];
    for (const caso of casos) {
      const lineas = [await linea(AMOXICILINA, 1, 1, await receta(caso))];
      await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'QF', 'POST', 'ventas/cotizar', {
        lineas,
      });
      await noCobra(400, { codigo: 'DATOS_INVALIDOS' }, lineas, '0.45', 'QF');
    }
    await noCobra(
      400,
      { codigo: 'RECETA_REQUERIDA' },
      [await linea(AMOXICILINA, 1, 1)],
      '0.45',
      'QF',
    );
  });

  it('un controlado espera a la fase 3: nadie lo vende sin su libro', async () => {
    await noCobra(
      409,
      { codigo: 'CONTROLADO_NO_DISPONIBLE' },
      [await linea(CLONAZEPAM, 1, 1, await receta())],
      '0.90',
      'DT',
    );
  });
});

describe('F1-10 · equivalente genérico', () => {
  const equivalente = async (productoId: string, factor: number) =>
    (
      await api.exito<{ equivalente: object | null }>(
        'cajero',
        'GET',
        `ventas/presentaciones/${await presentacion(productoId, factor)}/equivalente`,
      )
    ).equivalente;

  it('CA-26 Nexium x 28 contra 28 cápsulas de Omeprazol', async () => {
    // Las ventas de antes lo agotaron.
    expect(await equivalente(NEXIUM, 28)).toBeNull();
    await api.exito('DT', 'POST', 'ingresos', {
      productoId: OMEPRAZOL,
      lote: 'NUEVO',
      vencimiento: '2099-01-31',
      cantidad: 100,
      costoUnitario: '0.22',
    });

    expect(await equivalente(NEXIUM, 28)).toMatchObject({
      producto: 'Omeprazol 20 mg',
      presentacionId: await presentacion(OMEPRAZOL, 1),
      presentacion: 'Cápsula',
      cantidad: 28,
      precioMarca: '89.00',
      precio: '12.60',
      ahorro: '76.40',
    });
  });

  it('con la misma presentación compara una contra una; un genérico no tiene equivalente', async () => {
    expect(await equivalente(PANADOL, 100)).toMatchObject({
      presentacion: 'Caja x 100',
      cantidad: 1,
      ahorro: '20.00',
    });
    expect(await equivalente(PARACETAMOL, 100)).toBeNull();
  });
});

describe('F1-11 · sin stock', () => {
  const alternativas = (quien: Quien) =>
    api.exito<{ sedes: object[]; equivalentes: { producto: string }[] }>(
      quien,
      'GET',
      `ventas/productos/${PARACETAMOL}/alternativas`,
    );

  it('muestra lo que hay en la otra sede y los equivalentes de esta', async () => {
    expect(await alternativas('cajeroEnNorte')).toEqual({
      sedes: [{ sede: 'Sede Central', stock: 900 }],
      equivalentes: [],
    });
    expect(await alternativas('cajero')).toMatchObject({
      sedes: [{ sede: 'Sucursal Norte', stock: 240 }],
      equivalentes: [{ producto: 'Panadol Forte 500 mg' }],
    });
    // Mirar la otra sede no deja abierta la puerta a sus datos.
    expect(
      (
        await api.exito<{ comprobantes: { numero: string }[] }>('cajero', 'GET', 'comprobantes')
      ).comprobantes
        .map(({ numero }) => numero)
        .filter((numero) => numero.startsWith('B002')),
    ).toEqual([]);
  });

  it('CA-27 un encargo sin cliente ni teléfono se rechaza', async () => {
    const encargo = { productoId: PARACETAMOL, unidades: 100 };
    await api.rechazo(400, { codigo: 'CONTACTO_REQUERIDO' }, 'cajero', 'POST', 'encargos', encargo);
    const [uno, dos] = await Promise.all([
      api.exito<{ numero: string }>('cajero', 'POST', 'encargos', {
        ...encargo,
        telefono: '987 654 321',
      }),
      api.exito<{ numero: string }>('cajeroEnNorte', 'POST', 'encargos', {
        ...encargo,
        clienteId: ROSA_QUISPE,
      }),
    ]);
    expect([uno.numero, dos.numero].sort()).toEqual(['E-00001', 'E-00002']);
    await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'cajero', 'POST', 'encargos', {
      ...encargo,
      telefono: 'mañana',
    });
  });
});

describe('F1-12 · cambio de sede', () => {
  it('CA-07 con una venta en curso se rechaza', async () => {
    await api.rechazo(409, { codigo: 'VENTA_EN_CURSO' }, 'cajero', 'PUT', 'sesion/sede', {
      sedeId: NORTE,
      ventaEnCurso: true,
    });
    expect(await api.exito('cajero', 'GET', 'sesion')).toMatchObject({ sedeId: CENTRAL });
  });

  it('CA-07 una venta armada en otra sede no se cobra en esta', async () => {
    await noCobra(
      409,
      { codigo: 'VENTA_DE_OTRA_SEDE' },
      [await linea(PANADOL, 1, 1)],
      '0.60',
      'cajero',
      { sedeId: NORTE },
    );
  });
});

describe('buscar para vender', () => {
  it('cada producto llega con su stock vigente y el lote que sale primero', async () => {
    const { productos } = await api.exito<{ productos: object[] }>(
      'cajero',
      'GET',
      'ventas/productos?buscar=amoxicilina',
    );
    // 220 − las 4 de CA-10. El vencido no cuenta.
    expect(productos).toMatchObject([
      { nombre: 'Amoxicilina 500 mg', stock: 216, lote: 'L-1842' },
      { nombre: 'Amoxil 500 mg', stock: 300, lote: 'L-9012' },
    ]);
  });
});
