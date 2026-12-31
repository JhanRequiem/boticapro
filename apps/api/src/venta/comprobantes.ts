import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { Caja } from '../caja/caja.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';

/** Catálogo 09 de SUNAT: los motivos que devuelven la venta completa. */
export const MOTIVOS = {
  '01': 'Anulación de la operación',
  '02': 'Anulación por error en el RUC',
  '06': 'Devolución total',
} as const;
export type Motivo = keyof typeof MOTIVOS;

export interface Resumen {
  id: string;
  tipo: '01' | '03' | '07';
  numero: string;
  emitidoEn: string;
  clienteNombre: string | null;
  total: string;
  pagos: { medio: string; monto: string; referencia: string | null }[];
  estadoSunat: string;
  respuestaSunat: string | null;
  /** La nota de crédito que lo anuló. */
  anuladoPor: string | null;
  /** En una nota de crédito, el comprobante que anula. */
  afecta: string | null;
  /** Cuántos productos lleva. */
  lineas: number;
}

/** Todo lo que lleva el ticket. `costo` y `margen` solo llegan a quien puede ver costos. */
export interface Comprobante extends Resumen {
  empresa: { ruc: string; razonSocial: string };
  sede: { nombre: string; direccion: string };
  directorTecnico: string | null;
  vendedor: string;
  clienteDoc: string | null;
  motivo: string | null;
  motivoDetalle: string | null;
  opGravada: string;
  opExonerada: string;
  opInafecta: string;
  igv: string;
  tasaIgv: string;
  costo: string;
  margen: string;
  items: {
    descripcion: string;
    cantidad: number;
    precioUnitario: string;
    total: string;
    costo: string;
    lotes: { numero: string; vencimiento: string; unidades: number }[];
  }[];
}

const numero = (tabla: 'c' | 'r' | 'n') =>
  sql`${sql.ref(`${tabla}.serie`)} || '-' || lpad(${sql.ref(`${tabla}.numero`)}::text, 8, '0')`;

const RESUMEN = sql`
  c.id, c.tipo, ${numero('c')} AS numero, c.emitido_en AS "emitidoEn",
  c.cliente_nombre AS "clienteNombre", c.total::text,
  (SELECT coalesce(json_agg(json_build_object(
            'medio', p.medio, 'monto', p.monto::text, 'referencia', p.referencia) ORDER BY p.medio), '[]')
     FROM app.pago p WHERE p.comprobante_id = c.id) AS pagos,
  c.estado_sunat AS "estadoSunat", c.sunat_respuesta AS "respuestaSunat",
  ${numero('n')} AS "anuladoPor", ${numero('r')} AS afecta,
  (SELECT count(*) FROM app.comprobante_item i WHERE i.comprobante_id = c.id)::int AS lineas`;

const ENLACES = sql`
  LEFT JOIN app.comprobante n ON n.referencia_id = c.id AND n.tipo = '07'
  LEFT JOIN app.comprobante r ON r.id = c.referencia_id`;

/** Con qué se acorta la lista. Lo que no llega no filtra. */
export interface FiltroComprobantes {
  tipo?: '01' | '03' | '07' | null;
  medio?: string | null;
  estado?: string | null;
  desde?: string | null;
  hasta?: string | null;
}
export interface Cifras {
  ventas: number;
  anuladas: number;
  neto: string;
}
const MAXIMO = 100;

