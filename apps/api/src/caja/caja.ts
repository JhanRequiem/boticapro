import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { aMonto, decimal } from '@boticapro/dominio';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';

/** Lo que se cuenta al cerrar. El crédito no: no hay dinero que contar. */
export const MEDIOS_DE_ARQUEO = ['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia'] as const;
type Medio = (typeof MEDIOS_DE_ARQUEO)[number];
export type Declarado = Record<Medio, string>;

export interface Turno {
  id: string;
  caja: string;
  montoInicial: string;
  abiertoPor: string;
  abiertoEn: string;
  egresos: { motivo: string; monto: string; usuario: string }[];
}

export interface Cierre {
  lineas: { medio: Medio; esperado: string; declarado: string; diferencia: string }[];
  diferencia: string;
}

/** Turnos de la caja de la sede activa: apertura, egresos y cierre a ciegas. */
@Injectable()
export class Caja {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Nunca incluye lo esperado: el arqueo es a ciegas (RN-CAJ-02). */
  async turno(): Promise<Turno | null> {
    const { rows } = await sql<Turno>`
      SELECT t.id, t.caja, t.monto_inicial::text AS "montoInicial", u.nombre AS "abiertoPor",
             t.abierto_en AS "abiertoEn",
             (SELECT coalesce(json_agg(json_build_object(
                       'motivo', e.motivo, 'monto', e.monto::text, 'usuario', q.nombre)
                     ORDER BY e.creado_en), '[]')
                FROM app.egreso_caja e JOIN app.usuario q ON q.id = e.usuario_id
               WHERE e.turno_id = t.id) AS egresos
        FROM app.turno_caja t JOIN app.usuario u ON u.id = t.abierto_por
       WHERE t.estado = 'abierto' AND t.sede_id = app.sede_actual()`.execute(this.base.tx);
    return rows[0] ?? null;
  }

  async abrir(montoInicial: string): Promise<Turno | null> {
    // Una sola orden: dos aperturas a la vez no dejan dos turnos (RN-CAJ-01).
    const { rows } = await sql`
      INSERT INTO app.turno_caja (tenant_id, sede_id, monto_inicial, abierto_por)
      VALUES (app.tenant_actual(), app.sede_actual(), ${montoInicial}, app.usuario_actual())
      ON CONFLICT (sede_id, caja) WHERE estado = 'abierto' DO NOTHING
      RETURNING id`.execute(this.base.tx);
    if (rows.length === 0) {
      throw new ConflictException(
        cuerpoDeError('TURNO_ABIERTO', 'La caja ya tiene un turno abierto. Ciérralo primero'),
      );
    }
    return this.turno();
  }

  /**
   * El turno que recibe un cobro, un egreso o una devolución. Queda retenido hasta el
   * COMMIT: el cierre espera a que terminen y nada entra a un turno ya cerrado.
   */
  async exigirTurno(modo: 'usar' | 'cerrar' = 'usar'): Promise<{ id: string; inicial: string }> {
    const { rows } = await sql<{ id: string; inicial: string }>`
      SELECT id, monto_inicial::text AS inicial FROM app.turno_caja
       WHERE estado = 'abierto' AND sede_id = app.sede_actual()
       ${modo === 'usar' ? sql`FOR SHARE` : sql`FOR UPDATE`}`.execute(this.base.tx);
    if (!rows[0]) {
      throw new ConflictException(
        cuerpoDeError('TURNO_CERRADO', 'La caja está cerrada. Abre el turno con su monto inicial'),
      );
    }
    return rows[0];
  }

  async registrarEgreso(monto: string, motivo: string): Promise<Turno | null> {
    const { id } = await this.exigirTurno();
    await sql`
      INSERT INTO app.egreso_caja (tenant_id, sede_id, turno_id, monto, motivo, usuario_id)
      VALUES (app.tenant_actual(), app.sede_actual(), ${id}, ${monto}, ${motivo}, app.usuario_actual())
    `.execute(this.base.tx);
    return this.turno();
  }

