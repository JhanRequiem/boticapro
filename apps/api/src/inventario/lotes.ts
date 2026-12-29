import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';

export interface Lote {
  id: string;
  productoId: string;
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
      SELECT l.id, p.id AS "productoId", p.nombre AS producto, l.numero AS lote, l.vencimiento::text,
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

  /** Los totales de la sede y cuánto vence en cada tramo. Todo sale de los lotes. */
  async resumen() {
    const { rows } = await sql`
      SELECT count(DISTINCT producto_id)::int AS productos, count(*)::int AS lotes,
             coalesce(sum(stock * costo_unitario), 0)::numeric(14,2)::text AS valorizado,
             coalesce(sum(stock * costo_unitario) FILTER (WHERE dias < 0), 0)::numeric(14,2)::text
               AS "valorizadoVencido",
             (count(*) FILTER (WHERE dias < 0))::int AS vencidos,
             (count(*) FILTER (WHERE dias BETWEEN 0 AND umbral))::int AS "porVencer",
             max(umbral)::int AS umbral,
             json_build_array(
               json_build_object('tramo', 'Vencido', 'unidades', coalesce(sum(stock) FILTER (WHERE dias < 0), 0)),
               json_build_object('tramo', '0 a 30 días', 'unidades', coalesce(sum(stock) FILTER (WHERE dias BETWEEN 0 AND 30), 0)),
               json_build_object('tramo', '31 a 90 días', 'unidades', coalesce(sum(stock) FILTER (WHERE dias BETWEEN 31 AND 90), 0)),
               json_build_object('tramo', '91 a 180 días', 'unidades', coalesce(sum(stock) FILTER (WHERE dias BETWEEN 91 AND 180), 0)),
               json_build_object('tramo', 'Más de 180 días', 'unidades', coalesce(sum(stock) FILTER (WHERE dias > 180), 0))
             ) AS tramos
        FROM (SELECT l.*, l.vencimiento - app.hoy_lima() AS dias, s.umbral_vencimiento_dias AS umbral
                FROM app.lote l JOIN app.sede s ON s.id = l.sede_id WHERE l.stock > 0) x`.execute(
      this.base.tx,
    );
    return rows[0]!;
  }

  /** Con cuántas unidades vuelve a pedirse el producto en esta sede (RN-COM-02). */
  async fijarReposicion(productoId: string, punto: number) {
    const { rows } = await sql`
      INSERT INTO app.producto_sede (tenant_id, producto_id, sede_id, punto_reposicion)
      SELECT app.tenant_actual(), p.id, app.sede_actual(), ${punto} FROM app.producto p WHERE p.id = ${productoId}
      ON CONFLICT (producto_id, sede_id) DO UPDATE SET punto_reposicion = EXCLUDED.punto_reposicion
      RETURNING punto_reposicion AS punto`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: producto');
    return rows[0];
  }
}
