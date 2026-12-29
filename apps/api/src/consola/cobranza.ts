import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { datosInvalidos } from '../plataforma/leer.js';
import { BaseConsola } from './base-consola.js';
import { BitacoraConsola } from './bitacora-consola.js';
import { PASARELA, type Pasarela } from './pasarela.js';

/**
 * Contados desde que se creó el cobro: se reintenta al día 1, al 3 y al 7; al 10 se suspende.
 * Van por días y no por intentos: reintentar a mano no adelanta la suspensión.
 */
const REINTENTOS = [1, 3, 7, 10];
const HOY = sql`(now() AT TIME ZONE 'America/Lima')::date`;
const PERIODO = sql`to_char(${HOY}, 'YYYYMM')`;

/** Lo que paga cada cuenta: por sede en Cadena (mínimo tres), fijo en los demás planes. */
const MONTO = sql`p.precio * CASE WHEN p.por_sede
  THEN greatest(p.min_sedes, (consola.botica_uso(c.tenant_id)->>'sedes')::int) ELSE 1 END`;

interface Pendiente {
  id: string;
  tenantId: string;
  monto: string;
  intentos: number;
  /** Desde que se creó el cobro. */
  dias: number;
  token: string | null;
}

@Injectable()
export class Cobranza {
  constructor(
    @Inject(BaseConsola) private readonly base: BaseConsola,
    @Inject(BitacoraConsola) private readonly bitacora: BitacoraConsola,
    @Inject(PASARELA) private readonly pasarela: Pasarela | null,
  ) {}

  async ver() {
    const { rows: cobros } = await sql`
      SELECT k.id, k.periodo, k.monto::text, k.estado, k.intentos, k.razon, k.pagado_en AS "pagadoEn",
             k.proximo_intento_el::text AS "proximoIntento", k.referencia, k.tenant_id AS "tenantId",
             consola.botica_uso(k.tenant_id)->>'nombre' AS cuenta, p.nombre AS plan
        FROM consola.cobro k JOIN consola.cuenta c ON c.tenant_id = k.tenant_id JOIN consola.plan p ON p.codigo = c.plan_codigo
       ORDER BY k.periodo DESC, k.creado_en DESC LIMIT 200`.execute(this.base.tx);
    const { rows: tarjetas } = await sql`
      SELECT * FROM (
        SELECT DISTINCT ON (m.tenant_id) consola.botica_uso(m.tenant_id)->>'nombre' AS cuenta, m.marca, m.ultimos4,
               m.vence_mes AS "venceMes", m.vence_anio AS "venceAnio"
          FROM consola.medio_pago m ORDER BY m.tenant_id, m.creado_en DESC) t
       WHERE make_date("venceAnio", "venceMes", 1) < ${HOY} + 60`.execute(this.base.tx);
    return { cobros, tarjetasPorVencer: tarjetas };
  }

  /**
   * Lo hace el sistema cada hora: crea el cobro del mes de cada cuenta de pago e intenta los que
   * tocan hoy. Correrlo dos veces no cobra dos veces: hay un cobro por cuenta y periodo.
   */
  async cobrarLoDeHoy(): Promise<{ pagados: number; fallidos: number }> {
    // Quien dejó su tarjeta durante la prueba empieza a pagar cuando termina.
    await sql`
      UPDATE consola.cuenta c SET estado = 'activa' WHERE estado = 'prueba' AND prueba_hasta < ${HOY}
         AND EXISTS (SELECT 1 FROM consola.medio_pago m WHERE m.tenant_id = c.tenant_id)`.execute(
      this.base.tx,
    );
    await sql`
      INSERT INTO consola.cobro (tenant_id, periodo, monto, estado, proximo_intento_el)
      SELECT c.tenant_id, ${PERIODO}, ${MONTO}, 'pendiente', ${HOY}
        FROM consola.cuenta c JOIN consola.plan p ON p.codigo = c.plan_codigo
       WHERE c.estado IN ('activa', 'morosa')
      ON CONFLICT (tenant_id, periodo) DO NOTHING`.execute(this.base.tx);
    const { rows } = await this.pendientes(sql`k.proximo_intento_el <= ${HOY}`);
    const cuenta = { pagados: 0, fallidos: 0 };
    for (const cobro of rows) cuenta[(await this.intentar(cobro)) ? 'pagados' : 'fallidos']++;
    return cuenta;
  }

