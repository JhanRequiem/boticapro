import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CENTRAL,
  iniciarApi,
  NORTE,
  SAN_MARTIN,
  usuario,
  type ApiDePrueba,
} from '../pruebas/api-de-prueba.js';

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
}, 120_000);
afterAll(() => api?.cerrar());

const persona = (n: number, mas: object = {}) => ({
  nombre: `Persona ${n}`,
  email: `persona${n}@sanmartin.pe`,
  documento: `7000000${n}`,
  clave: 'Clave-larga-1',
  rol: 'cajero',
  sedes: [CENTRAL],
  ...mas,
});
const plan = (codigo: string) =>
  api.sql(`UPDATE consola.cuenta SET plan_codigo = '${codigo}' WHERE tenant_id = '${SAN_MARTIN}'`);
const bitacora = (accion: string) =>
  api.filas(`SELECT * FROM app.bitacora WHERE accion = '${accion}'`);

describe('límites y módulos del plan (RN-PLA-02)', () => {
  it('CA-16 la segunda sede y el usuario de más se rechazan nombrando el plan', async () => {
    const [{ n }] = (await api.filas<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.usuario WHERE activo AND tenant_id = '${SAN_MARTIN}'`,
    )) as [{ n: number }];
    expect(n).toBeLessThanOrEqual(8);
    for (let i = n; i < 8; i++) await api.exito('DT', 'POST', 'usuarios', persona(i));
    await api.rechazo(
      409,
      { codigo: 'LIMITE_PLAN', message: expect.stringContaining('Botica + Cumplimiento') },
      'DT',
      'POST',
      'usuarios',
      persona(9),
    );
    await api.rechazo(
      409,
      { codigo: 'LIMITE_PLAN', message: expect.stringContaining('1 sede') },
      'DT',
      'POST',
      'sedes',
      { nombre: 'Otra', direccion: 'Calle 1' },
    );
    expect(await api.filas(`SELECT 1 FROM app.sede WHERE nombre = 'Otra'`)).toEqual([]);
  });

  it('dos altas a la vez no pasan juntas el límite', async () => {
    await api.exito('DT', 'PUT', `usuarios/${usuario('01')}/activo`, { activo: false });
    const respuestas = await Promise.all([
      api.enviar('DT', 'POST', 'usuarios', persona(5, { email: 'a@sanmartin.pe' })),
      api.enviar('DT', 'POST', 'usuarios', persona(6, { email: 'b@sanmartin.pe' })),
    ]);
    expect(respuestas.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('CA-17 al bajar de plan el módulo se cierra y sus datos se siguen exportando', async () => {
    await api.exito('DT', 'GET', 'controlados/balance?trimestre=2026-4');
    await plan('botica');
    await api.rechazo(
      403,
      { codigo: 'MODULO_CERRADO', message: expect.stringContaining('Botica') },
      'DT',
      'GET',
      'controlados/balance?trimestre=2026-4',
    );
    await api.rechazo(403, { codigo: 'MODULO_CERRADO' }, 'DT', 'GET', 'expediente');
    const datos = await api.exito<{ controlados: unknown[]; lotes: { producto: string }[] }>(
      'DT',
      'GET',
      'suscripcion/exportar',
    );
    expect(datos.lotes.some(({ producto }) => producto.startsWith('Clonazepam'))).toBe(true);
    expect(datos.controlados).toBeInstanceOf(Array);
    expect(await bitacora('exportacion_datos')).toHaveLength(1);
    await plan('cumplimiento');
  });

  it('no deja bajar a un plan donde la botica no cabe', async () => {
    await api.rechazo(409, { codigo: 'LIMITE_PLAN' }, 'DT', 'PUT', 'suscripcion/plan', {
      plan: 'botica',
    });
    await api.exito('DT', 'PUT', 'suscripcion/plan', { plan: 'cadena' });
    expect(await bitacora('cambio_plan')).toHaveLength(1);
  });

  it('con Cadena se abre otra sede con sus propias series', async () => {
    const { id } = await api.exito<{ id: string }>('DT', 'POST', 'sedes', {
      nombre: 'Sede Este',
      direccion: 'Ate',
    });
    expect(
      await api.filas(`SELECT serie FROM app.serie WHERE sede_id = '${id}' ORDER BY serie`),
    ).toEqual(['B003', 'BC03', 'F003', 'FC03'].map((serie) => ({ serie })));
    const { sedes } = await api.exito<{ sedes: { nombre: string }[] }>('DT', 'GET', 'sesion');
    expect(sedes.map(({ nombre }) => nombre)).toContain('Sede Este');
    await api.rechazo(409, { codigo: 'SEDE_DUPLICADA' }, 'DT', 'POST', 'sedes', {
      nombre: 'Sede Este',
      direccion: 'x',
    });
  });
});

describe('usuarios (RN-PLA-05)', () => {
  it('desactivar a alguien lo saca en el acto', async () => {
    await api.exito('QF', 'GET', 'inicio');
    await api.exito('DT', 'PUT', `usuarios/${usuario('02')}/activo`, { activo: false });
    await api.rechazo(401, { codigo: 'SESION_REQUERIDA' }, 'QF', 'GET', 'inicio');
    expect((await bitacora('usuario_desactivado')).length).toBeGreaterThan(0);
  });

  it('cambia el rol y las sedes, y una clave nueva cierra sus sesiones', async () => {
    const id = usuario('06');
    await api.exito('DT', 'PUT', `usuarios/${id}`, {
      nombre: 'Nadia',
      rol: 'administrador',
      sedes: [CENTRAL],
    });
    const { sedes } = await api.exito<{ sedes: { id: string }[] }>(
      'cajeroEnNorte',
      'GET',
      'sesion',
    );
    expect(sedes.map((s) => s.id)).toEqual([CENTRAL]);
    await api.exito('DT', 'PUT', `usuarios/${id}/clave`, { clave: 'Otra-clave-larga' });
    await api.rechazo(401, {}, 'cajeroEnNorte', 'GET', 'sesion');
  });

  it.each([
    ['sin colegiatura', { rol: 'quimico_farmaceutico' }, 'colegiatura'],
    ['con clave corta', { clave: 'corta' }, '10 caracteres'],
    ['sin sede', { sedes: [] }, 'sede'],
    ['en una sede ajena', { sedes: ['20000000-0000-0000-0000-000000000009'] }, 'de tu botica'],
  ])('rechaza el alta %s', async (_, mas, motivo) => {
    await api.rechazo(
      400,
      { message: expect.stringContaining(motivo) },
      'DT',
      'POST',
      'usuarios',
      persona(7, { email: 'c@sanmartin.pe', ...mas }),
    );
  });

  it('la botica nunca se queda sin director técnico, ni nadie se quita su propio rol', async () => {
    await api.rechazo(400, {}, 'dueñoEnNorte', 'PUT', `usuarios/${usuario('03')}/activo`, {
      activo: false,
    });
    await api.rechazo(400, {}, 'DT', 'PUT', `usuarios/${usuario('03')}`, {
      nombre: 'Rosa',
      rol: 'cajero',
      sedes: [CENTRAL, NORTE],
    });
  });

  it('ni el administrador ni otra empresa administran estos usuarios', async () => {
    await api.rechazo(403, { codigo: 'PERMISO_USUARIOS' }, 'administrador', 'GET', 'usuarios');
    await api.rechazo(404, {}, 'otraEmpresa', 'PUT', `usuarios/${usuario('01')}/activo`, {
      activo: true,
    });
  });
});

describe('suscripción (RN-PLA-04)', () => {
  const TARJETA = {
    token: 'tok_prueba_abc',
    marca: 'Visa',
    ultimos4: '4242',
    venceMes: 12,
    venceAnio: 2099,
  };

  it('nunca guarda el número de la tarjeta, venga en el campo que venga', async () => {
    for (const campo of ['token', 'marca', 'otro']) {
      await api.rechazo(400, {}, 'DT', 'POST', 'suscripcion/tarjeta', {
        ...TARJETA,
        [campo]: '4242 4242 4242 4242',
      });
    }
    expect(await api.filas('SELECT 1 FROM consola.medio_pago')).toEqual([]);
    await api.exito('DT', 'POST', 'suscripcion/tarjeta', TARJETA);
    expect(await api.exito('DT', 'GET', 'suscripcion')).toMatchObject({
      plan: 'cadena',
      tarjeta: { marca: 'Visa', ultimos4: '4242' },
      uso: { sedes: 3 },
    });
  });

  it('suspendida: se mira y se paga, pero no se opera', async () => {
    await api.sql(
      `UPDATE consola.cuenta SET estado = 'suspendida' WHERE tenant_id = '${SAN_MARTIN}'`,
    );
    await api.exito('DT', 'GET', 'lotes');
    await api.rechazo(403, { codigo: 'CUENTA_SUSPENDIDA' }, 'DT', 'POST', 'caja/egresos', {});
    await api.exito('DT', 'POST', 'suscripcion/tarjeta', TARJETA);
    await api.sql(
      `UPDATE consola.cuenta SET estado = 'prueba', prueba_hasta = app.hoy_lima() - 1 WHERE tenant_id = '${SAN_MARTIN}'`,
    );
    await api.rechazo(403, { codigo: 'CUENTA_SUSPENDIDA' }, 'DT', 'POST', 'caja/egresos', {});
    // Durante la prueba, dejar la tarjeta no la acorta.
    await api.sql(
      `UPDATE consola.cuenta SET prueba_hasta = app.hoy_lima() WHERE tenant_id = '${SAN_MARTIN}'`,
    );
    await api.exito('DT', 'POST', 'suscripcion/tarjeta', TARJETA);
    expect(await api.exito('DT', 'GET', 'sesion')).toMatchObject({ cuenta: 'prueba' });
    await api.sql(
      `UPDATE consola.cuenta SET prueba_hasta = app.hoy_lima() - 1 WHERE tenant_id = '${SAN_MARTIN}'`,
    );
    // Con tarjeta, la prueba vencida pasa a ser una suscripción.
    await api.exito('DT', 'POST', 'suscripcion/tarjeta', TARJETA);
    expect(await api.exito('DT', 'GET', 'sesion')).toMatchObject({ cuenta: 'activa' });
  });
});

describe('puesta en marcha y migración (F4-09)', () => {
  it('los hitos salen de lo que pasó en la cuenta', async () => {
    const { hitos } = await api.exito<{ hitos: Record<string, string | null> }>(
      'DT',
      'GET',
      'inicio',
    );
    expect(hitos.inventario).toBeTruthy();
    expect(hitos.series).toBeTruthy();
    expect(hitos.observatorio).toBeNull();
  });

  it('reconoce por registro o nombre completo, y lo dudoso lo deja elegir', async () => {
    const { filas } = await api.exito<{
      filas: { seguro: boolean; opciones: { id: string; nombre: string }[] }[];
    }>('DT', 'POST', 'migracion/reconocer', {
      filas: [
        { nombre: 'LORATADINA 10MG' },
        { nombre: 'lo que sea', registroSanitario: 'en-11233' },
        { nombre: 'loratadina jarabe' },
        { nombre: 'zzz' },
      ],
    });
    expect(filas.map(({ seguro }) => seguro)).toEqual([true, true, false, false]);
    expect(filas[0]!.opciones[0]!.nombre).toBe('Loratadina 10 mg');
    expect(filas[1]!.opciones[0]!.nombre).toBe('Loratadina 10 mg');
    expect(filas[2]!.opciones.length).toBeGreaterThan(0);
    expect(filas[3]!.opciones).toEqual([]);
  });

  it('ingresa todo o nada, y dice en qué fila está el problema', async () => {
    const maestro = '00000000-0000-0000-0003-000000000001';
    const fila = {
      productoMaestroId: maestro,
      lote: 'MIG-1',
      vencimiento: '2099-12',
      cantidad: 10,
      costoUnitario: '0.10',
      precio: '0.50',
    };
    await api.rechazo(
      409,
      { codigo: 'LOTE_VENCIDO', fila: 3, message: expect.stringContaining('Fila 3') },
      'DT',
      'POST',
      'migracion/ingresar',
      {
        filas: [
          { ...fila, fila: 2 },
          { ...fila, fila: 3, lote: 'MIG-2', vencimiento: '2020-01-01' },
        ],
      },
    );
    expect(await api.filas(`SELECT 1 FROM app.lote WHERE numero LIKE 'MIG-%'`)).toEqual([]);
    await api.exito('DT', 'POST', 'migracion/ingresar', { filas: [{ ...fila, fila: 2 }] });
    expect(
      await api.filas(
        `SELECT m.tipo, l.stock FROM app.lote l JOIN app.movimiento_inventario m ON m.lote_id = l.id WHERE l.numero = 'MIG-1'`,
      ),
    ).toEqual([{ tipo: 'ingreso_inicial', stock: 10 }]);
  });

  it('volver a subir el archivo no duplica el stock de lo que ya entró', async () => {
    const fila = {
      fila: 2,
      productoMaestroId: '00000000-0000-0000-0003-000000000001',
      lote: 'REP-1',
      vencimiento: '2099-12',
      cantidad: 10,
      costoUnitario: '0.10',
      precio: '0.50',
    };
    // En el mismo envío, el mismo lote en dos filas es el de dos estantes: se suma.
    const primero = { filas: [fila, { ...fila, fila: 3, cantidad: 5 }] };
    expect(await api.exito('DT', 'POST', 'migracion/ingresar', primero)).toEqual({
      ingresadas: 2,
      repetidas: 0,
    });
    expect(
      await api.exito('DT', 'POST', 'migracion/ingresar', {
        filas: [...primero.filas, { ...fila, fila: 4, lote: 'REP-2' }],
      }),
    ).toEqual({ ingresadas: 1, repetidas: 2 });
    expect(
      await api.filas(`SELECT numero, stock FROM app.lote WHERE numero LIKE 'REP-%' ORDER BY 1`),
    ).toEqual([
      { numero: 'REP-1', stock: 15 },
      { numero: 'REP-2', stock: 10 },
    ]);
  });

  it('con un plan que no trae Temperatura, Inicio no manda a esa pantalla', async () => {
    const vistas = async () => {
      const { pendientes, hitos } = await api.exito<{
        pendientes: { vista: string }[];
        hitos: object;
      }>('DT', 'GET', 'inicio');
      return [...pendientes.map(({ vista }) => vista), ...Object.keys(hitos)];
    };
    expect(await vistas()).toContain('temperatura');
    await plan('botica');
    const quedan = await vistas();
    await plan('cadena');
    for (const vista of ['temperatura', 'observatorio', 'genericos', 'cuentaspagar']) {
      expect(quedan).not.toContain(vista);
    }
    expect(quedan).toContain('inventario');
  });
});