@Injectable()
export class Comprobantes {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Caja) private readonly caja: Caja,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Los 100 más recientes de la sede que coinciden con lo buscado, y el resumen de hoy y del mes. */
  async listar(
    texto: string,
    {
      tipo = null,
      medio = null,
      estado = null,
      desde = null,
      hasta = null,
    }: FiltroComprobantes = {},
  ) {
    const { rows } = await sql<Resumen>`
      SELECT ${RESUMEN} FROM app.comprobante c ${ENLACES}
       WHERE (${texto} = '' OR strpos(lower(${numero('c')}), lower(${texto})) > 0
          OR strpos(lower(unaccent(coalesce(c.cliente_nombre, ''))), lower(unaccent(${texto}))) > 0
          OR c.cliente_doc = ${texto})
         AND (${tipo}::text IS NULL OR c.tipo::text = ${tipo})
         AND (${desde}::date IS NULL OR c.fecha_negocio >= ${desde}::date)
         AND (${hasta}::date IS NULL OR c.fecha_negocio <= ${hasta}::date)
         AND (${medio}::text IS NULL OR EXISTS (
               SELECT 1 FROM app.pago p WHERE p.comprobante_id = c.id AND p.medio::text = ${medio}))
         AND (${estado}::text IS NULL OR c.estado_sunat::text = ${estado}
              OR (${estado} = 'anulado' AND n.id IS NOT NULL))
       ORDER BY c.emitido_en DESC, c.numero DESC LIMIT ${MAXIMO + 1}`.execute(this.base.tx);
    const { rows: hoy } = await sql<Cifras>`
      SELECT (count(*) FILTER (WHERE tipo <> '07'))::int AS ventas,
             (count(*) FILTER (WHERE tipo = '07'))::int AS anuladas,
             coalesce(sum(CASE WHEN tipo = '07' THEN -total ELSE total END), 0)::numeric(12,2)::text AS neto
        FROM app.comprobante WHERE fecha_negocio = app.hoy_lima()`.execute(this.base.tx);
    const { rows: mes } = await sql<Cifras>`
      SELECT (count(*) FILTER (WHERE tipo <> '07'))::int AS ventas,
             (count(*) FILTER (WHERE tipo = '07'))::int AS anuladas,
             coalesce(sum(CASE WHEN tipo = '07' THEN -total ELSE total END), 0)::numeric(12,2)::text AS neto
        FROM app.comprobante
       WHERE fecha_negocio >= date_trunc('month', app.hoy_lima())::date`.execute(this.base.tx);
    return {
      comprobantes: rows.slice(0, MAXIMO),
      hayMas: rows.length > MAXIMO,
      hoy: hoy[0]!,
      mes: mes[0]!,
    };
  }

  async obtener(id: string): Promise<Comprobante> {
    const { rows } = await sql<Omit<Comprobante, 'motivo'> & { motivoCodigo: Motivo | null }>`
      SELECT ${RESUMEN},
             json_build_object('ruc', e.ruc, 'razonSocial', e.razon_social) AS empresa,
             json_build_object('nombre', s.nombre, 'direccion', s.direccion) AS sede,
             (SELECT u.nombre || coalesce(' · ' || u.colegiatura, '')
                FROM app.usuario u JOIN app.usuario_sede us ON us.usuario_id = u.id
               WHERE us.sede_id = c.sede_id AND u.rol = 'director_tecnico' AND u.activo
               ORDER BY u.creado_en LIMIT 1) AS "directorTecnico",
             v.nombre AS vendedor, c.cliente_doc AS "clienteDoc",
             c.motivo_codigo AS "motivoCodigo", c.motivo_detalle AS "motivoDetalle",
             c.op_gravada::text AS "opGravada", c.op_exonerada::text AS "opExonerada",
             c.op_inafecta::text AS "opInafecta", c.igv::text,
             (SELECT trim_scale(tasa * 100)::text FROM catalogo.tasa_igv
               WHERE desde <= c.fecha_negocio ORDER BY desde DESC LIMIT 1) AS "tasaIgv",
             x.costo::numeric(12,2)::text AS costo,
             -- Lo vendido sin IGV menos lo que costaron esos lotes (RN-INV-05).
             (c.total - c.igv - x.costo)::numeric(12,2)::text AS margen,
             x.items
        FROM app.comprobante c ${ENLACES}
        JOIN app.empresa e ON e.id = c.tenant_id
        JOIN app.sede s ON s.id = c.sede_id
        JOIN app.usuario v ON v.id = c.usuario_id
        JOIN LATERAL (
          SELECT coalesce(sum(d.costo), 0) AS costo,
                 json_agg(json_build_object(
                   'descripcion', i.descripcion, 'cantidad', i.cantidad,
                   'precioUnitario', i.precio_unitario::text, 'total', i.total::text,
                   'costo', d.costo::numeric(12,2)::text, 'lotes', d.lotes) ORDER BY i.descripcion) AS items
            FROM app.comprobante_item i
            JOIN LATERAL (
              SELECT coalesce(sum(il.unidades * il.costo_unitario), 0) AS costo,
                     json_agg(json_build_object('numero', l.numero, 'vencimiento', l.vencimiento,
                       'unidades', il.unidades) ORDER BY l.vencimiento, l.numero) AS lotes
                FROM app.comprobante_item_lote il JOIN app.lote l ON l.id = il.lote_id
               WHERE il.item_id = i.id) d ON true
           WHERE i.comprobante_id = c.id) x ON true
       WHERE c.id = ${id}`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: comprobante');
    const { motivoCodigo, ...comprobante } = rows[0];
    return { ...comprobante, motivo: motivoCodigo && MOTIVOS[motivoCodigo] };
  }

  /**
   * Serie de la sede y su siguiente número, sin huecos: la fila queda bloqueada hasta el
   * COMMIT y, si la venta falla, el número no se gasta (RN-VEN-06).
   *
   * @param inicial La letra de la serie, si importa: la nota de una factura (F001) va con
   * una serie que también empieza con F.
   */
  async siguiente(tipo: '01' | '03' | '07', inicial = '') {
    const { rows } = await sql<{ serie: string; numero: number }>`
      SELECT s.serie, app.siguiente_numero(s.serie) AS numero
        FROM (SELECT serie FROM app.serie
               WHERE sede_id = app.sede_actual() AND tipo = ${tipo} AND starts_with(serie, ${inicial})
               ORDER BY serie LIMIT 1) s`.execute(this.base.tx);
    if (!rows[0]) {
      const que = { '01': 'facturas', '03': 'boletas', '07': 'notas de crédito' }[tipo];
      throw new ConflictException(
        cuerpoDeError('SERIE_NO_CONFIGURADA', `Esta sede no tiene serie para emitir ${que}`),
      );
    }
    return rows[0];
  }

  /** Anula la venta completa: el stock vuelve al mismo lote y el dinero sale del turno abierto (RN-VEN-08). */
  async anular(id: string, motivo: Motivo, detalle: string): Promise<Comprobante> {
    const { tx } = this.base;
    const { rows } = await sql<{ tipo: string; serie: string; numero: string; anulado: boolean }>`
      SELECT c.tipo, c.serie, ${numero('c')} AS numero,
             EXISTS (SELECT 1 FROM app.comprobante n WHERE n.referencia_id = c.id AND n.tipo = '07') AS anulado
        FROM app.comprobante c WHERE c.id = ${id} FOR UPDATE`.execute(tx);
    const original = rows[0];
    if (!original) throw new NotFoundException('No existe: comprobante');
    if (original.tipo === '07' || original.anulado) throw yaAnulado();

    const turno = await this.caja.exigirTurno();
    const { serie, numero: correlativo } = await this.siguiente('07', original.serie[0]);
    const { rows: notas } = await sql<{ id: string }>`
      INSERT INTO app.comprobante
        (tenant_id, sede_id, tipo, serie, numero, turno_id, cliente_id, cliente_doc, cliente_nombre,
         op_gravada, op_exonerada, op_inafecta, igv, total, referencia_id, motivo_codigo,
         motivo_detalle, usuario_id)
      SELECT tenant_id, sede_id, '07', ${serie}, ${correlativo}, ${turno.id}, cliente_id, cliente_doc,
             cliente_nombre, op_gravada, op_exonerada, op_inafecta, igv, total, id, ${motivo},
             ${detalle}, app.usuario_actual()
        FROM app.comprobante WHERE id = ${id}
      ON CONFLICT (referencia_id) WHERE tipo = '07' DO NOTHING
      RETURNING id`.execute(tx);
    // Dos personas anulaban la misma venta a la vez.
    if (!notas[0]) throw yaAnulado();
    const notaId = notas[0].id;

    const { rows: items } = await sql<{ id: string }>`
      SELECT id FROM app.comprobante_item WHERE comprobante_id = ${id} ORDER BY producto_id, id
    `.execute(tx);
    for (const item of items) {
      const { rows: copia } = await sql<{ id: string }>`
        INSERT INTO app.comprobante_item
          (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor,
           precio_unitario, afectacion_igv, total)
        SELECT tenant_id, ${notaId}, producto_id, presentacion_id, descripcion, cantidad, factor,
               precio_unitario, afectacion_igv, total
          FROM app.comprobante_item WHERE id = ${item.id} RETURNING id`.execute(tx);
      await sql`
        INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario)
        SELECT tenant_id, ${copia[0]!.id}, lote_id, unidades, costo_unitario
          FROM app.comprobante_item_lote WHERE item_id = ${item.id}`.execute(tx);
    }
    await sql`
      INSERT INTO app.movimiento_inventario
        (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo,
         documento_id, motivo, usuario_id)
      SELECT il.tenant_id, app.sede_actual(), il.lote_id, i.producto_id, 'devolucion_venta', il.unidades,
             il.costo_unitario, 'comprobante', ${notaId}, ${detalle}, app.usuario_actual()
        FROM app.comprobante_item_lote il JOIN app.comprobante_item i ON i.id = il.item_id
       WHERE i.comprobante_id = ${notaId} ORDER BY i.producto_id, il.lote_id`.execute(tx);
    // El dinero devuelto, por el mismo medio: en el arqueo resta (ver Caja.cerrar).
    await sql`
      INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto, referencia)
      SELECT tenant_id, ${notaId}, medio, monto, referencia FROM app.pago WHERE comprobante_id = ${id}
    `.execute(tx);
    await this.bitacora.registrar({
      accion: 'nota_credito',
      entidad: 'comprobante',
      entidadId: notaId,
      detalle: { afecta: original.numero, motivo: MOTIVOS[motivo], detalle },
    });
    return this.obtener(notaId);
  }
}

const yaAnulado = () =>
  new ConflictException(
    cuerpoDeError('COMPROBANTE_ANULADO', 'Ese comprobante ya no se puede anular'),
  );
