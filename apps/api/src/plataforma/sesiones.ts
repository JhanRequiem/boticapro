import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from './base-datos.js';
import { hashearClave, verificarClave } from './clave.js';

/** Los valores de `app.rol_usuario`. */
export type Rol =
  'cajero' | 'quimico_farmaceutico' | 'director_tecnico' | 'administrador' | 'dueno';

/** Una sesión vigente, tal como está en la base en este momento. */
export interface Sesion {
  tenantId: string;
  empresa: string;
  usuarioId: string;
  nombre: string;
  rol: Rol;
  /** Entró el equipo del proveedor: ve lo de su rol menos lo sensible, y no cambia nada. */
  soporte: boolean;
  /** El plan contratado y los módulos que abre (RN-PLA-02). */
  plan: string;
  modulos: string[];
  cuenta: 'prueba' | 'vencida' | 'activa' | 'morosa' | 'suspendida' | 'cancelada';
  pruebaHasta: string | null;
  /** Vacía si no eligió sede, o si ya no tiene acceso a la que eligió. */
  sedeId: string | null;
}

export interface Sede {
  id: string;
  nombre: string;
}

export interface Empresa {
  ruc: string;
  nombre: string;
}

export type Ingreso =
  | { resultado: 'abierta'; token: string }
  | { resultado: 'invalido' }
  | { resultado: 'bloqueado'; segundos: number }
  | { resultado: 'elegir_empresa'; empresas: Empresa[] };

interface Cuenta extends Empresa {
  usuarioId: string;
  hash: string;
}

/** La base guarda la huella del token: quien lea la tabla no puede usar las sesiones. */
const huella = (token: string) => createHash('sha256').update(token).digest();

/** Sesiones de la botica (RN-PLA-05). Las reglas viven en `db/migraciones/0002_sesiones.sql`. */
@Injectable()
export class Sesiones {
  /** Para tardar lo mismo cuando el correo no existe. */
  private readonly hashDeRelleno = hashearClave(randomBytes(16).toString('hex'));

  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  async ingresar(email: string, clave: string, ruc?: string): Promise<Ingreso> {
    // El intento se cuenta antes de mirar la clave: una ráfaga simultánea no pasa del límite.
    const [intento] = await this.base.sinContexto(
      sql<{ segundos: number }>`SELECT app.sesion_contar_intento(${email}) AS segundos`,
    );
    if (intento!.segundos > 0) return { resultado: 'bloqueado', segundos: intento!.segundos };

    const cuentas = await this.base.sinContexto(sql<Cuenta>`
      SELECT usuario_id AS "usuarioId", hash_clave AS hash, ruc, empresa AS nombre
        FROM app.sesion_cuentas(${email})
    `);
    const candidatas = cuentas.filter((cuenta) => ruc === undefined || cuenta.ruc === ruc);
    if (candidatas.length === 0) await verificarClave(clave, await this.hashDeRelleno);
    const aciertos = await Promise.all(candidatas.map(({ hash }) => verificarClave(clave, hash)));
    const correctas = candidatas.filter((_, i) => aciertos[i]);
    const [cuenta] = correctas;
    if (!cuenta) return { resultado: 'invalido' };

    const todas = correctas.length === cuentas.length;
    await this.base.sinContexto(sql`SELECT app.sesion_perdonar_intento(${email}, ${todas})`);
    if (correctas.length > 1) {
      return {
        resultado: 'elegir_empresa',
        empresas: correctas.map(({ ruc, nombre }) => ({ ruc, nombre })),
      };
    }
    const token = randomBytes(32).toString('base64url');
    await this.base.sinContexto(
      sql`SELECT app.sesion_abrir(${cuenta.usuarioId}, ${huella(token)})`,
    );
    return { resultado: 'abierta', token };
  }

  async leer(token: string): Promise<Sesion | undefined> {
    const [sesion] = await this.base.sinContexto(sql<Sesion>`
      SELECT tenant_id AS "tenantId", empresa, usuario_id AS "usuarioId", nombre, rol,
             sede_id AS "sedeId", soporte, plan, modulos, cuenta, prueba_hasta::text AS "pruebaHasta"
        FROM app.sesion_leer(${huella(token)})
    `);
    return sesion;
  }

  /** Cambia el pase de un solo uso que dio la consola por una sesión de soporte de una hora. */
  async abrirSoporte(pase: string): Promise<string | undefined> {
    const token = randomBytes(32).toString('base64url');
    const [fila] = await this.base.sinContexto(sql<{ abierta: boolean }>`
      SELECT app.sesion_abrir_soporte(${huella(pase)}, ${huella(token)}) AS abierta`);
    return fila!.abierta ? token : undefined;
  }

  sedesDe(token: string): Promise<Sede[]> {
    return this.base.sinContexto(
      sql<Sede>`SELECT id, nombre FROM app.sesion_sedes_de(${huella(token)})`,
    );
  }

  /** Falso si la sede no es del usuario: la sesión conserva la que tenía. */
  async elegirSede(token: string, sedeId: string): Promise<boolean> {
    const [fila] = await this.base.sinContexto(
      sql<{ elegida: boolean }>`
        SELECT app.sesion_elegir_sede(${huella(token)}, ${sedeId}) AS elegida
      `,
    );
    return fila!.elegida;
  }

  async cerrar(token: string): Promise<void> {
    await this.base.sinContexto(sql`SELECT app.sesion_cerrar(${huella(token)})`);
  }
}
