import { HttpException } from '@nestjs/common';
import { cuerpoDeError } from '../plataforma/error-http.js';

const VENTANA_MS = 10 * 60 * 1000;

/**
 * Tope de envíos por dirección cada diez minutos. Vive en la memoria del proceso: basta para
 * frenar un robot. Si la consola corre en varios procesos, el tope real es por proceso.
 */
export class Limite {
  private readonly envios = new Map<string, number[]>();

  constructor(private readonly maximo: number) {}

  contar(direccion: string): void {
    const ahora = Date.now();
    if (this.envios.size > 10_000) this.envios.clear();
    const recientes = (this.envios.get(direccion) ?? []).filter((t) => t > ahora - VENTANA_MS);
    if (recientes.length >= this.maximo) {
      throw new HttpException(
        cuerpoDeError('DEMASIADOS_ENVIOS', 'Recibimos muchos envíos seguidos. Espera unos minutos'),
        429,
      );
    }
    this.envios.set(direccion, [...recientes, ahora]);
  }
}