  async reintentar(id: string, operadorId: string): Promise<{ pagado: boolean }> {
    const { rows } = await this.pendientes(sql`k.id = ${id}`);
    if (!rows[0])
      throw new NotFoundException('Ese cobro ya está pagado, o la cuenta está cancelada');
    if (!rows[0].token) throw datosInvalidos('La botica todavía no registró una tarjeta');
    const pagado = await this.intentar(rows[0]);
    await this.bitacora.anotar(
      'reintento_cobro',
      rows[0].tenantId,
      pagado ? 'Pagado' : 'Rechazado',
      operadorId,
    );
    return { pagado };
  }

  private pendientes(filtro: ReturnType<typeof sql>) {
    return sql<Pendiente>`
      SELECT k.id, k.tenant_id AS "tenantId", k.monto::text, k.intentos,
             ${HOY} - (k.creado_en AT TIME ZONE 'America/Lima')::date AS dias,
             (SELECT m.token_pasarela FROM consola.medio_pago m WHERE m.tenant_id = k.tenant_id
               ORDER BY m.creado_en DESC LIMIT 1) AS token
        FROM consola.cobro k JOIN consola.cuenta c ON c.tenant_id = k.tenant_id
       WHERE k.estado <> 'pagado' AND c.estado NOT IN ('cancelada', 'prueba') AND ${filtro}
         FOR UPDATE OF k SKIP LOCKED`.execute(this.base.tx);
  }

  private async intentar({
    id,
    tenantId,
    monto,
    intentos,
    dias,
    token,
  }: Pendiente): Promise<boolean> {
    if (!this.pasarela) return false; // sin pasarela contratada, los cobros esperan
    const resultado = token
      ? await this.pasarela.cobrar(token, monto, `${id}-${intentos}`)
      : { pagado: false as const, razon: 'Sin tarjeta registrada' };
    if (resultado.pagado) {
      await sql`
        UPDATE consola.cobro SET estado = 'pagado', intentos = intentos + 1, razon = NULL, pagado_en = now(),
               ultimo_intento_en = now(), proximo_intento_el = NULL, referencia = ${resultado.referencia}
         WHERE id = ${id}`.execute(this.base.tx);
      // Vuelve a operar solo si no debe otro mes.
      await sql`
        UPDATE consola.cuenta c SET estado = 'activa'
         WHERE tenant_id = ${tenantId} AND estado IN ('morosa', 'suspendida')
           AND NOT EXISTS (SELECT 1 FROM consola.cobro k WHERE k.tenant_id = c.tenant_id AND k.estado IN ('fallido', 'reintento'))
      `.execute(this.base.tx);
      return true;
    }
    const proximo = REINTENTOS.find((dia) => dia > dias);
    const suspender = proximo === undefined;
    await sql`
      UPDATE consola.cobro SET estado = ${suspender ? 'fallido' : 'reintento'}, intentos = intentos + 1,
             razon = ${resultado.razon}, ultimo_intento_en = now(),
             proximo_intento_el = ${suspender ? null : sql`${HOY} + ${proximo - dias}::integer`}
       WHERE id = ${id}`.execute(this.base.tx);
    await sql`
      UPDATE consola.cuenta SET estado = ${suspender ? 'suspendida' : 'morosa'}
       WHERE tenant_id = ${tenantId} AND estado IN ('activa', 'morosa')`.execute(this.base.tx);
    await this.bitacora.anotar(
      suspender ? 'suspension' : 'cobro_fallido',
      tenantId,
      resultado.razon,
    );
    return false;
  }
}
