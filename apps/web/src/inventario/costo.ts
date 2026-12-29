/** `0.180000` → `S/ 0.18`; deja al menos dos decimales. */
export const costo = (valor: string) => `S/ ${valor.replace(/(\.\d\d\d*?)0+$/, '$1')}`;

/** «0.080000» → «0.08», para poder corregirlo a mano. */
export const sinCeros = (valor: string | null) => (valor ? String(Number(valor)) : '');
