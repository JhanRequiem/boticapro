import { argon2, randomBytes, timingSafeEqual, type Argon2Parameters } from 'node:crypto';
import { promisify } from 'node:util';

const derivar = promisify(argon2) as (
  algoritmo: 'argon2id',
  parametros: Argon2Parameters,
) => Promise<Buffer>;

/** Mínimo que recomienda OWASP para argon2id: 19 MiB, 2 pasadas, 1 hilo. */
const COSTO = { memory: 19_456, passes: 2, parallelism: 1 };

const FORMATO = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/;

/** Una misma ñ puede llegar escrita de dos formas según el teclado: se unifica. */
const normalizar = (clave: string) => clave.normalize('NFC');

const base64 = (datos: Buffer) => datos.toString('base64').replaceAll('=', '');

/** Hash para `usuario.hash_clave`, en el formato estándar de argon2. */
export async function hashearClave(clave: string): Promise<string> {
  const nonce = randomBytes(16);
  const hash = await derivar('argon2id', {
    message: normalizar(clave),
    nonce,
    tagLength: 32,
    ...COSTO,
  });
  const { memory, passes, parallelism } = COSTO;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${base64(nonce)}$${base64(hash)}`;
}

export async function verificarClave(clave: string, hash: string): Promise<boolean> {
  const partes = FORMATO.exec(hash);
  if (!partes) return false;
  const [, memory, passes, parallelism, sal, esperado] = partes as unknown as string[];
  const guardado = Buffer.from(esperado!, 'base64');
  const calculado = await derivar('argon2id', {
    message: normalizar(clave),
    nonce: Buffer.from(sal!, 'base64'),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: guardado.length,
  });
  return timingSafeEqual(calculado, guardado);
}
