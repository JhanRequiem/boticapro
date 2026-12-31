import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { iniciarApi, type ApiDePrueba } from '../pruebas/api-de-prueba.js';

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
}, 180_000);
afterAll(() => api?.cerrar());

interface Producto {
  id: string;
  nombre: string;
  prohibido: boolean;
  activo: boolean;
  presentaciones: { id: string }[];
}
const cuerpo = (propio: object = {}) => ({
  propio: { nombre: 'Crema de manos Aloe 60 g', condicionVenta: 'sin_receta', ...propio },
  presentaciones: [{ nombre: 'Tubo', factor: 1, precio: '14.90' }],
});
const registrar = (propio: object) =>
  api.exito<Producto>('DT', 'POST', 'productos', cuerpo(propio));
const buscar = async (consulta: string) =>
  (await api.exito<{ productos: Producto[] }>('DT', 'GET', `productos?${consulta}`)).productos;

describe('CA-39 · un producto que no está en el catálogo nacional se registra a mano', () => {
  it('CA-39 queda en el catálogo con lo que escribió la botica, se encuentra, ingresa y se cotiza', async () => {
    const creado = await registrar({
      principioActivo: 'Aloe vera',
      laboratorio: 'Laboratorios Andinos',
      registroSanitario: 'NSOC-1234',
    });
    expect(creado).toMatchObject({
      productoMaestroId: null,
      nombre: 'Crema de manos Aloe 60 g',
      principioActivo: 'Aloe vera',
      laboratorio: 'Laboratorios Andinos',
      registroSanitario: 'NSOC-1234',
      condicionVenta: 'sin_receta',
      prohibido: false,
      presentaciones: [{ nombre: 'Tubo', precio: '14.90' }],
    });
    for (const texto of ['aloe', 'andinos', 'nsoc-1234']) {
      expect((await buscar(`buscar=${texto}&tipo=propio`)).map(({ id }) => id)).toEqual([
        creado.id,
      ]);
    }
    await api.exito('DT', 'POST', 'ingresos', {
      productoId: creado.id,
      lote: 'AL-1',
      vencimiento: '2030-01-31',
      cantidad: 5,
      costoUnitario: '8.00',
    });
    expect(
      await api.exito('cajero', 'POST', 'ventas/cotizar', {
        lineas: [{ presentacionId: creado.presentaciones[0]!.id, cantidad: 1 }],
      }),
    ).toMatchObject({ total: '14.90', igv: '2.27' });
    expect(
      await api.sql(
        `SELECT count(*) FROM app.bitacora WHERE accion = 'producto_propio' AND entidad_id = '${creado.id}'`,
      ),
    ).toBe('1');
  });

  it('si se vende con receta, la venta la exige', async () => {
    const { presentaciones } = await registrar({
      nombre: 'Jarabe Prueba',
      condicionVenta: 'receta',
    });
    await api.rechazo(400, { codigo: 'RECETA_REQUERIDA' }, 'QF', 'POST', 'ventas/cotizar', {
      lineas: [{ presentacionId: presentaciones[0]!.id, cantidad: 1 }],
    });
  });

  it.each([
    ['sin nombre', { nombre: ' ' }],
    ['sin decir si lleva receta', { condicionVenta: undefined }],
    ['como controlado', { condicionVenta: 'receta_especial' }],
  ])('%s: 400', async (_caso, propio) => {
    await api.rechazo(400, {}, 'DT', 'POST', 'productos', cuerpo(propio));
  });

  it('el cajero no registra', async () => {
    await api.rechazo(
      403,
      { codigo: 'PERMISO_EDITAR_INVENTARIO' },
      'cajero',
      'POST',
      'productos',
      cuerpo(),
    );
  });
});

