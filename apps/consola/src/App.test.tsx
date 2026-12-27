import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { App } from './App';

it('muestra la marca y el nombre de la aplicación', () => {
  render(<App />);

  expect(screen.getByText('BoticaPro')).toBeDefined();
  expect(screen.getByText('Consola del proveedor')).toBeDefined();
});
