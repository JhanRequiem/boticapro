import { describe, expect, it } from 'vitest';
import { aMonto, decimal } from './index.js';

describe('decimal', () => {
  it('suma sin el error del punto flotante', () => {
    expect(aMonto(decimal('0.10').plus('0.20'))).toBe('0.30');
  });

  it('conserva los seis decimales de un costo unitario', () => {
    expect(decimal('0.065125').times(100).toString()).toBe('6.5125');
  });

  it('no acepta number, aunque llegue sin tipos', () => {
    expect(() => decimal(0.1 as unknown as string)).toThrow('Valor decimal inválido');
  });

  it.each(['', '96,00', 'NaN', 'Infinity', '1e3', '0x10', ' 5'])(
    'rechaza el texto «%s»',
    (texto) => {
      expect(() => decimal(texto)).toThrow('Valor decimal inválido');
    },
  );
});

describe('aMonto', () => {
  it('siempre escribe dos decimales', () => {
    expect(aMonto(decimal('96'))).toBe('96.00');
  });

  it.each([
    ['1.005', '1.01'],
    ['1.004999', '1.00'],
    ['-1.005', '-1.01'],
  ])('redondea %s a %s, igual que round() de PostgreSQL', (valor, esperado) => {
    expect(aMonto(decimal(valor))).toBe(esperado);
  });

  it('no pierde céntimos en el monto más grande que admite la base', () => {
    expect(aMonto(decimal('9999999999.99'))).toBe('9999999999.99');
  });
});
