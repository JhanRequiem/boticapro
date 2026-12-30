import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { hashearClave, verificarClave } from '../plataforma/clave.js';
import { BaseConsola } from './base-consola.js';
import { nuevoSecreto, pasoValido } from './totp.js';

export type RolOperador = 'soporte' | 'comercial' | 'catalogo' | 'administrador';
export interface Operador {
  id: string;
  nombre: string;
  rol: RolOperador;
}

/** Solo para la demostración en la propia computadora: un código fijo en vez del celular. */
export const CODIGO_DE_PRUEBA = Symbol('CODIGO_DE_PRUEBA');

/** Si además de la clave se pide el código del celular. Apagado, salvo con `SEGUNDO_FACTOR=si`. */
export const SEGUNDO_FACTOR = Symbol('SEGUNDO_FACTOR');

const huella = (token: string) => createHash('sha256').update(token).digest();

/** Quién entra a la consola. Son personas del proveedor: nunca usuarios de una botica. */
@Injectable()
export class Operadores {
  private readonly hashDeRelleno = hashearClave(randomBytes(16).toString('hex'));

  constructor(
    @Inject(BaseConsola) private readonly base: BaseConsola,
    @Inject(CODIGO_DE_PRUEBA) private readonly codigoDePrueba: string | undefined,
    @Inject(SEGUNDO_FACTOR) readonly segundoFactor: boolean,
  ) {}

  /**
   * Correo y clave (y el código, si está activo) a la vez: si algo falla no se dice qué. Desde el
   * quinto intento seguido, espera 1, 2, 4… minutos, hasta 60.
   */
  async ingresar(email: string, clave: string, codigo: string): Promise<string | undefined> {
    const [operador] = await this.base.suelta(sql<{
      id: string;
      hash: string | null;
      secreto: string | null;
      ultimoPaso: string;
    }>`
      UPDATE consola.operador
         SET fallos = fallos + 1,
             bloqueado_hasta = CASE WHEN fallos >= 4
               THEN now() + least(60, 2 ^ (least(fallos, 10) - 4)) * interval '1 minute' END
       WHERE email = ${email} AND activo AND coalesce(bloqueado_hasta <= now(), true)
      RETURNING id, hash_clave AS hash, mfa_secreto AS secreto, mfa_ultimo_paso::text AS "ultimoPaso"`);
    const claveCorrecta = await verificarClave(clave, operador?.hash ?? (await this.hashDeRelleno));
    if (!operador || !claveCorrecta) return undefined;

    const sinCodigo =
      !this.segundoFactor || (this.codigoDePrueba !== undefined && codigo === this.codigoDePrueba);
    const paso = sinCodigo
      ? Number(operador.ultimoPaso)
      : operador.secreto
        ? pasoValido(operador.secreto, codigo)
        : undefined;
    if (paso === undefined) return undefined;

    // El mismo código no abre dos sesiones, ni siquiera a la vez.
    const [abierto] = await this.base.suelta(sql`
      UPDATE consola.operador SET fallos = 0, bloqueado_hasta = NULL, mfa_ultimo_paso = ${paso}
       WHERE id = ${operador.id} AND (mfa_ultimo_paso < ${paso} OR ${sinCodigo}) RETURNING id`);
    if (!abierto) return undefined;
    const token = randomBytes(32).toString('base64url');
    await this.base.suelta(sql`
      INSERT INTO consola.sesion (huella, operador_id) VALUES (${huella(token)}, ${operador.id})`);
    return token;
  }

  /** Un secreto nuevo para el celular de quien no tiene o lo perdió. El anterior deja de servir. */
  async renovarSecreto(email: string): Promise<string | undefined> {
    const secreto = nuevoSecreto();
    const [operador] = await this.base.suelta(sql`
      UPDATE consola.operador SET mfa_secreto = ${secreto}, mfa_ultimo_paso = 0
       WHERE email = ${email} AND activo RETURNING id`);
    return operador ? secreto : undefined;
  }

  async leer(token: string): Promise<Operador | undefined> {
    const [operador] = await this.base.suelta(sql<Operador>`
      SELECT o.id, o.nombre, o.rol FROM consola.sesion s JOIN consola.operador o ON o.id = s.operador_id
       WHERE s.huella = ${huella(token)} AND s.vence_en > now() AND s.cerrada_en IS NULL AND o.activo`);
    return operador;
  }

  async cerrar(token: string): Promise<void> {
    await this.base.suelta(sql`
      UPDATE consola.sesion SET cerrada_en = now() WHERE huella = ${huella(token)}`);
  }
}
