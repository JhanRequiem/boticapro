import { Controller, Get, Inject, Module, Query, Req } from '@nestjs/common';
import { BaseDatos } from '../plataforma/base-datos.js';
import { establecimiento } from '../plataforma/establecimiento.js';
import { datosInvalidos, leerDia } from '../plataforma/leer.js';
import { Exige, Modulo } from '../plataforma/permisos.js';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import { Libro, type Rango } from './libro.js';

/** «2026-4» → del 1 de octubre al 31 de diciembre de 2026. */
export function leerTrimestre(valor: unknown): Rango & { trimestre: string } {
  const partes = typeof valor === 'string' ? /^(20\d\d)-([1-4])$/.exec(valor) : null;
  if (!partes) throw datosInvalidos('Elige el trimestre');
  const anio = Number(partes[1]);
  const mes = (Number(partes[2]) - 1) * 3;
  const dia = (fecha: Date) => fecha.toISOString().slice(0, 10);
  return {
    trimestre: partes[0],
    desde: dia(new Date(Date.UTC(anio, mes, 1))),
    hasta: dia(new Date(Date.UTC(anio, mes + 3, 0))),
  };
}

@Controller('controlados')
@Modulo('controlados')
@Exige('controlados')
export class ControladosController {
  constructor(
    @Inject(Libro) private readonly libro: Libro,
    @Inject(BaseDatos) private readonly base: BaseDatos,
  ) {}

  @Get('libro')
  async ver(
    @Query('desde') desde: unknown,
    @Query('hasta') hasta: unknown,
    @Req() peticion: PeticionConSesion,
  ) {
    const rango = {
      desde: leerDia(desde, 'Elige desde qué día'),
      hasta: leerDia(hasta, 'Elige hasta qué día'),
    };
    return {
      establecimiento: await establecimiento(this.base),
      ...(await this.libro.ver(rango, peticion.sesion!)),
    };
  }

  @Get('balance')
  async balance(@Query('trimestre') valor: unknown) {
    const periodo = leerTrimestre(valor);
    return {
      establecimiento: await establecimiento(this.base),
      ...periodo,
      productos: await this.libro.balance(periodo),
    };
  }
}

@Module({ controllers: [ControladosController], providers: [Libro], exports: [Libro] })
export class DispensacionModule {}
