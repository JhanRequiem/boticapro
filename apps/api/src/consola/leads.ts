import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { BaseConsola } from './base-consola.js';

export type Formulario =
  'demo' | 'prueba' | 'recurso' | 'contacto' | 'chat' | 'prospeccion' | 'canal';
export const ETAPAS = [
  'suscriptor',
  'nuevo',
  'contactado',
  'demo_agendada',
  'demo_hecha',
  'prueba',
  'propuesta',
  'ganado',
  'perdido',
] as const;
export type Etapa = (typeof ETAPAS)[number];

export interface DatosLead {
  formulario: Formulario;
  nombre: string;
  correo: string | null;
  whatsapp: string | null;
  botica: string | null;
  ruc: string | null;
  distrito: string | null;
  sedes: number | null;
  sistemaActual: string | null;
  mensaje: string | null;
  cargo: string | null;
  recurso: string | null;
  consiente: boolean;
  origen: {
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    paginaEntrada: string | null;
    referente: string | null;
  };
}

/** Doc 11 §5: cuántas sedes, si pidió demo o prueba y si le importa el cumplimiento. */
export function puntajeDe(d: DatosLead): number {
  return (
    Math.min(d.sedes ?? 1, 5) * 10 +
    (d.formulario === 'demo' ? 30 : d.formulario === 'prueba' ? 40 : 0) +
    (/cumplimiento|inspeccion|controlados|genericos/.test(
      `${d.origen.paginaEntrada ?? ''} ${d.origen.utmCampaign ?? ''}`,
    )
      ? 15
      : 0) +
    (d.whatsapp ? 5 : 0)
  );
}

const LEAD = sql`
  l.id, l.nombre, l.correo, l.whatsapp, l.botica, l.ruc, l.distrito, l.sedes, l.sistema_actual AS "sistemaActual",
  l.formulario, l.etapa, l.motivo_perdida AS "motivoPerdida", l.puntaje, l.utm_source AS "utmSource",
  l.utm_medium AS "utmMedium", l.utm_campaign AS "utmCampaign", l.pagina_entrada AS "paginaEntrada", l.referente,
  l.consiente_comunicaciones AS consiente, l.proximo_paso_el::text AS "proximoPaso", l.tenant_id AS "tenantId",
  l.creado_en AS "creadoEn", l.etapa_desde AS "etapaDesde", l.mensaje, l.cargo, l.recurso, o.nombre AS responsable,
  l.responsable_id AS "responsableId"`;

/** El CRM comercial: todo contacto entra por aquí, venga del sitio o lo escriba un operador (doc 11 §5). */
@Injectable()
export class Leads {
  constructor(@Inject(BaseConsola) private readonly base: BaseConsola) {}

  /** Le toca a quien tiene menos contactos abiertos, y se le avisa (CS-03). */
  async crear(d: DatosLead, tenantId: string | null = null): Promise<{ id: string }> {
    const etapa: Etapa =
      d.formulario === 'recurso' ? 'suscriptor' : d.formulario === 'prueba' ? 'prueba' : 'nuevo';
    const { rows } = await sql<{ id: string; responsable: string | null }>`
      INSERT INTO consola.lead (nombre, correo, whatsapp, botica, ruc, distrito, sedes, sistema_actual, formulario, etapa,
        puntaje, utm_source, utm_medium, utm_campaign, pagina_entrada, referente, consiente_comunicaciones, consentimiento_en,
        mensaje, cargo, recurso, tenant_id, responsable_id)
      VALUES (${d.nombre}, ${d.correo}, ${d.whatsapp}, ${d.botica}, ${d.ruc}, ${d.distrito}, ${d.sedes}, ${d.sistemaActual},
        ${d.formulario}, ${etapa}, ${puntajeDe(d)}, ${d.origen.utmSource}, ${d.origen.utmMedium}, ${d.origen.utmCampaign},
        ${d.origen.paginaEntrada}, ${d.origen.referente}, ${d.consiente}, CASE WHEN ${d.consiente} THEN now() END,
        ${d.mensaje}, ${d.cargo}, ${d.recurso}, ${tenantId},
        (SELECT o.id FROM consola.operador o WHERE o.activo AND o.rol IN ('comercial', 'administrador')
          ORDER BY o.rol = 'comercial' DESC, (SELECT count(*) FROM consola.lead l WHERE l.responsable_id = o.id
                    AND l.etapa NOT IN ('ganado', 'perdido')), o.nombre LIMIT 1))
      RETURNING id, responsable_id AS responsable`.execute(this.base.tx);
    const { id, responsable } = rows[0]!;
    if (responsable) {
      await sql`
        INSERT INTO consola.aviso (operador_id, lead_id, texto)
        VALUES (${responsable}, ${id}, ${`Contacto nuevo: ${d.botica ?? d.nombre}`})`.execute(
        this.base.tx,
      );
    }
    return { id };
  }

