import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { permisosDe } from './permisos.js';
import type { PeticionConSesion } from './sesion.guard.js';
import { serializar } from './serializar.js';

/** Pasa toda respuesta por `serializar` con los permisos del rol: ninguna ruta tiene que pedirlo. */
@Injectable()
export class SerializadorInterceptor implements NestInterceptor {
  intercept(ejecucion: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const { sesion } = ejecucion.switchToHttp().getRequest<PeticionConSesion>();
    const permisos = permisosDe(sesion?.rol);
    return siguiente.handle().pipe(map((respuesta: unknown) => serializar(respuesta, permisos)));
  }
}
