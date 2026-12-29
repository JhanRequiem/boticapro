/** El dinero viaja como texto y aquí se suma en céntimos enteros, nunca con decimales de punto flotante. */

/** `null` si no es un monto. Acepta la coma decimal, que es como mucha gente la escribe. */
export function centimos(texto: string): number | null {
  const partes = /^(-?)(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!partes) return null;
  const valor = Number(partes[2]) * 100 + Number((partes[3] ?? '').padEnd(2, '0'));
  return partes[1] ? -valor : valor;
}

/** Como lo espera la API: `1250` → `12.50`. */
export function aTexto(valor: number): string {
  const absoluto = String(Math.abs(valor)).padStart(3, '0');
  return `${valor < 0 ? '-' : ''}${absoluto.slice(0, -2)}.${absoluto.slice(-2)}`;
}

export const soles = (texto: string) =>
  texto.startsWith('-') ? `− S/ ${texto.slice(1)}` : `S/ ${texto}`;
