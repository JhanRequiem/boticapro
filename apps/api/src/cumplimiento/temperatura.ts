import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface Ambiente {
  nombre: string;
  tMin: string;
  tMax: string;
  hMin: string;
  hMax: string;
}
export interface Lectura {
  ambienteId: string;
  temperatura: string;
  humedad: string;
  accionCorrectiva: string | null;
}

/** Bitácora de temperatura y humedad (RN-CUM-03): no se edita, y el día sin registro queda a la vista. */
@Injectable()
export class Temperatura {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  async ambientes() {
    const { rows } = await sql<{ id: string; nombre: string; registradoHoy: boolean }>`
      SELECT a.id, a.nombre, a.t_min::text AS "tMin", a.t_max::text AS "tMax", a.h_min::text AS "hMin",
             a.h_max::text AS "hMax",
             EXISTS (SELECT 1 FROM app.registro_ambiental r WHERE r.ambiente_id = a.id
                      AND (r.tomado_en AT TIME ZONE 'America/Lima')::date = app.hoy_lima()) AS "registradoHoy"
        FROM app.ambiente a ORDER BY a.nombre`.execute(this.base.tx);
    return rows;
  }

  async registros(desde: string, hasta: string) {
    const { rows } = await sql`
      SELECT r.id, r.ambiente_id AS "ambienteId", a.nombre AS ambiente, r.tomado_en AS "tomadoEn",
             (r.tomado_en AT TIME ZONE 'America/Lima')::date::text AS dia,
             r.temperatura::text, r.humedad::text, r.fuera_de_rango AS "fueraDeRango",
             r.accion_correctiva AS "accionCorrectiva", u.nombre AS usuario
        FROM app.registro_ambiental r JOIN app.ambiente a ON a.id = r.ambiente_id
        JOIN app.usuario u ON u.id = r.usuario_id
       WHERE (r.tomado_en AT TIME ZONE 'America/Lima')::date BETWEEN ${desde} AND ${hasta}
       ORDER BY r.tomado_en DESC`.execute(this.base.tx);
    return rows;
  }

  /** Los días sin ningún registro en cada ambiente, hasta hoy. */
  async huecos(desde: string, hasta: string) {
    const { rows } = await sql<{ ambiente: string; dia: string }>`
      SELECT a.nombre AS ambiente, d::date::text AS dia
        FROM app.ambiente a
        CROSS JOIN generate_series(${desde}::date, least(${hasta}::date, app.hoy_lima()), '1 day') d
       WHERE NOT EXISTS (SELECT 1 FROM app.registro_ambiental r WHERE r.ambiente_id = a.id
                          AND (r.tomado_en AT TIME ZONE 'America/Lima')::date = d::date)
       ORDER BY d DESC, a.nombre`.execute(this.base.tx);
    return rows;
  }

  /** Si está fuera de rango lo decide la base, con los límites del ambiente (G7). */
  async registrar({ ambienteId, temperatura, humedad, accionCorrectiva }: Lectura) {
    const { rows: hay } = await sql`SELECT 1 FROM app.ambiente WHERE id = ${ambienteId}`.execute(
      this.base.tx,
    );
    if (!hay[0]) throw datosInvalidos('Elige un ambiente de esta sede');
    try {
      const { rows } = await sql<{ id: string; fueraDeRango: boolean }>`
        INSERT INTO app.registro_ambiental
          (tenant_id, sede_id, ambiente_id, temperatura, humedad, fuera_de_rango, accion_correctiva, usuario_id)
        VALUES (app.tenant_actual(), app.sede_actual(), ${ambienteId}, ${temperatura}, ${humedad}, false,
                ${accionCorrectiva}, app.usuario_actual())
        RETURNING id, fuera_de_rango AS "fueraDeRango"`.execute(this.base.tx);
      return rows[0]!;
    } catch (error) {
      if ((error as { constraint?: string }).constraint !== 'accion_si_fuera') throw error;
      throw new ConflictException(
        cuerpoDeError(
          'ACCION_REQUERIDA',
          'Está fuera de rango. Escribe qué hiciste para corregirlo (10 letras o más)',
        ),
      );
    }
  }

  async crearAmbiente({ nombre, tMin, tMax, hMin, hMax }: Ambiente) {
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.ambiente (tenant_id, sede_id, nombre, t_min, t_max, h_min, h_max)
      VALUES (app.tenant_actual(), app.sede_actual(), ${nombre}, ${tMin}, ${tMax}, ${hMin}, ${hMax})
      RETURNING id`.execute(this.base.tx);
    await this.bitacora.registrar({
      accion: 'ambiente',
      entidad: 'ambiente',
      entidadId: rows[0]!.id,
      detalle: { nombre, tMin, tMax, hMin, hMax },
    });
    return rows[0]!;
  }
}
