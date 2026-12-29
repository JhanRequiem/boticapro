/** Códigos estables de error de dominio (ver CLAUDE.md, «Convenciones»). */
export type CodigoError =
  | 'DATOS_INVALIDOS'
  | 'STOCK_INSUFICIENTE'
  | 'LOTE_VENCIDO'
  | 'LOTE_CON_OTRO_VENCIMIENTO'
  | 'PRODUCTO_PROHIBIDO'
  | 'PRODUCTO_DUPLICADO'
  | 'PRESENTACION_DUPLICADA'
  | 'CODIGO_BARRAS_DUPLICADO'
  | 'RECETA_VENCIDA'
  | 'RECETA_REQUERIDA'
  | 'CONTROLADO_NO_DISPONIBLE'
  | 'TURNO_CERRADO'
  | 'TURNO_ABIERTO'
  | 'VENTA_EN_CURSO'
  | 'VENTA_DE_OTRA_SEDE'
  | 'PAGOS_NO_CUADRAN'
  | 'CLIENTE_REQUERIDO'
  | 'SERIE_NO_CONFIGURADA'
  | 'COMPROBANTE_ANULADO'
  | 'CONTACTO_REQUERIDO'
  | 'DOCUMENTO_NO_ENCONTRADO'
  | 'CONSULTA_NO_DISPONIBLE'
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
