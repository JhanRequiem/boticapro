import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { BaseConsola, URL_BASE_CONSOLA } from './base-consola.js';
import { CatalogoController } from './catalogo.controller.js';
import { CatalogoMaestro } from './catalogo-maestro.js';
import { IngresoController } from './ingreso.controller.js';
import { OperadorGuard, Publica, TransaccionInterceptor } from './operador.guard.js';
import { CODIGO_DE_PRUEBA, Operadores } from './operadores.js';

@Controller('salud')
class SaludController {
  @Get()
  @Publica()
  salud() {
    return { estado: 'ok' };
  }
}

/** La API de la consola del proveedor: arranca aparte de la de las boticas (`main-consola.ts`). */
@Module({
  controllers: [SaludController, IngresoController, CatalogoController],
  providers: [
    {
      provide: URL_BASE_CONSOLA,
      useFactory: () => {
        const url = process.env.DATABASE_URL_CONSOLA;
        if (!url)
          throw new Error('Falta DATABASE_URL_CONSOLA: la conexión con el rol boticapro_consola');
        return url;
      },
    },
    {
      provide: CODIGO_DE_PRUEBA,
      useFactory: () => {
        const codigo = process.env.CODIGO_DE_PRUEBA;
        if (codigo && process.env.NODE_ENV === 'production') {
          throw new Error('CODIGO_DE_PRUEBA no se puede usar en producción');
        }
        return codigo || undefined;
      },
    },
    BaseConsola,
    Operadores,
    CatalogoMaestro,
    { provide: APP_GUARD, useClass: OperadorGuard },
    { provide: APP_INTERCEPTOR, useClass: TransaccionInterceptor },
  ],
})
export class ConsolaModule {}
