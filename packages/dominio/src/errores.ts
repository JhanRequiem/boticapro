/** Códigos estables de error de dominio (ver CLAUDE.md, «Convenciones»). */
export type CodigoError =
  | 'STOCK_INSUFICIENTE'
  | 'LOTE_VENCIDO'
  | 'PRODUCTO_PROHIBIDO'
  | 'PRODUCTO_DUPLICADO'
  | 'PRESENTACION_DUPLICADA'
  | 'CODIGO_BARRAS_DUPLICADO'
  | 'RECETA_VENCIDA'
  | 'TURNO_CERRADO'
  | 'LIMITE_PLAN'
  | 'CREDENCIALES_INVALIDAS'
  | 'INGRESO_BLOQUEADO'
  | 'EMPRESA_REQUERIDA'
  | 'SESION_REQUERIDA'
  | 'SEDE_REQUERIDA'
  | 'ORIGEN_NO_PERMITIDO'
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
