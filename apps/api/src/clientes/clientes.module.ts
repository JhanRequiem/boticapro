import { Module } from '@nestjs/common';
import { IntegracionesModule } from '../integraciones/integraciones.module.js';
import { ClientesController } from './clientes.controller.js';
import { Clientes } from './clientes.js';
import { Encargos } from './encargos.js';

@Module({
  imports: [IntegracionesModule],
  controllers: [ClientesController],
  providers: [Clientes, Encargos],
  exports: [Encargos],
})
export class ClientesModule {}
