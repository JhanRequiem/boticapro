import { Module } from '@nestjs/common';
import { PlataformaModule } from './plataforma/plataforma.module.js';
import { SaludController } from './salud.controller.js';

@Module({ imports: [PlataformaModule], controllers: [SaludController] })
export class AppModule {}
