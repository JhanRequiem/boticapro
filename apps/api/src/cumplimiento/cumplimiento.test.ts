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

const CLONAZEPAM = producto('08');
const REFRIGERACION = '70000000-0000-0000-0000-000000000003';

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
}, 180_000);
afterAll(() => api?.cerrar());

const hoy = (dias = 0) => api.sql(`SELECT app.hoy_lima() + ${dias}`);
const receta = async (cambios: object = {}) => ({
  numeroReceta: 'RE-12415',
  pacienteNombre: 'Elena Vargas',
  pacienteDocumento: '09182736',
  diagnostico: 'Trastorno de ansiedad',
  adquiriente: 'Pedro Vargas',
  prescriptorNombre: 'Dra. Mariana Flores',
  prescriptorColegiatura: '46338',
  fechaEmision: await hoy(-1),
  ...cambios,
});
const tableta = () =>
  api.sql(`SELECT id FROM app.presentacion WHERE producto_id = '${CLONAZEPAM}' AND factor = 1`);
const venta = async (cantidad: number, datos: object | undefined) => ({
  sedeId: CENTRAL,
  clave: crypto.randomUUID(),
  lineas: [{ presentacionId: await tableta(), cantidad, receta: datos }],
  pagos: [{ medio: 'efectivo', monto: (cantidad * 0.9).toFixed(2) }],
});
const asientos = () =>
  api.filas(`SELECT d.correlativo, d.libro, d.unidades, d.qf_usuario_id AS qf, r.numero_receta AS receta,
                    r.prescriptor_colegiatura AS cmp, r.adquiriente, d.comprobante_id IS NOT NULL AS cobrado
               FROM app.dispensacion_controlado d JOIN app.receta r ON r.id = d.receta_id ORDER BY 1`);

describe('F3-02 · receta especial y dispensación', () => {
  it('CA-35 una venta abandonada no deja asiento ni consume correlativo; al cobrar 2, asienta 2', async () => {
    const pedido = await venta(1, await receta());
    await api.exito('DT', 'POST', 'ventas/cotizar', { lineas: pedido.lineas });
    expect(await asientos()).toEqual([]);
    expect(await api.sql('SELECT count(*) FROM app.correlativo_libro')).toBe('0');

    await api.exito('DT', 'POST', 'ventas/cobrar', await venta(2, await receta()));
    expect(await asientos()).toEqual([
      {
        correlativo: 1,
        libro: 'psicotropico',
        unidades: 2,
        qf: usuario('03'),
        receta: 'RE-12415',
        cmp: '46338',
        adquiriente: 'Pedro Vargas',
        cobrado: true,
      },
    ]);
  });

  it('si el cobro falla después de tomar el correlativo, el siguiente no deja hueco', async () => {
    const conPagoMalo = { ...(await venta(999, await receta())) };
    await api.rechazo(
      409,
      { codigo: 'STOCK_INSUFICIENTE' },
      'DT',
      'POST',
      'ventas/cobrar',
      conPagoMalo,
    );
    await api.exito('QF', 'POST', 'ventas/cobrar', await venta(1, await receta()));
    expect((await asientos()).map(({ correlativo }) => correlativo)).toEqual([1, 2]);
  });

  it('CA-36 la receta especial emitida hace 4 días se rechaza; la de hace 3, no', async () => {
    const vencida = await venta(1, await receta({ fechaEmision: await hoy(-4) }));
    for (const ruta of ['ventas/cotizar', 'ventas/cobrar']) {
      await api.rechazo(409, { codigo: 'RECETA_VENCIDA' }, 'DT', 'POST', ruta, vencida);
    }
    const { lineas } = await venta(1, await receta({ fechaEmision: await hoy(-3) }));
    await api.exito('DT', 'POST', 'ventas/cotizar', { lineas });
  });

  it('falta cualquiera de sus datos obligatorios y no se agrega', async () => {
    for (const campo of [
      'numeroReceta',
      'pacienteDocumento',
      'diagnostico',
      'adquiriente',
      'prescriptorColegiatura',
    ]) {
      const { lineas } = await venta(1, await receta({ [campo]: '' }));
      await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'DT', 'POST', 'ventas/cotizar', {
        lineas,
      });
    }
    const { lineas } = await venta(1, undefined);
    await api.rechazo(400, { codigo: 'RECETA_REQUERIDA' }, 'DT', 'POST', 'ventas/cotizar', {
      lineas,
    });
  });

  it.each(['cajero', 'administrador'] as const)('CA-10 el %s no lo vende', async (quien) => {
    const { lineas } = await venta(1, await receta());
    await api.rechazo(403, { codigo: 'PERMISO_DISPENSAR' }, quien, 'POST', 'ventas/cotizar', {
      lineas,
    });
  });

  it('un asiento del libro no se edita, ni siquiera desde la base', async () => {
    await expect(api.sql('UPDATE app.dispensacion_controlado SET unidades = 1')).rejects.toThrow(
      'solo inserción',
    );
  });
});

