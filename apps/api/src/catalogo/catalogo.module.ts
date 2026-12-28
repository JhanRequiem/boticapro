import { Module } from '@nestjs/common';
import { CatalogoController } from './catalogo.controller.js';
import { Catalogo } from './catalogo.js';

@Module({ controllers: [CatalogoController], providers: [Catalogo] })
export class CatalogoModule {}
