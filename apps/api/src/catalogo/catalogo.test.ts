import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { URL_BASE_DATOS } from '../plataforma/base-datos.js';
import { ejecutarOrden, iniciarBaseEfimera, urlDeLaApi } from '../pruebas/base-efimera.js';

const SAN_MARTIN = '10000000-0000-0000-0000-000000000001';
const CENTRAL = '20000000-0000-0000-0000-000000000001';
const COMAS = '20000000-0000-0000-0000-000000000009';
const maestro = (n: string) => `00000000-0000-0000-0003-0000000000${n}`;
const producto = (n: string) => `40000000-0000-0000-0000-0000000000${n}`;
const PANADOL = producto('01');
const GALLETAS = maestro('10');

/** Martín es de otra empresa (Vida Sana), que empieza con el catálogo vacío. */
const USUARIOS = {
  cajero: ['luis@sanmartin.pe', CENTRAL],
  QF: ['diego@sanmartin.pe', CENTRAL],
  DT: ['rosa@sanmartin.pe', CENTRAL],
  administrador: ['carla@sanmartin.pe', CENTRAL],
  dueño: ['jorge@sanmartin.pe', CENTRAL],
  otraEmpresa: ['martin@vidasana.pe', COMAS],
} as const;
type Quien = keyof typeof USUARIOS;

interface Presentacion {
  id: string;
  nombre: string;
  factor: number;
  codigoBarras: string | null;
  precio: string;
  activa: boolean;
}
interface Producto {
  id: string;
  nombre: string;
  presentaciones: Presentacion[];
}

let base: StartedPostgreSqlContainer;
let app: INestApplication;
let url: string;
const cookies = {} as Record<Quien, string>;

beforeAll(async () => {
  base = await iniciarBaseEfimera();
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(await urlDeLaApi(base))
    .compile();
  app = modulo.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  for (const quien of Object.keys(USUARIOS) as Quien[]) {
    const [email, sedeId] = USUARIOS[quien];
    const ingreso = await enviar(quien, 'POST', 'sesion', { email, clave: 'Clave-de-prueba-1' });
    cookies[quien] = ingreso.headers.get('set-cookie')!.split(';')[0]!;
    expect((await enviar(quien, 'PUT', 'sesion/sede', { sedeId })).status).toBe(200);
  }
}, 180_000);

afterAll(async () => {
  await app?.close();
  await base?.stop();
});

