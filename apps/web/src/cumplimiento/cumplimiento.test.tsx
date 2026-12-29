import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { conApi, type Respuesta } from '../con-api';
import { hoyEnLima } from '../fechas';

const sesion = (rol: string): Respuesta => [
  200,
  {
    usuario: { id: 'u', nombre: 'Rosa Medina', rol },
    empresa: 'Botica San Martín',
    sedeId: 'central',
    sedes: [{ id: 'central', nombre: 'Sede Central' }],
  },
];
const pulsar = async (nombre: string) =>
  fireEvent.click(await screen.findByRole('button', { name: nombre }));
const escribir = async (etiqueta: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(etiqueta), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('fuera de rango pide la acción correctiva apenas se escribe (RN-CUM-03)', async () => {
  const ambiente = { tMin: '2', tMax: '8', hMin: '30', hMax: '70' };
  const pedidos = conApi({
    'GET /api/sesion': [sesion('quimico_farmaceutico')],
    [`GET /api/temperatura?desde=${hoyEnLima(-29)}&hasta=${hoyEnLima()}`]: [
      [
        200,
        {
          ambientes: [
            { ...ambiente, id: 'sala', nombre: 'Sala', registradoHoy: true },
            { ...ambiente, id: 'frio', nombre: 'Refrigeración', registradoHoy: false },
          ],
          registros: [],
          huecos: [],
        },
      ],
    ],
    'POST /api/temperatura': [[201, { fueraDeRango: true }]],
  });
  await pulsar('Temperatura');
  await escribir('Humedad (%)', '50');
  await escribir('Temperatura (°C)', '7,9');
  expect(screen.queryByLabelText('Acción correctiva')).toBeNull();
  await escribir('Temperatura (°C)', '9,4');
  await escribir('Acción correctiva', 'Se ajustó el termostato');
  await pulsar('Guardar registro');

  expect((await screen.findByRole('status')).textContent).toContain('Refrigeración: registrado');
  // Se ofrece primero el ambiente que falta hoy.
  expect(pedidos.find(({ ruta }) => ruta.startsWith('POST'))!.cuerpo).toEqual({
    ambienteId: 'frio',
    temperatura: '9.4',
    humedad: '50',
    accionCorrectiva: 'Se ajustó el termostato',
  });
});

it('el administrador no ve el libro de controlados ni el expediente (doc 05)', async () => {
  conApi({ 'GET /api/sesion': [sesion('administrador')] });
  await screen.findByRole('button', { name: 'Genéricos' });
  for (const nombre of ['Controlados', 'Expediente']) {
    expect(screen.queryByRole('button', { name: nombre })).toBeNull();
  }
});
