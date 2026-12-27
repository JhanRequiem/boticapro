import { describe, expect, it } from 'vitest';
import { aMonto, calcularIgv, decimal, type LineaIgv, type TotalesIgv } from './index.js';

const TASA = decimal('0.18');

const linea = (afectacion: LineaIgv['afectacion'], total: string): LineaIgv => ({
  afectacion,
  total: decimal(total),
});

/** Los totales como texto, tal como se guardan en `comprobante`. */
const enTexto = (totales: TotalesIgv) =>
  Object.fromEntries(Object.entries(totales).map(([campo, valor]) => [campo, aMonto(valor)]));

describe('CA-30 IGV por línea según la afectación', () => {
  it('CA-30 Lantus exonerado a S/ 96,00: op. exonerada 96,00 e IGV 0,00', () => {
    expect(enTexto(calcularIgv([linea('exonerado', '96.00')], TASA))).toEqual({
      opGravada: '0.00',
      opExonerada: '96.00',
      opInafecta: '0.00',
      igv: '0.00',
      total: '96.00',
    });
  });

  it('CA-30 una línea gravada de S/ 11,80: op. gravada 10,00 e IGV 1,80', () => {
    expect(enTexto(calcularIgv([linea('gravado', '11.80')], TASA))).toEqual({
      opGravada: '10.00',
      opExonerada: '0.00',
      opInafecta: '0.00',
      igv: '1.80',
      total: '11.80',
    });
  });

  it('CA-30 boleta mixta: cada afectación va a su total y el IGV sale solo de lo gravado', () => {
    const lineas = [
      linea('exonerado', '96.00'),
      linea('gravado', '11.80'),
      linea('inafecto', '5.00'),
    ];

    expect(enTexto(calcularIgv(lineas, TASA))).toEqual({
      opGravada: '10.00',
      opExonerada: '96.00',
      opInafecta: '5.00',
      igv: '1.80',
      total: '112.80',
    });
  });
});

it('redondea en cada línea y no al final: tres de S/ 1,00 dan IGV 0,45 y no 0,46', () => {
  const lineas = [linea('gravado', '1.00'), linea('gravado', '1.00'), linea('gravado', '1.00')];

  expect(enTexto(calcularIgv(lineas, TASA))).toMatchObject({
    opGravada: '2.55',
    igv: '0.45',
    total: '3.00',
  });
});

it('los totales siempre cuadran al céntimo, como exige la restricción total_cuadra', () => {
  for (let centimos = 1; centimos <= 2000; centimos++) {
    const total = decimal(String(centimos)).div(100);
    const t = calcularIgv([{ afectacion: 'gravado', total }], TASA);

    const suma = decimal(aMonto(t.opGravada)).plus(aMonto(t.igv));
    expect(aMonto(suma)).toBe(aMonto(total));
  }
});

it('usa la tasa que recibe', () => {
  expect(enTexto(calcularIgv([linea('gravado', '11.00')], decimal('0.10')))).toMatchObject({
    opGravada: '10.00',
    igv: '1.00',
  });
});

it('rechaza una línea con fracciones de céntimo', () => {
  expect(() => calcularIgv([linea('gravado', '1.005')], TASA)).toThrow('más de dos decimales');
});
