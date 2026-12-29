import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { permisosDe, type Quien } from '../plataforma/permisos.js';
import { enlaceWhatsapp } from './encargos.js';

export const SEGMENTOS = ['recompra', 'dormidos', 'cumpleanos', 'credito'] as const;
export type Segmento = (typeof SEGMENTOS)[number];

/** Con cuántos días sin comprar entra a cada segmento. */
const RECOMPRA = 25;
const DORMIDO = 60;
/** El mismo mensaje no se repite antes. */
const PAUSA = 15;

interface Fila {
  id: string;
  segmento: Segmento;
  nombre: string;
  telefono: string | null;
  dias: number | null;
  cumpleanos: string | null;
  saldo: string;
  /** Días desde el último mensaje por este mismo motivo. */
  escrito: number | null;
  empresa: string;
}

/**
 * Nunca nombran el medicamento ni la condición (RN-CLI-02), y no prometen descuentos: esos los
 * pone la botica si quiere.
 */
const MENSAJES: Record<Segmento, (nombre: string, fila: Fila) => string> = {
  recompra: (nombre, { empresa }) =>
    `Hola ${nombre}, le escribimos de ${empresa}. Por la fecha de su última visita, quizá ya le toque reponer lo que lleva cada mes. ¿Se lo separamos?`,
  dormidos: (nombre, { empresa }) =>
    `Hola ${nombre}, le escribimos de ${empresa}. Hace tiempo que no lo vemos por aquí. Si necesita algo, respóndanos y se lo preparamos.`,
  cumpleanos: (nombre, { empresa }) =>
    `Hola ${nombre}, de parte de ${empresa} le deseamos un feliz cumpleaños.`,
  credito: (nombre, { empresa, saldo }) =>
    `Hola ${nombre}, le escribimos de ${empresa}. Le recordamos que tiene un saldo pendiente de S/ ${saldo} en su cuenta. Gracias por su preferencia.`,
};

/** A quién conviene escribirle esta semana, calculado de sus compras. */
@Injectable()
export class Crm {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  async segmentos(quien: Quien) {
    const filas = await this.contactos();
    const veePacientes = permisosDe(quien).has('paciente');
    // Quién sigue un tratamiento es dato de salud, aunque no se diga cuál (RN-CLI-01).
    if (veePacientes && filas.some(({ segmento }) => segmento === 'recompra')) {
      await this.bitacora.registrar({
        accion: 'ver_paciente',
        entidad: 'crm_recompra',
        entidadId: await this.base.sedeActual(),
      });
    }
    const { rows: resultados } = await this.base.leyendoTodasLasSedes(() =>
      sql<{ segmento: Segmento; escritos: number; volvieron: number }>`
        SELECT k.segmento, count(DISTINCT k.cliente_id)::int AS escritos,
               (count(DISTINCT k.cliente_id) FILTER (WHERE EXISTS (
                  SELECT 1 FROM app.comprobante c WHERE c.cliente_id = k.cliente_id AND c.tipo <> '07'
                     AND c.emitido_en BETWEEN k.creado_en AND k.creado_en + interval '15 days')))::int AS volvieron
          FROM app.contacto_cliente k WHERE k.creado_en > now() - interval '90 days'
         GROUP BY k.segmento`.execute(this.base.tx),
    );
    return {
      segmentos: SEGMENTOS.map((segmento) => ({
        segmento,
        escritos: 0,
        volvieron: 0,
        ...resultados.find((r) => r.segmento === segmento),
        clientes: filas
          .filter((fila) => fila.segmento === segmento)
          .map((fila) =>
            presentar(fila, veePacientes || (segmento !== 'recompra' && !quien.soporte)),
          ),
      })),
    };
  }

