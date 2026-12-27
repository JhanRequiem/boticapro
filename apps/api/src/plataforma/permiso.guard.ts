import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { cuerpoDeError } from './error-http.js';
import { EXIGE, permisosDe, type Permiso } from './permisos.js';
import type { PeticionConSesion } from './sesion.guard.js';

/** Rechaza con 403 a quien no tiene el permiso de `@Exige`. Corre después del guard de sesión. */
@Injectable()
export class PermisoGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(ejecucion: ExecutionContext): boolean {
    const exigidos = this.reflector
      .getAll<(Permiso | undefined)[]>(EXIGE, [ejecucion.getClass(), ejecucion.getHandler()])
      .filter((permiso) => permiso !== undefined);
    const { sesion } = ejecucion.switchToHttp().getRequest<PeticionConSesion>();
    const permisos = permisosDe(sesion?.rol);

    const falta = exigidos.find((permiso) => !permisos.has(permiso));
    if (falta) {
      throw new ForbiddenException(
        cuerpoDeError(`PERMISO_${falta.toUpperCase()}`, 'Tu rol no tiene permiso para esto'),
      );
    }
    return true;
  }
}
