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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('pide correo, clave y código, y borra el código si no entró', async () => {
  const pedidos = conApi({
    'GET /api/sesion': [401, { codigo: 'SESION_REQUERIDA', message: 'Inicia sesión' }],
    'POST /api/sesion': [401, { codigo: 'CREDENCIALES_INVALIDAS', message: 'No son correctos' }],
  });
  await screen.findByRole('heading', { name: 'Ingresa a la consola' });
  escribir('Correo', 'catalogo@consola.test');
  escribir('Clave', 'x');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  expect((await screen.findByRole('alert')).textContent).toContain('código de tu celular');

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
