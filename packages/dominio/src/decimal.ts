import { Decimal as DecimalJs } from 'decimal.js';

/** Copia propia, para que nadie cambie la precisión ni el redondeo desde fuera. */
const DecimalDominio = DecimalJs.clone({ precision: 40, rounding: DecimalJs.ROUND_HALF_UP });

export type Decimal = DecimalJs;

/**
 * Convierte el texto de una columna `numeric` en un decimal exacto. No acepta
 * `number`: para entonces el céntimo ya pudo perderse en el punto flotante.
 */
export function decimal(valor: string): Decimal {
  if (typeof valor !== 'string' || !/^-?\d+(\.\d+)?$/.test(valor)) {
    throw new TypeError(`Valor decimal inválido: «${valor}»`);
  }
  return new DecimalDominio(valor);
}

/** Monto con dos decimales, listo para `numeric(12,2)`. Redondea igual que PostgreSQL. */
export function aMonto(valor: Decimal): string {
  return valor.toFixed(2, DecimalJs.ROUND_HALF_UP);
}
