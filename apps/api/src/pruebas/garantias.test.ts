import { readFile } from 'node:fs/promises';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ejecutarSql, iniciarBaseEfimera } from './base-efimera.js';

const db = new URL('../../../../db/', import.meta.url);

it('la migración 0001 es db/schema.sql', async () => {
  const migracion = await readFile(new URL('migraciones/0001_esquema_base.sql', db), 'utf8');

  expect(migracion).toBe(await readFile(new URL('schema.sql', db), 'utf8'));
});

describe('RN-PLA-01, RN-INV-02 · garantías de la base', () => {
  let base: StartedPostgreSqlContainer;

  beforeAll(async () => {
    base = await iniciarBaseEfimera();
  }, 180_000);

  afterAll(() => base?.stop());

  it('pruebas_garantias.sql da 28/28 PASS', async () => {
    const salida = await ejecutarSql(base, 'pruebas_garantias.sql');
    const resultados = salida.match(/RESULTADO\|.*/g) ?? [];

    expect(resultados.filter((linea) => !linea.startsWith('RESULTADO|PASS|'))).toEqual([]);
    expect(resultados).toHaveLength(28);
  });
});
