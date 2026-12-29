import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { rucValido } from '@boticapro/dominio';
import { sql } from 'kysely';
import { CONSULTA, type Consulta } from '../integraciones/consulta.js';
import {
  campos,
  datosInvalidos,
  leerMonto,
  leerOpcional,
  leerTexto,
  limpiar,
  leerClave,
  leerCorreo,
  leerParrafo,
} from '../plataforma/leer.js';
import { BaseConsola } from './base-consola.js';
import { Cuentas, type DatosBotica } from './cuentas.js';
import { Leads, type DatosLead, type Formulario } from './leads.js';
import { Limite } from './limite.js';
import { Publica } from './operador.guard.js';

/** Los formularios del sitio. Registro y reclamos tienen su propia ruta. */
const DEL_SITIO: readonly Formulario[] = ['demo', 'recurso', 'contacto'];
const EVENTOS = ['visita', 'precios', 'video', 'whatsapp', 'registro_inicio', 'registro_fin'];

/** Lo único de la consola que se usa sin entrar (doc 11 §5). Todo con tope por dirección. */
@Controller('publico')
@Publica()
export class PublicoController {
  private readonly formularios = new Limite(8);
  private readonly consultas = new Limite(30);
  private readonly eventos = new Limite(300);

  constructor(
    @Inject(BaseConsola) private readonly base: BaseConsola,
    @Inject(Leads) private readonly leads: Leads,
    @Inject(Cuentas) private readonly cuentas: Cuentas,
    @Inject(CONSULTA) private readonly consulta: Consulta | null,
  ) {}

  @Post('leads')
  @HttpCode(204)
  async contacto(@Body() cuerpo: unknown, @Req() { ip }: { ip: string }) {
    if (esRobot(cuerpo)) return;
    const d = leerLead(cuerpo, DEL_SITIO);
    this.formularios.contar(ip);
    await this.leads.crear(d);
  }

  /** La razón social, para no volver a escribirla. Sin padrón contratado, la escribe la persona. */
  @Get('ruc/:ruc')
  async razonSocial(@Param('ruc') ruc: string, @Req() { ip }: { ip: string }) {
    this.consultas.contar(ip);
    if (!rucValido(ruc)) throw datosInvalidos('Ese RUC no existe: revisa los 11 dígitos');
    return { razonSocial: this.consulta ? await this.consulta.consultar(ruc) : null };
  }

  /** CS-05: valida el RUC, abre la cuenta en prueba y deja el contacto unido a ella. */
  @Post('registro')
  async registro(@Body() cuerpo: unknown, @Req() { ip }: { ip: string }) {
    if (esRobot(cuerpo)) return { listo: true };
    const botica = leerBotica(cuerpo);
    if (campos(cuerpo).aceptaTerminos !== true) {
      throw datosInvalidos('Acepta los términos para abrir tu cuenta');
    }
    this.formularios.contar(ip);
    const { tenantId } = await this.cuentas.crear(botica, null);
    const d = leerLead(
      {
        ...campos(cuerpo),
        formulario: 'prueba',
        botica: botica.nombreComercial ?? botica.razonSocial,
      },
      ['prueba'],
    );
    await this.leads.crear(d, tenantId);
    return { listo: true };
  }

  @Post('reclamos')
  async reclamo(@Body() cuerpo: unknown, @Req() { ip }: { ip: string }) {
    if (esRobot(cuerpo)) return { numero: 0 };
    const d = campos(cuerpo);
    if (d.tipo !== 'reclamo' && d.tipo !== 'queja') throw datosInvalidos('Elige reclamo o queja');
    const valores = {
      nombre: leerTexto(d.nombre, 'Escribe tu nombre', 120),
      documento: leerTexto(d.documento, 'Escribe tu documento de identidad', 15),
      domicilio: leerTexto(d.domicilio, 'Escribe tu domicilio', 200),
      telefono: leerOpcional(d.telefono, 'Revisa el teléfono', 20),
      correo: leerCorreo(d.correo),
      apoderado: leerOpcional(d.apoderado, 'Revisa el nombre del apoderado', 120),
      monto: d.monto ? leerMonto(d.monto, 'El monto lleva hasta dos decimales') : null,
      servicio: leerTexto(d.servicio, 'Escribe qué contrataste', 200),
      detalle: leerParrafo(d.detalle, 'Cuenta qué pasó, en menos de 3000 letras', 3000),
      pedido: leerParrafo(d.pedido, 'Escribe qué pides, en menos de 1000 letras', 1000),
    };
    this.formularios.contar(ip);
    const { rows } = await sql<{ numero: number; creadoEn: string }>`
      INSERT INTO consola.reclamo (tipo, nombre, documento, domicilio, telefono, correo, apoderado, monto, servicio, detalle, pedido)
      VALUES (${d.tipo}, ${valores.nombre}, ${valores.documento}, ${valores.domicilio}, ${valores.telefono}, ${valores.correo},
              ${valores.apoderado}, ${valores.monto}, ${valores.servicio}, ${valores.detalle}, ${valores.pedido})
      RETURNING numero, creado_en AS "creadoEn"`.execute(this.base.tx);
    return rows[0]!;
  }

