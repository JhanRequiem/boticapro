import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conApi, type Respuesta } from '../con-api';

const PARACETAMOL = {
  id: 'para',
  nombre: 'Paracetamol 500 mg',
  principioActivo: 'Paracetamol',
  laboratorio: 'Genfar',
  condicionVenta: 'sin_receta',
  esGenerico: true,
  prohibido: false,
  stock: 60,
  lote: 'L-1',
  vencimiento: '2027-12-31',
  presentaciones: [
    { id: 'para-u', nombre: 'Tableta', factor: 1, codigoBarras: '775001', precio: '0.30' },
    { id: 'para-c', nombre: 'Caja x 100', factor: 100, codigoBarras: '775002', precio: '25.00' },
  ],
};
const PANADOL = {
  ...PARACETAMOL,
  id: 'pana',
  nombre: 'Panadol 500 mg',
  esGenerico: false,
  presentaciones: [
    { id: 'pana-b', nombre: 'Blíster x 10', factor: 10, codigoBarras: null, precio: '8.00' },
  ],
};
const AMOXICILINA = {
  ...PARACETAMOL,
  id: 'amox',
  nombre: 'Amoxicilina 500 mg',
  condicionVenta: 'receta',
  presentaciones: [
    { id: 'amox-u', nombre: 'Cápsula', factor: 1, codigoBarras: null, precio: '0.90' },
  ],
};

const sesion = (rol = 'cajero'): Respuesta => [
  200,
  {
    usuario: { id: 'u', nombre: 'Luis Ramos', rol },
    empresa: 'Botica San Martín',
    sedeId: 'central',
    sedes: [
      { id: 'central', nombre: 'Sede Central' },
      { id: 'norte', nombre: 'Sucursal Norte' },
    ],
  },
];
const TURNO = {
  id: 't',
  montoInicial: '100.00',
  abiertoPor: 'Luis Ramos',
  abiertoEn: '2026-12-28T13:00:00Z',
  egresos: [],
};

const cotizacion = (
  lineas: { id: string; producto: string; cantidad: number; faltan?: number }[],
  total: string,
  dias = 300,
): Respuesta => [
  200,
  {
    lineas: lineas.map(({ id, producto, cantidad, faltan = 0 }) => ({
      presentacionId: id,
      productoId: producto,
      descripcion: `Línea ${id}`,
      cantidad,
      faltan,
      precio: '1.00',
      total,
    })),
    lotes: lineas.map(({ producto, cantidad }) => ({
      productoId: producto,
      numero: 'L-1',
      vencimiento: '2027-01-15',
      unidades: cantidad,
      dias,
    })),
    opGravada: total,
    opExonerada: '0.00',
    opInafecta: '0.00',
    igv: '0.00',
    total,
  },
];

const COMPROBANTE = {
  id: 'c1',
  tipo: '03',
  numero: 'B001-00000001',
  emitidoEn: '2026-12-28T15:00:00Z',
  clienteNombre: null,
  clienteDoc: null,
  total: '0.60',
  pagos: [{ medio: 'efectivo', monto: '0.60', referencia: null }],
  estadoSunat: 'pendiente',
  respuestaSunat: null,
  anuladoPor: null,
  afecta: null,
  empresa: { ruc: '20123456789', razonSocial: 'Botica San Martín S.A.C.' },
  sede: { nombre: 'Sede Central', direccion: 'Av. Grau 123' },
  directorTecnico: 'Rosa Medina',
  vendedor: 'Luis Ramos',
  motivo: null,
  motivoDetalle: null,
  opGravada: '0.51',
  opExonerada: '0.00',
  opInafecta: '0.00',
  igv: '0.09',
  tasaIgv: '0.18',
  items: [
    { descripcion: 'Paracetamol', cantidad: 2, precioUnitario: '0.30', total: '0.60', lotes: [] },
  ],
};

const BASE = {
  'GET /api/caja/turno': [[200, { turno: TURNO }]] as Respuesta[],
  'GET /api/ventas/productos?buscar=': [[200, { productos: [] }]] as Respuesta[],
};
const DOS_PARACETAMOL = {
  ...BASE,
  'GET /api/sesion': [sesion()],
  'GET /api/ventas/productos?buscar=para': [[200, { productos: [PARACETAMOL] }]] as Respuesta[],
  'POST /api/ventas/cotizar': [
    cotizacion([{ id: 'para-u', producto: 'para', cantidad: 1 }], '0.30'),
    cotizacion([{ id: 'para-u', producto: 'para', cantidad: 2 }], '0.60'),
  ],
};

