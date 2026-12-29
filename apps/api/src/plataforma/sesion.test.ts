import 'reflect-metadata';
import { Controller, Get, Inject, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { ejecutarOrden, iniciarBaseEfimera, urlDeLaApi } from '../pruebas/base-efimera.js';
import { BaseDatos, URL_BASE_DATOS } from './base-datos.js';
import { hashearClave } from './clave.js';

/** La clave de todos los usuarios de db/datos_de_prueba.sql. */
const CLAVE = 'Clave-de-prueba-1';
const CENTRAL = '20000000-0000-0000-0000-000000000001';
const NORTE = '20000000-0000-0000-0000-000000000002';
const COMAS = '20000000-0000-0000-0000-000000000009'; // de otra empresa
const LUIS = '30000000-0000-0000-0000-000000000001';

@Controller('prueba')
class PruebaController {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  @Get('contexto')
  async contexto() {
    const { rows } = await sql`
      SELECT app.tenant_actual() AS "tenantId", app.sede_actual() AS "sedeId",
             app.usuario_actual() AS "usuarioId"
    `.execute(this.base.tx);
    return rows[0];
  }
}

let base: StartedPostgreSqlContainer;
let app: INestApplication;
let url: string;

beforeAll(async () => {
  base = await iniciarBaseEfimera();
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [PruebaController],
  })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(await urlDeLaApi(base))
    .compile();
  app = modulo.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
}, 180_000);

afterAll(async () => {
  await app?.close();
  await base?.stop();
});

interface Opciones {
  cookie?: string;
  cuerpo?: unknown;
  cabeceras?: Record<string, string>;
}

