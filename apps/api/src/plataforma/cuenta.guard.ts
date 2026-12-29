import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { cuerpoDeError } from './error-http.js';
import { MODULO, SIEMPRE } from './permisos.js';
import type { PeticionConSesion } from './sesion.guard.js';

const EN_SOLO_LECTURA: Record<string, string> = {
  vencida: 'Tu prueba gratuita terminó. Elige un plan en «Mi suscripción» para seguir operando',
  suspendida:
    'Tu cuenta está suspendida por falta de pago. Actualiza tu tarjeta en «Mi suscripción»',
  cancelada: 'Esta cuenta está cancelada. Tus datos siguen aquí y los puedes exportar',
};

/**
 * Lo que la cuenta permite, en cada petición (RN-PLA-02, RN-PLA-03): los módulos de su plan,
 * solo lectura si dejó de pagar, y solo lectura siempre para soporte. Los datos nunca se
 * esconden por falta de pago: la botica los necesita ante una inspección.
 */
@Injectable()
export class CuentaGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(ejecucion: ExecutionContext): boolean {
    const { method, sesion } = ejecucion.switchToHttp().getRequest<PeticionConSesion>();
    if (!sesion) return true;
    const destinos = [ejecucion.getHandler(), ejecucion.getClass()];

    const modulo = this.reflector.getAllAndOverride<string | undefined>(MODULO, destinos);
    if (modulo && !sesion.modulos.includes(modulo)) {
      throw new ForbiddenException(
        cuerpoDeError('MODULO_CERRADO', `Tu plan ${sesion.plan} no incluye este módulo`),
      );
    }
    if (method === 'GET') return true;
    if (this.reflector.getAllAndOverride<boolean | undefined>(SIEMPRE, destinos)) return true;
    if (sesion.soporte) {
      throw new ForbiddenException(
        cuerpoDeError('PERMISO_SOPORTE', 'Una sesión de soporte mira, pero no cambia nada'),
      );
    }
    const motivo = EN_SOLO_LECTURA[sesion.cuenta];
    if (motivo) throw new ForbiddenException(cuerpoDeError('CUENTA_SUSPENDIDA', motivo));
    return true;
  }
}