describe('F3-03 · libro y balance (RN-DIS-03)', () => {
  interface Libro {
    asientos: Record<string, unknown>[];
    saldos: Record<string, unknown>[];
  }
  const libro = async (quien: Quien) =>
    api.exito<Libro>(
      quien,
      'GET',
      `controlados/libro?desde=${await hoy(-30)}&hasta=${await hoy()}`,
    );

  it('el saldo del libro es lo que hay en los lotes de la sede', async () => {
    const { asientos, saldos } = await libro('DT');
    const stock = Number(
      await api.sql(
        `SELECT sum(stock) FROM app.lote WHERE producto_id = '${CLONAZEPAM}' AND sede_id = '${CENTRAL}'`,
      ),
    );
    expect(stock).toBe(177);
    expect(asientos[0]).toMatchObject({
      tipo: 'dispensacion',
      correlativo: 2,
      cantidad: -1,
      saldo: stock,
      pacienteNombre: 'Elena Vargas',
      diagnostico: 'Trastorno de ansiedad',
      prescriptor: 'Dra. Mariana Flores',
    });
    expect(saldos).toMatchObject([
      {
        producto: 'Clonazepam 2 mg',
        ingresos: 180,
        dispensado: 3,
        saldoFinal: stock,
        existencias: stock,
      },
    ]);
  });

  it('una devolución vuelve a entrar al libro', async () => {
    const [ultima] = await api.filas<{ id: string }>(
      'SELECT comprobante_id AS id FROM app.dispensacion_controlado ORDER BY correlativo DESC LIMIT 1',
    );
    await api.exito('DT', 'POST', `comprobantes/${ultima!.id}/nota-credito`, {
      motivo: '06',
      detalle: 'El médico cambió el tratamiento',
    });
    const { asientos, saldos } = await libro('DT');
    expect(asientos[0]).toMatchObject({ tipo: 'devolucion_venta', cantidad: 1, saldo: 178 });
    expect(saldos).toMatchObject([{ saldoFinal: 178, existencias: 178 }]);
  });

  it('el dueño ve el libro con los pacientes enmascarados; quien dispensa deja su lectura anotada', async () => {
    const lecturas = () =>
      api.sql(
        `SELECT count(*) FROM app.bitacora WHERE accion = 'ver_paciente' AND entidad = 'libro_control'`,
      );
    const antes = Number(await lecturas());
    await api.exito('dueñoEnNorte', 'PUT', 'sesion/sede', { sedeId: CENTRAL });
    const { asientos } = await libro('dueñoEnNorte');
    await api.exito('dueñoEnNorte', 'PUT', 'sesion/sede', { sedeId: NORTE });
    const dispensado = asientos.find(({ tipo }) => tipo === 'dispensacion')!;
    expect(dispensado).toMatchObject({ pacienteNombre: 'E· V·', diagnostico: null });
    expect(JSON.stringify(asientos)).not.toContain('09182736');
    expect(Number(await lecturas())).toBe(antes);
    await libro('QF');
    expect(Number(await lecturas())).toBe(antes + 1);
  });

  it('el balance del trimestre cuadra con las existencias, y otra sede no ve nada de esta', async () => {
    const trimestre = await api.sql(`SELECT to_char(app.hoy_lima(), 'YYYY-Q')`);
    const de = async (quien: Quien) =>
      (
        await api.exito<{ productos: { saldoFinal: number; existencias: number }[] }>(
          quien,
          'GET',
          `controlados/balance?trimestre=${trimestre}`,
        )
      ).productos;
    for (const p of await de('DT')) expect(p.saldoFinal).toBe(p.existencias);
    expect(await de('dueñoEnNorte')).toMatchObject([{ saldoFinal: 0, dispensado: 0 }]);
  });

  it.each(['cajero', 'administrador'] as const)('el %s no abre el libro', async (quien) => {
    await api.rechazo(
      403,
      { codigo: 'PERMISO_CONTROLADOS' },
      quien,
      'GET',
      'controlados/balance?trimestre=2026-4',
    );
  });
});

