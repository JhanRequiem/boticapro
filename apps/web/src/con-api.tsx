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

export type Respuesta = [estado: number, cuerpo?: unknown] | 'sin red';

/** Contesta como la API: cada ruta gasta sus respuestas en orden y repite la última. */
export function conApi(rutas: Record<string, Respuesta[]>) {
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
