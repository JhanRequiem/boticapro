import { Module } from '@nestjs/common';
import { Conteo } from './conteo.js';
import { Ingreso } from './ingreso.js';
import { InventarioController } from './inventario.controller.js';
import { Kardex } from './kardex.js';
import { Lotes } from './lotes.js';
import { Salidas } from './salidas.js';

@Module({
  controllers: [InventarioController],
  providers: [Ingreso, Lotes, Conteo, Salidas, Kardex],
  exports: [Ingreso],
})
export class InventarioModule {}
