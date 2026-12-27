import type { CodigoError } from '@boticapro/dominio';

/** Cuerpo de una respuesta de error: el código estable para el programa y el mensaje para la persona. */
export function cuerpoDeError(codigo: CodigoError, message: string, extra: object = {}) {
  return { codigo, message, ...extra };
}
