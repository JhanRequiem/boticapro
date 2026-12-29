import { Module } from '@nestjs/common';
import { Ingreso } from './ingreso.js';
import { InventarioController } from './inventario.controller.js';
import { Lotes } from './lotes.js';

@Module({ controllers: [InventarioController], providers: [Ingreso, Lotes], exports: [Ingreso] })
export class InventarioModule {}
