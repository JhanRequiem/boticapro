import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { InventarioModule } from '../inventario/inventario.module.js';
import { CuentaController } from './cuenta.controller.js';
import { MiCuenta } from './mi-cuenta.js';
import { Migracion } from './migracion.js';
import { Sedes } from './sedes.js';
import { Usuarios } from './usuarios.js';

@Module({
  imports: [CatalogoModule, InventarioModule],
  controllers: [CuentaController],
  providers: [MiCuenta, Usuarios, Sedes, Migracion],
})
export class CuentaModule {}
