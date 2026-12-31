import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql } from 'kysely';
import { Caja } from '../caja/caja.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import { permisosDe, type Quien } from '../plataforma/permisos.js';

/** Lo que se cambia de una ficha. Lo que no viene, queda igual: a veces quien edita no lo ve. */
export interface CambiosFicha {
  nombre?: string;
  telefono?: string | null;
  cumpleanos?: string | null;
  limiteCredito?: string;
}

export interface DatosAbono {
  monto: string;
  medio: string;
  referencia: string | null;
}

/** Compras, última visita y saldo de cada cliente, de toda la empresa. Va dentro de `leyendoTodasLasSedes`. */
const HISTORIAL = sql`
  LEFT JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE v.signo = 1) - count(*) FILTER (WHERE v.signo = -1))::int AS compras,
           coalesce(sum(v.venta), 0) AS acumulado,
           max(v.fecha_negocio) FILTER (WHERE v.signo = 1) AS ultima
      FROM app.v_venta v WHERE v.cliente_id = c.id) h ON true
  LEFT JOIN app.v_saldo_cliente s ON s.cliente_id = c.id`;

const ACEPTA = sql`EXISTS (SELECT 1 FROM app.consentimiento k WHERE k.cliente_id = c.id AND k.revocado_en IS NULL)`;
const EN_TRATAMIENTO = sql`EXISTS (SELECT 1 FROM app.tratamiento_cliente t WHERE t.cliente_id = c.id AND t.terminado_en IS NULL)`;

/** Los grupos con que se acorta la lista. */
export const GRUPOS = {
  continuos: EN_TRATAMIENTO,
  credito: sql`coalesce(s.saldo, 0) > 0`,
  nuevos: sql`h.compras <= 1`,
  ausentes: sql`h.ultima < app.hoy_lima() - 60`,
  mensajes: ACEPTA,
};
export type Grupo = keyof typeof GRUPOS;

/**
 * La ficha de cada cliente (RN-CLI-01). Las filas llevan `numero_documento`: el serializador
 * enmascara nombre, teléfono y tratamientos a quien no puede ver pacientes, y quita el crédito a
 * quien no ve costos.
 */
