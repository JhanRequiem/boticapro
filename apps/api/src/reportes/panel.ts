import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';

export interface Anomalia {
  nivel: 'alta' | 'media' | 'aviso';
  titulo: string;
  detalle: string;
}

/** Lo que pasa en la botica cuando el dueño no está: ventas, caja y lo que se sale de lo normal. */
@Injectable()
export class Panel {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  /** De la sede activa o de todas a la vez (RN-REP-02). Leer varias nunca deja escribir en ellas. */
  leer(todas: boolean) {
    return todas ? this.base.leyendoTodasLasSedes(() => this.calcular()) : this.calcular();
  }

  /** Cada consulta ve las sedes que deja ver la base: por eso ninguna filtra por sede. */
  private async calcular() {
    const { tx } = this.base;
    const { rows: hoy } = await sql`
      SELECT coalesce(sum(venta), 0)::numeric(12,2)::text AS venta,
             (count(*) FILTER (WHERE signo = 1))::int AS comprobantes,
             coalesce(sum(venta) / nullif(count(*) FILTER (WHERE signo = 1), 0), 0)::numeric(12,2)::text AS "ticketPromedio",
             coalesce(sum(venta - igv - costo), 0)::numeric(12,2)::text AS margen
        FROM app.v_venta WHERE fecha_negocio = app.hoy_lima()`.execute(tx);
    // Días ya cerrados contra los siete anteriores: hoy va por la mitad y haría ver una caída falsa.
    const { rows: semana } = await sql`
      SELECT coalesce(sum(venta) FILTER (WHERE hace <= 7), 0)::numeric(12,2)::text AS venta,
             coalesce(sum(venta) FILTER (WHERE hace > 7), 0)::numeric(12,2)::text AS anterior
        FROM (SELECT venta, app.hoy_lima() - fecha_negocio AS hace FROM app.v_venta
               WHERE fecha_negocio BETWEEN app.hoy_lima() - 14 AND app.hoy_lima() - 1) v`.execute(
      tx,
    );
    const { rows: dias } = await sql`
      SELECT d.dia::date::text AS dia,
             (SELECT coalesce(sum(venta), 0)::numeric(12,2)::text FROM app.v_venta WHERE fecha_negocio = d.dia::date) AS venta
        FROM generate_series(app.hoy_lima() - 6, app.hoy_lima(), interval '1 day') d(dia) ORDER BY 1`.execute(
      tx,
    );
    const { rows: horas } = await sql`
      SELECT extract(hour FROM emitido_en AT TIME ZONE 'America/Lima')::int AS hora,
             sum(venta)::numeric(12,2)::text AS venta, count(*)::int AS comprobantes
        FROM app.v_venta WHERE signo = 1 AND fecha_negocio > app.hoy_lima() - 30
       GROUP BY 1 ORDER BY 1`.execute(tx);
    const { rows: sedes } = await sql`
      SELECT s.id, s.nombre, s.id = app.sede_actual() AS activa,
             coalesce(v.hoy, 0)::numeric(12,2)::text AS hoy, coalesce(v.mes, 0)::numeric(12,2)::text AS mes,
             coalesce(v.margen, 0)::numeric(12,2)::text AS margen,
             (SELECT coalesce(sum(l.stock * l.costo_unitario), 0)::numeric(14,2)::text FROM app.lote l
               WHERE l.sede_id = s.id AND l.stock > 0) AS valorizado,
             EXISTS (SELECT 1 FROM app.turno_caja t WHERE t.sede_id = s.id AND t.estado = 'abierto') AS "cajaAbierta"
        FROM app.sede s LEFT JOIN (
             SELECT sede_id, sum(venta) FILTER (WHERE fecha_negocio = app.hoy_lima()) AS hoy, sum(venta) AS mes,
                    sum(venta - igv - costo) AS margen
               FROM app.v_venta WHERE fecha_negocio > app.hoy_lima() - 30 GROUP BY sede_id) v ON v.sede_id = s.id
       WHERE s.activa AND s.id = ANY (app.sedes_visibles()) ORDER BY s.nombre`.execute(tx);
    const personas = await this.arqueos();
    const riesgo = await this.porVencer();
    return {
      hoy: hoy[0]!,
      semana: semana[0]!,
      dias,
      horas,
      sedes,
      riesgo,
      arqueos: personas,
      anomalias: await this.anomalias(personas, riesgo),
    };
  }

