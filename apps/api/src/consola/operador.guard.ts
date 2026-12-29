import {
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CallHandler,
  type CanActivate,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { exigirMismoOrigen, leerCookie } from '../plataforma/sesion.guard.js';
import { BaseConsola } from './base-consola.js';
import { Operadores, type Operador, type RolOperador } from './operadores.js';

export const COOKIE_OPERADOR = '__Host-operador';
const PUBLICA = 'consola_publica';
const ROLES = 'consola_roles';

/** Una ruta que se usa sin haber entrado: el ingreso y los formularios del sitio. */
export const Publica = () => SetMetadata(PUBLICA, true);
/** Quién puede, además del administrador, que puede todo. */
export const Para = (...roles: RolOperador[]) => SetMetadata(ROLES, roles);

export interface PeticionDeOperador {
  method: string;
  headers: Record<string, string | undefined>;
  operador?: Operador;
  token?: string;
}

@Injectable()
export class OperadorGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Operadores) private readonly operadores: Operadores,
  ) {}

  async canActivate(ejecucion: ExecutionContext): Promise<boolean> {
    const peticion = ejecucion.switchToHttp().getRequest<PeticionDeOperador>();
    const destinos = [ejecucion.getHandler(), ejecucion.getClass()];
    exigirMismoOrigen(peticion);
    if (this.reflector.getAllAndOverride<boolean | undefined>(PUBLICA, destinos)) return true;

    const token = leerCookie(peticion.headers.cookie, COOKIE_OPERADOR);
    const operador = token ? await this.operadores.leer(token) : undefined;
    if (!operador) {
      throw new UnauthorizedException(cuerpoDeError('SESION_REQUERIDA', 'Inicia sesión'));
    }
    const roles = this.reflector.getAllAndOverride<RolOperador[] | undefined>(ROLES, destinos);
    if (operador.rol !== 'administrador' && roles && !roles.includes(operador.rol)) {
      throw new ForbiddenException(
        cuerpoDeError('PERMISO_OPERADOR', 'Tu rol en la consola no tiene permiso para esto'),
      );
    }
    peticion.token = token;
    peticion.operador = operador;
    return true;
  }
}

/** Cada petición, en su transacción. La respuesta sale después del COMMIT. */
@Injectable()
export class TransaccionInterceptor implements NestInterceptor {
  constructor(@Inject(BaseConsola) private readonly base: BaseConsola) {}

  intercept(_: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    return from(
      this.base.enTransaccion(() => lastValueFrom(siguiente.handle(), { defaultValue: undefined })),
    );
  }
}
