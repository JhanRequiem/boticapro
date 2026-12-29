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

const ROSA = '90000000-0000-0000-0000-000000000001'; // consiente, toma metformina
const LUIS = '90000000-0000-0000-0000-000000000002'; // no consiente

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
  await api.sql(
    `UPDATE consola.cuenta SET plan_codigo = 'cadena' WHERE tenant_id = '${SAN_MARTIN}'`,
  );
}, 180_000);
afterAll(() => api?.cerrar());

const vender = async (clienteId: string, cantidad: number, medio: string, total: string) => {
  const [p] = await api.filas<{ id: string }>(
    `SELECT id FROM app.presentacion WHERE producto_id = '${producto('01')}' AND nombre = 'Tableta'`,
  );
  return {
    sedeId: CENTRAL,
    clave: crypto.randomUUID(),
    clienteId,
    lineas: [{ presentacionId: p!.id, cantidad }],
    pagos: [{ medio, monto: total }],
  };
};
const ficha = (quien: Quien, id: string) =>
  api.exito<Record<string, unknown>>(quien, 'GET', `clientes/${id}`);
const lecturas = (entidad: string, id?: string) =>
  api.filas(`SELECT actor_id AS usuario FROM app.bitacora WHERE accion = 'ver_paciente'
              AND entidad = '${entidad}' ${id ? `AND entidad_id = '${id}'` : ''} ORDER BY id`);

describe('RN-CLI-01 · ficha del cliente (F5-05)', () => {
  it('CA-37 el QF y el DT la leen completa y cada lectura queda con su usuario', async () => {
    const antes = (await lecturas('cliente', ROSA)).length;
    expect(await ficha('QF', ROSA)).toMatchObject({
      nombre: 'Rosa Quispe Ayala',
      tratamientos: [{ descripcion: 'Metformina 850 mg · continuo' }],
      consentimiento: { registradoPor: 'Luis Ramos' },
    });
    await ficha('DT', ROSA);
    expect((await lecturas('cliente', ROSA)).slice(antes)).toEqual([
      { usuario: usuario('02') },
      { usuario: usuario('03') },
    ]);
  });

  it('CA-13 a los demás les llega enmascarada y no deja asiento; el cajero tampoco ve el crédito', async () => {
    const antes = (await lecturas('cliente', ROSA)).length;
    for (const quien of ['cajero', 'administrador', 'dueñoEnNorte'] as const) {
      const vista = await ficha(quien, ROSA);
      expect(vista).toMatchObject({ nombre: 'R· Q· A·', telefono: null, tratamientos: '········' });
      expect(JSON.stringify(vista)).not.toMatch(/Metformina|41235678|987654321/);
      expect('saldoCredito' in vista).toBe(quien !== 'cajero');
    }
    expect((await lecturas('cliente', ROSA)).length).toBe(antes);
  });

  it('la lista también se anota, una vez, y se busca por nombre sin tildes', async () => {
    const { clientes } = await api.exito<{ clientes: object[] }>(
      'DT',
      'GET',
      'clientes?buscar=quispe',
    );
    expect(clientes).toMatchObject([{ nombre: 'Rosa Quispe Ayala', continuo: true }]);
    expect(await lecturas('cliente_lista')).toEqual([{ usuario: usuario('03') }]);
  });

  it('a quien no ve pacientes no se le dice siquiera quién sigue un tratamiento', async () => {
    const { clientes } = await api.exito<{ clientes: object[] }>(
      'cajero',
      'GET',
      'clientes?buscar=quispe',
    );
    expect(clientes).toHaveLength(1);
    expect(clientes[0]).not.toHaveProperty('continuo');
    // Con tratamiento o sin él, la ficha dice lo mismo.
    expect((await ficha('cajero', LUIS)).tratamientos).toBe(
      (await ficha('cajero', ROSA)).tratamientos,
    );
  });

  it('el tratamiento lo anota y lo termina quien puede ver pacientes', async () => {
    const ruta = `clientes/${LUIS}/tratamientos`;
    await api.rechazo(403, { codigo: 'PERMISO_PACIENTE' }, 'administrador', 'POST', ruta, {
      descripcion: 'Losartán 50 mg',
    });
    const { tratamientos } = await api.exito<{ tratamientos: { id: string }[] }>(
      'QF',
      'POST',
      ruta,
      {
        descripcion: 'Losartán 50 mg',
      },
    );
    expect(tratamientos).toHaveLength(1);
    expect(await api.exito('QF', 'POST', `${ruta}/${tratamientos[0]!.id}/terminar`)).toMatchObject({
      tratamientos: [],
    });
  });

  it('quien no ve el teléfono lo puede cambiar sin tocar lo demás', async () => {
    await api.exito('cajero', 'PATCH', `clientes/${LUIS}`, {
      telefono: '986 112 331',
      cumpleanos: '02-29',
    });
    expect(await ficha('DT', LUIS)).toMatchObject({
      nombre: 'Luis Paredes Vega',
      telefono: '986112331',
      cumpleanos: '02-29',
    });
    await api.rechazo(400, {}, 'cajero', 'PATCH', `clientes/${LUIS}`, { cumpleanos: '02-30' });
    await api.rechazo(403, { codigo: 'PERMISO_COSTOS' }, 'cajero', 'PATCH', `clientes/${LUIS}`, {
      limiteCredito: '500',
    });
    await api.rechazo(404, {}, 'otraEmpresa', 'GET', `clientes/${LUIS}`);
  });
});

