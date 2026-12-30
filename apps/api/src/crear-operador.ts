import { sql } from 'kysely';
import { randomBytes } from 'node:crypto';
import { BaseConsola } from './consola/base-consola.js';
import { Operadores } from './consola/operadores.js';
import { hashearClave } from './plataforma/clave.js';

// El primer operador de la consola: los demás se crean desde ella.
//   DATABASE_URL_CONSOLA=… node apps/api/dist/crear-operador.js correo@empresa.pe "Nombre"
// Para volver a pedir el código del celular (SEGUNDO_FACTOR=si), el secreto de cada operador:
//   DATABASE_URL_CONSOLA=… node apps/api/dist/crear-operador.js correo@empresa.pe --secreto
const [correo, nombre] = process.argv.slice(2);
const url = process.env.DATABASE_URL_CONSOLA;
if (!correo || !nombre || !url) {
  console.error(
    'Uso: DATABASE_URL_CONSOLA=… node crear-operador.js <correo> "<nombre>" | --secreto',
  );
  process.exit(1);
}
const base = new BaseConsola(url);
if (nombre === '--secreto') {
  const secreto = await new Operadores(base, undefined, true).renovarSecreto(correo);
  await base.onApplicationShutdown();
  console.log(
    secreto
      ? `Secreto del segundo factor: ${secreto}\nGuárdalo ahora: no se vuelve a mostrar. Se escribe en la aplicación de códigos del celular.`
      : 'No hay un operador activo con ese correo.',
  );
  process.exit(secreto ? 0 : 1);
}
const clave = randomBytes(12).toString('base64url');
const filas = await base.suelta(sql`
  INSERT INTO consola.operador (nombre, email, rol, hash_clave)
  SELECT ${nombre}, ${correo}, 'administrador', ${await hashearClave(clave)}
   WHERE NOT EXISTS (SELECT 1 FROM consola.operador WHERE activo) RETURNING id`);
await base.onApplicationShutdown();
if (!filas.length) {
  console.error('Ya hay operadores: crea los demás desde la consola.');
  process.exit(1);
}
console.log(`Correo: ${correo}\nClave: ${clave}\nGuárdala ahora: no se vuelve a mostrar.`);