describe('CA-40 · RN-CUM-01: registrar a mano no salta la norma', () => {
  it.each([
    ['CA-40 el nombre de un prohibido', { nombre: 'GALLETAS surtidas' }, 'PRODUCTO_PROHIBIDO'],
    ['el prohibido dentro del nombre', { nombre: 'Galletas surtidas x 6' }, 'PRODUCTO_PROHIBIDO'],
    ['un controlado por su nombre', { nombre: 'Clonazepam 1 mg' }, 'CONTROLADO_DEL_CATALOGO'],
    [
      'un controlado por su principio activo',
      { nombre: 'Tranquil', principioActivo: 'clonazepám' },
      'CONTROLADO_DEL_CATALOGO',
    ],
    ['uno que ya está en el catálogo', { nombre: 'panadol forte 500 MG' }, 'PRODUCTO_EN_CATALOGO'],
    [
      'el registro sanitario de otro',
      { nombre: 'Otro', registroSanitario: 'ee-01370' },
      'PRODUCTO_EN_CATALOGO',
    ],
  ])('%s', async (_caso, propio, codigo) => {
    await api.rechazo(409, { codigo }, 'DT', 'POST', 'productos', cuerpo(propio));
  });

  it('el mismo dos veces: PRODUCTO_DUPLICADO', async () => {
    await registrar({ nombre: 'Peine fino' });
    await api.rechazo(
      409,
      { codigo: 'PRODUCTO_DUPLICADO' },
      'DT',
      'POST',
      'productos',
      cuerpo({ nombre: 'Péine  fino' }),
    );
  });

  it('cambiarle el nombre después tampoco, ni directo en la base', async () => {
    const { id } = await registrar({ nombre: 'Snack' });
    await api.rechazo(409, { codigo: 'PRODUCTO_PROHIBIDO' }, 'DT', 'PATCH', `productos/${id}`, {
      nombre: 'Galletas surtidas',
    });
    await expect(
      api.sql(`UPDATE app.producto SET nombre = 'Galletas surtidas' WHERE id = '${id}'`),
    ).rejects.toThrow('PRODUCTO_PROHIBIDO');
  });

  it('si la norma lo prohíbe después, deja de venderse y se puede desactivar', async () => {
    const { id, presentaciones } = await registrar({ nombre: 'Bebida Azul' });
    await api.sql(`INSERT INTO catalogo.producto_maestro (nombre, prohibido, motivo_prohibicion)
                   VALUES ('Bebida azul', true, 'RM de prueba')`);
    await api.rechazo(409, { codigo: 'PRODUCTO_PROHIBIDO' }, 'cajero', 'POST', 'ventas/cotizar', {
      lineas: [{ presentacionId: presentaciones[0]!.id, cantidad: 1 }],
    });
    expect(await api.exito('DT', 'PATCH', `productos/${id}`, { activo: false })).toMatchObject({
      activo: false,
      prohibido: true,
    });
    await api.rechazo(409, { codigo: 'PRODUCTO_PROHIBIDO' }, 'DT', 'PATCH', `productos/${id}`, {
      activo: true,
    });
    expect((await buscar('buscar=bebida')).length).toBe(0);
    expect((await buscar('buscar=bebida&estado=inactivos')).length).toBe(1);
  });
});

describe('filtros de las listas', () => {
  it('productos: por receta y por genérico o marca', async () => {
    const nombres = async (consulta: string) =>
      (await buscar(consulta)).map(({ nombre }) => nombre);
    expect(await nombres('condicion=receta_especial')).toEqual(['Clonazepam 2 mg']);
    expect(await nombres('tipo=marca&buscar=500')).toEqual([
      'Amoxil 500 mg',
      'Panadol Forte 500 mg',
    ]);
  });

  it('lotes: por plazo de vencimiento y en otro orden', async () => {
    const lotes = async (consulta: string) =>
      (
        await api.exito<{ lotes: { dias: number; estado: string; stock: number }[] }>(
          'DT',
          'GET',
          `lotes?${consulta}`,
        )
      ).lotes;
    const todos = await lotes('');
    const vencidos = await lotes('vence=vencidos');
    const porVencer = await lotes('vence=por_vencer');
    const vigentes = await lotes('vence=vigentes');
    expect(vencidos.length && porVencer.length && vigentes.length).toBeTruthy();
    expect(vencidos.every(({ estado }) => estado === 'vencido')).toBe(true);
    expect(porVencer.every(({ estado }) => estado === 'por_vencer')).toBe(true);
    expect(vencidos.length + porVencer.length + vigentes.length).toBe(todos.length);
    const tramos = await Promise.all(
      ['vencidos', 'dias30', 'dias90', 'dias180', 'mas180'].map((v) => lotes(`vence=${v}`)),
    );
    expect(tramos.flat().length).toBe(todos.length);
    const stocks = (await lotes('orden=menos_stock')).map(({ stock }) => stock);
    expect(stocks).toEqual([...stocks].sort((a, b) => a - b));
  });

  it('clientes: quien no ve tratamientos ni crédito tampoco filtra por ellos', async () => {
    const lista = (grupo: string) =>
      api.exito<{ clientes: { continuo?: boolean }[] }>('DT', 'GET', `clientes?grupo=${grupo}`);
    const { clientes } = await lista('continuos');
    expect(clientes.length).toBeGreaterThan(0);
    expect(clientes.every(({ continuo }) => continuo)).toBe(true);
    for (const grupo of ['credito', 'nuevos', 'ausentes', 'mensajes']) await lista(grupo);
    await api.rechazo(
      403,
      { codigo: 'PERMISO_PACIENTE' },
      'administrador',
      'GET',
      'clientes?grupo=continuos',
    );
    await api.rechazo(403, { codigo: 'PERMISO_COSTOS' }, 'cajero', 'GET', 'clientes?grupo=credito');
  });

  it('comprobantes: por tipo, pago, estado y fechas; una fecha mal escrita se rechaza', async () => {
    const lista = async (consulta: string) =>
      (
        await api.exito<{ comprobantes: { tipo: string; pagos: { medio: string }[] }[] }>(
          'DT',
          'GET',
          `comprobantes?${consulta}`,
        )
      ).comprobantes;
    const todos = await lista('');
    const porTipo = await Promise.all(['01', '03', '07'].map((tipo) => lista(`tipo=${tipo}`)));
    expect(porTipo.flat().length).toBe(todos.length);
    expect(
      (await lista('medio=efectivo')).every(({ pagos }) =>
        pagos.some(({ medio }) => medio === 'efectivo'),
      ),
    ).toBe(true);
    expect(await lista('estado=anulado&desde=2020-01-01&hasta=2020-01-02')).toEqual([]);
    await api.rechazo(400, {}, 'DT', 'GET', 'comprobantes?desde=ayer');
  });
});