  /** CS-07: cuántas veces pasó algo y en qué página. Nada que identifique a la persona. */
  @Post('eventos')
  @HttpCode(204)
  async evento(@Body() cuerpo: unknown, @Req() { ip }: { ip: string }) {
    const { tipo, pagina, utmSource, utmCampaign } = campos(cuerpo);
    if (!EVENTOS.includes(tipo as string)) throw datosInvalidos('Evento desconocido');
    this.eventos.contar(ip);
    await sql`
      INSERT INTO consola.evento_sitio (tipo, pagina, utm_source, utm_campaign)
      VALUES (${tipo}, ${limpiar(pagina, 200) || '/'}, ${limpiar(utmSource, 60) || null}, ${limpiar(utmCampaign, 60) || null})
    `.execute(this.base.tx);
  }
}

/** Una casilla que nadie ve: si viene llena, la llenó un programa. Se le contesta como si nada. */
const esRobot = (cuerpo: unknown) => !!campos(cuerpo).sitioWeb;

export function leerLead(cuerpo: unknown, permitidos: readonly Formulario[]): DatosLead {
  const d = campos(cuerpo);
  const origen = campos(d.origen);
  if (!permitidos.includes(d.formulario as Formulario))
    throw datosInvalidos('Formulario desconocido');
  const opcional = (valor: unknown, maximo = 120) =>
    leerOpcional(valor, 'Revisa los datos: hay un texto demasiado largo', maximo);
  const correo = d.correo ? leerCorreo(d.correo) : null;
  const whatsapp = opcional(d.whatsapp, 20);
  if (whatsapp && !/^\+?[\d\s-]{6,20}$/.test(whatsapp))
    throw datosInvalidos('Revisa el número de WhatsApp');
  if (!correo && !whatsapp) throw datosInvalidos('Deja un correo o un WhatsApp para responderte');
  const sedes = d.sedes === undefined || d.sedes === '' ? null : Number(d.sedes);
  if (sedes !== null && (!Number.isInteger(sedes) || sedes < 1 || sedes > 500)) {
    throw datosInvalidos('Escribe cuántas sedes tiene tu botica');
  }
  const mensaje = d.mensaje ? leerParrafo(d.mensaje, 'El mensaje es demasiado largo', 2000) : null;
  if (d.formulario === 'contacto' && !mensaje) throw datosInvalidos('Escribe tu mensaje');
  const suelto = (valor: unknown) => limpiar(valor, 300).slice(0, 120) || null;
  return {
    formulario: d.formulario as Formulario,
    nombre: leerTexto(d.nombre, 'Escribe tu nombre', 120),
    correo,
    whatsapp,
    botica: opcional(d.botica),
    ruc: typeof d.ruc === 'string' && rucValido(d.ruc) ? d.ruc : null,
    distrito: opcional(d.distrito, 80),
    sedes,
    sistemaActual: opcional(d.sistemaActual, 80),
    mensaje,
    cargo: opcional(d.cargo, 40),
    recurso: opcional(d.recurso, 80),
    consiente: d.consiente === true,
    origen: {
      utmSource: suelto(origen.utmSource),
      utmMedium: suelto(origen.utmMedium),
      utmCampaign: suelto(origen.utmCampaign),
      paginaEntrada: suelto(origen.paginaEntrada),
      referente: suelto(origen.referente),
    },
  };
}

export function leerBotica(cuerpo: unknown): DatosBotica {
  const d = campos(cuerpo);
  return {
    ruc: leerTexto(d.ruc, 'Escribe el RUC', 11),
    razonSocial: leerTexto(d.razonSocial, 'Escribe la razón social', 200),
    nombreComercial: leerOpcional(d.nombreComercial, 'Revisa el nombre de la botica', 120),
    direccion: leerTexto(d.direccion, 'Escribe la dirección de la botica', 200),
    nombre: leerTexto(d.nombre, 'Escribe el nombre del director técnico', 120),
    documento: leerTexto(d.documento, 'Escribe el DNI del director técnico', 15),
    colegiatura: leerTexto(d.colegiatura, 'Escribe la colegiatura (CQFP) del director técnico', 20),
    correo: leerCorreo(d.correo),
    clave: leerClave(d.clave),
    plan: leerTexto(d.plan ?? 'cumplimiento', 'Elige un plan', 30),
  };
}