  async tablero() {
    const { rows: leads } = await sql`
      SELECT ${LEAD} FROM consola.lead l LEFT JOIN consola.operador o ON o.id = l.responsable_id
       WHERE l.etapa NOT IN ('ganado', 'perdido') OR l.etapa_desde > now() - interval '60 days'
       ORDER BY l.puntaje DESC, l.creado_en DESC LIMIT 500`.execute(this.base.tx);
    const { rows: fuentes } = await sql`
      SELECT coalesce(utm_source, CASE formulario WHEN 'prospeccion' THEN 'prospección' WHEN 'canal' THEN 'canal' ELSE 'directo' END) AS fuente,
             utm_campaign AS campana, count(*)::int AS leads, count(*) FILTER (WHERE etapa = 'ganado')::int AS ganados
        FROM consola.lead GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`.execute(this.base.tx);
    const { rows: tiempos } = await sql`
      SELECT etapa, round(avg(extract(epoch FROM now() - etapa_desde) / 86400))::int AS dias
        FROM consola.lead WHERE etapa NOT IN ('ganado', 'perdido', 'suscriptor') GROUP BY etapa`.execute(
      this.base.tx,
    );
    return { leads, fuentes, tiempos };
  }

  async ficha(id: string) {
    const { rows } = await sql<Record<string, unknown>>`
      SELECT ${LEAD} FROM consola.lead l LEFT JOIN consola.operador o ON o.id = l.responsable_id WHERE l.id = ${id}
    `.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('Ese contacto no existe');
    const { rows: actividades } = await sql`
      SELECT a.tipo, a.detalle, a.creado_en AS "creadoEn", o.nombre AS operador
        FROM consola.lead_actividad a LEFT JOIN consola.operador o ON o.id = a.operador_id
       WHERE a.lead_id = ${id} ORDER BY a.creado_en DESC`.execute(this.base.tx);
    await sql`UPDATE consola.aviso SET visto_en = now() WHERE lead_id = ${id} AND visto_en IS NULL`.execute(
      this.base.tx,
    );
    return { ...rows[0], actividades };
  }

  /** Perdido exige decir por qué; ganado exige la cuenta que se abrió (CS-09). */
  async mover(
    id: string,
    { etapa, motivo, tenantId }: { etapa: Etapa; motivo: string | null; tenantId: string | null },
    operadorId: string,
  ): Promise<void> {
    if (etapa === 'perdido' && !motivo) throw incompleta('Escribe por qué se perdió');
    if (etapa === 'ganado' && !tenantId)
      throw incompleta('Elige la cuenta que abrió este contacto');
    const { rows } = await sql`
      UPDATE consola.lead SET etapa = ${etapa}, etapa_desde = now(),
             motivo_perdida = ${etapa === 'perdido' ? motivo : null}, tenant_id = coalesce(${tenantId}, tenant_id)
       WHERE id = ${id} RETURNING id`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('Ese contacto no existe');
    await this.anotar(id, 'cambio_etapa', motivo ? `${etapa}: ${motivo}` : etapa, operadorId);
  }

  async actividad(
    id: string,
    { tipo, detalle, proximoPaso }: { tipo: string; detalle: string; proximoPaso: string | null },
    operadorId: string,
  ): Promise<void> {
    await this.ficha(id);
    await this.anotar(id, tipo, detalle, operadorId);
    await sql`UPDATE consola.lead SET proximo_paso_el = ${proximoPaso} WHERE id = ${id}`.execute(
      this.base.tx,
    );
  }

  /** Lo que un operador tiene por atender: contactos nuevos y próximos pasos que ya vencieron. */
  async avisos(operadorId: string) {
    const { rows } = await sql`
      SELECT lead_id AS "leadId", texto, creado_en AS "creadoEn" FROM consola.aviso
       WHERE operador_id = ${operadorId} AND visto_en IS NULL
      UNION ALL
      SELECT id, 'Próximo paso vencido: ' || coalesce(botica, nombre), proximo_paso_el::timestamptz FROM consola.lead
       WHERE responsable_id = ${operadorId} AND proximo_paso_el <= (now() AT TIME ZONE 'America/Lima')::date
         AND etapa NOT IN ('ganado', 'perdido')
       ORDER BY 3 DESC LIMIT 50`.execute(this.base.tx);
    return { avisos: rows };
  }

  private async anotar(id: string, tipo: string, detalle: string, operadorId: string) {
    await sql`
      INSERT INTO consola.lead_actividad (lead_id, tipo, detalle, operador_id)
      VALUES (${id}, ${tipo}, ${detalle}, ${operadorId})`.execute(this.base.tx);
  }
}

const incompleta = (motivo: string) =>
  new ConflictException(cuerpoDeError('ETAPA_INCOMPLETA', motivo));
