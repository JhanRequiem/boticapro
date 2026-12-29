import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conApi, type Respuesta } from './con-api';

const sesion = (rol: string): Respuesta => [
  200,
  {
    usuario: { id: 'u', nombre: 'Rosa Medina', rol },
    empresa: 'Botica San Martín',
    sedeId: 'central',
    sedes: [{ id: 'central', nombre: 'Sede Central' }],
  },
];
const TURNO = {
  id: 't',
  montoInicial: '100.00',
  abiertoPor: 'Luis Ramos',
  abiertoEn: '2026-12-28T13:00:00Z',
  egresos: [],
};
const abrir = async (pantalla: string) =>
  fireEvent.click(await screen.findByRole('button', { name: pantalla }));
const escribir = (etiqueta: string, value: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('caja', () => {
  it('cierra declarando cada medio y recién entonces muestra lo esperado (F1-13)', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [sesion('cajero')],
      'GET /api/caja/turno': [[200, { turno: TURNO }]],
      'POST /api/caja/cierre': [
        [
          200,
          {
            lineas: [
              { medio: 'efectivo', esperado: '150.00', declarado: '149.50', diferencia: '-0.50' },
            ],
            diferencia: '-0.50',
          },
        ],
      ],
    });
    await abrir('Caja');
    await screen.findByRole('heading', { name: 'Cerrar turno' });
    escribir('Efectivo', '149.50');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar turno' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Yape');
    expect(screen.queryByText('Esperado')).toBeNull();

    for (const medio of ['Yape', 'Plin', 'Tarjeta', 'Transferencia']) escribir(medio, '0');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar turno' }));

    expect((await screen.findByRole('status')).textContent).toContain('Diferencia de − S/ 0.50');
    expect(pedidos.at(-1)!.cuerpo).toEqual({
      declarado: {
        efectivo: '149.50',
        yape: '0.00',
        plin: '0.00',
        tarjeta: '0.00',
        transferencia: '0.00',
      },
    });
  });
});

describe('comprobantes', () => {
  const RESUMEN = {
    id: 'c1',
    tipo: '03',
    numero: 'B001-00000007',
    emitidoEn: '2026-12-28T15:00:00Z',
    clienteNombre: null,
    total: '12.00',
    pagos: [{ medio: 'yape', monto: '12.00', referencia: null }],
    estadoSunat: 'aceptado',
    respuestaSunat: null,
    anuladoPor: null,
    afecta: null,
  };
  const DETALLE = {
    ...RESUMEN,
    empresa: { ruc: '20123456789', razonSocial: 'Botica San Martín S.A.C.' },
    sede: { nombre: 'Sede Central', direccion: 'Av. Grau 123' },
    directorTecnico: 'Rosa Medina',
    vendedor: 'Luis Ramos',
    clienteDoc: null,
    motivo: null,
    motivoDetalle: null,
    opGravada: '10.17',
    opExonerada: '0.00',
    opInafecta: '0.00',
    igv: '1.83',
    tasaIgv: '0.18',
    items: [],
  };

  it('anula con motivo y detalle, y muestra la nota de crédito (F1-14)', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [sesion('cajero')],
      'GET /api/comprobantes?buscar=': [
        [200, { comprobantes: [RESUMEN], hoy: { ventas: 1, anuladas: 0, neto: '12.00' } }],
      ],
      'GET /api/comprobantes/c1': [[200, DETALLE]],
      'POST /api/comprobantes/c1/nota-credito': [
        [
          200,
          { ...DETALLE, id: 'n1', tipo: '07', numero: 'BC01-00000001', afecta: RESUMEN.numero },
        ],
      ],
    });
    await abrir('Comprobantes');
    fireEvent.click(await screen.findByRole('button', { name: 'Ver B001-00000007' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Anular' }));
    fireEvent.click(screen.getByRole('button', { name: 'Emitir nota de crédito' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Escribe el detalle');
    escribir('Detalle', 'Se equivocó de producto');
    fireEvent.click(screen.getByRole('button', { name: 'Emitir nota de crédito' }));

    expect(await screen.findByText('Nota de crédito BC01-00000001')).toBeDefined();
    expect(pedidos.find(({ ruta }) => ruta.startsWith('POST'))!.cuerpo).toEqual({
      motivo: '01',
      detalle: 'Se equivocó de producto',
    });
  });
});

describe('inventario', () => {
  const LOTE = {
    id: 'l1',
    producto: 'Paracetamol 500 mg',
    lote: 'L-1',
    vencimiento: '2027-01-10',
    dias: 13,
    stock: 60,
    estado: 'por_vencer',
  };

  it('F4 lo abre para el director técnico, que registra un ingreso (F1-02)', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [sesion('director_tecnico')],
      'GET /api/lotes?buscar=': [[200, { lotes: [LOTE], hayMas: false }]],
      'GET /api/productos?buscar=para': [
        [200, { productos: [{ id: 'para', nombre: 'Paracetamol 500 mg', laboratorio: 'Genfar' }] }],
      ],
      'POST /api/ingresos': [[201, { lote: 'L-9', stock: 100 }]],
    });
    await screen.findByRole('button', { name: 'Inventario' });
    fireEvent.keyDown(window, { key: 'F4' });
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar ingreso' }));
    escribir('Producto', 'para');
    fireEvent.click(await screen.findByRole('button', { name: /^Paracetamol/ }));
    expect((screen.getByLabelText(/^Vencimiento/) as HTMLInputElement).value).toBe('');
    escribir('Lote', 'L-9');
    fireEvent.change(screen.getByLabelText(/^Vencimiento/), { target: { value: '2028-01-31' } });
    fireEvent.change(screen.getByLabelText(/^Unidades/), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/^Costo por unidad/), { target: { value: '0,18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));

    expect((await screen.findByRole('status')).textContent).toContain('quedó con 100 unidades');
    expect(pedidos.find(({ ruta }) => ruta === 'POST /api/ingresos')!.cuerpo).toEqual({
      productoId: 'para',
      lote: 'L-9',
      vencimiento: '2028-01-31',
      cantidad: 100,
      costoUnitario: '0.18',
    });
  });

  it('el cajero no lo ve, ni con F4', async () => {
    const pedidos = conApi({ 'GET /api/sesion': [sesion('cajero')] });
    await screen.findByRole('button', { name: 'Caja' });
    fireEvent.keyDown(window, { key: 'F4' });
    expect(screen.queryByRole('button', { name: 'Inventario' })).toBeNull();
    await waitFor(() => expect(pedidos).toHaveLength(1));
  });
});
