import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';

/** El kardex valorizado de un producto en la sede activa (RN-INV-09). */
@Injectable()
export class Kardex {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  /**
   * Cada movimiento con el saldo que dejó, contando también los lotes vencidos: siguen en el
   * estante hasta su canje o baja. El saldo se acumula desde el primer movimiento, aunque
   * solo se muestren los del periodo.
   */
  async de(productoId: string, desde: string, hasta: string) {
    const { rows: movimientos } = await sql`
      SELECT * FROM (
        SELECT m.id, m.creado_en AS "creadoEn", m.tipo, m.cantidad, l.numero AS lote,
               m.costo_unitario::text AS "costoUnitario", m.motivo, u.nombre AS usuario,
               CASE m.documento_tipo
                 WHEN 'comprobante' THEN (SELECT c.serie || '-' || lpad(c.numero::text, 8, '0')
                                            FROM app.comprobante c WHERE c.id = m.documento_id)
                 WHEN 'recepcion' THEN (SELECT r.documento_proveedor FROM app.recepcion r WHERE r.id = m.documento_id)
                 WHEN 'canje' THEN (SELECT c.numero_acta FROM app.canje c WHERE c.id = m.documento_id)
                 WHEN 'traslado' THEN (SELECT t.numero_guia FROM app.traslado t WHERE t.id = m.documento_id)
               END AS documento,
               (sum(m.cantidad) OVER antes)::int AS saldo,
               (sum(m.cantidad * m.costo_unitario) OVER antes)::numeric(14,2)::text AS "saldoValorizado"
          FROM app.movimiento_inventario m
          JOIN app.lote l ON l.id = m.lote_id
          JOIN app.usuario u ON u.id = m.usuario_id
         WHERE m.producto_id = ${productoId} AND m.sede_id = app.sede_actual()
        WINDOW antes AS (ORDER BY m.creado_en, m.id)) k
       WHERE (k."creadoEn" AT TIME ZONE 'America/Lima')::date BETWEEN ${desde}::date AND ${hasta}::date
       ORDER BY k."creadoEn" DESC, k.id DESC LIMIT 501`.execute(this.base.tx);
    const { rows: saldo } = await sql`
      SELECT p.nombre AS producto, coalesce(sum(l.stock), 0)::int AS stock,
             coalesce(sum(l.stock) FILTER (WHERE l.vencimiento < app.hoy_lima()), 0)::int AS vencidas,
             coalesce(sum(l.stock * l.costo_unitario), 0)::numeric(14,2)::text AS valorizado
        FROM app.producto p
        LEFT JOIN app.lote l ON l.producto_id = p.id AND l.sede_id = app.sede_actual()
       WHERE p.id = ${productoId} GROUP BY p.id`.execute(this.base.tx);
    return {
      ...(saldo[0] as object | undefined),
      movimientos: movimientos.slice(0, 500),
      hayMas: movimientos.length > 500,
    };
  }
}