const enviar = (quien: Quien, method: string, ruta: string, cuerpo?: object) =>
  fetch(`${url}/${ruta}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: cookies[quien] ?? '' },
    body: cuerpo && JSON.stringify(cuerpo),
  });

async function pedir<T>(quien: Quien, ruta: string): Promise<T> {
  const respuesta = await enviar(quien, 'GET', ruta);
  expect(respuesta.status).toBe(200);
  return (await respuesta.json()) as T;
}

/** Envía y exige éxito; devuelve el producto como quedó. */
async function guardar(quien: Quien, method: string, ruta: string, cuerpo: object) {
  const respuesta = await enviar(quien, method, ruta, cuerpo);
  expect(respuesta.ok, await respuesta.clone().text()).toBe(true);
  return (await respuesta.json()) as Producto;
}

const buscar = (texto: string, quien: Quien = 'cajero') =>
  pedir<{ productos: Producto[]; hayMas: boolean }>(
    quien,
    `productos?buscar=${encodeURIComponent(texto)}`,
  );
const nombres = async (texto: string, quien?: Quien) =>
  (await buscar(texto, quien)).productos.map(({ nombre }) => nombre);

const caja = (cambios: object = {}) => ({
  nombre: 'Caja x 30',
  factor: 30,
  precio: '12.50',
  ...cambios,
});
const alta = (n: string, ...presentaciones: object[]) => ({
  productoMaestroId: maestro(n),
  presentaciones: presentaciones.length ? presentaciones : [caja()],
});

describe('CA-08 · RN-CUM-01: un producto prohibido no se da de alta', () => {
  it('CA-08 el alta de Galletas surtidas se rechaza con PRODUCTO_PROHIBIDO y dice por qué', async () => {
    const respuesta = await enviar('DT', 'POST', 'productos', {
      productoMaestroId: GALLETAS,
      presentaciones: [caja()],
    });

    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({
      codigo: 'PRODUCTO_PROHIBIDO',
      message: expect.stringContaining('RM 734-2025/MINSA') as string,
    });
    expect(
      await ejecutarOrden(
        base,
        `SELECT count(*) FROM app.producto WHERE producto_maestro_id = '${GALLETAS}'`,
      ),
    ).toBe('0');
  });

  it('CA-08 cambiarle el nombre no lo salva', async () => {
    const respuesta = await enviar('dueño', 'POST', 'productos', {
      productoMaestroId: GALLETAS,
      nombre: 'Suplemento',
      presentaciones: [caja()],
    });
    expect(await respuesta.json()).toMatchObject({ codigo: 'PRODUCTO_PROHIBIDO' });
  });

  it('CA-08 si la norma lo prohíbe después, el catálogo lo avisa y ya no se puede reactivar', async () => {
    const id = producto('12');
    const prohibir = (si: boolean) =>
      ejecutarOrden(
        base,
        `UPDATE catalogo.producto_maestro SET prohibido = ${si}, motivo_prohibicion = 'RM de prueba'
          WHERE id = '${maestro('12')}'`,
      );
    await prohibir(true);
    try {
      expect(await pedir('cajero', `productos/${id}`)).toMatchObject({ prohibido: true });
      await guardar('DT', 'PATCH', `productos/${id}`, { activo: false });

      const respuesta = await enviar('DT', 'PATCH', `productos/${id}`, { activo: true });
      expect(respuesta.status).toBe(409);
      expect(await respuesta.json()).toMatchObject({ codigo: 'PRODUCTO_PROHIBIDO' });
    } finally {
      await prohibir(false);
    }
    expect(await guardar('DT', 'PATCH', `productos/${id}`, { activo: true })).toMatchObject({
      activo: true,
      prohibido: false,
    });
  });
});

describe('alta de producto', () => {
  it('queda vinculado al maestro, con sus presentaciones y los datos regulatorios del maestro', async () => {
    const creado = await guardar(
      'otraEmpresa',
      'POST',
      'productos',
      alta('08', caja({ codigoBarras: '7750001000001' }), {
        nombre: 'Tableta',
        factor: 1,
        precio: '0.9',
      }),
    );

    expect(creado).toMatchObject({
      productoMaestroId: maestro('08'),
      nombre: 'Clonazepam 2 mg',
      activo: true,
      principioActivo: 'Clonazepam',
      concentracion: '2 mg',
      laboratorio: 'Roche',
      registroSanitario: 'EE-11781',
      condicionVenta: 'receta_especial',
      tipoFiscalizado: 'psicotropico',
      afectacionIgv: 'gravado',
      prohibido: false,
      presentaciones: [
        { nombre: 'Caja x 30', factor: 30, precio: '12.50', codigoBarras: '7750001000001' },
        { nombre: 'Tableta', factor: 1, precio: '0.90', codigoBarras: null },
      ],
    });
    expect(await pedir('otraEmpresa', `productos/${creado.id}`)).toEqual(creado);
  });

  it('dos veces el mismo producto del maestro: PRODUCTO_DUPLICADO', async () => {
    const respuesta = await enviar('DT', 'POST', 'productos', alta('01'));
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ codigo: 'PRODUCTO_DUPLICADO' });
  });

  it('si una presentación falla, no queda nada a medias', async () => {
    const respuesta = await enviar('otraEmpresa', 'POST', 'productos', alta('02', caja(), caja()));
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ codigo: 'PRESENTACION_DUPLICADA' });
    expect(await nombres('Paracetamol', 'otraEmpresa')).toEqual([]);
  });

  it.each<[string, object]>([
    ['sin producto del maestro', { presentaciones: [caja()] }],
    ['con uno que no existe', alta('99')],
    ['sin presentaciones', { productoMaestroId: maestro('02'), presentaciones: [] }],
    ['factor cero', alta('02', caja({ factor: 0 }))],
    ['factor negativo', alta('02', caja({ factor: -10 }))],
    ['factor con decimales', alta('02', caja({ factor: 1.5 }))],
    ['factor en texto', alta('02', caja({ factor: '30' }))],
    ['factor que no cabe', alta('02', caja({ factor: 3_000_000_000 }))],
    ['sin precio', alta('02', caja({ precio: undefined }))],
    ['precio cero', alta('02', caja({ precio: '0.00' }))],
    ['precio negativo', alta('02', caja({ precio: '-1.00' }))],
    ['precio con tres decimales', alta('02', caja({ precio: '1.005' }))],
    ['precio como número', alta('02', caja({ precio: 12.5 }))],
    ['precio que no cabe', alta('02', caja({ precio: '12345678901.00' }))],
    ['presentación sin nombre', alta('02', caja({ nombre: '  ' }))],
    ['nombre con carácter nulo', alta('02', caja({ nombre: 'Caja\0' }))],
    ['código de barras con espacios', alta('02', caja({ codigoBarras: '775 001' }))],
  ])('%s: 400 y no se guarda', async (_caso, cuerpo) => {
    const respuesta = await enviar('otraEmpresa', 'POST', 'productos', cuerpo);
    expect(respuesta.status).toBe(400);
    expect(await nombres('Paracetamol', 'otraEmpresa')).toEqual([]);
  });
});

describe('RN-INV-06 · cada presentación tiene su factor en unidades mínimas', () => {
  it('CA-01 Panadol: caja de 100, blíster de 10 y tableta suelta', async () => {
    const { presentaciones } = await pedir<Producto>('cajero', `productos/${PANADOL}`);
    expect(presentaciones.map(({ nombre, factor }) => [nombre, factor])).toEqual([
      ['Caja x 100', 100],
      ['Blíster x 10', 10],
      ['Tableta', 1],
    ]);
  });

  it('la base tampoco acepta un factor que no sea positivo', async () => {
    await expect(
      ejecutarOrden(
        base,
        `UPDATE app.presentacion SET factor = 0 WHERE producto_id = '${PANADOL}'`,
      ),
    ).rejects.toThrow('presentacion_factor_check');
  });
});

describe('presentaciones', () => {
  const ruta = (id: string, presentacion?: Presentacion) =>
    `productos/${id}/presentaciones${presentacion ? `/${presentacion.id}` : ''}`;
  const asientos = (presentacion: Presentacion) =>
    ejecutarOrden(
      base,
      `SELECT coalesce(json_agg(json_build_object('accion', accion, 'tenant', tenant_id, 'actor', actor_id,
                'detalle', detalle) ORDER BY creado_en), '[]')
         FROM app.bitacora WHERE entidad = 'presentacion' AND entidad_id = '${presentacion.id}'`,
    ).then((texto) => JSON.parse(texto) as unknown[]);

  async function agregar(id: string, cambios: object): Promise<Presentacion> {
    const { presentaciones } = await guardar('DT', 'POST', ruta(id), caja(cambios));
    return presentaciones.find(({ nombre }) => nombre === (cambios as { nombre: string }).nombre)!;
  }

  it('se agrega una a un producto que ya existe', async () => {
    expect(await agregar(producto('04'), { nombre: 'Blíster x 10', factor: 10 })).toMatchObject({
      factor: 10,
      precio: '12.50',
      activa: true,
    });
  });

  it('cambiar el precio deja en la bitácora quién, cuánto era y cuánto es', async () => {
    const nueva = await agregar(producto('05'), { nombre: 'Blíster x 10', factor: 10 });
    await guardar('administrador', 'PATCH', ruta(producto('05'), nueva), { precio: '13.00' });

    expect(await asientos(nueva)).toEqual([
      {
        accion: 'cambio_precio',
        tenant: SAN_MARTIN,
        actor: '30000000-0000-0000-0000-000000000004',
        detalle: {
          presentacion: 'Blíster x 10',
          antes: { precio: '12.50', factor: 10 },
          despues: { precio: '13.00', factor: 10 },
        },
      },
    ]);
  });

  it('guardar el mismo precio, o cambiar solo el nombre, no es un cambio de precio', async () => {
    const nueva = await agregar(producto('06'), { nombre: 'Blíster x 7', factor: 7 });
    const id = producto('06');
    await guardar('DT', 'PATCH', ruta(id, nueva), { precio: '12.5', nombre: 'Blíster de 7' });

    const { presentaciones } = await pedir<Producto>('DT', `productos/${id}`);
    expect(presentaciones).toContainEqual({ ...nueva, nombre: 'Blíster de 7' });
    expect(await asientos(nueva)).toEqual([]);
  });

  it('desactivada deja de aparecer en la búsqueda, pero no se borra', async () => {
    const id = producto('07');
    const nueva = await agregar(id, { nombre: 'Sobre', factor: 5, codigoBarras: '7750000000055' });
    expect(await nombres('7750000000055')).toEqual(['Losartán 50 mg']);
    await guardar('DT', 'PATCH', ruta(id, nueva), { activa: false });

    expect(await nombres('7750000000055')).toEqual([]);
    const [encontrado] = (await buscar('losartan')).productos;
    expect(encontrado!.presentaciones.map(({ nombre }) => nombre)).toEqual(['Caja x 30']);
    const { presentaciones } = await pedir<Producto>('DT', `productos/${id}`);
    expect(presentaciones).toContainEqual({ ...nueva, activa: false });
  });

  it('un código de barras identifica una sola presentación activa de la empresa', async () => {
    const codigoBarras = '7750000000109';
    const id = producto('09');
    const primera = await agregar(id, { nombre: 'Caja x 5', factor: 5, codigoBarras });

    const repetida = await enviar('DT', 'POST', ruta(PANADOL), caja({ codigoBarras }));
    expect(repetida.status).toBe(409);
    expect(await repetida.json()).toMatchObject({ codigo: 'CODIGO_BARRAS_DUPLICADO' });

    // Otra empresa sí puede usarlo: es el mismo producto físico.
    await guardar('otraEmpresa', 'POST', 'productos', alta('09', caja({ codigoBarras })));

    // Al quitárselo a la primera, queda libre.
    await guardar('DT', 'PATCH', ruta(id, primera), { codigoBarras: null });
    await guardar('DT', 'POST', ruta(PANADOL), caja({ codigoBarras }));
    expect(await nombres(codigoBarras)).toEqual(['Panadol Forte 500 mg']);
  });

  it('un cambio inválido o de una presentación de otro producto se rechaza', async () => {
    const { presentaciones } = await pedir<Producto>('DT', `productos/${PANADOL}`);
    const [primera] = presentaciones;
    const estado = async (id: string, cuerpo: object) =>
      (await enviar('DT', 'PATCH', ruta(id, primera), cuerpo)).status;

    expect(await estado(PANADOL, { precio: '0' })).toBe(400);
    expect(await estado(PANADOL, { activa: 'no' })).toBe(400);
    expect(await estado(PANADOL, {})).toBe(400);
    expect(await estado(producto('02'), { precio: '1.00' })).toBe(404);
    expect(await estado('no-es-un-id', { precio: '1.00' })).toBe(404);
  });
});

describe('búsqueda', () => {
  it.each([
    ['nombre', 'panadol', ['Panadol Forte 500 mg']],
    ['principio activo (DCI)', 'paracetamol', ['Paracetamol 500 mg', 'Panadol Forte 500 mg']],
    ['laboratorio', 'medifarma', ['Amoxicilina 500 mg', 'Paracetamol 500 mg']],
    ['código de barras', '7750001004817', ['Panadol Forte 500 mg']],
    ['registro sanitario', 'ee-01370', ['Panadol Forte 500 mg']],
    ['sin tildes ni mayúsculas', 'LOSARTAN', ['Losartán 50 mg']],
    ['tilde escrita como dos caracteres', 'Losarta\u0301n', ['Losartán 50 mg']],
    ['varias palabras en cualquier orden', '500  gsk amox', ['Amoxil 500 mg']],
    ['parte de un código de barras', '77500010048', []],
    ['% y _ son texto, no comodines', '%_%', []],
    ['lo que no existe', 'zzz', []],
  ])('por %s: «%s»', async (_por, texto, esperados) => {
    expect(await nombres(texto)).toEqual(esperados);
  });

  it('sin texto, lista el catálogo; la respuesta dice si quedaron más', async () => {
    const { productos, hayMas } = await buscar('');
    expect(productos.map(({ nombre }) => nombre)).toContain('Lantus 100 UI/ml lapicero 3 ml');
    expect(hayMas).toBe(false);

    await ejecutarOrden(
      base,
      `INSERT INTO app.producto (tenant_id, nombre)
       SELECT '${SAN_MARTIN}', 'Relleno ' || lpad(n::text, 2, '0') FROM generate_series(1, 51) n`,
    );
    const lleno = await buscar('relleno');
    expect(lleno.productos).toHaveLength(50);
    expect(lleno.hayMas).toBe(true);
    await ejecutarOrden(
      base,
      `UPDATE app.producto SET activo = false WHERE nombre LIKE 'Relleno%'`,
    );
    expect(await nombres('relleno')).toEqual([]);
  });

  it('un texto imposible responde 400', async () => {
    for (const consulta of ['buscar=a&buscar=b', 'buscar=%00', `buscar=${'a'.repeat(101)}`]) {
      expect((await enviar('cajero', 'GET', `productos?${consulta}`)).status).toBe(400);
    }
  });

  it('en el maestro: qué se puede dar de alta, qué ya se tiene y qué está prohibido', async () => {
    const enMaestro = (texto: string, quien: Quien) =>
      pedir<{ productos: object[] }>(quien, `catalogo-maestro?buscar=${texto}`);

    expect((await enMaestro('galletas', 'DT')).productos).toEqual([
      expect.objectContaining({
        id: GALLETAS,
        prohibido: true,
        motivoProhibicion: expect.stringContaining('RM 734-2025') as string,
        productoId: null,
      }),
    ]);
    expect((await enMaestro('panadol', 'DT')).productos).toMatchObject([{ productoId: PANADOL }]);
    expect((await enMaestro('panadol', 'otraEmpresa')).productos).toMatchObject([
      { productoId: null, laboratorio: 'GSK' },
    ]);
  });
});

describe('permisos y aislamiento', () => {
  it.each(['cajero', 'QF'] as const)('el %s busca, pero no cambia el catálogo', async (rol) => {
    expect(await nombres('panadol', rol)).toEqual(['Panadol Forte 500 mg']);
    const [presentacion] = (await buscar('panadol', rol)).productos[0]!.presentaciones;
    for (const [metodo, ruta, cuerpo] of [
      ['POST', 'productos', alta('10')],
      ['PATCH', `productos/${PANADOL}`, { activo: false }],
      ['POST', `productos/${PANADOL}/presentaciones`, caja()],
      ['PATCH', `productos/${PANADOL}/presentaciones/${presentacion!.id}`, { precio: '0.01' }],
      ['GET', 'catalogo-maestro', undefined],
    ] as const) {
      const respuesta = await enviar(rol, metodo, ruta, cuerpo);
      expect(respuesta.status, `${metodo} ${ruta}`).toBe(403);
      expect(await respuesta.json()).toMatchObject({ codigo: 'PERMISO_EDITAR_INVENTARIO' });
    }
  });

  it('RN-PLA-01 otra empresa no ve ni toca los productos de San Martín', async () => {
    expect(await nombres('panadol', 'otraEmpresa')).toEqual([]);
    expect(await nombres('7750001004817', 'otraEmpresa')).toEqual([]);

    const { presentaciones } = await pedir<Producto>('DT', `productos/${PANADOL}`);
    for (const [metodo, ruta, cuerpo] of [
      ['GET', `productos/${PANADOL}`, undefined],
      ['PATCH', `productos/${PANADOL}`, { nombre: 'Robado' }],
      ['POST', `productos/${PANADOL}/presentaciones`, caja({ nombre: 'Ajena' })],
      ['PATCH', `productos/${PANADOL}/presentaciones/${presentaciones[0]!.id}`, { precio: '0.01' }],
    ] as const) {
      expect((await enviar('otraEmpresa', metodo, ruta, cuerpo)).status).toBe(404);
    }
    expect(await pedir('DT', `productos/${PANADOL}`)).toMatchObject({
      nombre: 'Panadol Forte 500 mg',
      presentaciones,
    });
  });
});
