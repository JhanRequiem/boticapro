/** Códigos estables de error de dominio (ver CLAUDE.md, «Convenciones»). */
export type CodigoError =
  | 'STOCK_INSUFICIENTE'
  | 'LOTE_VENCIDO'
  | 'PRODUCTO_PROHIBIDO'
  | 'RECETA_VENCIDA'
  | 'TURNO_CERRADO'
  | 'LIMITE_PLAN'
  | `PERMISO_${string}`;

export class ErrorDominio extends Error {
  override readonly name = 'ErrorDominio';

  constructor(
    readonly codigo: CodigoError,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
