import { Controller, Get, Inject, Module, Req } from '@nestjs/common';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import { Inicio } from './inicio.js';

@Controller('inicio')
class InicioController {
  constructor(@Inject(Inicio) private readonly inicio: Inicio) {}

  @Get()
  resumen(@Req() peticion: PeticionConSesion) {
    return this.inicio.resumen(peticion.sesion!.rol);
  }
}

@Module({ controllers: [InicioController], providers: [Inicio] })
export class InicioModule {}