function pedir(metodo: string, ruta: string, { cookie, cuerpo, cabeceras }: Opciones = {}) {
  return fetch(`${url}/${ruta}`, {
    method: metodo,
    headers: {
      ...(cookie && { cookie }),
      ...(cuerpo !== undefined && { 'content-type': 'application/json' }),
      ...cabeceras,
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}

const ingresar = (email: string, clave = CLAVE, extra = {}) =>
  pedir('POST', 'sesion', { cuerpo: { email, clave, ...extra } });

/** Lo que el navegador devolvería: `nombre=valor`, sin los atributos. */
const cookieDe = (respuesta: Response) => respuesta.headers.get('set-cookie')!.split(';')[0]!;

async function cookieCon(email: string, sedeId?: string): Promise<string> {
  const cookie = cookieDe(await ingresar(email));
  if (sedeId) {
    expect((await elegirSede(cookie, sedeId)).status).toBe(200);
  }
  return cookie;
}

const elegirSede = (cookie: string, sedeId: unknown) =>
  pedir('PUT', 'sesion/sede', { cookie, cuerpo: { sedeId } });

const codigo = async (respuesta: Response) =>
  ((await respuesta.json()) as { codigo: string }).codigo;

describe('RN-PLA-05 · cada persona entra con su propio usuario', () => {
  it('entra con su correo y su clave, y recibe quién es y sus sedes', async () => {
    const respuesta = await ingresar('LUIS@sanmartin.pe');

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      usuario: { id: LUIS, nombre: 'Luis Ramos', rol: 'cajero' },
      empresa: 'Botica San Martín',
      sedeId: null,
      sedes: [
        { id: CENTRAL, nombre: 'Sede Central' },
        { id: NORTE, nombre: 'Sucursal Norte' },
      ],
      soporte: false,
      plan: 'Botica + Cumplimiento',
      modulos: expect.arrayContaining(['pos', 'controlados']) as unknown,
      cuenta: 'activa',
      pruebaHasta: null,
    });
  });

  it('la sesión viaja en una cookie que el navegador no deja leer a la página', async () => {
    const cookie = (await ingresar('luis@sanmartin.pe')).headers.get('set-cookie');

    expect(cookie).toMatch(/^__Host-sesion=[\w-]{43};/);
    for (const atributo of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=43200']) {
      expect(cookie).toContain(atributo);
    }
  });

  it('la base guarda solo la huella de la cookie', async () => {
    const valor = cookieDe(await ingresar('luis@sanmartin.pe')).split('=')[1]!;

    expect(
      await ejecutarOrden(
        base,
        `SELECT count(*) FILTER (WHERE huella = sha256('${valor}')) || '|' ||
                count(*) FILTER (WHERE s::text LIKE '%${valor}%') FROM app.sesion s`,
      ),
    ).toBe('1|0');
  });

  it('un usuario desactivado no entra', async () => {
    const respuesta = await ingresar('elena@sanmartin.pe');

    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.get('set-cookie')).toBeNull();
  });

  it('clave errada, correo inexistente y usuario desactivado responden igual', async () => {
    const respuestas = await Promise.all([
      ingresar('rosa@sanmartin.pe', 'otra'),
      ingresar('nadie@sanmartin.pe'),
      ingresar('elena@sanmartin.pe'),
    ]);
    const cuerpos = await Promise.all(respuestas.map((r) => r.json()));

    expect(respuestas.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(cuerpos[0]).toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
    expect(cuerpos[1]).toEqual(cuerpos[0]);
    expect(cuerpos[2]).toEqual(cuerpos[0]);
  });

  it('al desactivarlo, la sesión que tenía abierta deja de servir en el acto', async () => {
    const cookie = await cookieCon('carla@sanmartin.pe', CENTRAL);
    expect((await pedir('GET', 'prueba/contexto', { cookie })).status).toBe(200);

    await ejecutarOrden(
      base,
      "UPDATE app.usuario SET activo = false, desactivado_en = now() WHERE email = 'carla@sanmartin.pe'",
    );

    expect((await pedir('GET', 'prueba/contexto', { cookie })).status).toBe(401);
    expect((await pedir('GET', 'sesion', { cookie })).status).toBe(401);
  });

  it.each([
    ['sin datos', undefined],
    ['sin clave', { email: 'luis@sanmartin.pe' }],
    ['con una clave que no es texto', { email: 'luis@sanmartin.pe', clave: { a: 1 } }],
    ['con una clave enorme', { email: 'luis@sanmartin.pe', clave: 'a'.repeat(1001) }],
    ['con un correo que no es texto', { email: ['luis@sanmartin.pe'], clave: CLAVE }],
    ['con un carácter nulo', { email: 'luis\0@sanmartin.pe', clave: CLAVE }],
  ])('un ingreso %s se rechaza con 400', async (_caso, cuerpo) => {
    expect((await pedir('POST', 'sesion', { cuerpo })).status).toBe(400);
  });
});

describe('la misma persona en dos empresas', () => {
  beforeAll(async () => {
    await ejecutarOrden(
      base,
      `INSERT INTO app.usuario (tenant_id, nombre, documento, email, hash_clave, rol, colegiatura)
       SELECT '10000000-0000-0000-0000-000000000002', nombre, documento, email, hash_clave, rol, colegiatura
         FROM app.usuario WHERE email = 'diego@sanmartin.pe'`,
    );
  });

  it('se le pide elegir la empresa, y solo si la clave es correcta', async () => {
    const respuesta = await ingresar('diego@sanmartin.pe');

    expect(respuesta.status).toBe(409);
    expect(respuesta.headers.get('set-cookie')).toBeNull();
    expect(await respuesta.json()).toMatchObject({
      codigo: 'EMPRESA_REQUERIDA',
      empresas: [
        { ruc: '20601234567', nombre: 'Botica San Martín' },
        { ruc: '20548891203', nombre: 'Vida Sana' },
      ],
    });
    expect((await ingresar('diego@sanmartin.pe', 'otra')).status).toBe(401);
  });

  it('con el RUC entra a esa empresa', async () => {
    const respuesta = await ingresar('diego@sanmartin.pe', CLAVE, { ruc: '20548891203' });

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ empresa: 'Vida Sana' });
  });

  it('con el RUC de una empresa donde no trabaja, no entra', async () => {
    expect((await ingresar('luis@sanmartin.pe', CLAVE, { ruc: '20548891203' })).status).toBe(401);
  });
});

