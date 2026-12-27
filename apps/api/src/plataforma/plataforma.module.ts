import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { BaseDatos, URL_BASE_DATOS } from './base-datos.js';
import { ContextoInterceptor } from './contexto.interceptor.js';

/** Global: todos los módulos de dominio consultan la base a través de `BaseDatos`. */
@Global()
@Module({
  providers: [
    {
      provide: URL_BASE_DATOS,
      useFactory: () => {
        const url = process.env.DATABASE_URL;
        if (!url) throw new Error('Falta DATABASE_URL: la conexión con el rol boticapro_app');
        return url;
      },
    },
    BaseDatos,
    { provide: APP_INTERCEPTOR, useClass: ContextoInterceptor },
  ],
  exports: [BaseDatos],
})
export class PlataformaModule {}
