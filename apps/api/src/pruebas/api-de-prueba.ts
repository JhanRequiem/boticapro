import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { expect } from 'vitest';
import { AppModule } from '../app.module.js';
import { URL_BASE_DATOS } from '../plataforma/base-datos.js';
import { ejecutarOrden, iniciarBaseEfimera, urlDeLaApi } from './base-efimera.js';

export const SAN_MARTIN = '10000000-0000-0000-0000-000000000001';
export const CENTRAL = '20000000-0000-0000-0000-000000000001';
export const NORTE = '20000000-0000-0000-0000-000000000002';
export const COMAS = '20000000-0000-0000-0000-000000000009';
export const usuario = (n: string) => `30000000-0000-0000-0000-0000000000${n}`;
export const producto = (n: string) => `40000000-0000-0000-0000-0000000000${n}`;

/** Personas del juego de datos, cada una en la sede donde la usan las pruebas. */
const USUARIOS = {
  cajero: ['luis@sanmartin.pe', CENTRAL],
  QF: ['diego@sanmartin.pe', CENTRAL],
  DT: ['rosa@sanmartin.pe', CENTRAL],
  administrador: ['carla@sanmartin.pe', CENTRAL],
  dueñoEnNorte: ['jorge@sanmartin.pe', NORTE],
  cajeroEnNorte: ['nadia@sanmartin.pe', NORTE],
  otraEmpresa: ['martin@vidasana.pe', COMAS],
} as const;
export type Quien = keyof typeof USUARIOS;

/** La API completa sobre una base desechable, con la sesión de cada persona ya abierta. */
export interface ApiDePrueba {
  base: StartedPostgreSqlContainer;
  app: INestApplication;
  enviar(quien: Quien, metodo: string, ruta: string, cuerpo?: object): Promise<Response>;
  /** Envía, exige éxito y devuelve lo que respondió. */
  exito<T>(quien: Quien, metodo: string, ruta: string, cuerpo?: object): Promise<T>;
  /** Envía y exige ese rechazo. */
  rechazo(
    estado: number,
    esperado: object,
    quien: Quien,
    metodo: string,
    ruta: string,
    cuerpo?: object,
  ): Promise<void>;
  /** Como superusuario, sin RLS: solo para preparar o comprobar. */
  sql(orden: string): Promise<string>;
  filas<T = Record<string, unknown>>(consulta: string): Promise<T[]>;
  cerrar(): Promise<void>;
}

export async function iniciarApi(reemplazos: [token: symbol, valor: unknown][] = []) {
  const base = await iniciarBaseEfimera();
  let modulo = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(await urlDeLaApi(base));
  for (const [token, valor] of reemplazos) {
    modulo = modulo.overrideProvider(token).useValue(valor);
  }
  const app = (await modulo.compile()).createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  const cookies = {} as Record<Quien, string>;

  const sql = (orden: string) => ejecutarOrden(base, orden);
  const api: ApiDePrueba = {
    base,
    app,
    enviar: (quien, method, ruta, cuerpo) =>
      fetch(`${url}/${ruta}`, {
        method,
        headers: { 'content-type': 'application/json', cookie: cookies[quien] ?? '' },
        body: cuerpo && JSON.stringify(cuerpo),
      }),
    async exito<T>(quien: Quien, metodo: string, ruta: string, cuerpo?: object) {
      const respuesta = await api.enviar(quien, metodo, ruta, cuerpo);
      const texto = await respuesta.text();
      expect(respuesta.ok, `${metodo} ${ruta}: ${texto}`).toBe(true);
      return (texto ? JSON.parse(texto) : undefined) as T;
    },
    async rechazo(estado, esperado, quien, metodo, ruta, cuerpo) {
      const respuesta = await api.enviar(quien, metodo, ruta, cuerpo);
      const texto = await respuesta.text();
      expect(respuesta.status, `${metodo} ${ruta}: ${texto}`).toBe(estado);
      expect(JSON.parse(texto)).toMatchObject(esperado);
    },
    sql,
    filas: async <T>(consulta: string) =>
      JSON.parse(await sql(`SELECT coalesce(json_agg(f), '[]') FROM (${consulta}) f`)) as T[],
    async cerrar() {
      await app.close();
      await base.stop();
    },
  };

  for (const quien of Object.keys(USUARIOS) as Quien[]) {
    const [email, sedeId] = USUARIOS[quien];
    const ingreso = await api.enviar(quien, 'POST', 'sesion', {
      email,
      clave: 'Clave-de-prueba-1',
    });
    cookies[quien] = ingreso.headers.get('set-cookie')!.split(';')[0]!;
    await api.exito(quien, 'PUT', 'sesion/sede', { sedeId });
  }
  return api;
}
