import { Controller, Get, Inject, Module, type OnModuleInit } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, HttpAdapterHost } from '@nestjs/core';
import { CONSULTA, ConsultaDePrueba } from '../integraciones/consulta.js';
import { usarPrueba } from '../integraciones/integraciones.module.js';
import { AtencionController } from './atencion.controller.js';
import { BaseConsola, URL_BASE_CONSOLA } from './base-consola.js';
import { BitacoraConsola } from './bitacora-consola.js';
import { CatalogoController } from './catalogo.controller.js';
import { CatalogoMaestro } from './catalogo-maestro.js';
import { Cobranza } from './cobranza.js';
import { Cuentas } from './cuentas.js';
import { GestionController, LeadsController } from './gestion.controller.js';
import { IngresoController } from './ingreso.controller.js';
import { Leads } from './leads.js';
import { OperadorGuard, Publica, TransaccionInterceptor } from './operador.guard.js';
import { CODIGO_DE_PRUEBA, Operadores, SEGUNDO_FACTOR } from './operadores.js';
import { PASARELA, PasarelaDePrueba } from './pasarela.js';
import { PublicoController } from './publico.controller.js';
import { Tareas } from './tareas.js';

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
  controllers: [
    SaludController,
    IngresoController,
    CatalogoController,
    GestionController,
    LeadsController,
    AtencionController,
    PublicoController,
  ],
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
    { provide: SEGUNDO_FACTOR, useFactory: () => process.env.SEGUNDO_FACTOR === 'si' },
    BaseConsola,
    Operadores,
    CatalogoMaestro,
    BitacoraConsola,
    Cuentas,
    Cobranza,
    Leads,
    Tareas,
    { provide: PASARELA, useFactory: () => (usarPrueba() ? new PasarelaDePrueba() : null) },
    { provide: CONSULTA, useFactory: () => (usarPrueba() ? new ConsultaDePrueba() : null) },
    { provide: APP_GUARD, useClass: OperadorGuard },
    { provide: APP_INTERCEPTOR, useClass: TransaccionInterceptor },
  ],
})
export class ConsolaModule implements OnModuleInit {
  constructor(@Inject(HttpAdapterHost) private readonly servidor: HttpAdapterHost) {}

  /** El tope de envíos del sitio es por dirección: hace falta la del visitante, no la del proxy. */
  onModuleInit() {
    const express = this.servidor.httpAdapter.getInstance<{
      set(nombre: string, valor: string): void;
    }>();
    express.set('trust proxy', 'loopback, linklocal, uniquelocal');
  }
}
