import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SIN_CONTEXTO, SIN_SEDE, type PeticionConContexto } from './contexto.js';
import { cuerpoDeError } from './error-http.js';
import { Sesiones, type Sesion } from './sesiones.js';

/** `__Host-`: el navegador solo la acepta con HTTPS y no la comparte con otros subdominios. */
export const COOKIE_SESION = '__Host-sesion';

/** La petición con su sesión, que el guard lee de la base cada vez. */
export interface PeticionConSesion extends PeticionConContexto {
  method: string;
  headers: Record<string, string | undefined>;
  sesion?: Sesion;
  token?: string;
}

/**
 * Exige sesión vigente y sede propia en toda ruta (RN-PLA-05, RN-PLA-01). Lee la sesión
 * en cada petición: al desactivar a alguien o quitarle una sede, el efecto es inmediato.
 */
@Injectable()
export class SesionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Sesiones) private readonly sesiones: Sesiones,
  ) {}

  async canActivate(ejecucion: ExecutionContext): Promise<boolean> {
    const peticion = ejecucion.switchToHttp().getRequest<PeticionConSesion>();
    exigirMismoOrigen(peticion);
    if (this.marcada(SIN_CONTEXTO, ejecucion)) return true;

    const token = leerCookie(peticion.headers.cookie, COOKIE_SESION);
    const sesion = token ? await this.sesiones.leer(token) : undefined;
    if (!sesion) {
      throw new UnauthorizedException(cuerpoDeError('SESION_REQUERIDA', 'Inicia sesión'));
    }
    peticion.token = token;
    peticion.sesion = sesion;
    if (this.marcada(SIN_SEDE, ejecucion)) return true;

    const { tenantId, sedeId, usuarioId } = sesion;
    if (!sedeId) {
      throw new ForbiddenException(cuerpoDeError('SEDE_REQUERIDA', 'Elige una sede para seguir'));
    }
    peticion.contexto = { tenantId, sedeId, usuarioId };
    return true;
  }

  private marcada(marca: string, ejecucion: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(marca, [
        ejecucion.getHandler(),
        ejecucion.getClass(),
      ]) ?? false
    );
  }
}

/** CSRF: el navegador dice de dónde viene la petición, y una página ajena no puede falsearlo. */
export function exigirMismoOrigen({
  method,
  headers,
}: Pick<PeticionConSesion, 'method' | 'headers'>): void {
  if (method === 'GET' || method === 'HEAD') return;
  const origen = headers['sec-fetch-site'];
  if (origen && origen !== 'same-origin' && origen !== 'none') {
    throw new ForbiddenException(
      cuerpoDeError('ORIGEN_NO_PERMITIDO', 'La petición no viene de BoticaPro'),
    );
  }
}

export function leerCookie(cabecera: string | undefined, nombre: string): string | undefined {
  return cabecera
    ?.split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${nombre}=`))
    ?.slice(nombre.length + 1);
}
