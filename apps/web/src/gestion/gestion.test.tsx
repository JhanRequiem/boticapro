import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { conApi, type Respuesta } from '../con-api';
import { hoyEnLima } from '../fechas';

const sesion = (rol: string, sedes = 1, extra: object = {}): Respuesta => [
  200,
  {
    usuario: { id: 'u', nombre: 'Rosa Medina', rol },
    empresa: 'Botica San Martín',
    sedeId: 'central',
    sedes: [
      { id: 'central', nombre: 'Sede Central' },
      { id: 'norte', nombre: 'Sucursal Norte' },
    ].slice(0, sedes),
    ...extra,
  },
];
const pulsar = async (nombre: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name: nombre }));
const escribir = async (etiqueta: string | RegExp, value: string) =>
  fireEvent.change(await screen.findByLabelText(etiqueta), { target: { value } });
const enviado = (pedidos: { ruta: string; cuerpo: unknown }[], metodo: string) =>
  pedidos.find(({ ruta }) => ruta.startsWith(metodo));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PANEL = {
  hoy: { venta: '121.00', comprobantes: 2, ticketPromedio: '60.50', margen: '22.74' },
  semana: { venta: '900.00', anterior: '1000.00' },
  dias: [{ dia: '2026-12-28', venta: '121.00' }],
  horas: [
    { hora: 9, venta: '50.00', comprobantes: 1 },
    { hora: 18, venta: '71.00', comprobantes: 1 },
  ],
  sedes: [],
  riesgo: { lotes: 2, vencidos: 1, valorizado: '7.20' },
  arqueos: [],
  anomalias: [{ nivel: 'alta', titulo: 'A Elena le falta dinero seguido', detalle: '3 de 10' }],
};

it('el dueño con varias sedes entra viéndolas todas y puede ver solo la suya (RN-REP-02)', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [sesion('dueno', 2)],
    'GET /api/panel?sedes=todas': [[200, PANEL]],
    'GET /api/panel': [[200, PANEL]],
  });
  await pulsar('Panel del dueño');
  expect(await screen.findByText('A Elena le falta dinero seguido')).toBeTruthy();
  expect(screen.getByText('10 % menos que los 7 anteriores')).toBeTruthy();
  expect(screen.getByText(/empieza a las 18:00/)).toBeTruthy();
  await pulsar('Solo esta sede');
  await waitFor(() => expect(pedidos.at(-1)!.ruta).toBe('GET /api/panel'));
});

it('el administrador no tiene el botón de todas las sedes, y el cajero no tiene panel ni reportes', async () => {
  conApi({ 'GET /api/sesion': [sesion('administrador', 2)], 'GET /api/panel': [[200, PANEL]] });
  await pulsar('Panel del dueño');
  await screen.findByText('Venta de hoy');
  expect(screen.queryByRole('button', { name: 'Todas las sedes' })).toBeNull();
  cleanup();

  conApi({ 'GET /api/sesion': [sesion('cajero')] });
  await screen.findByRole('button', { name: 'Clientes' });
  for (const nombre of ['Panel del dueño', 'Reportes', 'CRM y mensajes', 'Traslados']) {
    expect(screen.queryByRole('button', { name: nombre })).toBeNull();
  }
});

it('los reportes piden el periodo elegido', async () => {
  const vacio = {
    resumen: {
      venta: '0.00',
      igv: '0.00',
      costo: '0.00',
      ganancia: '0.00',
      comprobantes: 0,
      anulaciones: 0,
    },
    productos: [],
    laboratorios: [],
    medios: [],
    vendedores: [],
    clientes: [],
    sedes: [],
    sinMovimiento: [],
  };
  const ruta = (desde: string) => `GET /api/reportes?desde=${desde}&hasta=${hoyEnLima()}`;
  const pedidos = conApi({
    'GET /api/sesion': [sesion('dueno')],
    [ruta(hoyEnLima(-29))]: [[200, vacio]],
    [ruta(hoyEnLima(-6))]: [[200, vacio]],
  });
  await pulsar('Reportes');
  await screen.findByText('Ganancia bruta');
  await pulsar('7 días');
  await waitFor(() => expect(pedidos.at(-1)!.ruta).toBe(ruta(hoyEnLima(-6))));
});

