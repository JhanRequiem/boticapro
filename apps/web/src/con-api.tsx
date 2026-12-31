import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from './App';

// jsdom no trae las ventanas de <dialog>. Al abrirse, el foco va al primer control: la equis.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
  this.querySelector<HTMLElement>('button, input, select')?.focus();
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
};

const DIA_VACIO = {
  hoy: { venta: '0.00', comprobantes: 0, ticketPromedio: '0.00' },
  pendientes: [],
};

/** La cuenta de una botica al día con todos los módulos, salvo que la prueba diga otra cosa. */
const CUENTA = {
  soporte: false,
  plan: 'Cadena',
  cuenta: 'activa',
  pruebaHasta: null,
  modulos:
    'pos comprobantes inventario encargos clientes caja proveedores compras cuentaspagar controlados observatorio genericos temperatura expediente panel reportes crm traslados suscripcion'.split(
      ' ',
    ),
};
const esSesion = (cuerpo: unknown): cuerpo is object =>
  typeof cuerpo === 'object' && cuerpo !== null && 'sedes' in cuerpo && 'usuario' in cuerpo;

export type Respuesta = [estado: number, cuerpo?: unknown] | 'sin red';

/** Contesta como la API: cada ruta gasta sus respuestas en orden y repite la última. */
export function conApi(rutas: Record<string, Respuesta[]>) {
  history.replaceState(null, '', ' '); // cada prueba empieza en Inicio, no donde quedó la anterior
  const pedidos: { ruta: string; cuerpo: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, { method, body }: RequestInit) => {
    const ruta = `${method} ${url}`;
    // El tablero de Inicio pide lo suyo apenas se entra: solo cuenta si la prueba lo espera.
    if (ruta === 'GET /api/inicio' && !rutas[ruta]) return new Response(JSON.stringify(DIA_VACIO));
    // Adornos del menú y de la venta: sin ellos todo funciona igual.
    if (ruta === 'GET /api/inicio/pendientes' && !rutas[ruta]) return new Response('{}');
    if (ruta === 'GET /api/ventas/mostrador' && !rutas[ruta])
      return new Response('{"frecuentes":[],"ultimos":[]}');
    pedidos.push({ ruta, cuerpo: body ? JSON.parse(body as string) : undefined });
    const respuestas = rutas[ruta];
    if (!respuestas) throw new Error(`Petición inesperada: ${ruta}`);
    const respuesta = respuestas.length > 1 ? respuestas.shift()! : respuestas[0]!;
    if (respuesta === 'sin red') throw new TypeError('Failed to fetch');
    const [estado, crudo] = respuesta;
    const cuerpo = esSesion(crudo) ? { ...CUENTA, ...crudo } : crudo;
    return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado });
  });
  render(<App />);
  return pedidos;
}
