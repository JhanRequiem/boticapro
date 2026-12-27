import { expect, it } from 'vitest';
import { fechaNegocio } from './index.js';

it('CA-32 a las 21:30 del 5 de diciembre en Lima, la fecha de negocio es el 5 y no el 6', () => {
  expect(fechaNegocio(new Date('2026-12-06T02:30:00Z'))).toBe('2026-12-05');
});

it('el día cambia a la medianoche de Lima (05:00 UTC)', () => {
  expect(fechaNegocio(new Date('2026-12-06T04:59:59.999Z'))).toBe('2026-12-05');
  expect(fechaNegocio(new Date('2026-12-06T05:00:00Z'))).toBe('2026-12-06');
});

it('la noche del 31 de diciembre sigue siendo del año que termina', () => {
  expect(fechaNegocio(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
});
