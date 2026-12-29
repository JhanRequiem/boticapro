import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { campos, datosInvalidos, leerCantidad, leerId, leerTexto } from '../plataforma/leer.js';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import { esUuid } from '../plataforma/uuid.js';
import { Clientes, leerDocumento } from './clientes.js';
import { Encargos, PASOS_A_MANO } from './encargos.js';
import { Modulo } from '../plataforma/permisos.js';

@Controller()
export class ClientesController {
  constructor(
    @Inject(Clientes) private readonly clientes: Clientes,
    @Inject(Encargos) private readonly encargos: Encargos,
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

  @Get('encargos')
  @Modulo('encargos')
  listarEncargos() {
    return this.encargos.listar();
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
