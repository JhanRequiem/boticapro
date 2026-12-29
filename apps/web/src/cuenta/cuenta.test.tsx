import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { conApi, type Respuesta } from '../con-api';

const sesion = (mas: object = {}, rol = 'director_tecnico'): Respuesta => [
  200,
  {
    usuario: { id: 'u', nombre: 'Rosa Medina', rol },
    empresa: 'Botica San Martín',
    sedeId: 'central',
    sedes: [{ id: 'central', nombre: 'Sede Central' }],
    ...mas,
  },
];
const pulsar = async (nombre: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name: nombre }));
const escribir = async (etiqueta: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(etiqueta), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CUENTA = {
  plan: 'botica',
  planNombre: 'Botica',
  modulos: ['pos'],
  maxSedes: 1,
  maxUsuarios: 4,
  estado: 'activa',
  pruebaHasta: null,
  tarjeta: null,
  cobros: [],
  planes: [],
  uso: { sedes: 1, usuarios: 2, comprobantesMes: 10 },
};

it('el menú solo ofrece los módulos del plan (RN-PLA-02)', async () => {
  conApi({ 'GET /api/sesion': [sesion({ modulos: ['pos', 'caja', 'inventario'] })] });
  await screen.findByRole('button', { name: 'Caja' });
  for (const nombre of ['Controlados', 'Expediente', 'Temperatura']) {
    expect(screen.queryByRole('button', { name: nombre })).toBeNull();
  }
});

it('el número de la tarjeta no sale del navegador (RN-PLA-04)', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [sesion()],
    'GET /api/suscripcion': [[200, CUENTA]],
    'POST /api/suscripcion/tarjeta': [[204]],
  });
  await pulsar('Mi suscripción');
  await pulsar('Registrar tarjeta');
  await escribir('Número de la tarjeta', '4242 4242 4242 4241');
  await escribir('Vence (MM/AA)', '12/99');
  await pulsar('Guardar tarjeta');
  expect((await screen.findByRole('alert')).textContent).toContain('Revisa el número');

  await escribir('Número de la tarjeta', '4242 4242 4242 4242');
  await pulsar('Guardar tarjeta');
  expect((await screen.findByRole('status')).textContent).toContain('Tarjeta guardada');
  const enviado = pedidos.find(({ ruta }) => ruta.startsWith('POST'))!.cuerpo;
  expect(enviado).toMatchObject({ marca: 'Visa', ultimos4: '4242', venceMes: 12, venceAnio: 2099 });
  expect(JSON.stringify(enviado)).not.toMatch(/\d{5}/);
});

it('una sesión de soporte lo dice en toda pantalla y no ofrece administrar', async () => {
  conApi({ 'GET /api/sesion': [sesion({ soporte: true })] });
  expect((await screen.findByRole('status')).textContent).toContain('Sesión de soporte');
  expect(screen.queryByRole('button', { name: 'Usuarios y sedes' })).toBeNull();
});

it('trae el inventario: lo seguro entra solo, lo dudoso espera a que lo elijan', async () => {
  const opcion = (id: string, nombre: string) => ({
    id,
    nombre,
    laboratorio: null,
    prohibido: false,
  });
  const pedidos = conApi({
    'GET /api/sesion': [sesion()],
    'POST /api/migracion/reconocer': [
      [
        200,
        {
          filas: [
            { seguro: true, opciones: [opcion('m1', 'Paracetamol 500 mg')] },
            { seguro: false, opciones: [opcion('m2', 'Amoxicilina 500 mg')] },
            { seguro: true, opciones: [opcion('m3', 'Ibuprofeno 400 mg')] },
          ],
        },
      ],
    ],
    'POST /api/migracion/ingresar': [[201, { ingresadas: 2 }]],
  });
  await pulsar('Traer inventario');
  const csv =
    'Descripción;Nro Lote;F. Venc.;Stock;Costo;P. Venta\nParacetamol 500;L1;31/12/2099;100;0,05;0,20\nAmoxi;L2;06/2099;50;S/ 0.30;1.00\nIbuprofeno;L3;;10;0.1;0.5';
  fireEvent.change(await screen.findByLabelText('Archivo Excel (.xlsx) o CSV'), {
    target: { files: [new File([csv], 'inventario.csv')] },
  });
  await screen.findByRole('button', { name: 'Ingresar 1 lote' });
  fireEvent.change(screen.getByLabelText('Producto de la fila 3'), { target: { value: 'm2' } });
  await pulsar('Ingresar 2 lotes');
  expect((await screen.findByRole('status')).textContent).toContain('2 lotes ingresados');
  // La que no trae vencimiento se queda: no se inventa.
  expect(screen.getByText('Falta el vencimiento')).toBeDefined();
  expect(pedidos.find(({ ruta }) => ruta.endsWith('ingresar'))!.cuerpo).toEqual({
    filas: [
      {
        fila: 2,
        productoMaestroId: 'm1',
        lote: 'L1',
        vencimiento: '2099-12-31',
        cantidad: 100,
        costoUnitario: '0.05',
        precio: '0.20',
      },
      {
        fila: 3,
        productoMaestroId: 'm2',
        lote: 'L2',
        vencimiento: '2099-06',
        cantidad: 50,
        costoUnitario: '0.30',
        precio: '1.00',
      },
    ],
  });
});

it('lo que no puede entrar se dice por fila y no frena al resto', async () => {
  const opciones = (enBotica: boolean) => [
    { id: 'm1', nombre: 'Paracetamol 500 mg', laboratorio: null, prohibido: false, enBotica },
  ];
  const filas = [
    'Paracetamol;BIEN;31/12/2099;1,000;0.0512345678;0.206',
    'Paracetamol;VIEJO;31/12/2020;10;0.05;0.20',
    'Paracetamol;NEGATIVO;31/12/2099;-5;0.05;0.20',
    'Paracetamol;MEDIA;31/12/2099;2.5;0.05;0.20',
    'Paracetamol;SINPRECIO;31/12/2099;10;0.05;',
    'Paracetamol;YAESTABA;31/12/2099;10;0.05;',
  ];
  const pedidos = conApi({
    'GET /api/sesion': [sesion()],
    'POST /api/migracion/reconocer': [
      [200, { filas: filas.map((_, i) => ({ seguro: true, opciones: opciones(i === 5) })) }],
    ],
    'POST /api/migracion/ingresar': [[201, { ingresadas: 1, repetidas: 1 }]],
  });
  await pulsar('Traer inventario');
  const csv = ['Producto;Lote;Vence;Stock;Costo;Precio', ...filas].join('\n');
  fireEvent.change(await screen.findByLabelText('Archivo Excel (.xlsx) o CSV'), {
    target: { files: [new File([csv], 'inventario.csv')] },
  });
  await screen.findByText('Está vencido: sepáralo');
  screen.getByText('La cantidad va en unidades enteras');
  screen.getByText('Falta el precio');
  await pulsar('Quitar la fila 4');
  expect(screen.queryByText('NEGATIVO')).toBeNull();
  await pulsar('Ingresar 2 lotes');
  expect((await screen.findByRole('status')).textContent).toContain('1 ya estaba');
  expect(pedidos.find(({ ruta }) => ruta.endsWith('ingresar'))!.cuerpo).toMatchObject({
    filas: [
      { lote: 'BIEN', cantidad: 1000, costoUnitario: '0.051235', precio: '0.21' },
      { lote: 'YAESTABA', precio: '' },
    ],
  });
});
