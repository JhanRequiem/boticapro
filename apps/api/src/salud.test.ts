import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from './app.module.js';

let app: INestApplication;

beforeAll(async () => {
  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = modulo.createNestApplication();
  await app.listen(0, '127.0.0.1');
});

afterAll(() => app.close());

it('GET /salud responde que la API está en pie', async () => {
  const respuesta = await fetch(`${await app.getUrl()}/salud`);

  expect(respuesta.status).toBe(200);
  expect(await respuesta.json()).toEqual({ estado: 'ok' });
});
