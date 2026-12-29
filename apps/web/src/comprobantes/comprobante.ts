import { pedir } from '../api';

export interface Pago {
  medio: string;
  monto: string;
  referencia: string | null;
}

export interface Resumen {
  id: string;
  tipo: '01' | '03' | '07';
  numero: string;
  emitidoEn: string;
  clienteNombre: string | null;
  total: string;
  pagos: Pago[];
  estadoSunat: string;
  respuestaSunat: string | null;
  anuladoPor: string | null;
  afecta: string | null;
}

export interface Comprobante extends Resumen {
  empresa: { ruc: string; razonSocial: string };
  sede: { nombre: string; direccion: string };
  directorTecnico: string | null;
  vendedor: string;
  clienteDoc: string | null;
  motivo: string | null;
  motivoDetalle: string | null;
  opGravada: string;
  opExonerada: string;
  opInafecta: string;
  igv: string;
  tasaIgv: string;
  /** Solo llegan a quien puede ver costos. */
  costo?: string;
  margen?: string;
  items: {
    descripcion: string;
    cantidad: number;
    precioUnitario: string;
    total: string;
    lotes: { numero: string; vencimiento: string; unidades: number }[];
  }[];
}

export interface Lista {
  comprobantes: Resumen[];
  hoy: { ventas: number; anuladas: number; neto: string };
}

export const MOTIVOS = {
  '01': 'Anulación de la operación',
  '06': 'Devolución total',
  '02': 'Anulación por error en el RUC',
};

export const listar = (texto: string) =>
  pedir<Lista>('GET', `comprobantes?buscar=${encodeURIComponent(texto)}`);
export const obtener = (id: string) => pedir<Comprobante>('GET', `comprobantes/${id}`);
export const anular = (id: string, motivo: string, detalle: string) =>
  pedir<Comprobante>('POST', `comprobantes/${id}/nota-credito`, { motivo, detalle });
