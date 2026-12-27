import 'reflect-metadata';
import { Controller, Get, Inject, Param, Query, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { ejecutarOrden, iniciarBaseEfimera, urlDeLaApi } from '../pruebas/base-efimera.js';
import { BaseDatos, URL_BASE_DATOS } from './base-datos.js';
import { Bitacora } from './bitacora.js';
import { SinContexto } from './contexto.js';
import { Exige } from './permisos.js';

const SAN_MARTIN = '10000000-0000-0000-0000-000000000001';
const NORTE = '20000000-0000-0000-0000-000000000002';
const DIEGO_QF = '30000000-0000-0000-0000-000000000002';
const RECETA = 'a0000000-0000-0000-0000-000000000001';

/** Lee una receta como lo hará el módulo de dispensación. */
@Controller('prueba/recetas')
class RecetasController {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  @Get('sin-contexto')
  @SinContexto()
  async sinContexto() {
    await this.bitacora.registrar({ accion: 'ver_paciente', entidad: 'receta', entidadId: RECETA });
  }

  @Get(':id')
  @Exige('paciente')
  async leer(
    @Param('id') id: string,
    @Query('asiento') entidadId = id,
    @Query('falla') falla?: string,
  ) {
    const { rows } = await sql`SELECT * FROM app.receta WHERE id = ${id}`.execute(this.base.tx);
    await this.bitacora.registrar({
      accion: 'ver_paciente',
      entidad: 'receta',
      entidadId,
      detalle: { pantalla: 'libro de control' },
    });
    if (falla) throw new Error('falla después del asiento');
    return rows[0];
  }
}

let base: StartedPostgreSqlContainer;
let app: INestApplication;
let url: string;
let cookie: string;

beforeAll(async () => {
  base = await iniciarBaseEfimera();
  await ejecutarOrden(
    base,
    `INSERT INTO app.receta (id, tenant_id, sede_id, tipo, fecha_emision, paciente_nombre,
                             prescriptor_nombre, prescriptor_colegiatura, registrado_por)
     VALUES ('${RECETA}', '${SAN_MARTIN}', '${NORTE}', 'simple', app.hoy_lima(), 'Rosa Quispe Ayala',
             'Dra. Paz', 'CMP 5512', '${DIEGO_QF}')`,
  );
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [RecetasController],
  })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(await urlDeLaApi(base))
    .compile();
  app = modulo.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();

  const ingreso = await enviar('POST', 'sesion', {
    email: 'diego@sanmartin.pe',
    clave: 'Clave-de-prueba-1',
  });
  cookie = ingreso.headers.get('set-cookie')!.split(';')[0]!;
  expect((await enviar('PUT', 'sesion/sede', { sedeId: NORTE })).status).toBe(200);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await base?.stop();
});

let anteriores: number;
beforeEach(async () => {
  anteriores = (await asientos()).length;
});

const enviar = (method: string, ruta: string, cuerpo: object) =>
  fetch(`${url}/${ruta}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: cookie ?? '' },
    body: JSON.stringify(cuerpo),
  });

const pedir = (ruta: string) => fetch(`${url}/prueba/recetas/${ruta}`, { headers: { cookie } });

/** Todos los asientos, de cualquier empresa, en orden. */
async function asientos(): Promise<object[]> {
  return JSON.parse(
    await ejecutarOrden(
      base,
      "SELECT coalesce(json_agg(b ORDER BY b.id), '[]') FROM app.bitacora b",
    ),
  ) as object[];
}

const nuevos = async () => (await asientos()).slice(anteriores);

describe('bitácora: quién hizo qué (doc 05 §7)', () => {
  it('una lectura de receta como QF deja ver_paciente con quién, dónde y qué receta', async () => {
    const respuesta = await pedir(RECETA);

    expect(await respuesta.json()).toMatchObject({ paciente_nombre: 'Rosa Quispe Ayala' });
    expect(await nuevos()).toEqual([
      {
        id: expect.any(Number) as number,
        tenant_id: SAN_MARTIN,
        sede_id: NORTE,
        actor_tipo: 'usuario',
        actor_id: DIEGO_QF,
        accion: 'ver_paciente',
        entidad: 'receta',
        entidad_id: RECETA,
        detalle: { pantalla: 'libro de control' },
        creado_en: expect.any(String) as string,
      },
    ]);
  });

  it('cada lectura deja su propio asiento', async () => {
    await pedir(RECETA);
    await pedir(RECETA);

    expect(await nuevos()).toHaveLength(2);
  });

  it('si el asiento no se puede guardar, los datos del paciente no salen', async () => {
    const respuesta = await pedir(`${RECETA}?asiento=no-es-un-uuid`);

    expect(respuesta.status).toBe(500);
    expect(await respuesta.text()).not.toContain('Quispe');
    expect(await nuevos()).toEqual([]);
  });

  it('si la operación falla, su asiento se deshace con ella', async () => {
    expect((await pedir(`${RECETA}?falla=1`)).status).toBe(500);

    expect(await nuevos()).toEqual([]);
  });

  it('sin sesión ni sede no se puede anotar nada', async () => {
    expect((await pedir('sin-contexto')).status).toBe(500);

    expect(await nuevos()).toEqual([]);
  });
});

describe('RN-PLA-06 · la bitácora es de solo inserción', () => {
  it.each([
    ['UPDATE', "UPDATE app.bitacora SET accion = 'otra'"],
    ['DELETE', 'DELETE FROM app.bitacora'],
    ['TRUNCATE', 'TRUNCATE app.bitacora'],
  ])('el rol de la API no puede hacer %s', async (_orden, orden) => {
    await pedir(RECETA);
    const antes = await asientos();
    expect(antes).not.toEqual([]);

    const api = app.get(BaseDatos);
    await expect(
      api.enContexto({ tenantId: SAN_MARTIN, sedeId: NORTE, usuarioId: DIEGO_QF }, () =>
        sql.raw(orden).execute(api.tx),
      ),
    ).rejects.toThrow('permission denied');
    expect(await asientos()).toEqual(antes);
  });
});
