import { Module } from '@nestjs/common';
import { IntegracionesModule } from '../integraciones/integraciones.module.js';
import { ClientesController } from './clientes.controller.js';
import { Clientes } from './clientes.js';
import { CajaModule } from '../caja/caja.module.js';
import { Crm } from './crm.js';
import { Fichas } from './fichas.js';
import { Encargos } from './encargos.js';

@Module({
  imports: [IntegracionesModule, CajaModule],
  controllers: [ClientesController],
  providers: [Clientes, Encargos, Fichas, Crm],
  exports: [Encargos],
})
export class ClientesModule {}
