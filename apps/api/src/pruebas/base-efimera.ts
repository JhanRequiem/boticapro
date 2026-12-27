import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

const CARPETA_DB = fileURLToPath(new URL('../../../../db', import.meta.url));

/**
 * Levanta un PostgreSQL 16 desechable con todas las migraciones, en orden, y el
 * juego de datos difícil. Necesita Docker. Quien la inicia debe llamar a `stop()`.
 */
export async function iniciarBaseEfimera(): Promise<StartedPostgreSqlContainer> {
  const migraciones = (await readdir(`${CARPETA_DB}/migraciones`)).sort();
  const base = await new PostgreSqlContainer('postgres:16')
    .withCopyDirectoriesToContainer([{ source: CARPETA_DB, target: '/db' }])
    .start();

  try {
    for (const migracion of migraciones) {
      await ejecutarSql(base, `migraciones/${migracion}`, ['-v', 'ON_ERROR_STOP=1', '-1']);
    }
    await ejecutarSql(base, 'datos_de_prueba.sql', ['-v', 'ON_ERROR_STOP=1', '-1']);
  } catch (error) {
    await base.stop();
    throw error;
  }
  return base;
}

/** Ejecuta con psql un archivo de `db/` y devuelve todo lo que imprimió. */
export async function ejecutarSql(
  base: StartedPostgreSqlContainer,
  archivo: string,
  opciones: string[] = [],
): Promise<string> {
  const { exitCode, output } = await base.exec([
    'psql',
    '-X',
    '-U',
    base.getUsername(),
    '-d',
    base.getDatabase(),
    ...opciones,
    '-f',
    `/db/${archivo}`,
  ]);
  if (exitCode !== 0) throw new Error(`Falló db/${archivo}:\n${output}`);
  return output;
}

/** Dirección para conectarse como la API: con el rol `boticapro_app`, sin BYPASSRLS. */
export async function urlDeLaApi(base: StartedPostgreSqlContainer): Promise<string> {
  await ejecutarOrden(base, "ALTER ROLE boticapro_app LOGIN PASSWORD 'prueba'");
  return urlConRol(base, 'boticapro_app');
}

/** Dirección de la base con otro rol, cuya clave debe ser `prueba`. */
export function urlConRol(base: StartedPostgreSqlContainer, rol: string): string {
  const url = new URL(base.getConnectionUri());
  url.username = rol;
  url.password = 'prueba';
  return url.href;
}

/** Ejecuta una orden SQL como superusuario, sin RLS: solo para preparar o comprobar. */
export async function ejecutarOrden(
  base: StartedPostgreSqlContainer,
  orden: string,
): Promise<string> {
  const { exitCode, output } = await base.exec([
    'psql',
    '-X',
    '-A',
    '-t',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    base.getUsername(),
    '-d',
    base.getDatabase(),
    '-c',
    orden,
  ]);
  if (exitCode !== 0) throw new Error(`Falló la orden SQL:\n${output}`);
  return output.trim();
}