describe('sede activa validada contra usuario_sede', () => {
  it('sin sede elegida no puede operar', async () => {
    const respuesta = await pedir('GET', 'prueba/contexto', {
      cookie: await cookieCon('luis@sanmartin.pe'),
    });

    expect(respuesta.status).toBe(403);
    expect(await codigo(respuesta)).toBe('SEDE_REQUERIDA');
  });

  it('elige una sede suya y cada petición lleva su empresa, su sede y su usuario', async () => {
    const cookie = await cookieCon('luis@sanmartin.pe', NORTE);

    expect(await (await pedir('GET', 'sesion', { cookie })).json()).toMatchObject({
      sedeId: NORTE,
    });
    expect(await (await pedir('GET', 'prueba/contexto', { cookie })).json()).toEqual({
      tenantId: '10000000-0000-0000-0000-000000000001',
      sedeId: NORTE,
      usuarioId: LUIS,
    });
  });

  it('quien tiene una sola sede entra con ella ya elegida', async () => {
    expect(await (await ingresar('nadia@sanmartin.pe')).json()).toMatchObject({
      sedeId: NORTE,
      sedes: [{ id: NORTE, nombre: 'Sucursal Norte' }],
    });
  });

  it.each([
    ['de su empresa pero no asignada', CENTRAL],
    ['de otra empresa', COMAS],
    ['que no existe', '20000000-0000-0000-0000-0000000000ff'],
  ])('una sede %s da 403 y conserva la que tenía', async (_caso, sedeId) => {
    const cookie = await cookieCon('nadia@sanmartin.pe');
    const respuesta = await elegirSede(cookie, sedeId);

    expect(respuesta.status).toBe(403);
    expect(await codigo(respuesta)).toBe('PERMISO_SEDE');
    expect(await (await pedir('GET', 'sesion', { cookie })).json()).toMatchObject({
      sedeId: NORTE,
    });
  });

  it.each([undefined, 'Norte', 7, [NORTE]])('una sede mal escrita (%j) da 400', async (sedeId) => {
    expect((await elegirSede(await cookieCon('luis@sanmartin.pe'), sedeId)).status).toBe(400);
  });

  it('si le quitan la sede, deja de operar en ella en el acto', async () => {
    const cookie = await cookieCon('jorge@sanmartin.pe', NORTE);

    await ejecutarOrden(
      base,
      `DELETE FROM app.usuario_sede WHERE sede_id = '${NORTE}'
         AND usuario_id = (SELECT id FROM app.usuario WHERE email = 'jorge@sanmartin.pe')`,
    );

    expect(await codigo(await pedir('GET', 'prueba/contexto', { cookie }))).toBe('SEDE_REQUERIDA');
  });

  it('una sede cerrada no se ofrece, no se puede elegir y deja de estar activa', async () => {
    const cookie = await cookieCon('martin@vidasana.pe', COMAS);

    await ejecutarOrden(base, `UPDATE app.sede SET activa = false WHERE id = '${COMAS}'`);

    expect(await (await pedir('GET', 'sesion', { cookie })).json()).toMatchObject({
      sedeId: null,
      sedes: [],
    });
    expect((await elegirSede(cookie, COMAS)).status).toBe(403);
    expect(await codigo(await pedir('GET', 'prueba/contexto', { cookie }))).toBe('SEDE_REQUERIDA');
  });
});

