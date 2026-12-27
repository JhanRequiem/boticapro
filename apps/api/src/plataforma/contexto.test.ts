import 'reflect-metadata';
import {
  Controller,
  Get,
  Inject,
  Injectable,
  Post,
  Query,
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import {
  ejecutarOrden,
  iniciarBaseEfimera,
  urlConRol,
  urlDeLaApi,
} from '../pruebas/base-efimera.js';
import { BaseDatos, URL_BASE_DATOS } from './base-datos.js';
import { SinContexto, type Contexto, type PeticionConContexto } from './contexto.js';

const SAN_MARTIN_CENTRAL: Contexto = {
  tenantId: '10000000-0000-0000-0000-000000000001',
  sedeId: '20000000-0000-0000-0000-000000000001',
  usuarioId: '30000000-0000-0000-0000-000000000001',
};
const SAN_MARTIN_NORTE: Contexto = {
  ...SAN_MARTIN_CENTRAL,
  sedeId: '20000000-0000-0000-0000-000000000002',
};
const VIDA_SANA: Contexto = {
  tenantId: '10000000-0000-0000-0000-000000000002',
  sedeId: '20000000-0000-0000-0000-000000000009',
  usuarioId: '30000000-0000-0000-0000-000000000009',
};

/** Ocupa el lugar del guard de sesión (F0-04): toma el contexto de una cabecera de prueba. */
@Injectable()
class SesionDePrueba implements CanActivate {
  canActivate(ejecucion: ExecutionContext): boolean {
    const peticion = ejecucion
      .switchToHttp()
      .getRequest<PeticionConContexto & { headers: Record<string, string | undefined> }>();
    const contexto = peticion.headers['x-contexto-de-prueba'];
    if (contexto) peticion.contexto = JSON.parse(contexto) as Contexto;
    return true;
  }
}

@Controller('prueba')
class PruebaController {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  @Get('lotes')
  lotes() {
    return this.leerLotes();
  }

  @Get('lotes-sin-contexto')
  @SinContexto()
  lotesSinContexto() {
    return this.leerLotes();
  }

  @Get('contexto')
  async contexto() {
    // La pausa hace que las peticiones simultáneas se crucen.
    const { rows } = await sql`
      SELECT app.tenant_actual() AS "tenantId", app.sede_actual() AS "sedeId",
             app.usuario_actual() AS "usuarioId", pg_sleep(0.02)::text AS pausa
    `.execute(this.base.tx);
    return rows[0];
  }

  @Post('clientes')
  async crearCliente(@Query('nombre') nombre: string, @Query('falla') falla?: string) {
    await sql`
      INSERT INTO app.cliente (tenant_id, tipo_documento, numero_documento, nombre)
      VALUES (app.tenant_actual(), 'DNI', ${falla ? '70000001' : '70000002'}, ${nombre})
    `.execute(this.base.tx);
    if (falla) throw new Error('falla después de escribir');
    return { nombre };
  }

  private async leerLotes() {
    const { rows } = await sql<{ numero: string }>`
      SELECT numero FROM app.lote ORDER BY numero
    `.execute(this.base.tx);
    return rows.map((lote) => lote.numero);
  }
}

let base: StartedPostgreSqlContainer;
let app: INestApplication;
let url: string;

async function crearApp(urlBase: string): Promise<INestApplication> {
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [PruebaController],
    providers: [{ provide: APP_GUARD, useClass: SesionDePrueba }],
  })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(urlBase)
    .compile();
  return modulo.createNestApplication({ logger: false });
}

function pedir(ruta: string, contexto?: Partial<Contexto>, method = 'GET'): Promise<Response> {
  return fetch(`${url}/prueba/${ruta}`, {
    method,
    headers: contexto ? { 'x-contexto-de-prueba': JSON.stringify(contexto) } : {},
  });
}

beforeAll(async () => {
  base = await iniciarBaseEfimera();
  app = await crearApp(await urlDeLaApi(base));
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
}, 180_000);

afterAll(async () => {
  await app?.close();
  await base?.stop();
});