  /** Recibe lo contado y recién entonces calcula lo esperado (RN-CAJ-02). */
  async cerrar(declarado: Declarado): Promise<Cierre> {
    const turno = await this.exigirTurno('cerrar');
    // Los pagos de una nota de crédito son dinero que se devolvió: restan. Así la venta
    // anulada no suma, y si era de otro turno descuenta del que entregó el dinero.
    const { rows } = await sql<{ medio: Medio; monto: string }>`
      SELECT p.medio, sum(CASE WHEN c.tipo = '07' THEN -p.monto ELSE p.monto END)::text AS monto
        FROM app.pago p JOIN app.comprobante c ON c.id = p.comprobante_id
       WHERE c.turno_id = ${turno.id} GROUP BY p.medio`.execute(this.base.tx);
    // Lo que los clientes abonaron de su crédito también está en la caja (RN-CLI-04).
    const { rows: abonos } = await sql<{ medio: Medio; monto: string }>`
      SELECT medio, sum(monto)::text AS monto FROM app.abono_cliente
       WHERE turno_id = ${turno.id} GROUP BY medio`.execute(this.base.tx);
    const { rows: egresos } = await sql<{ monto: string }>`
      SELECT coalesce(sum(monto), 0)::text AS monto FROM app.egreso_caja WHERE turno_id = ${turno.id}
    `.execute(this.base.tx);

    let total = decimal('0');
    const lineas: Cierre['lineas'] = [];
    for (const medio of MEDIOS_DE_ARQUEO) {
      const de = (filas: typeof rows) =>
        decimal(filas.find((fila) => fila.medio === medio)?.monto ?? '0');
      let esperado = de(rows).plus(de(abonos));
      if (medio === 'efectivo') {
        esperado = esperado.plus(decimal(turno.inicial)).minus(decimal(egresos[0]!.monto));
      }
      const contado = decimal(declarado[medio]);
      const diferencia = contado.minus(esperado);
      total = total.plus(diferencia);
      lineas.push({
        medio,
        esperado: aMonto(esperado),
        declarado: aMonto(contado),
        diferencia: aMonto(diferencia),
      });
      await sql`
        INSERT INTO app.arqueo_linea (turno_id, tenant_id, medio, esperado, declarado)
        VALUES (${turno.id}, app.tenant_actual(), ${medio}, ${aMonto(esperado)}, ${aMonto(contado)})
      `.execute(this.base.tx);
    }
    await sql`
      UPDATE app.turno_caja
         SET estado = 'cerrado', cerrado_por = app.usuario_actual(), cerrado_en = now()
       WHERE id = ${turno.id}`.execute(this.base.tx);

    const descuadre = lineas.filter(({ diferencia }) => !decimal(diferencia).isZero());
    if (descuadre.length > 0) {
      await this.bitacora.registrar({
        accion: 'cierre_con_diferencia',
        entidad: 'turno_caja',
        entidadId: turno.id,
        detalle: { diferencia: aMonto(total), lineas: descuadre },
      });
    }
    return { lineas, diferencia: aMonto(total) };
  }

  /** Diferencias acumuladas de los últimos 30 días, por quien cerró (RN-CAJ-04). */
  async diferencias() {
    const { rows } = await sql<{
      nombre: string;
      cierres: number;
      conDiferencia: number;
      diferencia: string;
    }>`
      SELECT u.nombre, count(*)::int AS cierres,
             (count(*) FILTER (WHERE a.descuadra))::int AS "conDiferencia",
             sum(a.diferencia)::text AS diferencia
        FROM app.turno_caja t
        JOIN app.usuario u ON u.id = t.cerrado_por
        JOIN LATERAL (SELECT sum(l.diferencia) AS diferencia, bool_or(l.diferencia <> 0) AS descuadra
                        FROM app.arqueo_linea l WHERE l.turno_id = t.id) a ON true
       WHERE t.estado = 'cerrado' AND t.sede_id = app.sede_actual()
         AND t.cerrado_en > now() - interval '30 days'
       GROUP BY u.id, u.nombre ORDER BY sum(a.diferencia), u.nombre`.execute(this.base.tx);
    return { personas: rows };
  }
}
