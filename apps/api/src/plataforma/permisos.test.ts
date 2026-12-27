import 'reflect-metadata';
import { Controller, Get, Inject, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { ejecutarOrden, iniciarBaseEfimera, urlDeLaApi } from '../pruebas/base-efimera.js';
import { BaseDatos, URL_BASE_DATOS } from './base-datos.js';
import { SinContexto, SinSede } from './contexto.js';
import { Exige } from './permisos.js';

const CENTRAL = '20000000-0000-0000-0000-000000000001';
const ROSA_QUISPE = '90000000-0000-0000-0000-000000000001';
const USUARIOS = {
  cajero: 'luis@sanmartin.pe',
  QF: 'diego@sanmartin.pe',
  DT: 'rosa@sanmartin.pe',
  administrador: 'carla@sanmartin.pe',
  dueño: 'jorge@sanmartin.pe',
};
type NombreRol = keyof typeof USUARIOS;
const ROLES = Object.keys(USUARIOS) as NombreRol[];

/** Rutas que olvidan filtrar: devuelven la fila entera, como lo haría un descuido. */
@Controller('prueba')
class PruebaController {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  @Get('inventario')
  inventario() {
    return this.filas(sql`SELECT * FROM app.lote ORDER BY numero`);
  }

  @Get('kardex')
  kardex() {
    return this.filas(sql`SELECT * FROM app.movimiento_inventario ORDER BY creado_en, id`);
  }

  @Get('venta')
  async venta() {
    const [comprobante] = await this.filas(sql`SELECT * FROM app.comprobante`);
    const items = await this.filas(sql`SELECT * FROM app.comprobante_item`);
    const lotes = await this.filas(sql`SELECT * FROM app.comprobante_item_lote`);
    return { ...(comprobante as object), items: [{ ...(items[0] as object), lotes }] };
  }

  @Get('reporte')
  reporte() {
    return this.filas(sql`
      SELECT i.descripcion, i.total, sum(l.unidades * l.costo_unitario) AS "costoTotal",
             i.total - sum(l.unidades * l.costo_unitario) AS margen
        FROM app.comprobante_item i JOIN app.comprobante_item_lote l ON l.item_id = i.id
       GROUP BY i.id
    `);
  }

  @Get('cliente')
  async cliente() {
    const [cliente] = await this.filas(
      sql`SELECT * FROM app.cliente WHERE id = ${sql.lit(ROSA_QUISPE)}`,
    );
    const tratamientos = await this.filas(
      sql`SELECT * FROM app.tratamiento_cliente WHERE cliente_id = ${sql.lit(ROSA_QUISPE)}`,
    );
    return { ...(cliente as object), tratamientos };
  }

  @Get('receta')
  receta() {
    return this.filas(sql`SELECT * FROM app.receta`);
  }

  @Get('dispensacion')
  dispensacion() {
    return this.filas(sql`
      SELECT d.correlativo, d.unidades, r.paciente_nombre AS "pacienteNombre",
             r.paciente_documento AS "pacienteDocumento", r.diagnostico, r.adquiriente
        FROM app.dispensacion_controlado d JOIN app.receta r ON r.id = d.receta_id
    `);
  }

  private async filas(consulta: ReturnType<typeof sql>): Promise<unknown[]> {
    return (await consulta.execute(this.base.tx)).rows;
  }
}

@Controller('permiso')
class PermisoController {
  @Get('costos')
  @Exige('costos')
  costos() {
    return { hecho: true };
  }

  @Get('dispensar')
  @Exige('dispensar')
  dispensar() {
    return { hecho: true };
  }

  @Get('paciente')
  @Exige('paciente')
  paciente() {
    return { hecho: true };
  }

  @Get('editar_inventario')
  @Exige('editar_inventario')
  editarInventario() {
    return { hecho: true };
  }

  @Get('anular')
  @Exige('anular')
  anular() {
    return { hecho: true };
  }

  @Get('lectura_consolidada')
  @Exige('lectura_consolidada')
  lecturaConsolidada() {
    return { hecho: true };
  }

  @Get('sin-sede')
  @SinSede()
  @Exige('costos')
  sinSede() {
    return { hecho: true };
  }

  @Get('sin-contexto')
  @SinContexto()
  @Exige('anular')
  sinContexto() {
    return { hecho: true };
  }
}

@Controller('permiso-de-clase')
@Exige('costos')
class PermisoDeClaseController {
  @Get()
  @Exige('anular')
  ambos() {
    return { hecho: true };
  }
}

let base: StartedPostgreSqlContainer;
let app: INestApplication;
let url: string;
const cookies = {} as Record<NombreRol, string>;

/** Una venta de Panadol y un controlado con su receta: el juego de datos no trae ninguno. */
const VENTA_Y_RECETA = `
  WITH t AS (SELECT '10000000-0000-0000-0000-000000000001'::uuid AS tenant, '${CENTRAL}'::uuid AS sede,
                    '30000000-0000-0000-0000-000000000002'::uuid AS qf),
  c AS (INSERT INTO app.comprobante (tenant_id, sede_id, tipo, serie, numero, turno_id, op_gravada, igv, total, usuario_id)
        SELECT tenant, sede, '03', 'B001', 4518, '60000000-0000-0000-0000-000000000001', 27.12, 4.88, 32.00, qf FROM t
        RETURNING id),
  i AS (INSERT INTO app.comprobante_item (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion,
                                          cantidad, factor, precio_unitario, afectacion_igv, total)
        SELECT t.tenant, c.id, p.producto_id, p.id, 'Panadol Forte', 1, 100, 32.00, 'gravado', 32.00
          FROM t, c, app.presentacion p
         WHERE p.producto_id = '40000000-0000-0000-0000-000000000001' AND p.factor = 100
        RETURNING id),
  l AS (INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario)
        SELECT t.tenant, i.id, '50000000-0000-0000-0000-000000000001', 100, 0.21 FROM t, i),
  r AS (INSERT INTO app.receta (tenant_id, sede_id, tipo, numero_receta, fecha_emision, paciente_nombre,
                                paciente_documento, paciente_telefono, diagnostico, prescriptor_nombre,
                                prescriptor_colegiatura, adquiriente, registrado_por)
        SELECT tenant, sede, 'especial', 'RE-778', app.hoy_lima(), 'Rosa Quispe Ayala', '41235678', '987654321',
               'Epilepsia', 'Dra. Paz', 'CMP 5512', 'Marcos Ayala', qf FROM t
        RETURNING id)
  INSERT INTO app.dispensacion_controlado (tenant_id, sede_id, libro, correlativo, receta_id, producto_id,
                                           unidades, comprobante_id, qf_usuario_id)
  SELECT t.tenant, t.sede, 'psicotropico', 1, r.id, '40000000-0000-0000-0000-000000000008', 30, c.id, t.qf
    FROM t, c, r`;

beforeAll(async () => {
  base = await iniciarBaseEfimera();
  await ejecutarOrden(base, VENTA_Y_RECETA);
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [PruebaController, PermisoController, PermisoDeClaseController],
  })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(await urlDeLaApi(base))
    .compile();
  app = modulo.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  for (const rol of ROLES) cookies[rol] = await ingresar(USUARIOS[rol]);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await base?.stop();
});