describe('RN-CLI-04 · crédito', () => {
  it('se vende hasta la línea, se abona hasta la deuda y el abono entra al arqueo', async () => {
    const venta = async (cantidad: number, total: string) =>
      api.enviar('cajero', 'POST', 'ventas/cobrar', await vender(LUIS, cantidad, 'credito', total));
    const rechazada = await venta(10, '6.00');
    expect(rechazada.status).toBe(409);
    expect(await rechazada.json()).toMatchObject({ codigo: 'CREDITO_INSUFICIENTE' });

    await api.exito('administrador', 'PATCH', `clientes/${LUIS}`, { limiteCredito: '10.00' });
    // Dos a la vez: juntas pasan de la línea, así que entra una sola.
    const estados = (await Promise.all([venta(10, '6.00'), venta(10, '6.00')])).map(
      (r) => r.status,
    );
    expect(estados.sort()).toEqual([201, 409]);
    expect(await ficha('administrador', LUIS)).toMatchObject({ saldoCredito: '6.00' });

    const ruta = `clientes/${LUIS}/abonos`;
    const abono = (monto: string) => ({ monto, medio: 'yape', referencia: '00123' });
    await api.rechazo(403, { codigo: 'PERMISO_COSTOS' }, 'cajero', 'POST', ruta, abono('1.00'));
    await api.rechazo(
      409,
      { codigo: 'ABONO_MAYOR_QUE_DEUDA' },
      'administrador',
      'POST',
      ruta,
      abono('6.01'),
    );
    expect(await api.exito('administrador', 'POST', ruta, abono('4.00'))).toMatchObject({
      saldoCredito: '2.00',
      abonosCredito: [{ monto: '4.00', medio: 'yape' }],
    });

    const cierre = await api.exito('cajero', 'POST', 'caja/cierre', {
      declarado: {
        efectivo: '150.00',
        yape: '4.00',
        plin: '0.00',
        tarjeta: '0.00',
        transferencia: '0.00',
      },
    });
    expect(cierre).toMatchObject({ diferencia: '0.00' });
  });
});

describe('RN-CLI-02 · a quién se le escribe (F5-03)', () => {
  interface Contacto {
    id: string;
    nombre: string | null;
    mensaje: string | null;
    whatsapp: string | null;
    enPausa: boolean;
  }
  const segmento = async (quien: Quien, cual: string) =>
    (
      await api.exito<{ segmentos: { segmento: string; clientes: Contacto[] }[] }>(
        quien,
        'GET',
        'crm',
      )
    ).segmentos.find((s) => s.segmento === cual)!.clientes;
  const consentir = (acepta: boolean) =>
    api.exito('cajero', 'POST', `clientes/${LUIS}/consentimiento`, { acepta });

  it('CA-38 un crónico sin consentimiento no entra a recompra; al consentir entra, y al retirarlo sale', async () => {
    await api.sql(`
      INSERT INTO app.tratamiento_cliente (tenant_id, cliente_id, descripcion, creado_por, creado_en)
      VALUES ('${SAN_MARTIN}', '${LUIS}', 'Losartán 50 mg', '${usuario('02')}', now() - interval '60 days');
      UPDATE app.tratamiento_cliente SET creado_en = now() - interval '60 days';
      UPDATE app.comprobante SET fecha_negocio = fecha_negocio - 40, emitido_en = emitido_en - interval '40 days'
       WHERE cliente_id = '${LUIS}'`);
    const ids = async () => (await segmento('DT', 'recompra')).map(({ id }) => id);
    expect(await ids()).toEqual([ROSA]);
    await consentir(true);
    await consentir(true); // dos toques no dejan dos
    expect((await ids()).sort()).toEqual([ROSA, LUIS]);
    expect(
      await api.sql(
        `SELECT count(*) FROM app.consentimiento WHERE cliente_id = '${LUIS}' AND revocado_en IS NULL`,
      ),
    ).toBe('1');
    await consentir(false);
    expect(await ids()).toEqual([ROSA]);
    await api.rechazo(404, {}, 'DT', 'POST', 'crm/mensajes', {
      segmento: 'recompra',
      clienteId: LUIS,
    });
  });

  it('CA-38 el mensaje saluda por su nombre y no menciona el medicamento', async () => {
    const [rosa] = await segmento('DT', 'recompra');
    expect(rosa!.mensaje).toContain('Hola Rosa, le escribimos de Botica San Martín');
    expect(decodeURIComponent(rosa!.whatsapp!)).toBe(
      `https://wa.me/51987654321?text=${rosa!.mensaje}`,
    );
    expect(JSON.stringify(rosa)).not.toMatch(/metformina|850|tratamiento|diabet/i);
  });

  it('quién sigue un tratamiento no lo ve el administrador: solo cuántos son', async () => {
    const [oculto] = await segmento('administrador', 'recompra');
    expect(oculto).toMatchObject({ nombre: null, telefono: null, mensaje: null, whatsapp: null });
    expect(oculto).not.toHaveProperty('id'); // con él se cruzaría con los otros grupos
    expect(await lecturas('crm_recompra')).not.toEqual([]);
    await api.rechazo(403, { codigo: 'PERMISO_CRM' }, 'cajero', 'GET', 'crm');
  });

  it('la deuda se recuerda sin consentimiento, y después de escribir queda en pausa', async () => {
    const [luis] = await segmento('administrador', 'credito');
    expect(luis).toMatchObject({ id: LUIS, nombre: 'Luis Paredes Vega', enPausa: false });
    expect(luis!.mensaje).toContain('S/ 2.00');
    await api.exito('administrador', 'POST', 'crm/mensajes', {
      segmento: 'credito',
      clienteId: LUIS,
    });
    expect((await segmento('administrador', 'credito'))[0]).toMatchObject({ enPausa: true });
  });
});
