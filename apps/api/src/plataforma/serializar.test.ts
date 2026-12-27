import { describe, expect, it } from 'vitest';
import type { Permiso } from './permisos.js';
import { serializar } from './serializar.js';

const NINGUNO: ReadonlySet<Permiso> = new Set();
const COSTOS: ReadonlySet<Permiso> = new Set(['costos']);

describe('campos de costo', () => {
  it.each([
    'costo_unitario',
    'costoTotal',
    'costos',
    'margen',
    'margenPorcentaje',
    'margenes',
    'stock_valorizado',
    'valorizacion',
    'utilidad',
    'ganancia_bruta',
    'rentabilidad',
    'limite_credito',
    'saldoCredito',
    'credito',
  ])('omite %s, a cualquier profundidad', (campo) => {
    expect(serializar({ a: [{ [campo]: '0.21', b: 1 }] }, NINGUNO)).toEqual({ a: [{ b: 1 }] });
    expect(serializar({ [campo]: '0.21' }, COSTOS)).toEqual({ [campo]: '0.21' });
  });

  it.each(['nota_credito_id', 'notaDeCredito', 'dias_credito', 'costado', 'precio', 'total'])(
    'conserva %s',
    (campo) => {
      expect(serializar({ [campo]: 1 }, NINGUNO)).toEqual({ [campo]: 1 });
    },
  );
});

describe('campos de paciente', () => {
  it('enmascara al paciente como objeto y como campos sueltos', () => {
    const receta = {
      paciente: { nombre: 'Ana Ruiz', documento: '41', direccion: 'Lima' },
      pacienteNombre: 'Ana  Ruiz',
      paciente_edad: 40,
      prescriptor_nombre: 'Dra. Paz',
    };

    expect(serializar(receta, COSTOS)).toEqual({
      paciente: '········',
      pacienteNombre: 'A·  R·',
      paciente_edad: '········',
      prescriptor_nombre: 'Dra. Paz',
    });
  });

  it('del tratamiento no quedan ni las iniciales', () => {
    expect(serializar({ tratamiento_nombre: 'Metformina 850 mg' }, COSTOS)).toEqual({
      tratamiento_nombre: '········',
    });
  });

  it('un dato que no existe sigue vacío: no simula que lo hay', () => {
    expect(
      serializar({ paciente_documento: null, tratamiento: undefined, tratamientos: [] }, COSTOS),
    ).toEqual({ paciente_documento: null, tratamiento: undefined, tratamientos: [] });
  });

  it('el nombre de lo que no es una persona se conserva', () => {
    expect(serializar({ nombre: 'Panadol', numero: 'L-1' }, NINGUNO)).toEqual({
      nombre: 'Panadol',
      numero: 'L-1',
    });
  });
});

it('respeta fechas y objetos con su propio JSON, y también los filtra', () => {
  const fecha = new Date('2026-12-05T02:30:00Z');
  const conJson = { toJSON: () => ({ costo: 1, total: 2 }) };

  expect(JSON.stringify(serializar({ fecha, conJson }, NINGUNO))).toBe(
    '{"fecha":"2026-12-05T02:30:00.000Z","conJson":{"total":2}}',
  );
});
