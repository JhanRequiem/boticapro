import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import {
  campos,
  datosInvalidos,
  leerDia,
  leerId,
  leerOpcional,
  leerTexto,
} from '../plataforma/leer.js';
import type { Rol } from '../plataforma/sesiones.js';
import { esUuid } from '../plataforma/uuid.js';
import { BitacoraConsola } from './bitacora-consola.js';
import { Cobranza } from './cobranza.js';
import { Cuentas } from './cuentas.js';
import { ETAPAS, Leads, type Etapa } from './leads.js';
import { Para, type PeticionDeOperador } from './operador.guard.js';
import { leerBotica, leerLead } from './publico.controller.js';

const ESTADOS = ['prueba', 'activa', 'suspendida', 'cancelada'];
const ROLES_BOTICA: readonly Rol[] = [
  'cajero',
  'quimico_farmaceutico',
  'director_tecnico',
  'administrador',
  'dueno',
];
const ACTIVIDADES = ['llamada', 'whatsapp', 'correo', 'demo', 'nota'];

/** Las cuentas: quiénes son, cómo van y cuánto pagan. */
@Controller()
export class GestionController {
  constructor(
    @Inject(Cuentas) private readonly cuentas: Cuentas,
    @Inject(Cobranza) private readonly cobranza: Cobranza,
    @Inject(BitacoraConsola) private readonly bitacora: BitacoraConsola,
  ) {}

  @Get('panel')
  @Para('comercial')
  panel() {
    return this.cuentas.panel();
  }

  @Get('cuentas')
  @Para('soporte', 'comercial')
  async listar() {
    return { cuentas: await this.cuentas.listar() };
  }

  @Get('cuentas/:id')
  @Para('soporte', 'comercial')
  detalle(@Param('id') id: string) {
    return this.cuentas.detalle(leerId(id));
  }

  @Post('cuentas')
  @Para('comercial')
  crear(@Body() cuerpo: unknown, @Req() { operador }: PeticionDeOperador) {
    return this.cuentas.crear(leerBotica(cuerpo), operador!.id);
  }

  @Put('cuentas/:id/plan')
  @Para('comercial')
  @HttpCode(204)
  async plan(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const plan = leerTexto(campos(cuerpo).plan, 'Elige un plan', 30);
    await this.cuentas.cambiarPlan(leerId(id), plan, operador!.id);
  }

  @Put('cuentas/:id/estado')
  @Para()
  @HttpCode(204)
  async estado(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const { estado, motivo } = campos(cuerpo);
    if (!ESTADOS.includes(estado as string)) throw datosInvalidos('Elige el estado');
    await this.cuentas.cambiarEstado(
      leerId(id),
      estado as string,
      leerTexto(motivo, 'Escribe por qué', 300),
      operador!.id,
    );
  }

  @Post('cuentas/:id/soporte')
  @Para('soporte')
  soporte(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const { rol, motivo, detalle, autorizado } = campos(cuerpo);
    if (!ROLES_BOTICA.includes(rol as Rol)) throw datosInvalidos('Elige con qué rol mirar');
    if (autorizado !== true) {
      throw datosInvalidos('Sin la autorización de la botica no se puede entrar a su cuenta');
    }
    const texto = leerTexto(detalle, 'Escribe qué vas a revisar', 300);
    if (texto.length < 5) throw datosInvalidos('Escribe con más detalle qué vas a revisar');
    return this.cuentas.abrirSoporte(
      {
        tenantId: leerId(id),
        rol: rol as Rol,
        motivo: leerTexto(motivo, 'Elige el motivo', 60),
        detalle: texto,
      },
      operador!.id,
    );
  }

  @Post('soporte/:id/cerrar')
  @Para('soporte')
  @HttpCode(204)
  async cerrarSoporte(@Param('id') id: string) {
    await this.cuentas.cerrarSoporte(leerId(id));
  }

  @Get('planes')
  @Para('comercial')
  planes() {
    return this.cuentas.planes();
  }

  @Get('cobranza')
  @Para('comercial')
  cobros() {
    return this.cobranza.ver();
  }

  @Post('cobranza/:id/reintentar')
  @Para('comercial')
  @HttpCode(200)
  reintentar(@Param('id') id: string, @Req() { operador }: PeticionDeOperador) {
    return this.cobranza.reintentar(leerId(id), operador!.id);
  }

  @Get('bitacora')
  @Para()
  verBitacora() {
    return this.bitacora.ver();
  }
}

/** Los contactos comerciales. */
@Controller('leads')
@Para('comercial')
export class LeadsController {
  constructor(@Inject(Leads) private readonly leads: Leads) {}

  @Get()
  tablero() {
    return this.leads.tablero();
  }

  @Get('avisos')
  avisos(@Req() { operador }: PeticionDeOperador) {
    return this.leads.avisos(operador!.id);
  }

  @Get(':id')
  ficha(@Param('id') id: string) {
    return this.leads.ficha(leerId(id));
  }

  /** Un contacto que no vino del sitio: una llamada, una visita, un gremio. */
  @Post()
  crear(@Body() cuerpo: unknown) {
    return this.leads.crear(leerLead(cuerpo, ['demo', 'contacto', 'chat', 'prospeccion', 'canal']));
  }

  @Put(':id/etapa')
  @HttpCode(204)
  async mover(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const { etapa, motivo, tenantId } = campos(cuerpo);
    if (!ETAPAS.includes(etapa as Etapa)) throw datosInvalidos('Elige la etapa');
    await this.leads.mover(
      leerId(id),
      {
        etapa: etapa as Etapa,
        motivo: leerOpcional(motivo, 'Escribe por qué se perdió', 300),
        tenantId: esUuid(tenantId) ? tenantId : null,
      },
      operador!.id,
    );
  }

  @Post(':id/actividades')
  @HttpCode(204)
  async actividad(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const { tipo, detalle, proximoPaso } = campos(cuerpo);
    if (!ACTIVIDADES.includes(tipo as string)) throw datosInvalidos('Elige qué hiciste');
    await this.leads.actividad(
      leerId(id),
      {
        tipo: tipo as string,
        detalle: leerTexto(detalle, 'Escribe qué pasó', 1000),
        proximoPaso: proximoPaso ? leerDia(proximoPaso, 'Elige el día del próximo paso') : null,
      },
      operador!.id,
    );
  }
}
