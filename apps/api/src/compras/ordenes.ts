import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { prohibido } from '../catalogo/catalogo.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { siguienteCodigo } from '../plataforma/correlativo.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import { Proveedores } from './proveedores.js';

export interface LineaOrden {
  productoId: string;
  unidades: number;
  costoEstimado: string | null;
}

/** Unidades de una línea que ya entraron al inventario por recepciones de su orden. */
const RECIBIDO = sql`coalesce((
  SELECT sum(ri.unidades) FROM app.recepcion_item ri JOIN app.recepcion r ON r.id = ri.recepcion_id
   WHERE r.orden_compra_id = i.orden_compra_id AND ri.producto_id = i.producto_id
     AND ri.lote_id IS NOT NULL), 0)::int`;

@Injectable()
export class Ordenes {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Proveedores) private readonly proveedores: Proveedores,
  ) {}

  /**
   * Qué conviene pedir (RN-COM-02): si lo que hay más lo que viene en camino no pasa del
   * punto de reposición, se completa hasta ese punto más lo vendido en 30 días; y a eso se
   * suman los encargos que nadie pidió todavía (RN-COM-01).
   */
  async sugerir() {
    const { rows } = await sql`
      SELECT s.*, u."proveedorId", u.proveedor, u."costoUnitario"
        FROM (
          SELECT d.*, CASE WHEN "enCamino" + stock <= "puntoReposicion"
                           THEN greatest("puntoReposicion" + vendido - stock - "enCamino", 0)
                           ELSE 0 END + encargado AS sugerido
            FROM (
              SELECT p.id AS "productoId", p.nombre AS producto,
                     coalesce((SELECT ps.punto_reposicion FROM app.producto_sede ps
                                WHERE ps.producto_id = p.id), 0) AS "puntoReposicion",
                     coalesce((SELECT sum(l.stock) FROM app.lote l
                                WHERE l.producto_id = p.id AND l.vencimiento >= app.hoy_lima()), 0)::int AS stock,
                     coalesce((SELECT -sum(m.cantidad) FROM app.movimiento_inventario m
                                WHERE m.producto_id = p.id AND m.tipo IN ('venta', 'devolucion_venta')
                                  AND m.creado_en > now() - interval '30 days'), 0)::int AS vendido,
                     coalesce((SELECT sum(greatest(i.unidades - ${RECIBIDO}, 0))
                                 FROM app.orden_compra_item i JOIN app.orden_compra o ON o.id = i.orden_compra_id
                                WHERE i.producto_id = p.id AND o.estado IN ('enviada', 'parcial')), 0)::int AS "enCamino",
                     coalesce((SELECT sum(e.unidades) FROM app.encargo e
                                WHERE e.producto_id = p.id AND e.estado = 'pendiente'), 0)::int AS encargado
                FROM app.producto p
                LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
               WHERE p.activo AND NOT p.prohibido AND NOT coalesce(m.prohibido, false)) d) s
        -- La droguería que vendió más barato la última vez en esta sede.
        LEFT JOIN LATERAL (
          SELECT * FROM (
            SELECT DISTINCT ON (r.proveedor_id) r.proveedor_id AS "proveedorId",
                   pv.razon_social AS proveedor, m.costo_unitario::text AS "costoUnitario"
              FROM app.movimiento_inventario m
              JOIN app.recepcion r ON r.id = m.documento_id
              JOIN app.proveedor pv ON pv.id = r.proveedor_id
             WHERE m.documento_tipo = 'recepcion' AND m.producto_id = s."productoId" AND m.costo_unitario > 0
             ORDER BY r.proveedor_id, m.creado_en DESC) x
           ORDER BY x."costoUnitario"::numeric LIMIT 1) u ON true
       WHERE s.sugerido > 0
       ORDER BY s.encargado > 0 DESC, s.producto`.execute(this.base.tx);
    return { sugerencias: rows };
  }

  async listar() {
    const { rows } = await sql`
      SELECT o.id, o.numero, p.id AS "proveedorId", p.razon_social AS proveedor, o.creado_en AS "creadoEn",
             o.estado, u.nombre AS "creadoPor", count(i.*)::int AS productos,
             coalesce(sum(i.unidades * i.costo_estimado), 0)::numeric(12,2)::text AS "costoTotal"
        FROM app.orden_compra o
        JOIN app.proveedor p ON p.id = o.proveedor_id
        JOIN app.usuario u ON u.id = o.creado_por
        LEFT JOIN app.orden_compra_item i ON i.orden_compra_id = o.id
       GROUP BY o.id, p.id, u.nombre ORDER BY o.creado_en DESC, o.numero DESC LIMIT 200`.execute(
      this.base.tx,
    );
    return { ordenes: rows };
  }

  async obtener(id: string) {
    const { rows } = await sql`
      SELECT o.id, o.numero, o.estado, o.creado_en AS "creadoEn", p.id AS "proveedorId",
             p.razon_social AS proveedor, p.telefono, e.razon_social AS empresa, s.direccion,
             (SELECT json_agg(json_build_object('productoId', i.producto_id, 'producto', pr.nombre,
                       'unidades', i.unidades, 'recibidas', ${RECIBIDO},
                       'costoEstimado', i.costo_estimado::text) ORDER BY pr.nombre)
                FROM app.orden_compra_item i JOIN app.producto pr ON pr.id = i.producto_id
               WHERE i.orden_compra_id = o.id) AS items,
             (SELECT coalesce(json_agg(json_build_object('numero', c.numero, 'producto', c.descripcion,
                       'unidades', c.unidades, 'estado', c.estado) ORDER BY c.numero), '[]')
                FROM app.encargo c WHERE c.orden_compra_id = o.id) AS encargos
        FROM app.orden_compra o
        JOIN app.proveedor p ON p.id = o.proveedor_id
        JOIN app.empresa e ON e.id = o.tenant_id
        JOIN app.sede s ON s.id = o.sede_id
       WHERE o.id = ${id}`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: orden de compra');
    return rows[0];
  }

  /** Los encargos pendientes de esos productos entran a esta orden (RN-COM-01). */
  async crear(proveedorId: string, lineas: LineaOrden[]) {
    const { tx } = this.base;
    await this.proveedores.exigir(proveedorId);
    const { rows: productos } = await sql<{ id: string; prohibido: boolean }>`
      SELECT p.id, p.prohibido OR coalesce(m.prohibido, false) AS prohibido
        FROM app.producto p LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
       WHERE p.id = ANY(${lineas.map(({ productoId }) => productoId)}::uuid[])`.execute(tx);
    if (productos.some((p) => p.prohibido)) throw prohibido();
    if (productos.length !== lineas.length) {
      throw datosInvalidos('Cada producto va una sola vez y debe estar en tu catálogo');
    }
    const numero = await siguienteCodigo(this.base, 'orden');
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.orden_compra (tenant_id, sede_id, numero, proveedor_id, estado, creado_por)
      VALUES (app.tenant_actual(), app.sede_actual(), ${numero}, ${proveedorId}, 'enviada',
              app.usuario_actual()) RETURNING id`.execute(tx);
    const id = rows[0]!.id;
    for (const { productoId, unidades, costoEstimado } of lineas) {
      await sql`
        INSERT INTO app.orden_compra_item (tenant_id, orden_compra_id, producto_id, unidades, costo_estimado)
        VALUES (app.tenant_actual(), ${id}, ${productoId}, ${unidades}, ${costoEstimado})`.execute(
        tx,
      );
    }
    await sql`
      UPDATE app.encargo SET estado = 'en_orden', orden_compra_id = ${id}
       WHERE estado = 'pendiente' AND sede_id = app.sede_actual()
         AND producto_id = ANY(${lineas.map(({ productoId }) => productoId)}::uuid[])`.execute(tx);
    return this.obtener(id);
  }

  /** Solo si todavía no llegó nada. Sus encargos vuelven a quedar pendientes. */
  async anular(id: string) {
    const { tx } = this.base;
    const { rows } = await sql`
      UPDATE app.orden_compra SET estado = 'anulada' WHERE id = ${id} AND estado = 'enviada' RETURNING id
    `.execute(tx);
    if (!rows[0]) {
      await this.obtener(id);
      throw new ConflictException(
        cuerpoDeError(
          'ORDEN_CERRADA',
          'Esa orden ya recibió mercadería o ya está anulada: no se puede anular',
        ),
      );
    }
    await sql`
      UPDATE app.encargo SET estado = 'pendiente', orden_compra_id = NULL
       WHERE orden_compra_id = ${id} AND estado = 'en_orden'`.execute(tx);
    return this.obtener(id);
  }

  /** La orden que se está recibiendo: abierta y del mismo proveedor. */
  async exigirAbierta(id: string, proveedorId: string): Promise<void> {
    const { rows } = await sql<{ estado: string; proveedor: string }>`
      SELECT estado, proveedor_id AS proveedor FROM app.orden_compra WHERE id = ${id} FOR UPDATE
    `.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: orden de compra');
    if (rows[0].proveedor !== proveedorId) {
      throw datosInvalidos('Esa orden es de otro proveedor');
    }
    if (rows[0].estado !== 'enviada' && rows[0].estado !== 'parcial') {
      throw new ConflictException(
        cuerpoDeError('ORDEN_CERRADA', 'Esa orden ya se recibió completa o está anulada'),
      );
    }
  }

  async actualizarEstado(id: string): Promise<void> {
    await sql`
      UPDATE app.orden_compra o
         SET estado = CASE WHEN EXISTS (SELECT 1 FROM app.orden_compra_item i
                                         WHERE i.orden_compra_id = o.id AND ${RECIBIDO} < i.unidades)
                           THEN 'parcial' ELSE 'recibida' END::app.estado_orden
       WHERE o.id = ${id} AND o.estado <> 'anulada'`.execute(this.base.tx);
  }
}