@Injectable()
export class Fichas {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
    @Inject(Caja) private readonly caja: Caja,
  ) {}

  async listar(texto: string, quien: Quien, grupo?: Grupo) {
    const { tx } = this.base;
    // Filtrar por un dato es verlo: quien no puede ver tratamientos o crédito tampoco los filtra.
    const permiso = grupo === 'continuos' ? 'paciente' : grupo === 'credito' ? 'costos' : null;
    if (permiso && !permisosDe(quien).has(permiso)) {
      throw new ForbiddenException(
        cuerpoDeError(`PERMISO_${permiso.toUpperCase()}`, 'Tu rol no puede ver ese grupo'),
      );
    }
    const filtro = grupo ? GRUPOS[grupo] : sql`true`;
    const { clientes, totales } = await this.base.leyendoTodasLasSedes(async () => {
      const { rows: clientes } = await sql<Record<string, unknown>>`
        SELECT c.id, c.tipo_documento, c.numero_documento, c.nombre, c.telefono,
               h.compras, h.acumulado::numeric(12,2)::text AS acumulado, h.ultima::text AS "ultimaCompra",
               app.hoy_lima() - h.ultima AS "diasSinComprar",
               c.limite_credito::text AS "limiteCredito", coalesce(s.saldo, 0)::numeric(12,2)::text AS "saldoCredito",
               ${EN_TRATAMIENTO} AS continuo, ${ACEPTA} AS "aceptaMensajes"
          FROM app.cliente c ${HISTORIAL}
         WHERE (${texto} = '' OR c.numero_documento = ${texto}
            OR strpos(lower(unaccent(c.nombre)), lower(unaccent(${texto}))) > 0)
           AND ${filtro}
         ORDER BY h.ultima DESC NULLS LAST, c.creado_en DESC, c.id LIMIT 101`.execute(tx);
      const { rows: totales } = await sql`
        SELECT count(*)::int AS registrados, (count(*) FILTER (WHERE ${EN_TRATAMIENTO}))::int AS continuos,
               coalesce(sum(s.saldo) FILTER (WHERE s.saldo > 0), 0)::numeric(12,2)::text AS "porCobrarCredito",
               (count(*) FILTER (WHERE s.saldo > 0))::int AS "conSaldoCredito",
               (SELECT coalesce(sum(venta) / nullif(count(*) FILTER (WHERE signo = 1), 0), 0)::numeric(12,2)::text
                  FROM app.v_venta WHERE cliente_id IS NOT NULL) AS "ticketPromedio"
          FROM app.cliente c LEFT JOIN app.v_saldo_cliente s ON s.cliente_id = c.id`.execute(tx);
      return { clientes, totales: totales[0]! };
    });
    // Quién sigue un tratamiento es dato de salud, aunque no se diga cuál (RN-CLI-01).
    if (!permisosDe(quien).has('paciente')) for (const cliente of clientes) delete cliente.continuo;
    // La lista entera es una lectura: un asiento, con lo que se buscó y no con quién salió.
    if (clientes.length > 0) await this.anotarLectura(quien, 'cliente_lista', null);
    return { clientes: clientes.slice(0, 100), hayMas: clientes.length > 100, totales };
  }

  async obtener(id: string, quien: Quien) {
    const { tx } = this.base;
    const ficha = await this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql`
        SELECT c.id, c.tipo_documento, c.numero_documento, c.nombre, c.telefono, c.cumpleanos,
               h.compras, h.acumulado::numeric(12,2)::text AS acumulado, h.ultima::text AS "ultimaCompra",
               app.hoy_lima() - h.ultima AS "diasSinComprar",
               c.limite_credito::text AS "limiteCredito", coalesce(s.saldo, 0)::numeric(12,2)::text AS "saldoCredito",
               (SELECT json_agg(json_build_object('id', t.id, 'descripcion', t.descripcion,
                         'desde', t.creado_en, 'anotadoPor', u.nombre) ORDER BY t.creado_en)
                  FROM app.tratamiento_cliente t JOIN app.usuario u ON u.id = t.creado_por
                 WHERE t.cliente_id = c.id AND t.terminado_en IS NULL) AS tratamientos,
               (SELECT json_build_object('desde', k.otorgado_en, 'registradoPor', u.nombre)
                  FROM app.consentimiento k JOIN app.usuario u ON u.id = k.usuario_id
                 WHERE k.cliente_id = c.id AND k.revocado_en IS NULL) AS consentimiento,
               (SELECT json_agg(v) FROM (
                  SELECT o.id, o.serie || '-' || lpad(o.numero::text, 8, '0') AS numero, o.tipo,
                         o.fecha_negocio AS fecha, e.nombre AS sede, o.total::text AS total,
                         o.sede_id = app.sede_actual() AS "esDeAqui"
                    FROM app.comprobante o JOIN app.sede e ON e.id = o.sede_id
                   WHERE o.cliente_id = c.id ORDER BY o.emitido_en DESC LIMIT 20) v) AS ventas,
               (SELECT json_agg(a) FROM (
                  SELECT b.id, b.creado_en AS fecha, b.medio, b.monto::text AS monto, u.nombre AS usuario
                    FROM app.abono_cliente b JOIN app.usuario u ON u.id = b.usuario_id
                   WHERE b.cliente_id = c.id ORDER BY b.creado_en DESC LIMIT 20) a) AS "abonosCredito"
          FROM app.cliente c ${HISTORIAL} WHERE c.id = ${id}`.execute(tx);
      return rows[0] as Record<string, unknown> | undefined;
    });
    if (!ficha) throw new NotFoundException('No existe: cliente');
    await this.anotarLectura(quien, 'cliente', id);
    return {
      ...ficha,
      // Enmascarado siempre, aunque no tenga: si no, el hueco diría quién sí.
      tratamientos: permisosDe(quien).has('paciente') ? (ficha.tratamientos ?? []) : 'reservado',
      ventas: ficha.ventas ?? [],
      abonosCredito: ficha.abonosCredito ?? [],
    };
  }

  async cambiar(id: string, cambios: CambiosFicha, quien: Quien) {
    const { tx } = this.base;
    const { nombre, telefono, cumpleanos, limiteCredito } = cambios;
    if (limiteCredito !== undefined && !permisosDe(quien).has('costos')) {
      throw new ForbiddenException(
        cuerpoDeError('PERMISO_COSTOS', 'Tu rol no puede cambiar la línea de crédito'),
      );
    }
    const { rows: antes } = await sql<{ limite: string }>`
      SELECT limite_credito::text AS limite FROM app.cliente WHERE id = ${id} FOR UPDATE`.execute(
      tx,
    );
    if (!antes[0]) throw new NotFoundException('No existe: cliente');
    await sql`
      UPDATE app.cliente
         SET nombre = coalesce(${nombre ?? null}, nombre),
             telefono = CASE WHEN ${telefono !== undefined} THEN ${telefono ?? null} ELSE telefono END,
             cumpleanos = CASE WHEN ${cumpleanos !== undefined} THEN ${cumpleanos ?? null} ELSE cumpleanos END,
             limite_credito = coalesce(${limiteCredito ?? null}::numeric, limite_credito)
       WHERE id = ${id}`.execute(tx);
    if (limiteCredito !== undefined && Number(limiteCredito) !== Number(antes[0].limite)) {
      await this.bitacora.registrar({
        accion: 'limite_credito',
        entidad: 'cliente',
        entidadId: id,
        detalle: { antes: antes[0].limite, despues: limiteCredito },
      });
    }
    return this.obtener(id, quien);
  }

  /** Un hecho con fecha y responsable, y se puede retirar cuando el cliente quiera (RN-CLI-02). */
  async consentir(id: string, acepta: boolean, quien: Quien) {
    const { tx } = this.base;
    await this.exigirCliente(id);
    const { rows } = acepta
      ? await sql`
          INSERT INTO app.consentimiento (tenant_id, cliente_id, finalidad, usuario_id)
          VALUES (app.tenant_actual(), ${id}, 'promociones_whatsapp', app.usuario_actual())
          ON CONFLICT (cliente_id, finalidad) WHERE revocado_en IS NULL DO NOTHING RETURNING id`.execute(
          tx,
        )
      : await sql`
          UPDATE app.consentimiento SET revocado_en = now()
           WHERE cliente_id = ${id} AND revocado_en IS NULL RETURNING id`.execute(tx);
    if (rows.length > 0) {
      await this.bitacora.registrar({
        accion: 'consentimiento',
        entidad: 'cliente',
        entidadId: id,
        detalle: { acepta },
      });
    }
    return this.obtener(id, quien);
  }

  async anotarTratamiento(id: string, descripcion: string, quien: Quien) {
    await this.exigirCliente(id);
    await sql`
      INSERT INTO app.tratamiento_cliente (tenant_id, cliente_id, descripcion, creado_por)
      VALUES (app.tenant_actual(), ${id}, ${descripcion}, app.usuario_actual())`.execute(
      this.base.tx,
    );
    return this.obtener(id, quien);
  }

  /** No se borra: deja de contar como tratamiento vigente. */
  async terminarTratamiento(id: string, tratamientoId: string, quien: Quien) {
    const { rows } = await sql`
      UPDATE app.tratamiento_cliente SET terminado_en = now(), terminado_por = app.usuario_actual()
       WHERE id = ${tratamientoId} AND cliente_id = ${id} AND terminado_en IS NULL RETURNING id`.execute(
      this.base.tx,
    );
    if (!rows[0]) throw new NotFoundException('No existe: tratamiento vigente');
    return this.obtener(id, quien);
  }

  /** Lo que paga de su deuda. Entra a la caja abierta y se cuenta en el arqueo (RN-CLI-04). */
  async abonar(id: string, { monto, medio, referencia }: DatosAbono, quien: Quien) {
    const { tx } = this.base;
    // Primero el cliente y después la caja: así dos abonos no pagan la misma deuda.
    await this.exigirCliente(id);
    const saldo = await this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<{ alcanza: boolean }>`
        SELECT coalesce((SELECT saldo FROM app.v_saldo_cliente WHERE cliente_id = ${id}), 0) >= ${monto}::numeric
          AS alcanza`.execute(tx);
      return rows[0]!;
    });
    if (!saldo.alcanza) {
      throw new ConflictException(
        cuerpoDeError('ABONO_MAYOR_QUE_DEUDA', 'El cliente debe menos que eso. Revisa el monto'),
      );
    }
    const turno = await this.caja.exigirTurno();
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.abono_cliente (tenant_id, sede_id, turno_id, cliente_id, medio, monto, referencia, usuario_id)
      VALUES (app.tenant_actual(), app.sede_actual(), ${turno.id}, ${id}, ${medio}, ${monto}, ${referencia},
              app.usuario_actual()) RETURNING id`.execute(tx);
    await this.bitacora.registrar({
      accion: 'abono_cliente',
      entidad: 'abono_cliente',
      entidadId: rows[0]!.id,
      detalle: { monto, medio },
    });
    return this.obtener(id, quien);
  }

  private async exigirCliente(id: string) {
    const { rows } = await sql`SELECT 1 FROM app.cliente WHERE id = ${id} FOR UPDATE`.execute(
      this.base.tx,
    );
    if (!rows[0]) throw datosInvalidos('Ese cliente no está en tu botica');
  }

  /** Solo de quien los ve sin máscara (RN-CLI-01, CA-37). Una lista se anota en la sede donde se leyó. */
  private async anotarLectura(quien: Quien, entidad: string, id: string | null) {
    if (!permisosDe(quien).has('paciente')) return;
    await this.bitacora.registrar({
      accion: 'ver_paciente',
      entidad,
      entidadId: id ?? (await this.base.sedeActual()),
    });
  }
}
