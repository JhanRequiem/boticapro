import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { rucValido } from '@boticapro/dominio';
import { sql } from 'kysely';
import { hashearClave } from '../plataforma/clave.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import type { Rol } from '../plataforma/sesiones.js';
import { BaseConsola } from './base-consola.js';
import { BitacoraConsola } from './bitacora-consola.js';

export interface DatosBotica {
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  direccion: string;
  /** El director técnico: su primer usuario. */
  nombre: string;
  documento: string;
  colegiatura: string;
  correo: string;
  clave: string;
  plan: string;
}

export interface Uso {
  nombre: string;
  sedes: number;
  usuarios: number;
  ultimoAcceso: string | null;
  comprobantesMes: number;
  hitos: Record<string, string | null>;
}
export interface FilaCuenta {
  tenantId: string;
  plan: string;
  planCodigo: string;
  modulos: string[];
  estado: string;
  altaEn: string;
  pruebaHasta: string | null;
  mensual: string;
  origen: string | null;
  uso: Uso;
}

export const huellaDe = (texto: string) => createHash('sha256').update(texto).digest();

/** Las boticas suscritas, vistas desde fuera: cuánto usan el producto, nunca sus datos. */
@Injectable()
export class Cuentas {
  constructor(
    @Inject(BaseConsola) private readonly base: BaseConsola,
    @Inject(BitacoraConsola) private readonly bitacora: BitacoraConsola,
  ) {}

  async listar() {
    const { rows } = await sql<FilaCuenta>`
      SELECT c.tenant_id AS "tenantId", p.nombre AS plan, p.codigo AS "planCodigo", p.modulos, c.estado, c.alta_en AS "altaEn",
             c.prueba_hasta::text AS "pruebaHasta", u.uso,
             (p.precio * CASE WHEN p.por_sede THEN greatest(p.min_sedes, (u.uso->>'sedes')::int) ELSE 1 END)::text AS mensual,
             (SELECT coalesce(l.utm_source || coalesce(' · ' || l.utm_campaign, ''), l.formulario)
                FROM consola.lead l WHERE l.tenant_id = c.tenant_id ORDER BY l.creado_en LIMIT 1) AS origen
        FROM consola.cuenta c JOIN consola.plan p ON p.codigo = c.plan_codigo
       CROSS JOIN LATERAL (SELECT consola.botica_uso(c.tenant_id) AS uso OFFSET 0) u
       ORDER BY u.uso->>'nombre'`.execute(this.base.tx);
    return rows.map((cuenta) => ({ ...cuenta, senales: senalesDe(cuenta) }));
  }

  /** CS-09: el detalle dice de qué contacto salió la cuenta. */
  async detalle(tenantId: string) {
    const cuenta = (await this.listar()).find((c) => c.tenantId === tenantId);
    if (!cuenta) throw new NotFoundException('Esa cuenta no existe');
    const { rows: leads } = await sql`
      SELECT id, nombre, formulario, utm_source AS "utmSource", utm_campaign AS "utmCampaign",
             pagina_entrada AS "paginaEntrada", creado_en AS "creadoEn"
        FROM consola.lead WHERE tenant_id = ${tenantId} ORDER BY creado_en`.execute(this.base.tx);
    const { rows: cobros } = await sql`
      SELECT periodo, monto::text, estado, razon FROM consola.cobro WHERE tenant_id = ${tenantId}
       ORDER BY periodo DESC LIMIT 12`.execute(this.base.tx);
    return { ...cuenta, leads, cobros };
  }

  async planes() {
    const { rows } = await sql`
      SELECT p.codigo, p.nombre, p.precio::text, p.por_sede AS "porSede", p.min_sedes AS "minSedes", p.max_sedes AS "maxSedes",
             p.max_usuarios AS "maxUsuarios", p.modulos,
             (SELECT count(*) FROM consola.cuenta c WHERE c.plan_codigo = p.codigo AND c.estado <> 'cancelada')::int AS cuentas
        FROM consola.plan p ORDER BY p.precio * p.min_sedes`.execute(this.base.tx);
    return { planes: rows };
  }

  /** Un solo camino para la consola y para el registro del sitio (doc 08). */
  async crear(d: DatosBotica, operadorId: string | null): Promise<{ tenantId: string }> {
    if (!rucValido(d.ruc)) throw datosInvalidos('Ese RUC no existe: revisa los 11 dígitos');
    const { rows: planes } = await sql`
      SELECT 1 FROM consola.plan WHERE codigo = ${d.plan}`.execute(this.base.tx);
    if (!planes[0]) throw datosInvalidos('Elige un plan');
    const { clave, ...datos } = d;
    const { rows } = await sql<{ id: string | null }>`
      SELECT consola.botica_crear(${JSON.stringify({ ...datos, hashClave: await hashearClave(clave) })}::jsonb) AS id
    `.execute(this.base.tx);
    const tenantId = rows[0]!.id;
    if (!tenantId) {
      throw new ConflictException(
        cuerpoDeError('RUC_REGISTRADO', 'Esa botica ya tiene una cuenta en BoticaPro'),
      );
    }
    await this.bitacora.anotar(
      'alta_cuenta',
      tenantId,
      `${d.razonSocial} · prueba de 14 días`,
      operadorId,
    );
    return { tenantId };
  }

