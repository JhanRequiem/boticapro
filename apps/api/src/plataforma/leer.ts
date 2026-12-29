import { BadRequestException, NotFoundException } from '@nestjs/common';
import { decimal } from '@boticapro/dominio';
import { cuerpoDeError } from './error-http.js';
import { esUuid } from './uuid.js';

/** Lectores de lo que llega en una petición. Cada uno devuelve el dato limpio o lo rechaza con su motivo. */

export const MAXIMO_ENTERO = 2_147_483_647; // `integer` de PostgreSQL

/** 400 con un mensaje escrito para la persona. */
export const datosInvalidos = (motivo: string) =>
  new BadRequestException(cuerpoDeError('DATOS_INVALIDOS', motivo));

export const campos = (cuerpo: unknown) => (cuerpo ?? {}) as Record<string, unknown>;

/** El id de la ruta. Si no tiene forma de id, no existe. */
export function leerId(id: string): string {
  if (!esUuid(id)) throw new NotFoundException('No existe');
  return id;
}

/** NFC: una tilde escrita como dos caracteres se guarda como una. Vacío si no es un texto que sirva. */
export function limpiar(valor: unknown, maximo = 200): string {
  if (typeof valor !== 'string' || valor.length > maximo) return '';
  const texto = valor.normalize('NFC').trim().replace(/\s+/g, ' ');
  return /\p{Cc}/u.test(texto) ? '' : texto;
}

export function leerTexto(valor: unknown, motivo: string, maximo?: number): string {
  const texto = limpiar(valor, maximo);
  if (!texto) throw datosInvalidos(motivo);
  return texto;
}

export function leerOpcional(valor: unknown, motivo: string, maximo?: number): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  return leerTexto(valor, motivo, maximo);
}

export function leerCantidad(valor: unknown, motivo: string): number {
  if (!Number.isInteger(valor) || (valor as number) < 1 || (valor as number) > MAXIMO_ENTERO) {
    throw datosInvalidos(motivo);
  }
  return valor as number;
}

/** Dinero como texto, con hasta dos decimales. */
export function leerMonto(valor: unknown, motivo: string, { cero = false } = {}): string {
  if (
    typeof valor !== 'string' ||
    !/^\d{1,10}(\.\d{1,2})?$/.test(valor) ||
    (!cero && decimal(valor).isZero())
  ) {
    throw datosInvalidos(motivo);
  }
  return valor;
}

/** Un día que existe, como `AAAA-MM-DD`. */
export function leerDia(valor: unknown, motivo: string): string {
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const dia = new Date(`${valor}T00:00:00Z`);
    // «30 de febrero» se corre a marzo: ya no coincide con lo escrito.
    if (!Number.isNaN(dia.getTime()) && dia.toISOString().startsWith(valor)) return valor;
  }
  throw datosInvalidos(motivo);
}

export function leerCorreo(valor: unknown): string {
  const correo = leerTexto(valor, 'Escribe el correo', 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw datosInvalidos('Revisa el correo');
  return correo;
}

export function leerClave(valor: unknown): string {
  if (typeof valor !== 'string' || valor.length < 10 || valor.length > 200) {
    throw datosInvalidos('La clave lleva al menos 10 caracteres');
  }
  return valor;
}

/** Como `leerTexto`, pero respeta los saltos de línea. */
export function leerParrafo(valor: unknown, motivo: string, maximo: number): string {
  const texto = typeof valor === 'string' ? valor.normalize('NFC').trim() : '';
  if (!texto || texto.length > maximo || texto.includes('\0')) throw datosInvalidos(motivo);
  return texto;
}
