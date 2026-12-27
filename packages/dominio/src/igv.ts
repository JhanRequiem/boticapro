import { decimal, type Decimal } from './decimal.js';

/** Viene del catálogo maestro (`catalogo.afectacion_igv`); nunca se decide en el código. */
export type AfectacionIgv = 'gravado' | 'exonerado' | 'inafecto';

export interface LineaIgv {
  afectacion: AfectacionIgv;
  /** Total de la línea al precio de venta: si es gravada, con IGV incluido. */
  total: Decimal;
}

export interface TotalesIgv {
  opGravada: Decimal;
  opExonerada: Decimal;
  opInafecta: Decimal;
  igv: Decimal;
  total: Decimal;
}

/**
 * Separa el IGV incluido en cada línea gravada y suma por afectación (RN-VEN-07).
 * Redondea línea por línea y saca el IGV por diferencia, así
 * `total = gravada + exonerada + inafecta + igv` siempre cuadra al céntimo.
 *
 * @param tasa Tasa vigente en la fecha del comprobante, p. ej. `0.18`.
 */
export function calcularIgv(lineas: readonly LineaIgv[], tasa: Decimal): TotalesIgv {
  const cero = decimal('0');
  const suma = { gravado: cero, exonerado: cero, inafecto: cero };
  let igv = cero;

  for (const { afectacion, total } of lineas) {
    if (total.decimalPlaces() > 2) {
      throw new RangeError(`El total de la línea tiene más de dos decimales: ${total}`);
    }
    const valor = afectacion === 'gravado' ? total.div(tasa.plus(1)).toDecimalPlaces(2) : total;
    suma[afectacion] = suma[afectacion].plus(valor);
    igv = igv.plus(total.minus(valor));
  }

  return {
    opGravada: suma.gravado,
    opExonerada: suma.exonerado,
    opInafecta: suma.inafecto,
    igv,
    total: suma.gravado.plus(suma.exonerado).plus(suma.inafecto).plus(igv),
  };
}
