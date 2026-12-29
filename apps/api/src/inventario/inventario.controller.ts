import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { campos, limpiar } from '../plataforma/leer.js';
import { Exige } from '../plataforma/permisos.js';
import { Ingreso } from './ingreso.js';
import { Lotes } from './lotes.js';

@Controller()
export class InventarioController {
  constructor(
    @Inject(Ingreso) private readonly ingreso: Ingreso,
    @Inject(Lotes) private readonly lotes: Lotes,
  ) {}

  @Get('lotes')
  @Exige('ver_inventario')
  listar(@Query('buscar') texto: unknown) {
    return this.lotes.listar(limpiar(texto, 100));
  }

  @Post('ingresos')
  @Exige('editar_inventario')
  ingresar(@Body() cuerpo: unknown) {
    return this.ingreso.registrar(campos(cuerpo), 'Ingreso manual');
  }
}
