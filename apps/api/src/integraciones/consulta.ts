/** Consulta de DNI (RENIEC) y RUC (SUNAT). El adaptador real espera elegir proveedor. */
export interface Consulta {
  /** El nombre o razón social, o `null` si ese documento no existe. */
  consultar(documento: string): Promise<string | null>;
}

export const CONSULTA = Symbol('CONSULTA');

/** Padrón inventado, para desarrollo y pruebas. */
const PADRON: Record<string, string> = {
  '40404041': 'Ana Lucía Torres Vega',
  '45454545': 'Pedro Huamán Rojas',
  '20100070970': 'Supermercados de Prueba S.A.',
  '20000000001': 'Empresa Rechazada de Prueba S.A.C.',
};

export class ConsultaDePrueba implements Consulta {
  consultar(documento: string): Promise<string | null> {
    return Promise.resolve(PADRON[documento] ?? null);
  }
}
