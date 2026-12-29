import { Global, Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { BaseDatos, URL_BASE_DATOS } from './base-datos.js';
import { Bitacora } from './bitacora.js';
import { ContextoInterceptor } from './contexto.interceptor.js';
import { CuentaGuard } from './cuenta.guard.js';
import { PermisoGuard } from './permiso.guard.js';
import { SerializadorInterceptor } from './serializador.interceptor.js';
import { SesionController } from './sesion.controller.js';
import { SesionGuard } from './sesion.guard.js';
import { Sesiones } from './sesiones.js';

/** Global: todos los módulos de dominio consultan la base a través de `BaseDatos` y anotan en `Bitacora`. */
@Global()
@Module({
  controllers: [SesionController],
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
    Bitacora,
    Sesiones,
    SesionGuard,
    { provide: APP_GUARD, useExisting: SesionGuard },
    // Después del de sesión: necesita saber el rol.
    { provide: APP_GUARD, useClass: PermisoGuard },
    { provide: APP_GUARD, useClass: CuentaGuard },
    { provide: APP_INTERCEPTOR, useClass: ContextoInterceptor },
    { provide: APP_INTERCEPTOR, useClass: SerializadorInterceptor },
  ],
  exports: [BaseDatos, Bitacora, Sesiones],
})
export class PlataformaModule {}
