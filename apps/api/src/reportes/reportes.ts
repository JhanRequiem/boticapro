import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';

/**
 * Los reportes de un periodo. No guardan nada propio: todos suman `app.v_venta` o
 * `app.v_venta_linea`, así que todos dan la misma venta (RN-REP-01).
 */
@Injectable()
export class Reportes {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  leer(desde: string, hasta: string, todas: boolean) {
    return todas
      ? this.base.leyendoTodasLasSedes(() => this.calcular(desde, hasta))
      : this.calcular(desde, hasta);
  }

  private async calcular(desde: string, hasta: string) {
    const { tx } = this.base;
    const enPeriodo = sql`fecha_negocio BETWEEN ${desde} AND ${hasta}`;
    const { rows: resumen } = await sql`
      SELECT coalesce(sum(venta), 0)::numeric(12,2)::text AS venta, coalesce(sum(igv), 0)::numeric(12,2)::text AS igv,
             coalesce(sum(costo), 0)::numeric(12,2)::text AS costo,
             coalesce(sum(venta - igv - costo), 0)::numeric(12,2)::text AS ganancia,
             (count(*) FILTER (WHERE signo = 1))::int AS comprobantes, (count(*) FILTER (WHERE signo = -1))::int AS anulaciones
        FROM app.v_venta WHERE ${enPeriodo}`.execute(tx);

    // ABC: la clase la da el producto anterior, para que el que cruza el 80 % siga siendo A.
    const { rows: productos } = await sql`
      SELECT p.nombre AS producto, coalesce(b.nombre, p.laboratorio, 'Sin laboratorio') AS laboratorio, x.unidades, x.venta::numeric(12,2)::text AS venta,
             x.costo::numeric(12,2)::text AS costo, x.ganancia::numeric(12,2)::text AS ganancia,
             coalesce(round(100 * x.venta / nullif(x.total, 0), 1), 0)::float8 AS porcentaje,
             CASE WHEN x.antes < 0.80 * x.total THEN 'A' WHEN x.antes < 0.95 * x.total THEN 'B' ELSE 'C' END AS clase
        FROM (SELECT v.*, sum(venta) OVER () AS total,
                     coalesce(sum(venta) OVER (ORDER BY venta DESC, producto_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS antes
                FROM (SELECT producto_id, sum(unidades)::int AS unidades, sum(venta) AS venta, sum(costo) AS costo,
                             sum(venta - igv - costo) AS ganancia
                        FROM app.v_venta_linea WHERE ${enPeriodo} GROUP BY producto_id) v) x
        JOIN app.producto p ON p.id = x.producto_id
        LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
        LEFT JOIN catalogo.laboratorio b ON b.id = m.laboratorio_id
       ORDER BY x.venta DESC, x.producto_id`.execute(tx);
    const { rows: laboratorios } = await sql`
      SELECT coalesce(b.nombre, p.laboratorio, 'Sin laboratorio') AS laboratorio, sum(v.venta)::numeric(12,2)::text AS venta,
             sum(v.venta - v.igv - v.costo)::numeric(12,2)::text AS ganancia
        FROM app.v_venta_linea v JOIN app.producto p ON p.id = v.producto_id
        LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
        LEFT JOIN catalogo.laboratorio b ON b.id = m.laboratorio_id
       WHERE ${enPeriodo} GROUP BY 1 ORDER BY sum(v.venta - v.igv - v.costo) DESC, 1`.execute(tx);
    const { rows: medios } = await sql`
      SELECT p.medio, sum(v.signo * p.monto)::numeric(12,2)::text AS venta
        FROM app.v_venta v JOIN app.pago p ON p.comprobante_id = v.id
       WHERE ${enPeriodo} GROUP BY p.medio ORDER BY sum(v.signo * p.monto) DESC, p.medio`.execute(
      tx,
    );
    const { rows: vendedores } = await sql`
      SELECT u.nombre AS vendedor, (count(*) FILTER (WHERE v.signo = 1))::int AS comprobantes,
             sum(v.venta)::numeric(12,2)::text AS venta, sum(v.venta - v.igv - v.costo)::numeric(12,2)::text AS ganancia
        FROM app.v_venta v JOIN app.usuario u ON u.id = v.vendedor_id
       WHERE ${enPeriodo} GROUP BY u.id, u.nombre ORDER BY sum(v.venta) DESC, u.nombre`.execute(tx);
    // `cliente_nombre`: el que quedó impreso en su último comprobante, que no es una ficha (doc 05 §2).
    const { rows: clientes } = await sql`
      SELECT (array_agg(v.cliente_nombre ORDER BY v.emitido_en DESC))[1] AS cliente_nombre,
             (count(*) FILTER (WHERE v.signo = 1) - count(*) FILTER (WHERE v.signo = -1))::int AS compras,
             sum(v.venta)::numeric(12,2)::text AS venta
        FROM app.v_venta v WHERE ${enPeriodo} AND v.cliente_id IS NOT NULL
       GROUP BY v.cliente_id HAVING sum(v.venta) > 0 ORDER BY sum(v.venta) DESC, v.cliente_id LIMIT 20`.execute(
      tx,
    );
    const { rows: sedes } = await sql`
      SELECT s.nombre AS sede, sum(v.venta)::numeric(12,2)::text AS venta,
             sum(v.venta - v.igv - v.costo)::numeric(12,2)::text AS ganancia
        FROM app.v_venta v JOIN app.sede s ON s.id = v.sede_id
       WHERE ${enPeriodo} GROUP BY s.id, s.nombre ORDER BY sum(v.venta) DESC, s.nombre`.execute(tx);
    // Mercadería que ya estaba al empezar el periodo y no se vendió ni una vez en él.
    const { rows: sinMovimiento } = await sql`
      SELECT p.nombre AS producto, s.nombre AS sede, sum(l.stock)::int AS unidades,
             sum(l.stock * l.costo_unitario)::numeric(12,2)::text AS valorizado,
             min(l.vencimiento)::text AS vence,
             (SELECT max(v.fecha_negocio)::text FROM app.v_venta_linea v
               WHERE v.producto_id = p.id AND v.sede_id = s.id AND v.unidades > 0) AS "ultimaVenta"
        FROM app.lote l JOIN app.producto p ON p.id = l.producto_id JOIN app.sede s ON s.id = l.sede_id
       WHERE l.stock > 0 AND (l.creado_en AT TIME ZONE 'America/Lima')::date <= ${desde}
         AND NOT EXISTS (SELECT 1 FROM app.v_venta_linea v WHERE v.producto_id = p.id AND v.sede_id = s.id
                            AND v.unidades > 0 AND v.fecha_negocio BETWEEN ${desde} AND ${hasta})
       GROUP BY p.id, p.nombre, s.id, s.nombre ORDER BY sum(l.stock * l.costo_unitario) DESC, p.nombre`.execute(
      tx,
    );
    return {
      desde,
      hasta,
      resumen: resumen[0]!,
      productos,
      laboratorios,
      medios,
      vendedores,
      clientes,
      sedes,
      sinMovimiento,
    };
  }
}