const irAVender = async () => fireEvent.click(await screen.findByRole('button', { name: 'Venta' }));
const campo = () => screen.findByRole('combobox', { name: /Nombre, principio activo/ });
async function buscar(texto: string) {
  fireEvent.change(await campo(), { target: { value: texto } });
}
async function agregar(texto: string, opcion: RegExp) {
  await buscar(texto);
  await screen.findByRole('option', { name: opcion });
  fireEvent.keyDown(await campo(), { key: 'Enter' });
}
const tecla = (key: string) => fireEvent.keyDown(window, { key });
const cuerpos = (pedidos: { ruta: string; cuerpo: unknown }[], ruta: string) =>
  pedidos.filter((p) => p.ruta === ruta).map((p) => p.cuerpo as Record<string, never>);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('vender', () => {
  it('busca, agrega con Enter, cobra con F2 y muestra el ticket (F1-17)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'POST /api/ventas/cobrar': [[200, COMPROBANTE]],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    await screen.findByLabelText('Cantidad de Línea para-u');
    await agregar('para', /Tableta/);
    await waitFor(() =>
      expect((screen.getByLabelText('Cantidad de Línea para-u') as HTMLInputElement).value).toBe(
        '2',
      ),
    );

    tecla('F2');
    const recibido = await screen.findByLabelText('Efectivo que entrega el cliente (opcional)');
    expect(document.activeElement).toBe(recibido);
    fireEvent.change(recibido, { target: { value: '1' } });
    expect(screen.getByText('Vuelto: S/ 0.40')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar S/ 0.60' }));

    expect(await screen.findByText('Venta cobrada: B001-00000001')).toBeDefined();
    expect(screen.getByText('Vuelto: S/ 0.40')).toBeDefined();
    const [cobro] = cuerpos(pedidos, 'POST /api/ventas/cobrar');
    expect(cobro).toMatchObject({
      sedeId: 'central',
      tipo: '03',
      lineas: [{ presentacionId: 'para-u', cantidad: 2 }],
      pagos: [{ medio: 'efectivo', monto: '0.60' }],
    });
    expect(screen.getByText('Busca un producto y pulsa Enter para agregarlo.')).toBeDefined();
  });

  it('con el lector, el código completo se agrega aunque aún no haya resultados', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'GET /api/ventas/productos?buscar=775002': [[200, { productos: [PARACETAMOL] }]],
    });
    await irAVender();
    await buscar('775002');
    fireEvent.keyDown(await campo(), { key: 'Enter' });

    await waitFor(() =>
      expect(cuerpos(pedidos, 'POST /api/ventas/cotizar')[0]).toEqual({
        lineas: [{ presentacionId: 'para-c', cantidad: 1 }],
      }),
    );
  });

  it('con un texto a medias, Enter muestra los resultados y no agrega nada', async () => {
    const pedidos = conApi(DOS_PARACETAMOL);
    await irAVender();
    await buscar('para');
    fireEvent.keyDown(await campo(), { key: 'Enter' });

    expect(await screen.findByRole('option', { name: /Tableta/ })).toBeDefined();
    expect(cuerpos(pedidos, 'POST /api/ventas/cotizar')).toEqual([]);
  });

  it('sin turno abierto pide abrir la caja (F1-03)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'GET /api/caja/turno': [[200, { turno: null }]],
      'POST /api/caja/turno': [[200, { turno: TURNO }]],
    });
    await irAVender();
    fireEvent.change(await screen.findByLabelText('Efectivo inicial (S/)'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));

    expect(await campo()).toBeDefined();
    expect(cuerpos(pedidos, 'POST /api/caja/turno')).toEqual([{ montoInicial: '100.00' }]);
  });

  it('avisa si el lote vence pronto', async () => {
    conApi({
      ...DOS_PARACETAMOL,
      'POST /api/ventas/cotizar': [
        cotizacion([{ id: 'para-u', producto: 'para', cantidad: 1 }], '0.30', 18),
      ],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    expect((await screen.findByRole('status')).textContent).toBe(
      'El lote L-1 vence el 15/01/2027.',
    );
  });

  it('si no alcanza, muestra otras sedes y registra el encargo (F1-11)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'POST /api/ventas/cotizar': [
        cotizacion([{ id: 'para-u', producto: 'para', cantidad: 0, faltan: 1 }], '0.00'),
      ],
      'GET /api/ventas/productos/para/alternativas': [
        [200, { sedes: [{ sede: 'Sucursal Norte', stock: 40 }], equivalentes: [] }],
      ],
      'POST /api/encargos': [[200, { id: 'e', numero: 'E-00001' }]],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    expect(await screen.findByText('40 unidades')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Teléfono del cliente'), {
      target: { value: '987654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar encargo' }));

    expect(await screen.findByText('Encargo E-00001 registrado.')).toBeDefined();
    expect(cuerpos(pedidos, 'POST /api/encargos')).toEqual([
      { productoId: 'para', unidades: 1, telefono: '987654321' },
    ]);
  });

  it('al agregar una marca ofrece el genérico y solo cambia esa unidad (F1-10)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'GET /api/ventas/productos?buscar=pana': [[200, { productos: [PANADOL] }]],
      'POST /api/ventas/cotizar': [
        cotizacion([{ id: 'pana-b', producto: 'pana', cantidad: 1 }], '8.00'),
        cotizacion([{ id: 'para-u', producto: 'para', cantidad: 10 }], '3.00'),
      ],
      'GET /api/ventas/presentaciones/pana-b/equivalente': [
        [
          200,
          {
            equivalente: {
              productoId: 'para',
              producto: 'Paracetamol 500 mg',
              laboratorio: 'Genfar',
              condicionVenta: 'sin_receta',
              presentacionId: 'para-u',
              presentacion: 'Tableta',
              cantidad: 10,
              precio: '3.00',
              precioMarca: '8.00',
              ahorro: '5.00',
            },
          },
        ],
      ],
    });
    await irAVender();
    await agregar('pana', /Panadol/);
    const cambiar = await screen.findByRole('button', { name: 'Cambiar al genérico' });
    // Un Enter de más no puede decidir por el paciente.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mantener la marca' }));
    fireEvent.click(cambiar);

    await waitFor(() =>
      expect(cuerpos(pedidos, 'POST /api/ventas/cotizar')[1]).toEqual({
        lineas: [{ presentacionId: 'para-u', cantidad: 10 }],
      }),
    );
  });

  it('con receta, el químico la escribe antes de agregar; si se rechaza no pierde lo escrito (F1-09)', async () => {
    const pedidos = conApi({
      ...BASE,
      'GET /api/sesion': [sesion('quimico_farmaceutico')],
      'GET /api/ventas/productos?buscar=amox': [[200, { productos: [AMOXICILINA] }]],
      'POST /api/ventas/cotizar': [
        [422, { codigo: 'RECETA_VENCIDA', message: 'La receta venció' }],
        cotizacion([{ id: 'amox-u', producto: 'amox', cantidad: 1 }], '0.90'),
      ],
    });
    await irAVender();
    await agregar('amox', /Cápsula/);
    const escribir = (etiqueta: string, value: string) =>
      fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } });
    await screen.findByText('Receta para Amoxicilina 500 mg');
    escribir('Paciente', 'Ana Torres');
    escribir('Médico que firma', 'Dr. Paz');
    escribir('Colegiatura (CMP)', '12345');
    escribir('Fecha de la receta', '2026-12-20');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar a la venta' }));

    expect((await screen.findByRole('alert')).textContent).toContain('La receta venció');
    expect((screen.getByLabelText('Paciente') as HTMLInputElement).value).toBe('Ana Torres');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar a la venta' }));
    await waitFor(() => expect(screen.queryByLabelText('Paciente')).toBeNull());
    expect(cuerpos(pedidos, 'POST /api/ventas/cotizar')[1]).toMatchObject({
      lineas: [{ presentacionId: 'amox-u', cantidad: 1, receta: { pacienteNombre: 'Ana Torres' } }],
    });
  });

  it('un controlado pide la receta especial completa (RN-DIS-02)', async () => {
    const pedidos = conApi({
      ...BASE,
      'GET /api/sesion': [sesion('quimico_farmaceutico')],
      'GET /api/ventas/productos?buscar=amox': [
        [200, { productos: [{ ...AMOXICILINA, condicionVenta: 'receta_especial' }] }],
      ],
      'POST /api/ventas/cotizar': [
        cotizacion([{ id: 'amox-u', producto: 'amox', cantidad: 1 }], '0.90'),
      ],
    });
    await irAVender();
    await agregar('amox', /Cápsula/);
    await screen.findByText('Receta especial para Amoxicilina 500 mg');
    for (const [etiqueta, value] of [
      ['Número de la receta especial', 'RE-1'],
      ['Diagnóstico', 'Prueba'],
      ['Quién recoge el producto', 'Familiar'],
    ] as const) {
      fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Agregar a la venta' }));
    await waitFor(() => expect(screen.queryByLabelText('Diagnóstico')).toBeNull());
    expect(cuerpos(pedidos, 'POST /api/ventas/cotizar')[0]).toMatchObject({
      lineas: [
        { receta: { numeroReceta: 'RE-1', diagnostico: 'Prueba', adquiriente: 'Familiar' } },
      ],
    });
  });

  it('la venta en curso sigue ahí al volver de otra pantalla, y la sede avisa (F1-12)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'GET /api/comprobantes?buscar=': [
        [200, { comprobantes: [], hoy: { ventas: 0, anuladas: 0, neto: '0.00' } }],
      ],
      'PUT /api/sesion/sede': [
        [409, { codigo: 'VENTA_EN_CURSO', message: 'Termina la venta antes de cambiar de sede' }],
      ],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    await screen.findByLabelText('Cantidad de Línea para-u');
    fireEvent.click(screen.getByRole('button', { name: 'Comprobantes' }));
    fireEvent.change(screen.getByLabelText('Sede activa'), { target: { value: 'norte' } });

    expect((await screen.findByRole('alert')).textContent).toContain('Termina la venta');
    expect(cuerpos(pedidos, 'PUT /api/sesion/sede')).toEqual([
      { sedeId: 'norte', ventaEnCurso: true },
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Venta/ }));
    expect(await screen.findByLabelText('Cantidad de Línea para-u')).toBeDefined();
  });
});

