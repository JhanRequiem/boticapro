import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { MiCuenta } from './mi-cuenta.js';

export interface DatosSede {
  nombre: string;
  direccion: string;
  registroDigemid: string | null;
}

@Injectable()
export class Sedes {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
    @Inject(MiCuenta) private readonly cuenta: MiCuenta,
  ) {}

  async listar() {
    const { rows } = await sql`
      SELECT id, nombre, direccion, registro_digemid AS "registroDigemid", activa
        FROM app.sede ORDER BY nombre`.execute(this.base.tx);
    return rows;
  }

  /** Lo que se configura en la sede activa. */
  async configuracion() {
    const { rows } = await sql`
      SELECT s.nombre, s.direccion, s.registro_digemid AS "registroDigemid", s.codigo_anexo_sunat AS "anexoSunat",
             s.umbral_vencimiento_dias AS "umbralVencimiento", e.ruc, e.razon_social AS "razonSocial",
             (SELECT json_agg(json_build_object('tipo', x.tipo, 'serie', x.serie, 'ultimo', x.ultimo_numero) ORDER BY x.serie)
                FROM app.serie x WHERE x.sede_id = s.id) AS series,
             (SELECT json_agg(json_build_object('nombre', a.nombre, 'tMin', a.t_min, 'tMax', a.t_max, 'hMin', a.h_min, 'hMax', a.h_max) ORDER BY a.nombre)
                FROM app.ambiente a WHERE a.sede_id = s.id) AS ambientes
        FROM app.sede s JOIN app.empresa e ON e.id = s.tenant_id WHERE s.id = app.sede_actual()
    `.execute(this.base.tx);
    return rows[0]!;
  }

  async cambiar(datos: DatosSede & { umbralVencimiento: number }): Promise<void> {
    const { rows } = await sql<{ id: string }>`
      UPDATE app.sede SET nombre = ${datos.nombre}, direccion = ${datos.direccion},
             registro_digemid = ${datos.registroDigemid}, umbral_vencimiento_dias = ${datos.umbralVencimiento}
       WHERE id = app.sede_actual()
         AND NOT EXISTS (SELECT 1 FROM app.sede o WHERE o.nombre = ${datos.nombre} AND o.id <> app.sede_actual())
      RETURNING id`.execute(this.base.tx);
    if (!rows[0]) throw duplicada();
    await this.anotar('sede_cambio', rows[0].id, datos.nombre);
  }

  /**
   * Otra sede, con sus series propias (el correlativo es por sede). La ven de inmediato quien la
   * abre y los dueños; a los demás se les asigna en «Usuarios».
   */
  async abrir(datos: DatosSede): Promise<{ id: string }> {
    await this.cuenta.exigirCupo('sedes');
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.sede (tenant_id, nombre, direccion, registro_digemid, codigo_anexo_sunat)
      SELECT app.tenant_actual(), ${datos.nombre}, ${datos.direccion}, ${datos.registroDigemid},
             lpad((SELECT count(*) FROM app.sede)::text, 4, '0')
      ON CONFLICT (tenant_id, nombre) DO NOTHING RETURNING id`.execute(this.base.tx);
    if (!rows[0]) throw duplicada();
    const { id } = rows[0];
    await sql`
      INSERT INTO app.usuario_sede (tenant_id, usuario_id, sede_id)
      SELECT tenant_id, id, ${id} FROM app.usuario
       WHERE activo AND (rol = 'dueno' OR id = app.usuario_actual())`.execute(this.base.tx);
    await sql`SELECT app.crear_series(${id})`.execute(this.base.tx);
    await this.anotar('sede_alta', id, datos.nombre);
    return { id };
  }

  private anotar(accion: 'sede_alta' | 'sede_cambio', entidadId: string, nombre: string) {
    return this.bitacora.registrar({ accion, entidad: 'sede', entidadId, detalle: { nombre } });
  }
}

const duplicada = () =>
  new ConflictException(cuerpoDeError('SEDE_DUPLICADA', 'Ya tienes una sede con ese nombre'));
