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
export const SIN_SEDE = 'sin_sede';

/** Marca una ruta pública, que no toca datos de la botica. Sin esta marca, se exige contexto. */
export const SinContexto = () => SetMetadata(SIN_CONTEXTO, true);

/** Marca una ruta que exige sesión pero no sede elegida. No puede consultar datos de la botica. */
export const SinSede = () => SetMetadata(SIN_SEDE, true);