  async cambiarPlan(tenantId: string, plan: string, operadorId: string): Promise<void> {
    const antes = await this.detalle(tenantId);
    const { rows } = await sql<{ impide: string | null }>`
      SELECT consola.plan_cambiar(${tenantId}, ${plan}) AS impide`.execute(this.base.tx);
    const { impide } = rows[0]!;
    if (impide === 'plan') throw datosInvalidos('Elige un plan');
    if (impide) {
      throw new ConflictException(
        cuerpoDeError(
          'LIMITE_PLAN',
          `La botica tiene más ${impide} activos de los que incluye ese plan`,
        ),
      );
    }
    await this.bitacora.anotar(
      'cambio_plan',
      tenantId,
      `${antes.planCodigo} a ${plan}`,
      operadorId,
    );
  }

  async cambiarEstado(
    tenantId: string,
    estado: string,
    motivo: string,
    operadorId: string,
  ): Promise<void> {
    const antes = await this.detalle(tenantId);
    await sql`UPDATE consola.cuenta SET estado = ${estado},
                prueba_hasta = CASE WHEN ${estado} = 'prueba' THEN (now() AT TIME ZONE 'America/Lima')::date + 14 ELSE prueba_hasta END
               WHERE tenant_id = ${tenantId}`.execute(this.base.tx);
    await this.bitacora.anotar(
      'cambio_estado',
      tenantId,
      `${antes.estado} a ${estado}: ${motivo}`,
      operadorId,
    );
  }

  /** RN-PLA-03. Devuelve un pase de un solo uso que vale cinco minutos: la sesión la abre la botica. */
  async abrirSoporte(
    acceso: { tenantId: string; rol: Rol; motivo: string; detalle: string },
    operadorId: string,
  ): Promise<{ pase: string }> {
    const pase = randomBytes(32).toString('base64url');
    const cuenta = await this.detalle(acceso.tenantId);
    await sql`
      INSERT INTO consola.acceso_soporte (operador_id, tenant_id, rol, motivo, detalle, autorizado_por_botica, pase_huella, pase_vence)
      VALUES (${operadorId}, ${acceso.tenantId}, ${acceso.rol}, ${acceso.motivo}, ${acceso.detalle}, true,
              ${huellaDe(pase)}, now() + interval '5 minutes')`.execute(this.base.tx);
    await this.bitacora.anotar(
      'acceso_soporte',
      cuenta.tenantId,
      `${acceso.motivo}: ${acceso.detalle}`,
      operadorId,
    );
    return { pase };
  }

  async cerrarSoporte(id: string | null): Promise<void> {
    await sql`SELECT consola.soporte_cerrar(${id})`.execute(this.base.tx);
  }

  async panel() {
    const cuentas = await this.listar();
    const { rows: historia } = await sql<{ periodo: string; monto: string }>`
      SELECT periodo, sum(monto)::text AS monto FROM consola.cobro WHERE estado = 'pagado'
       GROUP BY periodo ORDER BY periodo DESC LIMIT 6`.execute(this.base.tx);
    const { rows: embudo } = await sql<Record<string, number>>`
      SELECT (SELECT count(*) FROM consola.evento_sitio WHERE tipo = 'visita' AND creado_en > now() - interval '30 days')::int AS visitas,
             count(*)::int AS leads,
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM consola.lead_actividad a WHERE a.lead_id = l.id AND a.tipo = 'demo')
                                 OR etapa IN ('demo_agendada', 'demo_hecha'))::int AS demos,
             count(*) FILTER (WHERE formulario = 'prueba' OR etapa = 'prueba')::int AS pruebas,
             count(*) FILTER (WHERE etapa = 'ganado')::int AS clientes
        FROM consola.lead l WHERE creado_en > now() - interval '30 days'`.execute(this.base.tx);
    return { cuentas, historia: historia.reverse(), embudo: embudo[0]! };
  }
}

const DIA = 24 * 60 * 60 * 1000;

/** Lo que conviene mirar en una cuenta antes de que se vaya. */
function senalesDe({ estado, uso, modulos, pruebaHasta, altaEn }: FilaCuenta): string[] {
  if (estado === 'cancelada') return [];
  const hace = (fecha: string | null) =>
    fecha ? Math.floor((Date.now() - Date.parse(fecha)) / DIA) : Infinity;
  const { hitos } = uso;
  const falta = pruebaHasta ? Math.ceil((Date.parse(pruebaHasta) - Date.now()) / DIA) : Infinity;
  return [
    estado === 'suspendida' && 'Suspendida por falta de pago',
    estado === 'morosa' && 'Cobro rechazado: se está reintentando',
    estado === 'prueba' && falta < 0 && 'La prueba terminó sin contratar',
    estado === 'prueba' && falta >= 0 && falta <= 4 && `La prueba termina en ${falta} días`,
    hace(uso.ultimoAcceso) >= 5 && hace(altaEn) >= 5 && 'Nadie entra hace 5 días o más',
    !hitos.comprobante && hace(altaEn) >= 3 && 'Todavía no emite su primer comprobante',
    !!hitos.comprobante &&
      modulos.includes('observatorio') &&
      !hitos.observatorio &&
      'Paga cumplimiento, pero nunca generó un reporte',
  ].filter((senal) => senal !== false);
}
