import { Module } from '@nestjs/common';
import { CajaModule } from '../caja/caja.module.js';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { Cobro } from './cobro.js';
import { Comprobantes } from './comprobantes.js';
import { Mostrador } from './mostrador.js';
import { VentaController } from './venta.controller.js';

@Module({
  imports: [CajaModule, CatalogoModule],
  controllers: [VentaController],
  providers: [Mostrador, Cobro, Comprobantes],
})
export class VentaModule {}
