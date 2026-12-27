import { Controller, Get } from '@nestjs/common';
import { SinContexto } from './plataforma/contexto.js';

@Controller('salud')
export class SaludController {
  @Get()
  @SinContexto()
  consultar() {
    return { estado: 'ok' };
  }
}
