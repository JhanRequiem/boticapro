import { Module } from '@nestjs/common';
import { ClientesModule } from '../clientes/clientes.module.js';
import { InventarioModule } from '../inventario/inventario.module.js';
import { ComprasController } from './compras.controller.js';
import { Ordenes } from './ordenes.js';
import { Proveedores } from './proveedores.js';
import { Recepciones } from './recepciones.js';

@Module({
  imports: [InventarioModule, ClientesModule],
  controllers: [ComprasController],
  providers: [Proveedores, Ordenes, Recepciones],
})
export class ComprasModule {}