  /** Deja dicho que se le escribió. Solo si sigue en el segmento: el consentimiento manda. */
  async escribir(segmento: Segmento, clienteId: string): Promise<void> {
    const filas = await this.contactos();
    if (!filas.some((fila) => fila.id === clienteId && fila.segmento === segmento)) {
      throw new NotFoundException('Ese cliente ya no está en el segmento');
    }
    await sql`
      INSERT INTO app.contacto_cliente (tenant_id, cliente_id, segmento, usuario_id)
      VALUES (app.tenant_actual(), ${clienteId}, ${segmento}, app.usuario_actual())`.execute(
      this.base.tx,
    );
    await this.bitacora.registrar({
      accion: 'mensaje_cliente',
      entidad: 'cliente',
      entidadId: clienteId,
      detalle: { segmento },
    });
  }

  /**
   * Recompra, dormidos y cumpleaños son publicidad: exigen consentimiento vigente (Ley 29733).
   * El recordatorio de una deuda no lo es.
   */
  private async contactos(): Promise<Fila[]> {
    return this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<Fila>`
        WITH c AS (
          SELECT c.id, c.nombre, c.telefono, c.cumpleanos, coalesce(s.saldo, 0) AS saldo,
                 app.hoy_lima() - (SELECT max(v.fecha_negocio) FROM app.comprobante v
                                    WHERE v.cliente_id = c.id AND v.tipo <> '07') AS dias,
                 (SELECT app.hoy_lima() - min((t.creado_en AT TIME ZONE 'America/Lima')::date)
                    FROM app.tratamiento_cliente t WHERE t.cliente_id = c.id AND t.terminado_en IS NULL) AS tratamiento,
                 EXISTS (SELECT 1 FROM app.consentimiento k
                          WHERE k.cliente_id = c.id AND k.finalidad = 'promociones_whatsapp' AND k.revocado_en IS NULL) AS acepta
            FROM app.cliente c LEFT JOIN app.v_saldo_cliente s ON s.cliente_id = c.id)
        SELECT c.id, g.segmento, c.nombre, c.telefono, c.dias, c.cumpleanos, c.saldo::numeric(12,2)::text AS saldo,
               (SELECT app.hoy_lima() - max((k.creado_en AT TIME ZONE 'America/Lima')::date)
                  FROM app.contacto_cliente k WHERE k.cliente_id = c.id AND k.segmento = g.segmento) AS escrito,
               (SELECT coalesce(nombre_comercial, razon_social) FROM app.empresa WHERE id = app.tenant_actual()) AS empresa
          FROM c CROSS JOIN LATERAL (VALUES
                 ('recompra', acepta AND coalesce(dias, tratamiento) >= ${RECOMPRA} AND tratamiento IS NOT NULL),
                 ('dormidos', acepta AND dias > ${DORMIDO} AND tratamiento IS NULL),
                 ('cumpleanos', acepta AND left(cumpleanos, 2) = to_char(app.hoy_lima(), 'MM')),
                 ('credito', saldo > 0)) g(segmento, entra)
         WHERE g.entra ORDER BY g.segmento, right(c.cumpleanos, 2), c.dias DESC NULLS LAST, c.nombre, c.id`.execute(
        this.base.tx,
      );
      return rows;
    });
  }
}

/**
 * Sin permiso de paciente, en «recompra» solo se sabe cuántos son: lo escribe el químico o el DT.
 * Va sin `id`, que se cruzaría con los otros grupos. Soporte no ve a nadie (RN-PLA-03).
 */
function presentar(fila: Fila, completo: boolean) {
  const { id, nombre, telefono, dias, cumpleanos, escrito, segmento, saldo } = fila;
  const mensaje = MENSAJES[segmento](primerNombre(nombre), fila);
  const comun = {
    dias,
    escritoHace: escrito,
    enPausa: escrito !== null && escrito < PAUSA,
    ...(segmento === 'cumpleanos' && { cumpleanos }),
    ...(segmento === 'credito' && { saldoCredito: saldo }),
  };
  return completo
    ? {
        ...comun,
        id,
        nombre,
        telefono,
        mensaje,
        whatsapp: telefono && enlaceWhatsapp(telefono, mensaje),
      }
    : { ...comun, nombre: null, telefono: null, mensaje: null, whatsapp: null };
}

const primerNombre = (nombre: string) => nombre.split(' ')[0]!;
