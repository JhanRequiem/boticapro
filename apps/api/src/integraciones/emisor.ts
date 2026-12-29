/** Lo que se entrega al proveedor de comprobantes electrónicos (PSE/OSE). */
export interface DocumentoElectronico {
  tipo: '01' | '03' | '07';
  /** Serie y correlativo: `B001-00004518`. Identifica el documento si se reenvía. */
  numero: string;
  fecha: string;
  clienteDoc: string | null;
  clienteNombre: string | null;
  opGravada: string;
  opExonerada: string;
  opInafecta: string;
  igv: string;
  total: string;
  /** Solo en una nota de crédito. */
  afecta: string | null;
  motivoCodigo: string | null;
  motivoDetalle: string | null;
  items: {
    descripcion: string;
    cantidad: number;
    precioUnitario: string;
    afectacionIgv: 'gravado' | 'exonerado' | 'inafecto';
    total: string;
  }[];
}

export interface RespuestaSunat {
  estado: 'aceptado' | 'observado' | 'rechazado';
  mensaje: string;
}

/**
 * Quien envía a SUNAT. El adaptador real espera la decisión D-03. Si no responde, lanza un
 * error y el envío se reintenta: enviar dos veces el mismo número no debe duplicarlo.
 */
export interface Emisor {
  enviar(documento: DocumentoElectronico): Promise<RespuestaSunat>;
}

export const EMISOR = Symbol('EMISOR');

/** No envía nada a SUNAT. Acepta todo, salvo una factura a este RUC, para ver un rechazo. */
export const RUC_QUE_SE_RECHAZA = '20000000001';

export class EmisorDePrueba implements Emisor {
  enviar({ clienteDoc }: DocumentoElectronico): Promise<RespuestaSunat> {
    return Promise.resolve(
      clienteDoc === RUC_QUE_SE_RECHAZA
        ? { estado: 'rechazado', mensaje: 'Prueba: el RUC del cliente no existe' }
        : { estado: 'aceptado', mensaje: 'Prueba: no se envió a SUNAT' },
    );
  }
}
