import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const CENTRAL = { id: 'central', nombre: 'Sede Central' };
const NORTE = { id: 'norte', nombre: 'Sucursal Norte' };
const LUIS = {
  usuario: { id: 'luis', nombre: 'Luis Ramos', rol: 'cajero' },
  empresa: 'Botica San Martín',
  sedeId: null as string | null,
  sedes: [CENTRAL, NORTE],
};
const EN_CENTRAL = { ...LUIS, sedeId: 'central' };

type Respuesta = [estado: number, cuerpo?: unknown] | 'sin red';

const SIN_SESION: Respuesta = [401, { codigo: 'SESION_REQUERIDA', message: 'Inicia sesión' }];

/** Contesta como la API: cada ruta gasta sus respuestas en orden y repite la última. */
function conApi(rutas: Record<string, Respuesta[]>) {
  const pedidos: { ruta: string; cuerpo: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, { method, body }: RequestInit) => {
    const ruta = `${method} ${url}`;
    pedidos.push({ ruta, cuerpo: body ? JSON.parse(body as string) : undefined });
    const respuestas = rutas[ruta];
    if (!respuestas) throw new Error(`Petición inesperada: ${ruta}`);
    const respuesta = respuestas.length > 1 ? respuestas.shift()! : respuestas[0]!;
    if (respuesta === 'sin red') throw new TypeError('Failed to fetch');
    const [estado, cuerpo] = respuesta;
    return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado });
  });
  render(<App />);
  return pedidos;
}

async function ingresar(correo = 'luis@sanmartin.pe', clave = 'Clave-de-prueba-1') {
  fireEvent.change(await screen.findByLabelText('Correo'), { target: { value: correo } });
  fireEvent.change(screen.getByLabelText('Clave'), { target: { value: clave } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
}

const aviso = async () => (await screen.findByRole('alert')).textContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ingresar', () => {
  it('con dos sedes, entra con su correo y su clave, elige una y ve dónde está', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [SIN_SESION],
      'POST /api/sesion': [[200, LUIS]],
      'PUT /api/sesion/sede': [[200, { ...LUIS, sedeId: 'norte' }]],
    });

    await ingresar();
    fireEvent.click(await screen.findByRole('button', { name: 'Sucursal Norte' }));

    expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeDefined();
    expect((screen.getByLabelText('Sede activa') as HTMLSelectElement).value).toBe('norte');
    expect(screen.getByText('Cajero')).toBeDefined();
    expect(pedidos.slice(1)).toEqual([
      {
        ruta: 'POST /api/sesion',
        cuerpo: { email: 'luis@sanmartin.pe', clave: 'Clave-de-prueba-1' },
      },
      { ruta: 'PUT /api/sesion/sede', cuerpo: { sedeId: 'norte' } },
    ]);
  });

  it('con una sola sede entra directo, sin preguntar', async () => {
    conApi({
      'GET /api/sesion': [SIN_SESION],
      'POST /api/sesion': [[200, { ...LUIS, sedeId: 'norte', sedes: [NORTE] }]],
    });

    await ingresar();

    expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeDefined();
    expect(screen.getByText('Sucursal Norte')).toBeDefined();
    expect(screen.queryByLabelText('Sede activa')).toBeNull();
  });

  it('si ya tenía la sesión abierta, no vuelve a pedir la clave', async () => {
    conApi({ 'GET /api/sesion': [[200, EN_CENTRAL]] });

    expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeDefined();
  });

  it('con la clave errada lo dice, conserva el correo y vacía la clave', async () => {
    conApi({
      'GET /api/sesion': [SIN_SESION],
      'POST /api/sesion': [
        [
          401,
          { codigo: 'CREDENCIALES_INVALIDAS', message: 'El correo o la clave no son correctos' },
        ],
      ],
    });

    await ingresar();

    expect(await aviso()).toBe('El correo o la clave no son correctos');
    expect((screen.getByLabelText('Correo') as HTMLInputElement).value).toBe('luis@sanmartin.pe');
    expect((screen.getByLabelText('Clave') as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(screen.getByLabelText('Clave'));
  });

  it('bloqueado por intentos fallidos, dice cuánto esperar', async () => {
    const message = 'Demasiados intentos. Espera 2 min y vuelve a probar';
    conApi({
      'GET /api/sesion': [SIN_SESION],
      'POST /api/sesion': [[429, { codigo: 'INGRESO_BLOQUEADO', message }]],
    });

    await ingresar();

    expect(await aviso()).toBe(message);
  });

  it('sin correo o sin clave lo pide, sin gastar un intento', async () => {
    const pedidos = conApi({ 'GET /api/sesion': [SIN_SESION] });

    await ingresar('luis@sanmartin.pe', '');

    expect(await aviso()).toBe('Escribe tu correo y tu clave');
    expect(pedidos).toHaveLength(1);
  });

  it.each<[string, Respuesta, string]>([
    ['sin internet', 'sin red', 'No hay conexión con BoticaPro. Revisa tu internet'],
    [
      'con una falla del servidor',
      [500, { message: 'Internal server error' }],
      'Algo falló en BoticaPro. Vuelve a intentarlo',
    ],
  ])('%s, lo explica y deja volver a probar', async (_caso, falla, mensaje) => {
    conApi({
      'GET /api/sesion': [SIN_SESION],
      'POST /api/sesion': [falla, [200, EN_CENTRAL]],
    });

    await ingresar();
    expect(await aviso()).toContain(mensaje);

    await ingresar();
    expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeDefined();
  });

  it('puede ver la clave que escribe', async () => {
    conApi({ 'GET /api/sesion': [SIN_SESION] });
    const clave = (await screen.findByLabelText('Clave')) as HTMLInputElement;

    expect(clave.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar la clave' }));
    expect(clave.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar la clave' }));
    expect(clave.type).toBe('password');
  });

  it('quien trabaja en dos empresas elige con cuál entrar, sin repetir la clave', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [SIN_SESION],
      'POST /api/sesion': [
        [
          409,
          {
            codigo: 'EMPRESA_REQUERIDA',
            message: 'Elige con qué empresa entrar',
            empresas: [
              { ruc: '20601234567', nombre: 'Botica San Martín' },
              { ruc: '20548891203', nombre: 'Vida Sana' },
            ],
          },
        ],
        [200, { ...EN_CENTRAL, empresa: 'Vida Sana' }],
      ],
    });

    await ingresar();
    fireEvent.click(await screen.findByRole('button', { name: /Vida Sana/ }));

    expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeDefined();
    expect(pedidos.at(-1)!.cuerpo).toEqual({
      email: 'luis@sanmartin.pe',
      clave: 'Clave-de-prueba-1',
      ruc: '20548891203',
    });
  });
});

