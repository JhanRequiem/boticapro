import { Controller, Get } from '@nestjs/common';

@Controller('salud')
export class SaludController {
  @Get()
  consultar() {
    return { estado: 'ok' };
  }
}
