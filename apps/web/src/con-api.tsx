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

export type Respuesta = [estado: number, cuerpo?: unknown] | 'sin red';

/** Contesta como la API: cada ruta gasta sus respuestas en orden y repite la última. */
export function conApi(rutas: Record<string, Respuesta[]>) {
  history.replaceState(null, '', ' '); // cada prueba empieza en Inicio, no donde quedó la anterior
  const pedidos: { ruta: string; cuerpo: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, { method, body }: RequestInit) => {
    const ruta = `${method} ${url}`;
    // El tablero de Inicio pide lo suyo apenas se entra: solo cuenta si la prueba lo espera.
    if (ruta === 'GET /api/inicio' && !rutas[ruta]) return new Response(JSON.stringify(DIA_VACIO));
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
