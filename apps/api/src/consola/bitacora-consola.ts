import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseConsola } from './base-consola.js';

export type AccionConsola =
  | 'alta_cuenta'
  | 'cambio_plan'
  | 'cambio_estado'
  | 'acceso_soporte'
  | 'reintento_cobro'
  | 'cobro_fallido'
  | 'suspension'
  | 'operador'
  | 'comunicado'
  | 'publicacion_catalogo';

/** Todo lo que el proveedor hace sobre una cuenta. Solo se agrega. */
@Injectable()
export class BitacoraConsola {
  constructor(@Inject(BaseConsola) private readonly base: BaseConsola) {}

  /** Sin operador, lo hizo el sistema. */
  async anotar(
    accion: AccionConsola,
    tenantId: string | null,
    detalle: string,
    operadorId: string | null = null,
  ): Promise<void> {
    await sql`
      INSERT INTO consola.bitacora (operador_id, accion, tenant_id, detalle)
      VALUES (${operadorId}, ${accion}, ${tenantId}, ${detalle})`.execute(this.base.tx);
  }

  async ver() {
    const { rows } = await sql`
      SELECT b.id::text, b.creado_en AS "creadoEn", coalesce(o.nombre, 'Sistema') AS operador, b.accion, b.detalle,
             consola.botica_uso(b.tenant_id)->>'nombre' AS cuenta
        FROM consola.bitacora b LEFT JOIN consola.operador o ON o.id = b.operador_id
       ORDER BY b.id DESC LIMIT 200`.execute(this.base.tx);
    const { rows: accesos } = await sql`
      SELECT a.id, a.inicio, a.usado_en AS "usadoEn", a.fin, a.motivo, a.detalle, o.nombre AS operador,
             consola.botica_uso(a.tenant_id)->>'nombre' AS cuenta,
             a.fin IS NULL AND now() < coalesce(a.usado_en + interval '1 hour', a.pase_vence) AS abierto
        FROM consola.acceso_soporte a JOIN consola.operador o ON o.id = a.operador_id
       ORDER BY a.inicio DESC LIMIT 100`.execute(this.base.tx);
    return { asientos: rows, accesos };
  }
}