describe('cobrar', () => {
  it('si se corta la conexión, reintenta solo con la misma clave (D-01)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'POST /api/ventas/cobrar': ['sin red', [200, COMPROBANTE]],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    await screen.findByLabelText('Cantidad de Línea para-u');
    tecla('F2');
    const boton = await screen.findByRole('button', { name: /^Cobrar S/ });
    vi.useFakeTimers();
    fireEvent.click(boton);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText('Esperando la conexión')).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(screen.getByText('Venta cobrada: B001-00000001')).toBeDefined();
    const [primero, segundo] = cuerpos(pedidos, 'POST /api/ventas/cobrar');
    expect(segundo).toEqual(primero);
  });

  it('reparte el pago en dos medios que suman el total (CA-05)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'POST /api/ventas/cotizar': [
        cotizacion([{ id: 'para-u', producto: 'para', cantidad: 1 }], '10.00'),
      ],
      'POST /api/ventas/cobrar': [[200, COMPROBANTE]],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    await screen.findByLabelText('Cantidad de Línea para-u');
    tecla('F2');
    fireEvent.change(await screen.findByLabelText('Y el resto con'), { target: { value: 'yape' } });
    fireEvent.change(screen.getByLabelText('Cuánto con Yape (S/)'), { target: { value: '3,50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar S/ 10.00' }));

    await screen.findByText('Venta cobrada: B001-00000001');
    expect(cuerpos(pedidos, 'POST /api/ventas/cobrar')[0]).toMatchObject({
      pagos: [
        { medio: 'efectivo', monto: '6.50' },
        { medio: 'yape', monto: '3.50' },
      ],
    });
  });

  it('una factura no sale sin RUC, y el cliente se escribe a mano si no aparece (F1-16)', async () => {
    const pedidos = conApi({
      ...DOS_PARACETAMOL,
      'POST /api/clientes/consulta': [
        [404, { codigo: 'DOCUMENTO_NO_ENCONTRADO', message: 'No encontramos ese RUC' }],
      ],
      'POST /api/clientes': [
        [
          200,
          {
            id: 'cli',
            tipo_documento: 'RUC',
            numero_documento: '20100070970',
            nombre: 'Feria SAC',
          },
        ],
      ],
      'POST /api/ventas/cobrar': [[200, COMPROBANTE]],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    await screen.findByLabelText('Cantidad de Línea para-u');
    tecla('F2');
    fireEvent.change(await screen.findByLabelText('Comprobante'), { target: { value: '01' } });
    const boton = screen.getByRole('button', { name: /^Cobrar S/ });
    fireEvent.click(boton);
    expect((await screen.findByRole('alert')).textContent).toContain('necesita el RUC');

    fireEvent.change(screen.getByLabelText(/DNI o RUC/), { target: { value: '20100070970' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    fireEvent.change(await screen.findByLabelText('Nombre o razón social'), {
      target: { value: 'Feria SAC' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Feria SAC');
    fireEvent.click(boton);

    await screen.findByText('Venta cobrada: B001-00000001');
    expect(cuerpos(pedidos, 'POST /api/ventas/cobrar')[0]).toMatchObject({
      tipo: '01',
      clienteId: 'cli',
    });
  });

  it('si el turno se cerró en otra pantalla, pide abrirlo y conserva la venta', async () => {
    conApi({
      ...DOS_PARACETAMOL,
      'POST /api/ventas/cobrar': [
        [409, { codigo: 'TURNO_CERRADO', message: 'No hay un turno abierto' }],
      ],
      'POST /api/caja/turno': [[200, { turno: TURNO }]],
    });
    await irAVender();
    await agregar('para', /Tableta/);
    await screen.findByLabelText('Cantidad de Línea para-u');
    tecla('F2');
    fireEvent.click(await screen.findByRole('button', { name: /^Cobrar S/ }));
    fireEvent.change(await screen.findByLabelText('Efectivo inicial (S/)'), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));
    expect(await screen.findByLabelText('Cantidad de Línea para-u')).toBeDefined();
  });
});
