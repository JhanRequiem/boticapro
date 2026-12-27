import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { BaseDatos } from './base-datos.js';
import { SIN_CONTEXTO, SIN_SEDE, type PeticionConContexto } from './contexto.js';

/**
 * Envuelve cada petición en una transacción con su contexto (RN-PLA-01). La respuesta
 * sale después del COMMIT: el cliente nunca recibe un «listo» de algo que no se guardó.
 */
@Injectable()
export class ContextoInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(BaseDatos) private readonly base: BaseDatos,
  ) {}

  intercept(ejecucion: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const destinos = [ejecucion.getHandler(), ejecucion.getClass()];
    if (
      this.reflector.getAllAndOverride<boolean | undefined>(SIN_CONTEXTO, destinos) ||
      this.reflector.getAllAndOverride<boolean | undefined>(SIN_SEDE, destinos)
    )
      return siguiente.handle();

    const { contexto } = ejecucion.switchToHttp().getRequest<PeticionConContexto>();
    if (!contexto?.tenantId || !contexto.sedeId || !contexto.usuarioId) {
      throw new UnauthorizedException('Inicia sesión y elige una sede');
    }
    return from(
      this.base.enContexto(contexto, () =>
        lastValueFrom(siguiente.handle(), { defaultValue: undefined }),
      ),
    );
  }
}
