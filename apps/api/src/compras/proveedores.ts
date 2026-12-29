import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { aMonto, decimal } from '@boticapro/dominio';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';

export interface DatosProveedor {
  ruc: string;
  razonSocial: string;
  diasCredito: number;
  telefono: string | null;
}

export const TIPOS_DOCUMENTO = ['factura', 'letra', 'nota_credito'] as const;

export interface DatosDocumento {
  proveedorId: string;
  tipo: (typeof TIPOS_DOCUMENTO)[number];
  numero: string;
  emitidoEl: string;
  /** Si falta: la emisión más los días de crédito del proveedor. */
  venceEl: string | null;
  monto: string;
}

export interface DatosPago {
  pagadoEl: string;
  monto: string;
  medio: string;
}

/** Lo que falta pagar de un documento: siempre su monto menos sus pagos (RN-COM-03). */
const SALDO = sql`(d.monto - coalesce((SELECT sum(g.monto) FROM app.pago_proveedor g
                                        WHERE g.documento_id = d.id), 0))`;
/** Lo que una fila suma a la deuda: la nota de crédito resta. */
const DEUDA = sql`CASE WHEN d.tipo = 'nota_credito' THEN -${SALDO} ELSE ${SALDO} END`;

/** Droguerías, sus precios y lo que se les debe. */
@Injectable()
export class Proveedores {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  async listar() {
    // La última compra y la deuda son de la empresa, no de una sede.
    const proveedores = await this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<{ id: string; deuda: string }>`
        SELECT p.id, p.ruc, p.razon_social AS "razonSocial", p.dias_credito AS "diasCredito", p.telefono,
               coalesce((SELECT sum(${DEUDA}) FROM app.documento_proveedor d
                          WHERE d.proveedor_id = p.id), 0)::numeric(12,2)::text AS deuda,
               (SELECT max(coalesce(r.confirmado_en, m.creado_en))
                  FROM app.recepcion r
                  LEFT JOIN app.movimiento_inventario m
                    ON m.documento_tipo = 'recepcion' AND m.documento_id = r.id
                 WHERE r.proveedor_id = p.id) AS "ultimaCompra"
          FROM app.proveedor p ORDER BY p.razon_social`.execute(this.base.tx);
      return rows;
    });
    return { proveedores };
  }

  async registrar({ ruc, razonSocial, diasCredito, telefono }: DatosProveedor) {
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.proveedor (tenant_id, ruc, razon_social, dias_credito, telefono)
      VALUES (app.tenant_actual(), ${ruc}, ${razonSocial}, ${diasCredito}, ${telefono})
      ON CONFLICT (tenant_id, ruc) DO NOTHING RETURNING id`.execute(this.base.tx);
    if (!rows[0]) {
      throw new ConflictException(
        cuerpoDeError('PROVEEDOR_DUPLICADO', 'Ya tienes un proveedor con ese RUC'),
      );
    }
    return rows[0];
  }

  /**
   * Lo último que cobró cada droguería por un producto, por unidad mínima y del más barato al
   * más caro (RN-COM-02). Sale de las recepciones: no se guarda una lista de precios.
   */
  async precios(productoId: string) {
    const { rows } = await this.base.leyendoTodasLasSedes(() =>
      sql<{ proveedorId: string; proveedor: string; costoUnitario: string; fecha: string }>`
        SELECT * FROM (
          SELECT DISTINCT ON (p.id) p.id AS "proveedorId", p.razon_social AS proveedor,
                 m.costo_unitario::text AS "costoUnitario", m.creado_en AS fecha
            FROM app.movimiento_inventario m
            JOIN app.recepcion r ON r.id = m.documento_id
            JOIN app.proveedor p ON p.id = r.proveedor_id
           WHERE m.documento_tipo = 'recepcion' AND m.producto_id = ${productoId} AND m.costo_unitario > 0
           ORDER BY p.id, m.creado_en DESC) u
         ORDER BY u."costoUnitario"::numeric, u.proveedor`.execute(this.base.tx),
    );
    return { precios: rows };
  }

  /** Lo pendiente primero, por vencimiento; con `todos`, también lo ya pagado. */
  async cuentas(todos: boolean) {
    const { rows: documentos } = await sql<{ saldo: string }>`
      SELECT * FROM (
        SELECT d.id, d.tipo, d.numero, p.razon_social AS proveedor, d.emitido_el::text AS "emitidoEl",
               d.vence_el::text AS "venceEl", d.vence_el - app.hoy_lima() AS dias, d.monto::text,
               ${SALDO}::text AS saldo,
               (SELECT coalesce(json_agg(json_build_object('pagadoEl', g.pagado_el, 'monto', g.monto::text,
                         'medio', g.medio, 'usuario', u.nombre) ORDER BY g.pagado_el), '[]')
                  FROM app.pago_proveedor g JOIN app.usuario u ON u.id = g.usuario_id
                 WHERE g.documento_id = d.id) AS pagos
          FROM app.documento_proveedor d JOIN app.proveedor p ON p.id = d.proveedor_id) x
       WHERE ${todos} OR x.saldo::numeric > 0
       ORDER BY x.saldo::numeric = 0, x."venceEl", x.numero LIMIT 300`.execute(this.base.tx);
    const { rows: resumen } = await sql`
      SELECT coalesce(sum(deuda), 0)::numeric(12,2)::text AS deuda,
             coalesce(sum(deuda) FILTER (WHERE vence_el < app.hoy_lima() AND tipo <> 'nota_credito'), 0)
               ::numeric(12,2)::text AS vencido,
             coalesce(sum(deuda) FILTER (WHERE vence_el BETWEEN app.hoy_lima() AND app.hoy_lima() + 7
                                           AND tipo <> 'nota_credito'), 0)::numeric(12,2)::text AS "estaSemana"
        FROM (SELECT d.tipo, d.vence_el, ${DEUDA} AS deuda FROM app.documento_proveedor d) x
    `.execute(this.base.tx);
    return { documentos, resumen: resumen[0]! };
  }

  async registrarDocumento(d: DatosDocumento) {
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.documento_proveedor (tenant_id, proveedor_id, tipo, numero, emitido_el, vence_el, monto)
      SELECT app.tenant_actual(), p.id, ${d.tipo}, ${d.numero}, ${d.emitidoEl}::date,
             coalesce(${d.venceEl}::date, ${d.emitidoEl}::date + p.dias_credito), ${d.monto}
        FROM app.proveedor p WHERE p.id = ${d.proveedorId}
      ON CONFLICT (tenant_id, proveedor_id, tipo, numero) DO NOTHING RETURNING id`.execute(
      this.base.tx,
    );
    if (rows[0]) return rows[0];
    await this.exigir(d.proveedorId);
    throw new ConflictException(
      cuerpoDeError('DOCUMENTO_DUPLICADO', `El documento ${d.numero} de ese proveedor ya existe`),
    );
  }

  /** Cada pago va contra su documento y nunca lo deja en negativo. */
  async pagar(documentoId: string, { pagadoEl, monto, medio }: DatosPago) {
    // Bloqueado: dos pagos a la vez no suman más que la deuda.
    const { rows } = await sql<{ tipo: string; monto: string }>`
      SELECT tipo, monto::text FROM app.documento_proveedor WHERE id = ${documentoId} FOR UPDATE
    `.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: documento');
    const { rows: pagos } = await sql<{ pagado: string }>`
      SELECT coalesce(sum(monto), 0)::text AS pagado FROM app.pago_proveedor
       WHERE documento_id = ${documentoId}`.execute(this.base.tx);
    const saldo = decimal(rows[0].monto).minus(decimal(pagos[0]!.pagado));
    if (decimal(monto).greaterThan(saldo)) {
      throw new ConflictException(
        cuerpoDeError(
          'PAGO_MAYOR_QUE_SALDO',
          `De ese documento solo queda S/ ${aMonto(saldo)} por ${rows[0].tipo === 'nota_credito' ? 'aplicar' : 'pagar'}`,
        ),
      );
    }
    await sql`
      INSERT INTO app.pago_proveedor (tenant_id, documento_id, pagado_el, monto, medio, usuario_id)
      VALUES (app.tenant_actual(), ${documentoId}, ${pagadoEl}, ${monto}, ${medio}, app.usuario_actual())
    `.execute(this.base.tx);
    return { saldo: aMonto(saldo.minus(decimal(monto))) };
  }

  async exigir(id: string): Promise<void> {
    const { rows } = await sql`SELECT 1 FROM app.proveedor WHERE id = ${id}`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: proveedor');
  }
}
