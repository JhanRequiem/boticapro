import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { hashearClave } from '../plataforma/clave.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import type { Rol } from '../plataforma/sesiones.js';
import { MiCuenta } from './mi-cuenta.js';

export interface DatosUsuario {
  nombre: string;
  rol: Rol;
  /** El número de colegiatura: obligatorio para el químico y el director técnico. */
  colegiatura: string | null;
  sedes: string[];
}

export interface Usuario extends DatosUsuario {
  id: string;
  email: string;
  documento: string;
  activo: boolean;
}

/** Las personas de la botica. Cada una con su usuario; al irse se desactiva, no se borra (RN-PLA-05). */
@Injectable()
export class Usuarios {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
    @Inject(MiCuenta) private readonly cuenta: MiCuenta,
  ) {}

  async listar(): Promise<Usuario[]> {
    const { rows } = await sql<Usuario>`
      SELECT u.id, u.nombre, u.email, u.documento, u.rol, u.colegiatura, u.activo,
             ARRAY(SELECT us.sede_id FROM app.usuario_sede us WHERE us.usuario_id = u.id) AS sedes
        FROM app.usuario u ORDER BY u.activo DESC, u.nombre`.execute(this.base.tx);
    return rows;
  }

  async crear(
    datos: DatosUsuario & { email: string; documento: string; clave: string },
  ): Promise<{ id: string }> {
    await this.cuenta.exigirCupo('usuarios');
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.usuario (tenant_id, nombre, documento, email, hash_clave, rol, colegiatura)
      VALUES (app.tenant_actual(), ${datos.nombre}, ${datos.documento}, ${datos.email},
              ${await hashearClave(datos.clave)}, ${datos.rol}, ${datos.colegiatura})
      ON CONFLICT (tenant_id, email) DO NOTHING RETURNING id`.execute(this.base.tx);
    if (!rows[0]) {
      throw new ConflictException(
        cuerpoDeError('USUARIO_DUPLICADO', 'Ya hay una persona con ese correo en tu botica'),
      );
    }
    await this.asignarSedes(rows[0].id, datos.sedes);
    await this.anotar('usuario_alta', rows[0].id, { nombre: datos.nombre, rol: datos.rol });
    return { id: rows[0].id };
  }

  async cambiar(id: string, datos: DatosUsuario, quienCambia: string): Promise<void> {
    const antes = await this.obtener(id);
    if (id === quienCambia && antes.rol !== datos.rol) {
      throw datosInvalidos('No puedes cambiar tu propio rol. Pídeselo a otra persona');
    }
    await sql`
      UPDATE app.usuario SET nombre = ${datos.nombre}, rol = ${datos.rol}, colegiatura = ${datos.colegiatura}
       WHERE id = ${id}`.execute(this.base.tx);
    await this.asignarSedes(id, datos.sedes);
    await this.exigirDirectorTecnico();
    await this.anotar('usuario_cambio', id, {
      nombre: datos.nombre,
      antes: antes.rol,
      rol: datos.rol,
    });
  }

  /** El efecto es inmediato: la sesión se comprueba en cada petición. */
  async activar(id: string, activo: boolean, quienCambia: string): Promise<void> {
    const antes = await this.obtener(id);
    if (id === quienCambia) throw datosInvalidos('No puedes desactivarte a ti mismo');
    if (antes.activo === activo) return;
    if (activo) await this.cuenta.exigirCupo('usuarios');
    await sql`
      UPDATE app.usuario SET activo = ${activo}, desactivado_en = CASE WHEN ${activo} THEN NULL ELSE now() END
       WHERE id = ${id}`.execute(this.base.tx);
    await this.exigirDirectorTecnico();
    await this.anotar(activo ? 'usuario_alta' : 'usuario_desactivado', id, {
      nombre: antes.nombre,
      rol: antes.rol,
    });
  }

  async cambiarClave(id: string, clave: string): Promise<void> {
    const { nombre } = await this.obtener(id);
    await sql`UPDATE app.usuario SET hash_clave = ${await hashearClave(clave)} WHERE id = ${id}`.execute(
      this.base.tx,
    );
    await sql`SELECT app.sesion_cerrar_de(${id})`.execute(this.base.tx);
    await this.anotar('usuario_cambio', id, { nombre, clave: 'nueva' });
  }

  private async obtener(id: string): Promise<Usuario> {
    const usuario = (await this.listar()).find((u) => u.id === id);
    if (!usuario) throw new NotFoundException('Ese usuario no existe');
    return usuario;
  }

  /** Quitar una sede es lo único que se borra: es un permiso, no un dato. La base lo hace por nosotros. */
  private async asignarSedes(id: string, sedes: string[]): Promise<void> {
    const { rows } = await sql<{ hechas: number }>`
      SELECT app.asignar_sedes(${id}, ${sql`${sedes}::uuid[]`}) AS hechas`.execute(this.base.tx);
    if (rows[0]!.hechas !== sedes.length) throw datosInvalidos('Elige sedes de tu botica');
  }

  /** Una botica no puede operar sin director técnico. */
  private async exigirDirectorTecnico(): Promise<void> {
    const { rows } = await sql<{ hay: boolean }>`
      SELECT EXISTS (SELECT 1 FROM app.usuario WHERE rol = 'director_tecnico' AND activo) AS hay
    `.execute(this.base.tx);
    if (!rows[0]!.hay) {
      throw datosInvalidos('La botica necesita al menos un director técnico activo');
    }
  }

  private anotar(
    accion: 'usuario_alta' | 'usuario_cambio' | 'usuario_desactivado',
    entidadId: string,
    detalle: Record<string, unknown>,
  ) {
    return this.bitacora.registrar({ accion, entidad: 'usuario', entidadId, detalle });
  }
}