describe('F3-04 · temperatura y humedad', () => {
  const registrar = (cuerpo: object, quien: Quien = 'QF') =>
    api.enviar(quien, 'POST', 'temperatura', {
      ambienteId: REFRIGERACION,
      humedad: '55',
      ...cuerpo,
    });

  it('CA-11 9,4 °C en refrigeración no se guarda sin acción correctiva; con ella queda marcado', async () => {
    for (const accionCorrectiva of [undefined, 'corto']) {
      const respuesta = await registrar({ temperatura: '9.4', accionCorrectiva });
      expect(respuesta.status).toBe(409);
      expect(await respuesta.json()).toMatchObject({ codigo: 'ACCION_REQUERIDA' });
    }
    expect(await api.sql('SELECT count(*) FROM app.registro_ambiental')).toBe('0');

    const guardado = await registrar({
      temperatura: '9.4',
      accionCorrectiva: 'Se ajustó el termostato y se verificó a los 30 min',
    });
    expect(await guardado.json()).toMatchObject({ fueraDeRango: true });
  });

  it('dentro de rango se guarda sin más, y el día deja de ser un hueco', async () => {
    const dia = await hoy();
    const ver = async () =>
      (
        await api.exito<{ huecos: { ambiente: string; dia: string }[] }>(
          'QF',
          'GET',
          `temperatura?desde=${await hoy(-1)}&hasta=${dia}`,
        )
      ).huecos;
    const almacen = '70000000-0000-0000-0000-000000000002';
    expect(await ver()).toContainEqual({ ambiente: 'Almacén', dia });
    expect((await registrar({ ambienteId: almacen, temperatura: '21.5' })).ok).toBe(true);
    const huecos = await ver();
    expect(huecos).not.toContainEqual({ ambiente: 'Almacén', dia });
    expect(huecos).toContainEqual({ ambiente: 'Almacén', dia: await hoy(-1) });
  });

  it('no acepta medidas imposibles, ni ambientes de otra sede, ni al cajero', async () => {
    for (const mal of [
      { temperatura: 'frío' },
      { temperatura: '200' },
      { temperatura: '5', humedad: '130' },
    ]) {
      expect((await registrar(mal)).status).toBe(400);
    }
    expect((await registrar({ temperatura: '5' }, 'dueñoEnNorte')).status).toBe(400);
    expect((await registrar({ temperatura: '5' }, 'cajero')).status).toBe(403);
  });
});

