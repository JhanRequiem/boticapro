import { Module } from '@nestjs/common';
import { CajaModule } from './caja/caja.module.js';
import { CatalogoModule } from './catalogo/catalogo.module.js';
import { ClientesModule } from './clientes/clientes.module.js';
import { ComprasModule } from './compras/compras.module.js';
import { CuentaModule } from './cuenta/cuenta.module.js';
import { CumplimientoModule } from './cumplimiento/cumplimiento.module.js';
import { DispensacionModule } from './dispensacion/dispensacion.module.js';
import { ReportesModule } from './reportes/reportes.module.js';
import { IntegracionesModule } from './integraciones/integraciones.module.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { PlataformaModule } from './plataforma/plataforma.module.js';
import { SaludController } from './salud.controller.js';
import { VentaModule } from './venta/venta.module.js';

@Module({
  imports: [
    PlataformaModule,
    CatalogoModule,
    InventarioModule,
    CajaModule,
    IntegracionesModule,
    ClientesModule,
    VentaModule,
    ComprasModule,
    DispensacionModule,
    CumplimientoModule,
    CuentaModule,
    ReportesModule,
  ],
  controllers: [SaludController],
})
export class AppModule {}