describe('vida de la sesión', () => {
  it.each([
    ['sin cookie', undefined],
    ['con una cookie inventada', `__Host-sesion=${'a'.repeat(43)}`],
    ['con una cookie vacía', '__Host-sesion='],
  ])('%s no se entra a ninguna ruta de la botica', async (_caso, cookie) => {
    const respuestas = await Promise.all([
      pedir('GET', 'prueba/contexto', { cookie }),
      pedir('GET', 'sesion', { cookie }),
      pedir('PUT', 'sesion/sede', { cookie, cuerpo: { sedeId: CENTRAL } }),
    ]);

    expect(respuestas.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(await codigo(respuestas[0]!)).toBe('SESION_REQUERIDA');
  });

  it('encuentra su cookie entre otras', async () => {
    const cookie = `tema=claro; ${await cookieCon('luis@sanmartin.pe')}; otra=1`;

    expect((await pedir('GET', 'sesion', { cookie })).status).toBe(200);
  });

  it('al salir, la cookie se borra y copiarla ya no sirve', async () => {
    const cookie = await cookieCon('luis@sanmartin.pe', CENTRAL);
    const salida = await pedir('DELETE', 'sesion', { cookie });

    expect(salida.status).toBe(204);
    expect(salida.headers.get('set-cookie')).toMatch(/^__Host-sesion=;.*1970/);
    expect((await pedir('GET', 'prueba/contexto', { cookie })).status).toBe(401);
  });

  it('vence a las 12 horas', async () => {
    const cookie = await cookieCon('luis@sanmartin.pe');
    const mover = (horas: string) =>
      ejecutarOrden(
        base,
        `UPDATE app.sesion SET vence_en = vence_en - interval '${horas}'
          WHERE huella = sha256('${cookie.split('=')[1]}')`,
      );

    await mover('11 hours 59 minutes');
    expect((await pedir('GET', 'sesion', { cookie })).status).toBe(200);
    await mover('1 minute');
    expect((await pedir('GET', 'sesion', { cookie })).status).toBe(401);
  });
});

describe('bloqueo progresivo por intentos fallidos (doc 05 §4)', () => {
  const esperaDe = (email: string) =>
    ejecutarOrden(
      base,
      `SELECT fallidos || '|' || round(extract(epoch FROM bloqueado_hasta - now()) / 60)
         FROM app.intento_ingreso WHERE email = '${email}'`,
    );
  const terminarEspera = (email: string) =>
    ejecutarOrden(
      base,
      `UPDATE app.intento_ingreso SET bloqueado_hasta = now() WHERE email = '${email}'`,
    );

  it('al quinto fallo seguido se bloquea, incluso con la clave correcta, y luego espera el doble', async () => {
    const email = 'rosa@sanmartin.pe';
    await ejecutarOrden(base, `DELETE FROM app.intento_ingreso WHERE email = '${email}'`);
    for (let i = 0; i < 5; i++) expect((await ingresar(email, 'otra')).status).toBe(401);

    const bloqueada = await ingresar(email);
    expect(bloqueada.status).toBe(429);
    expect(await codigo(bloqueada)).toBe('INGRESO_BLOQUEADO');
    expect(Number(bloqueada.headers.get('retry-after'))).toBeGreaterThan(50);
    expect(await esperaDe(email)).toBe('5|1');

    await terminarEspera(email);
    expect((await ingresar(email, 'otra')).status).toBe(401);
    expect(await esperaDe(email)).toBe('6|2');

    await terminarEspera(email);
    expect((await ingresar(email)).status).toBe(200);
    expect(await esperaDe(email)).toBe('');
  });

  it('un correo que no existe se bloquea igual, para no revelar quién tiene cuenta', async () => {
    for (let i = 0; i < 5; i++) await ingresar('fantasma@sanmartin.pe');

    expect((await ingresar('fantasma@sanmartin.pe')).status).toBe(429);
  });

  it('muchos intentos a la vez no pasan del límite', async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 12 }, () => ingresar('rafaga@sanmartin.pe', 'otra')),
    );

    expect(respuestas.filter((r) => r.status === 401)).toHaveLength(5);
    expect(respuestas.filter((r) => r.status === 429)).toHaveLength(7);
  });

  it('los fallos de hace más de un día ya no cuentan', async () => {
    const email = 'olvido@sanmartin.pe';
    await ejecutarOrden(
      base,
      `INSERT INTO app.intento_ingreso (email, fallidos, ultimo_en)
       VALUES ('${email}', 4, now() - interval '25 hours')`,
    );

    expect((await ingresar(email)).status).toBe(401);
    expect(await esperaDe(email)).toBe('');
    expect((await ingresar(email)).status).toBe(401);
  });

  it('otra empresa no puede poner a cero los intentos creando una cuenta con el mismo correo', async () => {
    const email = 'victima@sanmartin.pe';
    const clave = 'La clave de la víctima';
    await ejecutarOrden(
      base,
      `INSERT INTO app.usuario (tenant_id, nombre, documento, email, hash_clave, rol)
       SELECT tenant_id, 'Víctima', '1', '${email}', '${await hashearClave(clave)}', rol
         FROM app.usuario WHERE email = 'luis@sanmartin.pe';
       INSERT INTO app.usuario (tenant_id, nombre, documento, email, hash_clave, rol)
       SELECT tenant_id, 'Atacante', '2', '${email}', hash_clave, rol
         FROM app.usuario WHERE email = 'martin@vidasana.pe'`,
    );

    for (let i = 0; i < 4; i++) expect((await ingresar(email, 'otra')).status).toBe(401);
    expect((await ingresar(email)).status).toBe(200);
    expect((await ingresar(email, 'otra')).status).toBe(401);

    expect((await ingresar(email, clave)).status).toBe(429);
  });

  it('la espera nunca pasa de una hora', async () => {
    const email = 'terco@sanmartin.pe';
    await ejecutarOrden(
      base,
      `INSERT INTO app.intento_ingreso (email, fallidos, bloqueado_hasta) VALUES ('${email}', 500, now())`,
    );

    expect((await ingresar(email)).status).toBe(401);
    expect(await esperaDe(email)).toBe('501|60');
  });
});

