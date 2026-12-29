import { Module } from '@nestjs/common';
import { CajaController } from './caja.controller.js';
import { Caja } from './caja.js';

@Module({ controllers: [CajaController], providers: [Caja], exports: [Caja] })
export class CajaModule {}
