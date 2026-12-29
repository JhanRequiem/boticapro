import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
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
const pulsar = async (nombre: string) =>
  fireEvent.click(await screen.findByRole('button', { name: nombre }));
const escribir = async (etiqueta: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(etiqueta), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('el menú del cajero no ofrece compras, proveedores ni cuentas por pagar', async () => {
  conApi({ 'GET /api/sesion': [sesion('cajero')] });
  await screen.findByRole('button', { name: 'Venta' });
  for (const nombre of ['Compras', 'Proveedores', 'Cuentas por pagar', 'Productos']) {
    expect(screen.queryByRole('button', { name: nombre })).toBeNull();
  }
});

it('crea un producto desde el catálogo nacional con sus presentaciones', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [sesion('administrador')],
    'GET /api/productos?buscar=': [[200, { productos: [], hayMas: false }]],
    'GET /api/catalogo-maestro?buscar=ibu': [
      [
        200,
        {
          productos: [
            { id: 'm1', nombre: 'Ibuprofeno 400 mg', condicionVenta: 'sin_receta' },
            {
              id: 'm2',
              nombre: 'Ibuprofeno retirado',
              prohibido: true,
              motivoProhibicion: 'DIGEMID',
            },
          ],
        },
      ],
    ],
    'POST /api/productos': [[201, { id: 'p1', nombre: 'Ibuprofeno 400 mg', presentaciones: [] }]],
  });
  await pulsar('Productos');
  await pulsar('Nuevo producto');
  await escribir('Buscar en el catálogo nacional', 'ibu');
  const prohibido = await screen.findByRole('button', { name: /Ibuprofeno retirado/ });
  expect((prohibido as HTMLButtonElement).disabled).toBe(true);

  await pulsar('Ibuprofeno 400 mg');
  await escribir('Nombre', 'Tableta');
  await escribir('Unidades que trae', '1');
  await escribir('Precio (S/)', '0,50');
  await pulsar('Crear producto');

  expect((await screen.findByRole('status')).textContent).toContain('quedó en tu catálogo');
  expect(pedidos.find(({ ruta }) => ruta === 'POST /api/productos')!.cuerpo).toEqual({
    productoMaestroId: 'm1',
    presentaciones: [{ nombre: 'Tableta', factor: 1, precio: '0.50', codigoBarras: '' }],
  });
});

it('si se vendió mientras contaba, borra solo ese conteo para volver a hacerlo', async () => {
  const lote = (id: string, producto: string, stock: number) => ({
    id,
    productoId: id,
    producto,
    lote: `L-${id}`,
    vencimiento: '2027-06-30',
    dias: 180,
    stock,
    estado: 'vigente',
  });
  const pedidos = conApi({
    'GET /api/sesion': [sesion('director_tecnico')],
    'GET /api/lotes?buscar=': [
      [200, { lotes: [lote('a', 'Amoxicilina', 10), lote('b', 'Bismutol', 5)], hayMas: false }],
    ],
    'GET /api/inventario/resumen': ['sin red'],
    'POST /api/conteos': [
      [
        409,
        { codigo: 'STOCK_CAMBIO', message: 'Se vendió mientras contabas', lotes: [{ id: 'b' }] },
      ],
    ],
  });
  await pulsar('Inventario');
  await pulsar('Contar');
  const ventana = within(screen.getByRole('dialog'));
  await escribir('Contado de Amoxicilina, lote L-a', '9');
  await escribir('Contado de Bismutol, lote L-b', '5');
  fireEvent.click(ventana.getByRole('button', { name: 'Guardar conteo' }));

  expect((await ventana.findByRole('alert')).textContent).toContain('Se vendió');
  const valor = (de: string) => (screen.getByLabelText(de) as HTMLInputElement).value;
  await waitFor(() => expect(valor('Contado de Bismutol, lote L-b')).toBe(''));
  expect(valor('Contado de Amoxicilina, lote L-a')).toBe('9');
  expect(pedidos.find(({ ruta }) => ruta === 'POST /api/conteos')!.cuerpo).toEqual({
    lotes: [
      { loteId: 'a', stockVisto: 10, contado: 9 },
      { loteId: 'b', stockVisto: 5, contado: 5 },
    ],
  });
});

it('una factura con líneas sin vincular dice por qué no entró nada (CA-20)', async () => {
  const item = {
    id: 'i',
    descripcion: 'PARACET 500MG X100',
    productoId: null,
    producto: null,
    lote: null,
    vencimiento: null,
    unidades: null,
    costoUnitario: null,
    cantidadFacturada: 2,
    costoFacturado: '12.0000',
    loteId: null,
  };
  const recepcion = {
    id: 'r',
    documento: 'F001-0000007',
    proveedor: 'Droguería Andina',
    items: [item],
  };
  conApi({
    'GET /api/sesion': [sesion('administrador')],
    'GET /api/ordenes': [[200, { ordenes: [] }]],
    'GET /api/proveedores': [[200, { proveedores: [] }]],
    'GET /api/recepciones': [
      [
        200,
        { recepciones: [{ ...recepcion, orden: null, desdeXml: true, lineas: 1, enRevision: 1 }] },
      ],
    ],
    'GET /api/recepciones/r': [[200, recepcion]],
    'POST /api/recepciones/r/confirmar': [
      [
        200,
        {
          ...recepcion,
          ingresadas: 0,
          encargosQueLlegaron: [],
          items: [{ ...item, motivo: 'Falta decir qué producto es' }],
        },
      ],
    ],
  });
  await pulsar('Compras');
  await pulsar('Revisar');
  await pulsar('Ingresar lo completo');
  expect((await screen.findByRole('alert')).textContent).toContain('Falta decir qué producto es');
});