describe('CSRF: otra página no puede actuar con la sesión del usuario', () => {
  it.each(['cross-site', 'same-site'])('rechaza un cambio que llega desde %s', async (origen) => {
    const cookie = await cookieCon('luis@sanmartin.pe', CENTRAL);
    const cabeceras = { 'sec-fetch-site': origen };

    expect((await pedir('DELETE', 'sesion', { cookie, cabeceras })).status).toBe(403);
    expect(
      (
        await pedir('POST', 'sesion', {
          cabeceras,
          cuerpo: { email: 'luis@sanmartin.pe', clave: CLAVE },
        })
      ).status,
    ).toBe(403);
    expect((await pedir('GET', 'sesion', { cookie, cabeceras })).status).toBe(200);
  });

  it('acepta los cambios de la propia página', async () => {
    const cookie = await cookieCon('luis@sanmartin.pe');

    expect(
      (await pedir('DELETE', 'sesion', { cookie, cabeceras: { 'sec-fetch-site': 'same-origin' } }))
        .status,
    ).toBe(204);
  });
});

describe('RN-PLA-01 · las sesiones no abren un hueco en el aislamiento', () => {
  it('la API no puede leer usuarios ni sesiones sin contexto', async () => {
    const pool = app.get(BaseDatos)['pool'];

    await expect(pool.query('SELECT hash_clave FROM app.usuario')).rejects.toThrow();
    await expect(pool.query('SELECT * FROM app.sesion')).rejects.toThrow('permission denied');
    await expect(pool.query('SELECT * FROM app.intento_ingreso')).rejects.toThrow(
      'permission denied',
    );
  });

  it('el rol de las funciones de sesión no se salta RLS ni puede conectarse', async () => {
    expect(
      await ejecutarOrden(
        base,
        `SELECT rolsuper OR rolbypassrls OR rolcanlogin FROM pg_roles WHERE rolname = 'boticapro_sesion'`,
      ),
    ).toBe('f');
  });
});
