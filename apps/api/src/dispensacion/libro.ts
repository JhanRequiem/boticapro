import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { permisosDe } from '../plataforma/permisos.js';
import type { Rol } from '../plataforma/sesiones.js';

export interface Rango {
  desde: string;
  hasta: string;
}

/**
 * Cada entrada y salida de un controlado en la sede. Una venta es su asiento del libro; lo
 * demás (compras, ajustes, canjes, devoluciones) sale del kardex. Por eso el saldo siempre
 * es lo que hay en los lotes (RN-DIS-03).
 */
const ASIENTOS = sql`
  WITH controlado AS (
    SELECT p.id, p.nombre, m.tipo_fiscalizado AS libro, m.lista_fiscalizacion AS lista
      FROM app.producto p JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
     WHERE m.condicion_venta = 'receta_especial'
  ), hecho AS (
    SELECT d.producto_id, c.emitido_en AS en, 'dispensacion' AS tipo, -d.unidades AS cantidad,
           d.correlativo, c.serie || '-' || lpad(c.numero::text, 8, '0') AS documento, d.receta_id,
           d.qf_usuario_id AS usuario_id
      FROM app.dispensacion_controlado d JOIN app.comprobante c ON c.id = d.comprobante_id
    UNION ALL
    SELECT mv.producto_id, min(mv.creado_en), mv.tipo::text, sum(mv.cantidad)::int, NULL,
           min(coalesce(r.documento_proveedor, c.serie || '-' || lpad(c.numero::text, 8, '0'), mv.motivo)), NULL,
           mv.usuario_id
      FROM app.movimiento_inventario mv
      LEFT JOIN app.recepcion r ON mv.documento_tipo = 'recepcion' AND r.id = mv.documento_id
      LEFT JOIN app.comprobante c ON mv.documento_tipo = 'comprobante' AND c.id = mv.documento_id
     WHERE mv.producto_id IN (SELECT id FROM controlado)
       AND NOT (mv.tipo = 'venta' AND EXISTS (
             SELECT 1 FROM app.dispensacion_controlado d
              WHERE d.comprobante_id = mv.documento_id AND d.producto_id = mv.producto_id))
     GROUP BY mv.producto_id, mv.tipo, mv.usuario_id, coalesce(mv.documento_id, mv.id)
  ), asiento AS (
    SELECT h.*, k.nombre AS producto, k.libro, k.lista,
           (h.en AT TIME ZONE 'America/Lima')::date AS dia,
           sum(h.cantidad) OVER (PARTITION BY h.producto_id ORDER BY h.en, h.correlativo NULLS FIRST
                                 ROWS UNBOUNDED PRECEDING)::int AS saldo
      FROM hecho h JOIN controlado k ON k.id = h.producto_id
  )`;

@Injectable()
export class Libro {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Los nombres `paciente…`, `diagnostico` y `adquiriente` se enmascaran solos para quien no dispensa. */
  async ver({ desde, hasta }: Rango, rol: Rol) {
    const { rows: asientos } = await sql<{ recetaId: string | null }>`
      ${ASIENTOS}
      SELECT a.producto, a.libro, a.lista, a.en, a.tipo, a.cantidad, a.saldo, a.correlativo,
             a.documento, a.receta_id AS "recetaId", r.numero_receta AS "numeroReceta",
             r.fecha_emision::text AS "fechaEmision", r.paciente_nombre AS "pacienteNombre",
             r.paciente_documento AS "pacienteDocumento", r.diagnostico, r.adquiriente,
             r.prescriptor_nombre AS prescriptor, r.prescriptor_colegiatura AS colegiatura,
             u.nombre AS usuario
        FROM asiento a LEFT JOIN app.receta r ON r.id = a.receta_id
        LEFT JOIN app.usuario u ON u.id = a.usuario_id
       WHERE a.dia BETWEEN ${desde} AND ${hasta}
       ORDER BY a.en DESC, a.correlativo DESC NULLS LAST LIMIT 1001`.execute(this.base.tx);
    if (permisosDe(rol).has('paciente') && asientos.some(({ recetaId }) => recetaId)) {
      const { rows } = await sql<{ sede: string }>`SELECT app.sede_actual() AS sede`.execute(
        this.base.tx,
      );
      await this.bitacora.registrar({
        accion: 'ver_paciente',
        entidad: 'libro_control',
        entidadId: rows[0]!.sede,
        detalle: { desde, hasta },
      });
    }
    return {
      asientos: asientos.slice(0, 1000),
      hayMas: asientos.length > 1000,
      saldos: await this.balance({ desde, hasta }),
    };
  }

  /** Por producto: con cuánto empezó el periodo, qué entró, qué salió y qué quedó (RN-DIS-03). */
  async balance({ desde, hasta }: Rango) {
    const { rows } = await sql<{
      productoId: string;
      producto: string;
      libro: string;
      lista: string;
      saldoInicial: number;
      ingresos: number;
      dispensado: number;
      otrasSalidas: number;
      saldoFinal: number;
      dispensaciones: number;
      existencias: number;
    }>`
      ${ASIENTOS}, suma AS (
        SELECT producto_id,
               coalesce(sum(cantidad) FILTER (WHERE dia < ${desde}), 0)::int AS inicial,
               coalesce(sum(cantidad) FILTER (WHERE dia >= ${desde} AND cantidad > 0), 0)::int AS ingresos,
               coalesce(-sum(cantidad) FILTER (WHERE dia >= ${desde} AND tipo = 'dispensacion'), 0)::int AS dispensado,
               coalesce(-sum(cantidad) FILTER (WHERE dia >= ${desde} AND cantidad < 0 AND tipo <> 'dispensacion'), 0)::int AS otras,
               count(*) FILTER (WHERE dia >= ${desde} AND tipo = 'dispensacion')::int AS dispensaciones
          FROM asiento WHERE dia <= ${hasta} GROUP BY producto_id
      )
      SELECT k.id AS "productoId", k.nombre AS producto, k.libro, k.lista,
             coalesce(s.inicial, 0) AS "saldoInicial", coalesce(s.ingresos, 0) AS ingresos,
             coalesce(s.dispensado, 0) AS dispensado, coalesce(s.otras, 0) AS "otrasSalidas",
             coalesce(s.inicial + s.ingresos - s.dispensado - s.otras, 0) AS "saldoFinal",
             coalesce(s.dispensaciones, 0) AS dispensaciones,
             coalesce((SELECT sum(l.stock) FROM app.lote l
                        WHERE l.producto_id = k.id AND l.sede_id = app.sede_actual()), 0)::int AS existencias
        FROM controlado k LEFT JOIN suma s ON s.producto_id = k.id
       ORDER BY k.libro, k.nombre`.execute(this.base.tx);
    return rows;
  }
}
