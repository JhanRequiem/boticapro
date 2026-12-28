import { Module } from '@nestjs/common';
import { CatalogoModule } from './catalogo/catalogo.module.js';
import { PlataformaModule } from './plataforma/plataforma.module.js';
import { SaludController } from './salud.controller.js';

@Module({ imports: [PlataformaModule, CatalogoModule], controllers: [SaludController] })
export class AppModule {}
