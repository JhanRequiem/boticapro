import { createHmac, randomBytes } from 'node:crypto';

/** Códigos de un solo uso (RFC 6238), los de Google Authenticator: 6 cifras, cambian cada 30 s. */
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASO_MS = 30_000;

/** 160 bits en base32, para escribirlo o leerlo con la cámara. */
export const nuevoSecreto = () =>
  Array.from(randomBytes(32), (byte) => ALFABETO[byte % 32]).join('');

function deBase32(texto: string): Buffer {
  let bits = '';
  for (const letra of texto) bits += ALFABETO.indexOf(letra).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g)?.map((byte) => parseInt(byte, 2)) ?? []);
}

export const pasoDe = (cuando: Date) => Math.floor(cuando.getTime() / PASO_MS);

export function codigoDe(secreto: string, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const firma = createHmac('sha1', deBase32(secreto)).update(contador).digest();
  const desde = firma.at(-1)! & 0xf;
  return String((firma.readUInt32BE(desde) & 0x7fff_ffff) % 1_000_000).padStart(6, '0');
}

/** El paso al que corresponde el código, o nada. Tolera un reloj medio minuto corrido. */
export function pasoValido(secreto: string, codigo: string, ahora = new Date()) {
  const actual = pasoDe(ahora);
  return [actual, actual - 1, actual + 1].find((paso) => codigoDe(secreto, paso) === codigo);
}
