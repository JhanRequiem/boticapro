import { Test } from '@nestjs/testing';
import { expect } from 'vitest';
import { URL_BASE_CONSOLA } from '../consola/base-consola.js';
import { ConsolaModule } from '../consola/consola.module.js';
import { SEGUNDO_FACTOR } from '../consola/operadores.js';
import { codigoDe, pasoDe } from '../consola/totp.js';
import type { ApiDePrueba } from './api-de-prueba.js';
import { ejecutarOrden, urlConRol } from './base-efimera.js';

/** El de los operadores de db/datos_de_prueba.sql. */
export const SECRETO = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const OPERADORES = {
  administrador: 'admin@consola.test',
  soporte: 'soporte@consola.test',
  catalogo: 'catalogo@consola.test',
  comercial: 'comercial@consola.test',
} as const;
export type QuienOpera = keyof typeof OPERADORES;

export interface ConsolaDePrueba {
  url: string;
  enviar(
    quien: QuienOpera | null,
    metodo: string,
    ruta: string,
    cuerpo?: object,
  ): Promise<Response>;
  exito<T>(quien: QuienOpera, metodo: string, ruta: string, cuerpo?: object): Promise<T>;
  rechazo(
    estado: number,
    esperado: object,
    quien: QuienOpera | null,
    metodo: string,
    ruta: string,
    cuerpo?: object,
  ): Promise<void>;
  cerrar(): Promise<void>;
}

/** La consola, como otro proceso sobre la misma base que la API, con su propio rol. */
export async function iniciarConsola(
  { base }: ApiDePrueba,
  { segundoFactor = false } = {},
): Promise<ConsolaDePrueba> {
  await ejecutarOrden(base, "ALTER ROLE boticapro_consola LOGIN PASSWORD 'prueba'");
  const modulo = await Test.createTestingModule({ imports: [ConsolaModule] })
    .overrideProvider(URL_BASE_CONSOLA)
    .useValue(urlConRol(base, 'boticapro_consola'))
    .overrideProvider(SEGUNDO_FACTOR)
    .useValue(segundoFactor)
    .compile();
  const app = modulo.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  const cookies: Partial<Record<QuienOpera, string>> = {};

  const consola: ConsolaDePrueba = {
    url,
    enviar: (quien, method, ruta, cuerpo) =>
      fetch(`${url}/${ruta}`, {
        method,
        headers: {
          'content-type': 'application/json',
          cookie: (quien && cookies[quien]) ?? '',
        },
        body: cuerpo && JSON.stringify(cuerpo),
      }),
    async exito<T>(quien: QuienOpera, metodo: string, ruta: string, cuerpo?: object) {
      const respuesta = await consola.enviar(quien, metodo, ruta, cuerpo);
      const texto = await respuesta.text();
      expect(respuesta.ok, `${metodo} ${ruta}: ${texto}`).toBe(true);
      return (texto ? JSON.parse(texto) : undefined) as T;
    },
    async rechazo(estado, esperado, quien, metodo, ruta, cuerpo) {
      const respuesta = await consola.enviar(quien, metodo, ruta, cuerpo);
      const texto = await respuesta.text();
      expect(respuesta.status, `${metodo} ${ruta}: ${texto}`).toBe(estado);
      expect(JSON.parse(texto)).toMatchObject(esperado);
    },
    cerrar: () => app.close(),
  };
  for (const quien of Object.keys(OPERADORES) as QuienOpera[]) {
    const ingreso = await consola.enviar(null, 'POST', 'sesion', {
      email: OPERADORES[quien],
      clave: 'Clave-de-prueba-1',
      ...(segundoFactor && { codigo: codigoDe(SECRETO, pasoDe(new Date())) }),
    });
    expect(ingreso.status, await ingreso.text()).toBe(200);
    cookies[quien] = ingreso.headers.get('set-cookie')!.split(';')[0]!;
  }
  return consola;
}
