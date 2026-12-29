import { Module } from '@nestjs/common';
import { CONSULTA, ConsultaDePrueba } from './consulta.js';
import { EMISOR, EmisorDePrueba } from './emisor.js';
import { Envios } from './envios.js';

/**
 * Los adaptadores de prueba solo se usan si se piden: sin `INTEGRACIONES=prueba`, un
 * comprobante queda «pendiente» en vez de decir «aceptado» sin haber llegado a SUNAT.
 */
export function usarPrueba(entorno: NodeJS.ProcessEnv = process.env): boolean {
  if (entorno.INTEGRACIONES !== 'prueba') return false;
  if (entorno.NODE_ENV === 'production') {
    throw new Error('INTEGRACIONES=prueba no se puede usar en producción');
  }
  return true;
}

@Module({
  providers: [
    { provide: EMISOR, useFactory: () => (usarPrueba() ? new EmisorDePrueba() : null) },
    { provide: CONSULTA, useFactory: () => (usarPrueba() ? new ConsultaDePrueba() : null) },
    Envios,
  ],
  exports: [CONSULTA],
})
export class IntegracionesModule {}