describe('F3-05 · semáforo del 30 %', () => {
  it('CA-09 Omeprazol 150 y 560: cobertura 21,13 % y faltan 90; la insulina no se evalúa', async () => {
    const { principios } = await api.exito<{ principios: { principioActivo: string }[] }>(
      'administrador',
      'GET',
      'genericos',
    );
    expect(principios[0]).toMatchObject({
      principioActivo: 'Omeprazol',
      genericos: 150,
      marca: 560,
      cobertura: '0.2113',
      faltan: 90,
      opciones: [{ nombre: 'Omeprazol 20 mg' }],
    });
    expect(principios.map((p) => p.principioActivo)).not.toContain('Insulina glargina');
  });
});

describe('F3-06 · Observatorio', () => {
  interface Vista {
    productos: { id: string; nombre: string; codigo: string | null }[];
    reportes: object[];
  }
  const ver = () => api.exito<Vista>('administrador', 'GET', 'observatorio');
  const LOSARTAN = producto('07');

  it('Losartán aparece como «falta código»; el archivo sale sin él y queda registrado', async () => {
    const { productos } = await ver();
    expect(productos.filter(({ codigo }) => !codigo).map(({ nombre }) => nombre)).toEqual([
      'Losartán 50 mg',
    ]);
    const { id } = await api.exito<{ id: string }>(
      'administrador',
      'POST',
      'observatorio/reportes',
      {
        periodo: '202611',
      },
    );
    const { contenido } = await api.exito<{ contenido: string }>(
      'administrador',
      'GET',
      `observatorio/reportes/${id}`,
    );
    expect(contenido).toContain('EN02341;"Panadol Forte 500 mg";"Caja x 100";100;32.00;');
    expect(contenido).not.toContain('Losartán');
    expect((await ver()).reportes).toMatchObject([
      { periodo: '202611', sinCodigo: 1, generadoPor: expect.any(String) },
    ]);
  });

  it('la botica puede poner el código que falta, pero no cambiar uno del catálogo nacional', async () => {
    await api.exito('DT', 'PUT', `observatorio/productos/${LOSARTAN}`, { codigo: 'en06202' });
    expect((await ver()).productos.find(({ id }) => id === LOSARTAN)?.codigo).toBe('EN06202');
    await api.rechazo(400, {}, 'DT', 'PUT', `observatorio/productos/${producto('01')}`, {
      codigo: 'EN99999',
    });
  });

  it('no genera un mes que todavía no llega', async () => {
    await api.rechazo(400, {}, 'DT', 'POST', 'observatorio/reportes', { periodo: '209901' });
  });
});

describe('F3-07 · expediente de inspección', () => {
  it('trae las seis secciones con datos de la sede, y nada de otra', async () => {
    const expediente = await api.exito<Record<string, unknown>>('DT', 'GET', 'expediente');
    expect(expediente).toMatchObject({
      establecimiento: { sede: 'Sede Central', directorTecnico: 'QF. Rosa Mendoza' },
      controlados: { productos: [{ producto: 'Clonazepam 2 mg', saldoFinal: 178 }] },
      genericos: expect.arrayContaining([
        expect.objectContaining({ principioActivo: 'Omeprazol' }),
      ]),
      temperatura: { registros: 2, fueraDeRango: [{ temperatura: '9.4' }] },
      prohibidos: { enListaNacional: 1, version: 1 },
      vencimientos: expect.arrayContaining([
        expect.objectContaining({ lote: 'L-1700', vencido: true }),
      ]),
      observatorio: { ultimo: { periodo: '202611' }, sinCodigo: [] },
    });
    const norte = await api.exito<{ temperatura: { registros: number } }>(
      'dueñoEnNorte',
      'GET',
      'expediente',
    );
    expect(norte.temperatura.registros).toBe(0);
  });

  it.each(['QF', 'administrador'] as const)('el %s no lo abre (doc 05 §1)', async (quien) => {
    await api.rechazo(403, { codigo: 'PERMISO_EXPEDIENTE' }, quien, 'GET', 'expediente');
  });
});
