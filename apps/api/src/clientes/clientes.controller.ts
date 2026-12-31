import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  campos,
  datosInvalidos,
  leerCantidad,
  leerId,
  leerMonto,
  leerOpcional,
  leerTexto,
  limpiar,
} from '../plataforma/leer.js';
import { MEDIOS_DE_ARQUEO } from '../caja/caja.js';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import { esUuid } from '../plataforma/uuid.js';
import { Clientes, leerDocumento } from './clientes.js';
import { Encargos, PASOS_A_MANO } from './encargos.js';
import { Exige, Modulo } from '../plataforma/permisos.js';
import { Crm, SEGMENTOS } from './crm.js';
import { Fichas, GRUPOS, type Grupo } from './fichas.js';

@Controller()
export class ClientesController {
  constructor(
    @Inject(Clientes) private readonly clientes: Clientes,
    @Inject(Encargos) private readonly encargos: Encargos,
    @Inject(Fichas) private readonly fichas: Fichas,
    @Inject(Crm) private readonly crm: Crm,
  ) {}

  @Post('clientes/consulta')
  @HttpCode(200)
  consultar(@Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    return this.clientes.consultar(leerDocumento(campos(cuerpo).documento), peticion.sesion!);
  }

  @Post('clientes')
  registrar(@Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    const { documento, nombre } = campos(cuerpo);
    return this.clientes.registrar(
      leerDocumento(documento),
      leerTexto(nombre, 'Escribe el nombre del cliente'),
      peticion.sesion!,
    );
  }

  @Get('clientes')
  @Modulo('clientes')
  listar(@Query() consulta: unknown, @Req() peticion: PeticionConSesion) {
    const { buscar, grupo } = campos(consulta);
    return this.fichas.listar(
      limpiar(buscar, 100),
      peticion.sesion!,
      (Object.keys(GRUPOS) as Grupo[]).find((posible) => posible === grupo),
    );
  }

  @Get('clientes/:id')
  @Modulo('clientes')
  ver(@Param('id') id: string, @Req() peticion: PeticionConSesion) {
    return this.fichas.obtener(leerId(id), peticion.sesion!);
  }

  @Patch('clientes/:id')
  @Modulo('clientes')
  cambiar(@Param('id') id: string, @Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    const { nombre, telefono, cumpleanos, limiteCredito } = campos(cuerpo);
    return this.fichas.cambiar(
      leerId(id),
      {
        nombre:
          nombre === undefined ? undefined : leerTexto(nombre, 'Escribe el nombre del cliente'),
        telefono: telefono === undefined ? undefined : leerTelefono(telefono),
        cumpleanos: cumpleanos === undefined ? undefined : leerCumpleanos(cumpleanos),
        limiteCredito:
          limiteCredito === undefined
            ? undefined
            : leerMonto(limiteCredito, 'Escribe la línea de crédito en soles, o 0', { cero: true }),
      },
      peticion.sesion!,
    );
  }

  @Post('clientes/:id/consentimiento')
  @Modulo('clientes')
  @HttpCode(200)
  consentir(@Param('id') id: string, @Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    const { acepta } = campos(cuerpo);
    if (typeof acepta !== 'boolean') throw datosInvalidos('Di si el cliente acepta los mensajes');
    return this.fichas.consentir(leerId(id), acepta, peticion.sesion!);
  }

  @Post('clientes/:id/tratamientos')
  @Exige('paciente')
  @Modulo('clientes')
  anotarTratamiento(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.fichas.anotarTratamiento(
      leerId(id),
      leerTexto(campos(cuerpo).descripcion, 'Escribe el tratamiento'),
      peticion.sesion!,
    );
  }

  @Post('clientes/:id/tratamientos/:tratamiento/terminar')
  @Exige('paciente')
  @Modulo('clientes')
  @HttpCode(200)
  terminarTratamiento(
    @Param('id') id: string,
    @Param('tratamiento') tratamiento: string,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.fichas.terminarTratamiento(leerId(id), leerId(tratamiento), peticion.sesion!);
  }

  /** El saldo es crédito de clientes: lo ve y lo cobra quien ve costos (doc 05 §2). */
  @Post('clientes/:id/abonos')
  @Exige('costos')
  @Modulo('clientes')
  abonar(@Param('id') id: string, @Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    const { monto, medio, referencia } = campos(cuerpo);
    const elegido = MEDIOS_DE_ARQUEO.find((posible) => posible === medio);
    if (!elegido) throw datosInvalidos('Elige con qué paga');
    return this.fichas.abonar(
      leerId(id),
      {
        monto: leerMonto(monto, 'Escribe cuánto abona, en soles'),
        medio: elegido,
        referencia: leerOpcional(referencia, 'Revisa el número de operación', 50),
      },
      peticion.sesion!,
    );
  }

  @Get('crm')
  @Exige('crm')
  @Modulo('crm')
  segmentos(@Req() peticion: PeticionConSesion) {
    return this.crm.segmentos(peticion.sesion!);
  }

  @Post('crm/mensajes')
  @Exige('crm')
  @Modulo('crm')
  @HttpCode(204)
  escribir(@Body() cuerpo: unknown) {
    const { segmento, clienteId } = campos(cuerpo);
    const elegido = SEGMENTOS.find((posible) => posible === segmento);
    if (!elegido) throw datosInvalidos('Elige el motivo del mensaje');
    if (!esUuid(clienteId)) throw datosInvalidos('Elige el cliente');
    return this.crm.escribir(elegido, clienteId);
  }

  @Get('encargos')
  @Modulo('encargos')
  listarEncargos(@Req() { sesion }: PeticionConSesion) {
    return this.encargos.listar(sesion!);
  }

  @Post('encargos/:id/estado')
  @Modulo('encargos')
  @HttpCode(200)
  avanzarEncargo(@Param('id') id: string, @Body() cuerpo: unknown) {
    const estado = PASOS_A_MANO.find((paso) => paso === campos(cuerpo).estado);
    if (!estado) throw datosInvalidos('Elige el siguiente paso del encargo');
    return this.encargos.pasarA(leerId(id), estado);
  }

  @Post('encargos')
  @Modulo('encargos')
  encargar(@Body() cuerpo: unknown) {
    const { productoId, unidades, clienteId, telefono } = campos(cuerpo);
    if (!esUuid(productoId)) throw datosInvalidos('Elige el producto');
    if (clienteId && !esUuid(clienteId)) throw datosInvalidos('Elige el cliente');
    return this.encargos.registrar({
      productoId,
      unidades: leerCantidad(unidades, 'Escribe cuántas unidades se encargan'),
      clienteId: (clienteId as string | undefined) || null,
      telefono: leerTelefono(telefono),
    });
  }
}

function leerTelefono(valor: unknown): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  const digitos = typeof valor === 'string' ? valor.replace(/[\s-]/g, '') : '';
  if (!/^\+?\d{6,15}$/.test(digitos)) throw datosInvalidos('Revisa el teléfono');
  return digitos;
}

/** Mes y día, sin año: es lo único que hace falta para saludar. */
function leerCumpleanos(valor: unknown): string | null {
  if (valor === null || valor === '') return null;
  // 2024 es bisiesto: el 29 de febrero existe, el 30 no.
  const dia = typeof valor === 'string' ? new Date(`2024-${valor}T00:00:00Z`) : new Date(NaN);
  if (Number.isNaN(dia.getTime()) || dia.toISOString().slice(5, 10) !== valor) {
    throw datosInvalidos('Revisa el día y el mes del cumpleaños');
  }
  return valor;
}