describe('RN-PLA-01 · tenant y sede en toda consulta de operación', () => {
  it.each([
    ['sin sesión', undefined],
    ['sin tenant', { ...SAN_MARTIN_CENTRAL, tenantId: undefined }],
    ['sin sede', { ...SAN_MARTIN_CENTRAL, sedeId: undefined }],
    ['sin usuario', { ...SAN_MARTIN_CENTRAL, usuarioId: undefined }],
  ])('CA-15 una petición %s se rechaza y no devuelve filas', async (_caso, contexto) => {
    const respuesta = await pedir('lotes', contexto);

    expect(respuesta.status).toBe(401);
    expect(await respuesta.json()).not.toBeInstanceOf(Array);
  });

  it('CA-15 cada sede ve solo sus lotes y otro tenant ve 0 filas del primero', async () => {
    const central = await (await pedir('lotes', SAN_MARTIN_CENTRAL)).json();
    const norte = await (await pedir('lotes', SAN_MARTIN_NORTE)).json();
    const vidaSana = await (await pedir('lotes', VIDA_SANA)).json();

    expect(central).toHaveLength(13);
    expect(norte).toEqual(['N-3102', 'N-50']);
    expect(vidaSana).toEqual([]);
  });

  it('CA-15 una ruta marcada sin contexto no puede consultar la base', async () => {
    expect((await pedir('lotes-sin-contexto', SAN_MARTIN_CENTRAL)).status).toBe(500);
  });

  it('CA-15 el contexto no queda en la conexión: la siguiente consulta sin él falla', async () => {
    expect((await pedir('lotes', SAN_MARTIN_CENTRAL)).status).toBe(200);
    const pool = app.get(BaseDatos)['pool'];

    expect(pool.idleCount).toBeGreaterThan(0);
    await expect(pool.query('SELECT numero FROM app.lote')).rejects.toThrow(/uuid/);
  });

  it('la base recibe el tenant, la sede y el usuario de cada petición, aunque se crucen', async () => {
    const contextos = Array.from({ length: 10 }, () => [
      SAN_MARTIN_CENTRAL,
      SAN_MARTIN_NORTE,
      VIDA_SANA,
    ]).flat();

    const recibidos = await Promise.all(
      contextos.map(async (contexto) => (await pedir('contexto', contexto)).json()),
    );

    expect(recibidos).toEqual(contextos.map((contexto) => ({ ...contexto, pausa: '' })));
  });
});

describe('una transacción por petición', () => {
  const contar = (nombre: string) =>
    ejecutarOrden(base, `SELECT count(*) FROM app.cliente WHERE nombre = '${nombre}'`);

  it('guarda lo escrito cuando la petición termina bien', async () => {
    const respuesta = await pedir('clientes?nombre=Completa', SAN_MARTIN_CENTRAL, 'POST');

    expect(respuesta.status).toBe(201);
    expect(await contar('Completa')).toBe('1');
  });

  it('deshace todo si la petición falla después de escribir', async () => {
    const respuesta = await pedir('clientes?nombre=Fallida&falla=1', SAN_MARTIN_CENTRAL, 'POST');

    expect(respuesta.status).toBe(500);
    expect(await contar('Fallida')).toBe('0');
  });
});

describe('la API no arranca con un rol que pueda saltarse el aislamiento', () => {
  const arrancar = async (urlBase: string) => {
    const otra = await crearApp(urlBase);
    try {
      await otra.init();
    } finally {
      await otra.close();
    }
  };

  it('rechaza un superusuario', async () => {
    await expect(arrancar(base.getConnectionUri())).rejects.toThrow('BYPASSRLS');
  });

  it('rechaza un rol con BYPASSRLS', async () => {
    await ejecutarOrden(base, "CREATE ROLE con_bypass LOGIN BYPASSRLS PASSWORD 'prueba'");

    await expect(arrancar(urlConRol(base, 'con_bypass'))).rejects.toThrow('BYPASSRLS');
  });

  it('rechaza al dueño de las tablas', async () => {
    await ejecutarOrden(
      base,
      "CREATE ROLE duenio LOGIN PASSWORD 'prueba'; ALTER TABLE app.canje_item OWNER TO duenio",
    );

    await expect(arrancar(urlConRol(base, 'duenio'))).rejects.toThrow('dueño');
  });
});
