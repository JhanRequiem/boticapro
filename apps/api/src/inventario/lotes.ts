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
  valorizado: string;
  principioActivo: string | null;
  estado: 'vencido' | 'por_vencer' | 'vigente';
}

/** Con qué se acorta la lista. `desde` y `hasta` son los días que le quedan al lote. */
export const PLAZOS = {
  vencidos: [null, -1],
  dias30: [0, 30],
  dias90: [31, 90],
  dias180: [91, 180],
  mas180: [181, null],
} as const;
export type Vence = keyof typeof PLAZOS | 'por_vencer' | 'vigentes';
export const ORDENES = {
  vence: sql`l.vencimiento, p.nombre, l.id`,
  producto: sql`p.nombre, l.vencimiento, l.id`,
  menos_stock: sql`l.stock, p.nombre, l.id`,
  mas_stock: sql`l.stock DESC, p.nombre, l.id`,
};

@Injectable()
export class Lotes {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  /** Los lotes con stock de la sede; si no se pide otro orden, primero el que vence antes. */
  async listar(
    texto: string,
    vence?: Vence,
    orden: keyof typeof ORDENES = 'vence',
  ): Promise<{ lotes: Lote[]; hayMas: boolean }> {
    const [desde, hasta] = PLAZOS[vence as keyof typeof PLAZOS] ?? [null, null];
    const { rows } = await sql<Lote>`
      SELECT l.id, p.id AS "productoId", p.nombre AS producto, l.numero AS lote, l.vencimiento::text,
             l.vencimiento - app.hoy_lima() AS dias, l.stock,
             l.costo_unitario::text AS "costoUnitario",
             (l.stock * l.costo_unitario)::numeric(14,2)::text AS valorizado,
             coalesce(pa.nombre, p.principio_activo) AS "principioActivo",
             CASE WHEN l.vencimiento < app.hoy_lima() THEN 'vencido'
                  WHEN l.vencimiento - app.hoy_lima() <= s.umbral_vencimiento_dias THEN 'por_vencer'
                  ELSE 'vigente' END AS estado
        FROM app.lote l
        JOIN app.producto p ON p.id = l.producto_id
        JOIN app.sede s ON s.id = l.sede_id
        LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
        LEFT JOIN catalogo.principio_activo pa ON pa.id = m.principio_activo_id
       WHERE l.stock > 0
         AND strpos(lower(unaccent(p.nombre || ' ' || l.numero)), lower(unaccent(${texto}))) > 0
         AND (${desde}::int IS NULL OR l.vencimiento - app.hoy_lima() >= ${desde})
         AND (${hasta}::int IS NULL OR l.vencimiento - app.hoy_lima() <= ${hasta})
         AND CASE ${vence ?? null}::text
               WHEN 'por_vencer' THEN l.vencimiento - app.hoy_lima() BETWEEN 0 AND s.umbral_vencimiento_dias
               WHEN 'vigentes' THEN l.vencimiento - app.hoy_lima() > s.umbral_vencimiento_dias
               ELSE true END
       ORDER BY ${ORDENES[orden]} LIMIT 201`.execute(this.base.tx);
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
