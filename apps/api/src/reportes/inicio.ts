import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { permisosDe } from '../plataforma/permisos.js';
import type { Sesion } from '../plataforma/sesiones.js';

export interface Pendiente {
  urgencia: 'urgente' | 'esta_semana' | 'cuando_pueda';
  titulo: string;
  detalle: string;
  /** La pantalla donde se resuelve. */
  vista: string;
}

/** El día de un vistazo: lo vendido y lo que hay que resolver, por lo que cuesta dejarlo pasar. */
@Injectable()
export class Inicio {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  /**
   * No dice cuánto efectivo debería haber en la caja: quien la cierra lo vería antes de
   * contar, y el arqueo es a ciegas (RN-CAJ-02).
   */
  async resumen(quien: Sesion) {
    const { rows: hoy } = await sql`
      SELECT coalesce(sum(venta), 0)::numeric(12,2)::text AS venta,
             (count(*) FILTER (WHERE signo = 1))::int AS comprobantes,
             coalesce(sum(venta) / nullif(count(*) FILTER (WHERE signo = 1), 0), 0)::numeric(12,2)::text AS "ticketPromedio",
             coalesce(sum(venta - igv - costo), 0)::numeric(12,2)::text AS margen
        FROM app.v_venta WHERE fecha_negocio = app.hoy_lima()`.execute(this.base.tx);
    const { rows: avisos } = await sql`
      SELECT titulo, cuerpo, publicado_en AS "publicadoEn" FROM app.mis_comunicados()`.execute(
      this.base.tx,
    );
    return {
      hoy: hoy[0]!,
      pendientes: await this.pendientes(quien),
      avisos,
      hitos: permisosDe(quien).has('configurar') ? await this.puestaEnMarcha(quien) : null,
    };
  }

  /** Lo que le falta a una botica nueva para operar: hechos de su cuenta, no casillas (doc 08). */
  private async puestaEnMarcha({ modulos }: Sesion) {
    const { rows } = await sql<{ hitos: Record<string, string | null> }>`
      SELECT app.puesta_en_marcha() AS hitos`.execute(this.base.tx);
    const { hitos } = rows[0]!;
    for (const modulo of ['temperatura', 'observatorio']) {
      if (!modulos.includes(modulo)) delete hitos[modulo];
    }
    return hitos;
  }

