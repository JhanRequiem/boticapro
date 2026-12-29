import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';

export interface Cobertura {
  principioActivo: string;
  genericos: number;
  marca: number;
  /** De 0 a 1. */
  cobertura: string;
  faltan: number;
  /** Genéricos del catálogo de la botica con los que se puede cubrir lo que falta. */
  opciones: { id: string; nombre: string }[];
}

/** Semáforo del 30 % (RN-CUM-02), medido por stock mientras D-07 siga abierta. */
@Injectable()
export class Genericos {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  async cobertura(): Promise<Cobertura[]> {
    const { rows } = await sql<Cobertura>`
      SELECT v.principio_activo AS "principioActivo", v.genericos::int, v.marca::int,
             v.cobertura::text, v.faltan,
             coalesce((SELECT json_agg(json_build_object('id', p.id, 'nombre', p.nombre) ORDER BY p.nombre)
                FROM app.producto p JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
                JOIN catalogo.principio_activo pa ON pa.id = m.principio_activo_id
               WHERE pa.nombre = v.principio_activo AND m.es_generico AND p.activo AND NOT m.prohibido),
             '[]') AS opciones
        FROM app.v_semaforo_genericos v
       WHERE v.sede_id = app.sede_actual()
       ORDER BY (v.faltan > 0) DESC, v.principio_activo`.execute(this.base.tx);
    return rows;
  }
}