it('un traslado sale con lo escrito, aunque después se busque otro producto (RN-INV-10)', async () => {
  const lote = (id: string, producto: string) => ({
    id,
    producto,
    lote: `L-${id}`,
    vencimiento: '2027-12-31',
    dias: 300,
    stock: 50,
    estado: 'vigente',
  });
  const guia = {
    id: 't1',
    guia: 'TR-00001',
    entrante: false,
    enviadoEn: '2026-12-28T15:00:00Z',
    enviadoPor: 'Rosa',
    recibidoEn: null,
    recibidoPor: null,
    empresa: { razonSocial: 'Botica', ruc: '20' },
    origen: { nombre: 'Sede Central', direccion: 'Av. Grau' },
    destino: { nombre: 'Sucursal Norte', direccion: 'Los Olivos' },
    items: [],
  };
  const pedidos = conApi({
    'GET /api/sesion': [sesion('director_tecnico', 2)],
    'GET /api/traslados': [
      [200, { traslados: [], sedes: [{ id: 'norte', nombre: 'Sucursal Norte' }] }],
    ],
    'GET /api/lotes?buscar=': [[200, { lotes: [lote('1', 'Paracetamol')] }]],
    'GET /api/lotes?buscar=ibu': [[200, { lotes: [lote('2', 'Ibuprofeno')] }]],
    'POST /api/traslados': [[201, guia]],
    'GET /api/traslados/t1': [[200, guia]],
  });
  await pulsar('Traslados');
  await pulsar('Enviar a otra sede');
  await escribir('Se envían de Paracetamol, lote L-1', '20');
  await escribir('Buscar por producto o lote', 'ibu');
  await escribir('Se envían de Ibuprofeno, lote L-2', '5');
  await pulsar('Enviar y hacer la guía');
  expect((await screen.findByRole('status')).textContent).toContain(
    'TR-00001 salió hacia Sucursal Norte',
  );
  expect(enviado(pedidos, 'POST')!.cuerpo).toEqual({
    destinoId: 'norte',
    lotes: [
      { loteId: '1', unidades: 20 },
      { loteId: '2', unidades: 5 },
    ],
  });
});

const FICHA = {
  id: 'c1',
  tipo_documento: 'DNI',
  numero_documento: '········',
  nombre: 'R· Q·',
  telefono: null,
  cumpleanos: null,
  compras: 3,
  acumulado: '50.00',
  ultimaCompra: '2026-12-01',
  diasSinComprar: 27,
  tratamientos: '········',
  consentimiento: null,
  ventas: [],
};
const LISTA = {
  clientes: [{ ...FICHA, aceptaMensajes: false }],
  hayMas: false,
  totales: { registrados: 1, continuos: 1, ticketPromedio: '16.67' },
};

it('el cajero guarda el cumpleaños sin borrar el teléfono que no ve (RN-CLI-01)', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [sesion('cajero')],
    'GET /api/clientes?buscar=': [[200, LISTA]],
    'GET /api/clientes/c1': [[200, FICHA]],
    'PATCH /api/clientes/c1': [[200, { ...FICHA, cumpleanos: '03-05' }]],
  });
  await pulsar('Clientes');
  await pulsar(/Ver ficha/);
  const ficha = await screen.findByRole('dialog');
  expect(await within(ficha).findByText(/lo ve el químico/)).toBeTruthy();
  expect(within(ficha).queryByText('Debe')).toBeNull();
  expect(screen.queryByLabelText('Línea de crédito (S/)')).toBeNull();
  await escribir('Mes de cumpleaños', '03');
  await escribir('Día', '5');
  await pulsar('Guardar datos');
  await screen.findByText('Datos guardados.');
  expect(enviado(pedidos, 'PATCH')!.cuerpo).toEqual({ cumpleanos: '03-05' });
});

it('en recompra, a quien no ve pacientes solo se le dice cuántos son (CA-38)', async () => {
  const oculto = {
    id: 'c1',
    nombre: null,
    telefono: null,
    mensaje: null,
    whatsapp: null,
    dias: 30,
    escritoHace: null,
    enPausa: false,
  };
  conApi({
    'GET /api/sesion': [sesion('dueno')],
    'GET /api/crm': [
      [
        200,
        {
          segmentos: ['recompra', 'dormidos', 'cumpleanos', 'credito'].map((segmento) => ({
            segmento,
            escritos: 0,
            volvieron: 0,
            clientes: segmento === 'recompra' ? [oculto] : [],
          })),
        },
      ],
    ],
  });
  await pulsar('CRM y mensajes');
  expect(await screen.findByText(/Hay 1 cliente por contactar/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Ver mensaje/ })).toBeNull();
});
