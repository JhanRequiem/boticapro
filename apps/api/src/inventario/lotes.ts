import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';

export interface Lote {
  id: string;
  producto: string;
  lote: string;
  vencimiento: string;
  /** Días que le quedan, contados en Lima. Negativo si ya venció. */
  dias: number;
  stock: number;
  costoUnitario: string;
  estado: 'vencido' | 'por_vencer' | 'vigente';
}

@Injectable()
export class Lotes {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  /** Los lotes con stock de la sede, del que vence primero al último. Busca por producto o por lote. */
  async listar(texto: string): Promise<{ lotes: Lote[]; hayMas: boolean }> {
    const { rows } = await sql<Lote>`
      SELECT l.id, p.nombre AS producto, l.numero AS lote, l.vencimiento::text,
             l.vencimiento - app.hoy_lima() AS dias, l.stock,
             l.costo_unitario::text AS "costoUnitario",
             CASE WHEN l.vencimiento < app.hoy_lima() THEN 'vencido'
                  WHEN l.vencimiento - app.hoy_lima() <= s.umbral_vencimiento_dias THEN 'por_vencer'
                  ELSE 'vigente' END AS estado
        FROM app.lote l
        JOIN app.producto p ON p.id = l.producto_id
        JOIN app.sede s ON s.id = l.sede_id
       WHERE l.stock > 0
         AND strpos(lower(unaccent(p.nombre || ' ' || l.numero)), lower(unaccent(${texto}))) > 0
       ORDER BY l.vencimiento, p.nombre, l.id LIMIT 201`.execute(this.base.tx);
    return { lotes: rows.slice(0, 200), hayMas: rows.length > 200 };
  }
}
