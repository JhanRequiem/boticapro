import type { Tono } from '@boticapro/ui';

export interface Cuenta {
  tenantId: string;
  plan: string;
  planCodigo: string;
  estado: string;
  altaEn: string;
  pruebaHasta: string | null;
  mensual: string;
  origen: string | null;
  senales: string[];
  uso: {
    ruc: string;
    razonSocial: string;
    nombre: string;
    sedes: number;
    usuarios: number;
    ultimoAcceso: string | null;
    comprobantesMes: number;
    hitos: Record<string, string | null>;
  };
}

export const ESTADOS: Record<string, [string, Tono | undefined]> = {
  prueba: ['En prueba', 'aviso'],
  activa: ['Activa', 'bien'],
  morosa: ['Morosa', 'mal'],
  suspendida: ['Suspendida', 'mal'],
  cancelada: ['Cancelada', undefined],
};

/** Paga hoy: lo que suma al ingreso recurrente. */
export const dePago = ({ estado }: Cuenta) => estado === 'activa' || estado === 'morosa';

const DIA = 24 * 60 * 60 * 1000;
export function hace(fecha: string | null): string {
  if (!fecha) return 'nunca';
  const dias = Math.floor((Date.now() - Date.parse(fecha)) / DIA);
  return dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
}
export const diasDesde = (fecha: string) => Math.floor((Date.now() - Date.parse(fecha)) / DIA);

export const HITOS: [string, string][] = [
  ['series', 'Cuenta creada y RUC validado'],
  ['director', 'Director técnico'],
  ['inventario', 'Inventario inicial'],
  ['turno', 'Primer turno de caja'],
  ['comprobante', 'Primer comprobante'],
  ['temperatura', 'Primera temperatura'],
  ['observatorio', 'Primer archivo del Observatorio'],
];
