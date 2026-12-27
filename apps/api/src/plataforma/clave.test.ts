import { describe, expect, it } from 'vitest';
import { hashearClave, verificarClave } from './clave.js';

describe('claves con argon2id (doc 05 §4)', () => {
  it('guarda un hash argon2id con sal propia, nunca la clave', async () => {
    const uno = await hashearClave('Una clave larga');
    const otro = await hashearClave('Una clave larga');

    expect(uno).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
    expect(uno).not.toContain('Una clave larga');
    expect(otro).not.toBe(uno);
  });

  it('acepta la clave correcta y rechaza otra', async () => {
    const hash = await hashearClave('Ñandú-2026');

    expect(await verificarClave('Ñandú-2026', hash)).toBe(true);
    expect(await verificarClave('ñandú-2026', hash)).toBe(false);
  });

  it('acepta la ñ y las tildes sin importar cómo las mande el teclado', async () => {
    const hash = await hashearClave('Ñandú'.normalize('NFC'));

    expect(await verificarClave('Ñandú'.normalize('NFD'), hash)).toBe(true);
  });

  it('verifica un hash hecho con otros parámetros por la herramienta oficial de argon2', async () => {
    const hash =
      '$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc';

    expect(await verificarClave('password', hash)).toBe(true);
  });

  it.each(['x', '', '$2b$10$abc'])('un hash que no es argon2id (%j) no abre', async (hash) => {
    expect(await verificarClave('x', hash)).toBe(false);
  });
});
