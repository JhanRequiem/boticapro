import { sql } from 'kysely';
import { randomBytes } from 'node:crypto';
import { BaseConsola } from './consola/base-consola.js';
import { nuevoSecreto } from './consola/totp.js';
import { hashearClave } from './plataforma/clave.js';

// El primer operador de la consola: los demás se crean desde ella.
//   DATABASE_URL_CONSOLA=… node apps/api/dist/crear-operador.js correo@empresa.pe "Nombre"
const [correo, nombre] = process.argv.slice(2);
const url = process.env.DATABASE_URL_CONSOLA;
if (!correo || !nombre || !url) {
  console.error('Uso: DATABASE_URL_CONSOLA=… node crear-operador.js <correo> "<nombre>"');
  process.exit(1);
}
const base = new BaseConsola(url);
const clave = randomBytes(12).toString('base64url');
const secreto = nuevoSecreto();
const filas = await base.suelta(sql`
  INSERT INTO consola.operador (nombre, email, rol, hash_clave, mfa_secreto)
  SELECT ${nombre}, ${correo}, 'administrador', ${await hashearClave(clave)}, ${secreto}
   WHERE NOT EXISTS (SELECT 1 FROM consola.operador WHERE activo) RETURNING id`);
await base.onApplicationShutdown();
if (!filas.length) {
  console.error('Ya hay operadores: crea los demás desde la consola.');
  process.exit(1);
}
console.log(`Correo: ${correo}\nClave: ${clave}\nSecreto del segundo factor: ${secreto}
Guárdalos ahora: no se vuelven a mostrar. El secreto se escribe en la aplicación de códigos del celular.`);