describe('la sede', () => {
  it('sin ninguna sede asignada, explica a quién pedirla y deja salir', async () => {
    conApi({
      'GET /api/sesion': [[200, { ...LUIS, sedes: [] }]],
      'DELETE /api/sesion': [[204]],
    });

    expect(await screen.findByText(/No tienes ninguna sede asignada/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(await screen.findByLabelText('Correo')).toBeDefined();
  });

  it('si le quitaron la sede mientras elegía, lo dice y muestra las que le quedan', async () => {
    conApi({
      'GET /api/sesion': [
        [200, LUIS],
        [200, { ...LUIS, sedes: [CENTRAL] }],
      ],
      'PUT /api/sesion/sede': [
        [403, { codigo: 'PERMISO_SEDE', message: 'No tienes acceso a esa sede' }],
      ],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Sucursal Norte' }));

    expect(await aviso()).toBe('No tienes acceso a esa sede');
    expect(screen.queryByRole('button', { name: 'Sucursal Norte' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sede Central' })).toBeDefined();
  });

  it('se cambia desde la cabecera', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [[200, EN_CENTRAL]],
      'PUT /api/sesion/sede': [[200, { ...LUIS, sedeId: 'norte' }]],
    });

    fireEvent.change(await screen.findByLabelText('Sede activa'), { target: { value: 'norte' } });

    await waitFor(() =>
      expect((screen.getByLabelText('Sede activa') as HTMLSelectElement).value).toBe('norte'),
    );
    expect(pedidos.at(-1)!.cuerpo).toEqual({ sedeId: 'norte' });
  });

  it('si el cambio falla, avisa y sigue mostrando la sede en la que está', async () => {
    conApi({ 'GET /api/sesion': [[200, EN_CENTRAL]], 'PUT /api/sesion/sede': ['sin red'] });

    fireEvent.change(await screen.findByLabelText('Sede activa'), { target: { value: 'norte' } });

    expect(await aviso()).toContain('No hay conexión');
    expect((screen.getByLabelText('Sede activa') as HTMLSelectElement).value).toBe('central');
  });
});

describe('salir', () => {
  it('cierra la sesión y vuelve a pedir la clave', async () => {
    const pedidos = conApi({
      'GET /api/sesion': [[200, EN_CENTRAL]],
      'DELETE /api/sesion': [[204]],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Salir' }));

    expect(await screen.findByLabelText('Correo')).toBeDefined();
    expect(pedidos.at(-1)!.ruta).toBe('DELETE /api/sesion');
  });

  it('si no se pudo cerrar, no aparenta que salió', async () => {
    conApi({ 'GET /api/sesion': [[200, EN_CENTRAL]], 'DELETE /api/sesion': ['sin red'] });

    fireEvent.click(await screen.findByRole('button', { name: 'Salir' }));

    expect(await aviso()).toContain('No hay conexión');
    expect(screen.queryByLabelText('Correo')).toBeNull();
  });
});

describe('la sesión se comprueba en cada petición', () => {
  it('si venció, vuelve al ingreso y dice por qué', async () => {
    conApi({
      'GET /api/sesion': [[200, EN_CENTRAL]],
      'PUT /api/sesion/sede': [SIN_SESION],
    });

    fireEvent.change(await screen.findByLabelText('Sede activa'), { target: { value: 'norte' } });

    expect(await screen.findByLabelText('Correo')).toBeDefined();
    expect(await aviso()).toBe('Tu sesión terminó. Vuelve a ingresar');
  });

  it('al abrir sin conexión, no pide la clave: ofrece reintentar', async () => {
    conApi({ 'GET /api/sesion': ['sin red', [200, EN_CENTRAL]] });

    expect(await aviso()).toContain('No hay conexión');
    expect(screen.queryByLabelText('Correo')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeDefined();
  });
});
