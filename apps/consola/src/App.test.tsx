import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';

const OPERADOR = { id: 'o', nombre: 'Catálogo de prueba', rol: 'catalogo' };

/** Contesta como la API de la consola; una ruta que falte hace fallar la prueba. */
function conApi(rutas: Record<string, [number, unknown?]>) {
  const pedidos: { ruta: string; cuerpo: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, { method, body }: RequestInit) => {
    const ruta = `${method} ${url}`;
    pedidos.push({ ruta, cuerpo: body ? JSON.parse(body as string) : undefined });
    if (!rutas[ruta]) throw new Error(`Petición inesperada: ${ruta}`);
    const [estado, cuerpo] = rutas[ruta];
    return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado });
  });
  history.replaceState(null, '', ' ');
  render(<App />);
  return pedidos;
}
const escribir = (etiqueta: string, value: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } });

// jsdom no trae las ventanas.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('pide solo correo y clave', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [401, { codigo: 'SESION_REQUERIDA', message: 'Inicia sesión' }],
    'POST /api/sesion': [401, { codigo: 'CREDENCIALES_INVALIDAS', message: 'No son correctos' }],
  });
  await screen.findByRole('heading', { name: 'Ingresa a la consola' });
  expect(screen.queryByLabelText('Código de tu celular')).toBeNull();
  escribir('Correo', 'catalogo@consola.test');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Escribe tu correo y tu clave');

  escribir('Clave', 'x');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  expect(await screen.findByText('No son correctos')).toBeDefined();
  expect(pedidos.at(-1)!.cuerpo).toMatchObject({ email: 'catalogo@consola.test', clave: 'x' });
});

it('si el servidor pide el código, aparece el campo, y se borra si no entró', async () => {
  const rutas: Parameters<typeof conApi>[0] = {
    'GET /api/sesion': [401, { codigo: 'SESION_REQUERIDA', message: 'Inicia sesión' }],
    'POST /api/sesion': [401, { codigo: 'CODIGO_REQUERIDO', message: 'Escribe el código' }],
  };
  const pedidos = conApi(rutas);
  await screen.findByRole('heading', { name: 'Ingresa a la consola' });
  escribir('Correo', 'catalogo@consola.test');
  escribir('Clave', 'x');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByLabelText('Código de tu celular');

  rutas['POST /api/sesion'] = [
    401,
    { codigo: 'CREDENCIALES_INVALIDAS', message: 'No son correctos' },
  ];
  escribir('Código de tu celular', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  expect(await screen.findByText('No son correctos')).toBeDefined();
  expect((screen.getByLabelText('Código de tu celular') as HTMLInputElement).value).toBe('');
  expect(pedidos.at(-1)!.cuerpo).toMatchObject({ codigo: '123456' });
});

it('solo deja publicar cuando se escribe qué cambia', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [200, { operador: OPERADOR }],
    'GET /api/catalogo/productos?buscar=': [200, { productos: [], hayMas: false }],
    'GET /api/catalogo/principios': [200, { principios: [] }],
    'GET /api/catalogo/versiones': [
      200,
      {
        pendientes: [
          {
            id: 'c',
            tipo: 'producto',
            referenciaId: 'm',
            datos: { nombre: 'Jarabe X', prohibido: true, motivoProhibicion: 'Alerta 1' },
            operador: 'Catálogo de prueba',
          },
        ],
        versiones: [{ numero: 3, publicadoEn: '2026-12-01T15:00:00Z', nota: 'x', cambios: 1 }],
      },
    ],
    'POST /api/catalogo/publicar': [201, { version: 4, cambios: 1 }],
  });
  const publicar = await screen.findByRole('button', { name: 'Publicar versión 4' });
  expect((publicar as HTMLButtonElement).disabled).toBe(true);
  escribir('Qué cambia y por qué norma', 'Alerta 1');
  fireEvent.click(publicar);
  expect((await screen.findByRole('status')).textContent).toContain('Ya rige en todas las boticas');
  expect(pedidos.find(({ ruta }) => ruta.endsWith('publicar'))!.cuerpo).toEqual({
    nota: 'Alerta 1',
  });
});

const CUENTA = {
  tenantId: 't',
  plan: 'Cadena',
  planCodigo: 'cadena',
  estado: 'activa',
  altaEn: '2026-06-01T15:00:00Z',
  pruebaHasta: null,
  mensual: '297.00',
  origen: null,
  senales: [],
  uso: {
    ruc: '20601234567',
    razonSocial: 'Botica X S.A.C.',
    nombre: 'Botica X',
    sedes: 3,
    usuarios: 5,
    ultimoAcceso: null,
    comprobantesMes: 10,
    hitos: {},
  },
};

it('entra como soporte solo con motivo, detalle y autorización, y da un enlace de un uso', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [200, { operador: { ...OPERADOR, rol: 'soporte' } }],
    'GET /api/cuentas': [200, { cuentas: [CUENTA] }],
    'POST /api/cuentas/t/soporte': [201, { pase: 'abc' }],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Entrar como soporte a Botica X' }));
  escribir('Qué vas a revisar', 'Boleta rechazada');
  fireEvent.click(screen.getByLabelText('La botica autorizó este acceso'));
  fireEvent.click(screen.getByRole('button', { name: 'Crear acceso' }));
  const enlace = await screen.findByRole('link', { name: 'Abrir la botica' });
  expect(enlace.getAttribute('href')).toMatch(/#soporte=abc$/);
  expect(pedidos.at(-1)!.cuerpo).toMatchObject({ detalle: 'Boleta rechazada', autorizado: true });
  // Soporte atiende; no vende ni administra.
  expect(screen.queryByRole('button', { name: 'Contactos' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Operadores' })).toBeNull();
});

it('muestra el secreto de un operador nuevo una sola vez', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [200, { operador: { ...OPERADOR, rol: 'administrador' } }],
    'GET /api/panel': [200, { cuentas: [CUENTA], historia: [], embudo: {} }],
    'GET /api/operadores': [200, { operadores: [] }],
    'POST /api/operadores': [201, { secreto: 'ABCDEFGH' }],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Operadores' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Nuevo operador' }));
  escribir('Nombre', 'Ana');
  escribir('Correo', 'ana@consola.test');
  fireEvent.click(screen.getByRole('button', { name: 'Crear operador' }));
  expect(await screen.findByText('ABCD EFGH')).toBeDefined();
  expect(pedidos.at(-2)!.cuerpo ?? pedidos.at(-1)!.cuerpo).toMatchObject({ rol: 'soporte' });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByText('ABCD EFGH')).toBeNull();
});

it('sin segundo factor, un operador nuevo ya puede entrar con su clave', async () => {
  conApi({
    'GET /api/sesion': [200, { operador: { ...OPERADOR, rol: 'administrador' } }],
    'GET /api/panel': [200, { cuentas: [CUENTA], historia: [], embudo: {} }],
    'GET /api/operadores': [200, { operadores: [] }],
    'POST /api/operadores': [201, { secreto: null }],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Operadores' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Nuevo operador' }));
  escribir('Nombre', 'Ana');
  escribir('Correo', 'ana@consola.test');
  fireEvent.click(screen.getByRole('button', { name: 'Crear operador' }));
  expect(await screen.findByText(/con su correo y la clave/)).toBeDefined();
});
