import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import {
  campos,
  datosInvalidos,
  leerDia,
  leerId,
  leerMonto,
  leerOpcional,
  leerTexto,
  limpiar,
} from '../plataforma/leer.js';
import { Exige } from '../plataforma/permisos.js';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import { esUuid } from '../plataforma/uuid.js';
import { Cobro, MEDIOS, type Pago } from './cobro.js';
import { Comprobantes, MOTIVOS, type Motivo } from './comprobantes.js';
import { leerLineas } from './lineas.js';
import { Mostrador } from './mostrador.js';

@Controller()
export class VentaController {
  constructor(
    @Inject(Mostrador) private readonly mostrador: Mostrador,
    @Inject(Cobro) private readonly cobro: Cobro,
    @Inject(Comprobantes) private readonly comprobantes: Comprobantes,
  ) {}

  @Get('ventas/productos')
  buscar(@Query('buscar') texto: unknown) {
    return this.mostrador.buscar(limpiar(texto, 100));
  }

  @Get('ventas/mostrador')
  alEmpezar() {
    return this.mostrador.mostrador();
  }

  @Get('ventas/productos/:id/alternativas')
  alternativas(@Param('id') id: string) {
    return this.mostrador.alternativas(leerId(id));
  }

  @Get('ventas/presentaciones/:id/equivalente')
  equivalente(@Param('id') id: string) {
    return this.mostrador.equivalente(leerId(id));
  }

  @Post('ventas/cotizar')
  @HttpCode(200)
  cotizar(@Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    return this.mostrador.cotizar(leerLineas(campos(cuerpo).lineas), peticion.sesion!);
  }

  @Post('ventas/cobrar')
  cobrar(@Body() cuerpo: unknown, @Req() peticion: PeticionConSesion) {
    const { sedeId, clave, tipo = '03', clienteId, lineas, pagos } = campos(cuerpo);
    if (!esUuid(sedeId)) throw datosInvalidos('Falta la sede de la venta');
    if (!esUuid(clave)) throw datosInvalidos('Falta la clave de la venta');
    if (tipo !== '01' && tipo !== '03') throw datosInvalidos('Elige boleta o factura');
    if (clienteId && !esUuid(clienteId)) throw datosInvalidos('Elige el cliente');
    return this.cobro.cobrar(
      {
        sedeId,
        clave,
        tipo,
        clienteId: (clienteId as string | undefined) || null,
        lineas: leerLineas(lineas),
        pagos: leerPagos(pagos),
      },
      peticion.sesion!,
    );
  }

  @Get('comprobantes')
  listar(@Query() consulta: unknown) {
    const { buscar, tipo, medio, estado, desde, hasta } = campos(consulta);
    return this.comprobantes.listar(limpiar(buscar, 100), {
      tipo: (['01', '03', '07'] as const).find((posible) => posible === tipo),
      medio: limpiar(medio, 20) || null,
      estado: limpiar(estado, 20) || null,
      desde: desde ? leerDia(desde, 'Elige desde qué día') : null,
      hasta: hasta ? leerDia(hasta, 'Elige hasta qué día') : null,
    });
  }

  @Get('comprobantes/:id')
  obtener(@Param('id') id: string) {
    return this.comprobantes.obtener(leerId(id));
  }

  @Post('comprobantes/:id/nota-credito')
  @Exige('anular')
  anular(@Param('id') id: string, @Body() cuerpo: unknown) {
    const { motivo, detalle } = campos(cuerpo);
    if (typeof motivo !== 'string' || !Object.hasOwn(MOTIVOS, motivo)) {
      throw datosInvalidos('Elige el motivo');
    }
    return this.comprobantes.anular(
      leerId(id),
      motivo as Motivo,
      leerTexto(detalle, 'Escribe el detalle: queda registrado con tu usuario', 500),
    );
  }
}

function leerPagos(valor: unknown): Pago[] {
  if (!Array.isArray(valor) || valor.length === 0 || valor.length > 10) {
    throw datosInvalidos('Elige cómo paga el cliente');
  }
  return valor.map((pago) => {
    const { medio, monto, referencia } = campos(pago);
    if (!MEDIOS.some((conocido) => conocido === medio)) {
      throw datosInvalidos('Elige cómo paga el cliente');
    }
    return {
      medio: medio as Pago['medio'],
      monto: leerMonto(monto, 'Revisa el monto del pago'),
      referencia: leerOpcional(referencia, 'Revisa el número de operación', 50),
    };
  });
}
