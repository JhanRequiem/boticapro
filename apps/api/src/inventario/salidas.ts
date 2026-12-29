import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { siguienteCodigo } from '../plataforma/correlativo.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface LoteQueSale {
  loteId: string;
  unidades: number;
}

/** Las salidas que no son venta: canje con la droguería y baja (RN-INV-04). */
@Injectable()
export class Salidas {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Lo vencido y lo que vence pronto, con la droguería que lo trajo la última vez. */
  async porCanjear() {
    const { rows } = await sql`
      SELECT l.id, p.nombre AS producto, l.numero AS lote, l.vencimiento::text,
             l.vencimiento - app.hoy_lima() AS dias, l.stock, l.costo_unitario::text AS "costoUnitario",
             v.id AS "proveedorId", v.nombre AS proveedor
        FROM app.lote l
        JOIN app.producto p ON p.id = l.producto_id
        JOIN app.sede s ON s.id = l.sede_id
        LEFT JOIN LATERAL (
          SELECT pv.id, pv.razon_social AS nombre
            FROM app.recepcion_item ri JOIN app.recepcion r ON r.id = ri.recepcion_id
            JOIN app.proveedor pv ON pv.id = r.proveedor_id
           WHERE ri.lote_id = l.id ORDER BY r.confirmado_en DESC NULLS LAST LIMIT 1) v ON true
       WHERE l.stock > 0 AND l.vencimiento - app.hoy_lima() <= s.umbral_vencimiento_dias
       ORDER BY l.vencimiento, p.nombre, l.id`.execute(this.base.tx);
    return { lotes: rows };
  }

  /** Un acta por droguería: el lote sale por `canje_salida`. */
  async canjear(proveedorId: string, lotes: LoteQueSale[]) {
    const { tx } = this.base;
    const { rows: proveedor } = await sql`SELECT 1 FROM app.proveedor WHERE id = ${proveedorId}
    `.execute(tx);
    if (!proveedor[0]) throw datosInvalidos('Elige el proveedor');
    const acta = await siguienteCodigo(this.base, 'canje');
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.canje (tenant_id, sede_id, proveedor_id, numero_acta, creado_por)
      VALUES (app.tenant_actual(), app.sede_actual(), ${proveedorId}, ${acta}, app.usuario_actual())
      RETURNING id`.execute(tx);
    const id = rows[0]!.id;
    for (const lote of ordenados(lotes)) {
      await this.sacar(lote, 'canje_salida', `Canje, acta ${acta}`, { tipo: 'canje', id });
      await sql`
        INSERT INTO app.canje_item (tenant_id, canje_id, lote_id, unidades)
        VALUES (app.tenant_actual(), ${id}, ${lote.loteId}, ${lote.unidades})`.execute(tx);
    }
    await this.bitacora.registrar({
      accion: 'canje',
      entidad: 'canje',
      entidadId: id,
      detalle: { acta, lotes: lotes.length },
    });
    return this.obtenerCanje(id);
  }

  async listarCanjes() {
    const { rows } = await sql`
      SELECT c.id, c.numero_acta AS acta, p.razon_social AS proveedor, c.creado_en AS "creadoEn",
             u.nombre AS "creadoPor", count(i.*)::int AS lotes
        FROM app.canje c JOIN app.proveedor p ON p.id = c.proveedor_id
        JOIN app.usuario u ON u.id = c.creado_por
        LEFT JOIN app.canje_item i ON i.canje_id = c.id
       GROUP BY c.id, p.razon_social, u.nombre ORDER BY c.creado_en DESC LIMIT 100`.execute(
      this.base.tx,
    );
    return { canjes: rows };
  }

  /** Todo lo que lleva el acta impresa. */
  async obtenerCanje(id: string) {
    const { rows } = await sql`
      SELECT c.id, c.numero_acta AS acta, c.creado_en AS "creadoEn", u.nombre AS "creadoPor",
             json_build_object('razonSocial', e.razon_social, 'ruc', e.ruc) AS empresa,
             json_build_object('nombre', s.nombre, 'direccion', s.direccion) AS sede,
             json_build_object('razonSocial', p.razon_social, 'ruc', p.ruc) AS proveedor,
             (SELECT json_agg(json_build_object('producto', pr.nombre, 'lote', l.numero,
                       'vencimiento', l.vencimiento, 'unidades', i.unidades) ORDER BY l.vencimiento, pr.nombre)
                FROM app.canje_item i JOIN app.lote l ON l.id = i.lote_id
                JOIN app.producto pr ON pr.id = l.producto_id WHERE i.canje_id = c.id) AS items
        FROM app.canje c JOIN app.proveedor p ON p.id = c.proveedor_id
        JOIN app.usuario u ON u.id = c.creado_por JOIN app.empresa e ON e.id = c.tenant_id
        JOIN app.sede s ON s.id = c.sede_id
       WHERE c.id = ${id}`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: canje');
    return rows[0];
  }

  /** Lo que se destruye o se pierde: sin contraparte, así que exige decir por qué. */
  async darDeBaja(lote: LoteQueSale, motivo: string) {
    await this.sacar(lote, 'baja', motivo);
    await this.bitacora.registrar({
      accion: 'baja',
      entidad: 'lote',
      entidadId: lote.loteId,
      detalle: { unidades: lote.unidades, motivo },
    });
    return { loteId: lote.loteId };
  }

  /** Toda salida que no es venta: revisa que el lote sea de aquí y que alcance. */
  async sacar(
    { loteId, unidades }: LoteQueSale,
    tipo: 'canje_salida' | 'baja' | 'traslado_salida',
    motivo: string,
    documento?: { tipo: 'canje' | 'traslado'; id: string },
  ): Promise<void> {
    const { rows } = await sql<{ numero: string; stock: number }>`
      SELECT numero, stock FROM app.lote WHERE id = ${loteId} AND sede_id = app.sede_actual() FOR UPDATE
    `.execute(this.base.tx);
    if (!rows[0]) throw datosInvalidos('Ese lote no es de esta sede');
    if (rows[0].stock < unidades) {
      throw new ConflictException(
        cuerpoDeError(
          'STOCK_INSUFICIENTE',
          `El lote ${rows[0].numero} tiene ${rows[0].stock} unidades: no pueden salir ${unidades}`,
        ),
      );
    }
    await sql`
      INSERT INTO app.movimiento_inventario
        (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo,
         documento_id, motivo, usuario_id)
      SELECT tenant_id, sede_id, id, producto_id, ${tipo}, ${-unidades}, costo_unitario,
             ${documento?.tipo ?? null}, ${documento?.id ?? null}, ${motivo}, app.usuario_actual()
        FROM app.lote WHERE id = ${loteId}`.execute(this.base.tx);
  }
}

/** Siempre en el mismo orden, para que dos salidas a la vez se esperen en vez de trabarse. */
export const ordenados = (lotes: LoteQueSale[]) =>
  lotes.toSorted((a, b) => a.loteId.localeCompare(b.loteId));
