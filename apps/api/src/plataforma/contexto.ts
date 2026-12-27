import { SetMetadata } from '@nestjs/common';

/** Quién opera y dónde. Sale siempre de la sesión, nunca de lo que mande el cliente. */
export interface Contexto {
  tenantId: string;
  sedeId: string;
  usuarioId: string;
}

/** La petición ya autenticada: el guard de sesión deja aquí el contexto. */
export interface PeticionConContexto {
  contexto?: Contexto;
}

export const SIN_CONTEXTO = 'sin_contexto';

/** Marca una ruta que no toca datos de la botica. Sin esta marca, se exige contexto. */
export const SinContexto = () => SetMetadata(SIN_CONTEXTO, true);