  private async pendientes(quien: Sesion): Promise<Pendiente[]> {
    const permisos = permisosDe(quien);
    const { rows } = await sql<Cuentas>`
      SELECT (SELECT count(*) FROM app.lote l WHERE l.stock > 0 AND l.vencimiento < app.hoy_lima())::int AS vencidos,
             (SELECT count(*) FROM app.lote l JOIN app.sede s ON s.id = l.sede_id WHERE l.stock > 0
                 AND l.vencimiento - app.hoy_lima() BETWEEN 0 AND s.umbral_vencimiento_dias)::int AS "porVencer",
             (SELECT count(*) FROM app.traslado WHERE sede_destino_id = app.sede_actual()
                 AND recibido_en IS NULL)::int AS "trasladosPorRecibir",
             (SELECT count(*) FROM app.encargo WHERE estado = 'llego')::int AS "encargosPorAvisar",
             (SELECT count(*) FROM app.comprobante WHERE estado_sunat = 'rechazado')::int AS rechazados,
             (SELECT count(DISTINCT recepcion_id) FROM app.recepcion_item i JOIN app.recepcion r ON r.id = i.recepcion_id
               WHERE i.lote_id IS NULL)::int AS "enRevision",
             (SELECT count(*) FROM app.producto_sede ps WHERE ps.punto_reposicion > 0
                 AND ps.punto_reposicion >= coalesce((SELECT sum(l.stock) FROM app.lote l
                       WHERE l.producto_id = ps.producto_id AND l.sede_id = ps.sede_id
                         AND l.vencimiento >= app.hoy_lima()), 0))::int AS "porReponer",
             (SELECT count(*) FROM app.documento_proveedor d WHERE d.tipo <> 'nota_credito'
                 AND d.vence_el <= app.hoy_lima() + 7
                 AND d.monto > coalesce((SELECT sum(g.monto) FROM app.pago_proveedor g
                                          WHERE g.documento_id = d.id), 0))::int AS "porPagar",
             (SELECT count(*) FROM app.v_semaforo_genericos WHERE faltan > 0)::int AS "sinTreinta",
             (SELECT count(*) FROM app.ambiente a WHERE NOT EXISTS (
                SELECT 1 FROM app.registro_ambiental r WHERE r.ambiente_id = a.id
                   AND (r.tomado_en AT TIME ZONE 'America/Lima')::date = app.hoy_lima()))::int AS "sinTemperatura"
    `.execute(this.base.tx);
    const n = rows[0]!;
    const lista: (Pendiente & { cuantos: number; si: boolean })[] = [
      {
        cuantos: n.vencidos,
        si: permisos.has('ver_inventario'),
        urgencia: 'urgente',
        titulo: `${plural(n.vencidos, 'lote vencido', 'lotes vencidos')} en estante`,
        detalle: 'No se pueden vender. Sepáralos y gestiona el canje con la droguería.',
        vista: 'inventario',
      },
      {
        cuantos: n.rechazados,
        si: true,
        urgencia: 'urgente',
        titulo: `${plural(n.rechazados, 'comprobante rechazado', 'comprobantes rechazados')} por SUNAT`,
        detalle: 'Revisa el motivo en cada comprobante.',
        vista: 'comprobantes',
      },
      {
        cuantos: n.sinTemperatura,
        si: permisos.has('temperatura'),
        urgencia: 'urgente',
        titulo: `Falta la temperatura de hoy en ${plural(n.sinTemperatura, 'ambiente', 'ambientes')}`,
        detalle: 'Un día sin registro queda como hueco en la bitácora.',
        vista: 'temperatura',
      },
      {
        cuantos: n.sinTreinta,
        si: permisos.has('cumplimiento'),
        urgencia: 'urgente',
        titulo: `${plural(n.sinTreinta, 'principio activo', 'principios activos')} por debajo del 30 %`,
        detalle: 'Se corrige comprando genérico.',
        vista: 'genericos',
      },
      {
        cuantos: n.porPagar,
        si: permisos.has('costos'),
        urgencia: 'urgente',
        titulo: `${plural(n.porPagar, 'documento por pagar', 'documentos por pagar')} esta semana`,
        detalle: 'Facturas y letras de droguerías vencidas o que vencen en 7 días.',
        vista: 'cuentaspagar',
      },
      {
        cuantos: n.encargosPorAvisar,
        si: true,
        urgencia: 'esta_semana',
        titulo: `${plural(n.encargosPorAvisar, 'encargo llegó', 'encargos llegaron')}: falta avisar`,
        detalle: 'Escríbele al cliente para que pase a recogerlo.',
        vista: 'encargos',
      },
      {
        cuantos: n.trasladosPorRecibir,
        si: permisos.has('editar_inventario'),
        urgencia: 'esta_semana',
        titulo: `${plural(n.trasladosPorRecibir, 'traslado', 'traslados')} por recibir`,
        detalle: 'Viene de otra sede y no se vende hasta que lo recibas.',
        vista: 'traslados',
      },
      {
        cuantos: n.enRevision,
        si: permisos.has('costos'),
        urgencia: 'esta_semana',
        titulo: `${plural(n.enRevision, 'recepción', 'recepciones')} con líneas por revisar`,
        detalle: 'Esa mercadería todavía no está en el inventario.',
        vista: 'compras',
      },
      {
        cuantos: n.porVencer,
        si: permisos.has('ver_inventario'),
        urgencia: 'esta_semana',
        titulo: `${plural(n.porVencer, 'lote por vencer', 'lotes por vencer')}`,
        detalle: 'Todavía se venden, y salen primero.',
        vista: 'inventario',
      },
      {
        cuantos: n.porReponer,
        si: permisos.has('costos'),
        urgencia: 'cuando_pueda',
        titulo: `${plural(n.porReponer, 'producto', 'productos')} por reponer`,
        detalle: 'Llegaron a su punto de reposición.',
        vista: 'compras',
      },
    ];
    return (
      lista
        // Cada pantalla se llama como su módulo: lo que el plan no trae, no se pide.
        .filter(({ cuantos, si, vista }) => si && cuantos > 0 && quien.modulos.includes(vista))
        .map(({ urgencia, titulo, detalle, vista }) => ({ urgencia, titulo, detalle, vista }))
    );
  }
}

interface Cuentas {
  vencidos: number;
  porVencer: number;
  trasladosPorRecibir: number;
  encargosPorAvisar: number;
  rechazados: number;
  enRevision: number;
  porReponer: number;
  porPagar: number;
  sinTreinta: number;
  sinTemperatura: number;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
