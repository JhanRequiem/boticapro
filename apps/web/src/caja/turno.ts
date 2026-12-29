import { pedir } from '../api';

export interface Turno {
  id: string;
  montoInicial: string;
  abiertoPor: string;
  abiertoEn: string;
  egresos: { motivo: string; monto: string; usuario: string }[];
}

export const MEDIOS = {
  efectivo: 'Efectivo',
  yape: 'Yape',
  plin: 'Plin',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
} as const;
export type Medio = keyof typeof MEDIOS;
export const nombreDeMedio = (medio: string) =>
  medio === 'credito' ? 'Crédito' : (MEDIOS[medio as Medio] ?? medio);

export interface Cierre {
  lineas: { medio: Medio; esperado: string; declarado: string; diferencia: string }[];
  diferencia: string;
}

type ConTurno = { turno: Turno | null };
export const consultarTurno = () => pedir<ConTurno>('GET', 'caja/turno');
export const abrirTurno = (montoInicial: string) =>
  pedir<ConTurno>('POST', 'caja/turno', { montoInicial });
export const registrarEgreso = (monto: string, motivo: string) =>
  pedir<ConTurno>('POST', 'caja/egresos', { monto, motivo });
export const cerrarTurno = (declarado: Record<Medio, string>) =>
  pedir<Cierre>('POST', 'caja/cierre', { declarado });
