import { expect, it } from 'vitest';
import { ErrorDominio } from './index.js';

it('un error de dominio conserva su código estable y su mensaje', () => {
  const error = new ErrorDominio('LOTE_VENCIDO', 'El lote L-1700 está vencido');

  expect(error).toBeInstanceOf(Error);
  expect(error.codigo).toBe('LOTE_VENCIDO');
  expect(error.message).toBe('El lote L-1700 está vencido');
});