async function ingresar(email: string): Promise<string> {
  const enviar = (method: string, ruta: string, cuerpo: object, cookie = '') =>
    fetch(`${url}/${ruta}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(cuerpo),
    });
  const ingreso = await enviar('POST', 'sesion', { email, clave: 'Clave-de-prueba-1' });
  const cookie = ingreso.headers.get('set-cookie')!.split(';')[0]!;
  expect((await enviar('PUT', 'sesion/sede', { sedeId: CENTRAL }, cookie)).status).toBe(200);
  return cookie;
}

const pedir = (ruta: string, rol: NombreRol) =>
  fetch(`${url}/${ruta}`, { headers: { cookie: cookies[rol] } });

/** El JSON tal como viaja: lo que cualquiera vería con las herramientas del navegador. */
async function json(ruta: string, rol: NombreRol): Promise<string> {
  const respuesta = await pedir(ruta, rol);
  expect(respuesta.status).toBe(200);
  return respuesta.text();
}

describe('guard de permisos (doc 05 §2)', () => {
  it.each<[string, NombreRol[]]>([
    ['costos', ['DT', 'administrador', 'dueño']],
    ['dispensar', ['QF', 'DT']],
    ['paciente', ['QF', 'DT']],
    ['editar_inventario', ['DT', 'administrador', 'dueño']],
    ['anular', ['cajero', 'QF', 'DT', 'administrador', 'dueño']],
    ['lectura_consolidada', ['dueño']],
  ])('%s: solo entran %j; los demás reciben 403 con su código', async (permiso, permitidos) => {
    for (const rol of ROLES) {
      const respuesta = await pedir(`permiso/${permiso}`, rol);
      if (permitidos.includes(rol)) {
        expect(respuesta.status, rol).toBe(200);
      } else {
        expect(respuesta.status, rol).toBe(403);
        expect(await respuesta.json()).toMatchObject({
          codigo: `PERMISO_${permiso.toUpperCase()}`,
        });
      }
    }
  });

  it('también vale en rutas que no exigen sede', async () => {
    expect((await pedir('permiso/sin-sede', 'cajero')).status).toBe(403);
    expect((await pedir('permiso/sin-sede', 'DT')).status).toBe(200);
  });

  it('una ruta sin sesión que exige un permiso no deja pasar a nadie', async () => {
    expect((await pedir('permiso/sin-contexto', 'dueño')).status).toBe(403);
  });

  it('el permiso de la ruta se suma al del controlador, no lo reemplaza', async () => {
    expect((await pedir('permiso-de-clase', 'cajero')).status).toBe(403);
    expect((await pedir('permiso-de-clase', 'DT')).status).toBe(200);
  });

  it('al cambiarle el rol, el permiso cambia en la siguiente petición', async () => {
    const cambiarA = (rol: string) =>
      ejecutarOrden(
        base,
        `UPDATE app.usuario SET rol = '${rol}' WHERE email = '${USUARIOS.cajero}'`,
      );
    try {
      await cambiarA('administrador');
      expect((await pedir('permiso/costos', 'cajero')).status).toBe(200);
    } finally {
      await cambiarA('cajero');
    }
    expect((await pedir('permiso/costos', 'cajero')).status).toBe(403);
  });
});

describe('CA-12 · los costos no salen del servidor sin permiso de costos', () => {
  const RUTAS = ['inventario', 'kardex', 'venta', 'reporte'];

  it.each(RUTAS.flatMap((ruta) => (['cajero', 'QF'] as const).map((rol) => [ruta, rol] as const)))(
    'CA-12 %s: el JSON del %s no contiene costo ni margen',
    async (ruta, rol) => {
      const cuerpo = await json(`prueba/${ruta}`, rol);

      expect(cuerpo).not.toMatch(/costo|margen/i);
      expect(cuerpo).toMatch(/numero|cantidad|descripcion/);
    },
  );

  it.each(
    RUTAS.flatMap((ruta) =>
      (['DT', 'administrador', 'dueño'] as const).map((rol) => [ruta, rol] as const),
    ),
  )('CA-12 %s: el %s sí recibe los costos', async (ruta, rol) => {
    expect(await json(`prueba/${ruta}`, rol)).toMatch(/costo/i);
  });

  it('CA-12 el crédito del cliente también es costo', async () => {
    expect(await json('prueba/cliente', 'QF')).not.toContain('credito');
    expect(await json('prueba/cliente', 'administrador')).toContain('"limite_credito":"0.00"');
  });

  it('CA-12 lo demás llega intacto', async () => {
    const [lote] = JSON.parse(await json('prueba/inventario', 'cajero')) as object[];
    const [completo] = JSON.parse(await json('prueba/inventario', 'DT')) as object[];

    expect(completo).toEqual({ ...lote, costo_unitario: expect.any(String) as string });
  });
});

describe('CA-13 · RN-CLI-01: datos de paciente enmascarados desde el servidor', () => {
  const RUTAS = ['cliente', 'receta', 'dispensacion'];
  const PRIVADO = /Quispe|Ayala|Marcos|41235678|987654321|Metformina|Epilepsia/;

  it.each(
    RUTAS.flatMap((ruta) =>
      (['cajero', 'administrador', 'dueño'] as const).map((rol) => [ruta, rol] as const),
    ),
  )('CA-13 %s: el %s la recibe enmascarada', async (ruta, rol) => {
    const cuerpo = await json(`prueba/${ruta}`, rol);

    expect(cuerpo).not.toMatch(PRIVADO);
    expect(cuerpo).toContain('R· Q· A·');
    expect(cuerpo).toContain('········');
  });

  it.each(RUTAS.flatMap((ruta) => (['QF', 'DT'] as const).map((rol) => [ruta, rol] as const)))(
    'CA-13 %s: el %s la recibe completa',
    async (ruta, rol) => {
      const cuerpo = await json(`prueba/${ruta}`, rol);

      expect(cuerpo).toContain('Rosa Quispe Ayala');
      expect(cuerpo).toContain('41235678');
      expect(cuerpo).not.toContain('·····');
    },
  );

  it('CA-13 la ficha dice que hay un tratamiento, pero no cuál', async () => {
    expect(JSON.parse(await json('prueba/cliente', 'cajero'))).toMatchObject({
      nombre: 'R· Q· A·',
      tipo_documento: 'DNI',
      numero_documento: '········',
      telefono: null,
      tratamientos: '········',
    });
  });

  it('CA-13 la receta enmascarada coincide con la vista app.v_receta_enmascarada', async () => {
    const [receta] = JSON.parse(await json('prueba/receta', 'dueño')) as object[];
    const vista = JSON.parse(
      await ejecutarOrden(
        base,
        `SELECT json_build_object('numero_receta', numero_receta, 'paciente_nombre', paciente_nombre,
                  'paciente_documento', paciente_documento, 'paciente_telefono', paciente_telefono,
                  'diagnostico', diagnostico, 'prescriptor_nombre', prescriptor_nombre)
           FROM app.v_receta_enmascarada`,
      ),
    ) as object;

    expect(receta).toMatchObject(vista);
  });
});
