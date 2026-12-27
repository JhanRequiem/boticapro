import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { URL_BASE_DATOS } from './plataforma/base-datos.js';
import { iniciarBaseEfimera, urlDeLaApi } from './pruebas/base-efimera.js';

let base: StartedPostgreSqlContainer;
let app: INestApplication;

beforeAll(async () => {
  base = await iniciarBaseEfimera();
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(URL_BASE_DATOS)
    .useValue(await urlDeLaApi(base))
    .compile();
  app = modulo.createNestApplication();
  await app.listen(0, '127.0.0.1');
}, 180_000);

afterAll(async () => {
  await app?.close();
  await base?.stop();
});

it('GET /salud responde sin sesión que la API está en pie', async () => {
  const respuesta = await fetch(`${await app.getUrl()}/salud`);

  expect(respuesta.status).toBe(200);
  expect(await respuesta.json()).toEqual({ estado: 'ok' });
});