  /** Por quien cerró, en 30 días (RN-CAJ-04): una diferencia suelta es un error de vuelto. */
  private async arqueos() {
    const { rows } = await sql<Arqueo>`
      SELECT u.nombre, count(*)::int AS cierres,
             (count(*) FILTER (WHERE a.diferencia < 0))::int AS faltantes,
             (count(*) FILTER (WHERE a.descuadra))::int AS "conDiferencia",
             sum(a.diferencia)::numeric(12,2)::text AS diferencia
        FROM app.turno_caja t JOIN app.usuario u ON u.id = t.cerrado_por
        JOIN LATERAL (SELECT sum(l.diferencia) AS diferencia, bool_or(l.diferencia <> 0) AS descuadra
                        FROM app.arqueo_linea l WHERE l.turno_id = t.id) a ON true
       WHERE t.estado = 'cerrado' AND t.cerrado_en > now() - interval '30 days'
       GROUP BY u.id, u.nombre ORDER BY sum(a.diferencia), u.nombre`.execute(this.base.tx);
    return rows;
  }

  private async porVencer() {
    const { rows } = await sql<{ lotes: number; vencidos: number; valorizado: string }>`
      SELECT (count(*) FILTER (WHERE l.vencimiento >= app.hoy_lima()))::int AS lotes,
             (count(*) FILTER (WHERE l.vencimiento < app.hoy_lima()))::int AS vencidos,
             coalesce(sum(l.stock * l.costo_unitario), 0)::numeric(12,2)::text AS valorizado
        FROM app.lote l JOIN app.sede s ON s.id = l.sede_id
       WHERE l.stock > 0 AND l.vencimiento - app.hoy_lima() <= s.umbral_vencimiento_dias`.execute(
      this.base.tx,
    );
    return rows[0]!;
  }

  private async anomalias(
    personas: Arqueo[],
    riesgo: { lotes: number; vencidos: number; valorizado: string },
  ): Promise<Anomalia[]> {
    const { tx } = this.base;
    const lista: Anomalia[] = [];
    for (const { nombre, faltantes, cierres, diferencia } of personas) {
      if (faltantes < 2 || Number(diferencia) >= 0) continue;
      lista.push({
        nivel: faltantes >= 3 ? 'alta' : 'media',
        titulo: `A ${nombre} le falta dinero seguido`,
        detalle: `${faltantes} de sus ${cierres} cierres del último mes quedaron cortos. En total faltan S/ ${diferencia.replace('-', '')}.`,
      });
    }

    const { rows: anulan } = await sql<{
      nombre: string;
      suyas: number;
      todas: number;
      monto: string;
    }>`
      SELECT u.nombre, count(*)::int AS suyas, sum(count(*)) OVER ()::int AS todas, (-sum(v.venta))::numeric(12,2)::text AS monto
        FROM app.v_venta v JOIN app.usuario u ON u.id = v.usuario_id
       WHERE v.signo = -1 AND v.fecha_negocio > app.hoy_lima() - 30
       GROUP BY u.id, u.nombre ORDER BY count(*) DESC, u.nombre LIMIT 1`.execute(tx);
    const [mayor] = anulan;
    // Con menos de cuatro no hay patrón. Más de la mitad en una sola persona, sí.
    if (mayor && mayor.todas >= 4 && mayor.suyas * 2 > mayor.todas) {
      lista.push({
        nivel: 'media',
        titulo: `${mayor.nombre} concentra las anulaciones`,
        detalle: `Hizo ${mayor.suyas} de las ${mayor.todas} del último mes, por S/ ${mayor.monto}. Revisa los motivos en Comprobantes.`,
      });
    }

    const { rows: ajustes } = await sql<{ productos: number; unidades: number; perdida: string }>`
      SELECT count(DISTINCT producto_id)::int AS productos, coalesce(-sum(cantidad), 0)::int AS unidades,
             coalesce(-sum(cantidad * costo_unitario), 0)::numeric(12,2)::text AS perdida
        FROM app.movimiento_inventario
       WHERE tipo = 'ajuste_conteo' AND cantidad < 0 AND creado_en > now() - interval '30 days'`.execute(
      tx,
    );
    const { productos, unidades, perdida } = ajustes[0]!;
    if (productos > 0) {
      lista.push({
        nivel: 'media',
        titulo: 'El conteo encontró menos de lo que debía haber',
        detalle: `Faltaron ${unidades} unidades de ${productos === 1 ? '1 producto' : `${productos} productos`} en el último mes: S/ ${perdida} al costo.`,
      });
    }
    if (riesgo.lotes + riesgo.vencidos > 0) {
      lista.push({
        nivel: riesgo.vencidos > 0 ? 'media' : 'aviso',
        titulo: 'Mercadería vencida o por vencer',
        detalle: `${riesgo.vencidos} ${riesgo.vencidos === 1 ? 'lote vencido' : 'lotes vencidos'} y ${riesgo.lotes} por vencer: S/ ${riesgo.valorizado} al costo. Conviene gestionar el canje.`,
      });
    }
    const orden = { alta: 0, media: 1, aviso: 2 };
    return lista.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  }
}

interface Arqueo {
  nombre: string;
  cierres: number;
  faltantes: number;
  conDiferencia: number;
  diferencia: string;
}
