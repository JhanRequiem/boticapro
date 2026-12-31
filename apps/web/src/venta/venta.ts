import { pedir } from '../api';
import type { Comprobante } from '../comprobantes/comprobante';

export interface Presentacion {
  id: string;
  nombre: string;
  factor: number;
  codigoBarras: string | null;
  precio: string;
}

export interface Producto {
  id: string;
  nombre: string;
  principioActivo: string | null;
  laboratorio: string | null;
  condicionVenta: 'sin_receta' | 'receta' | 'receta_especial' | null;
  esGenerico: boolean | null;
  prohibido: boolean;
  presentaciones: Presentacion[];
  stock: number;
  lote: string | null;
  vencimiento: string | null;
}

/** Una fila de la búsqueda: lo que se agrega es una presentación, no un producto. */
export interface Opcion {
  producto: Producto;
  presentacion: Presentacion;
}

export interface Receta {
  /** Solo la especial, de un controlado (RN-DIS-02). */
  numeroReceta?: string;
  diagnostico?: string;
  adquiriente?: string;
  pacienteNombre: string;
  pacienteDocumento: string;
  prescriptorNombre: string;
  prescriptorColegiatura: string;
  fechaEmision: string;
}

export interface LineaPedida {
  presentacionId: string;
  cantidad: number;
  receta?: Receta;
}

export interface Cotizacion {
  lineas: {
    presentacionId: string;
    productoId: string;
    descripcion: string;
    cantidad: number;
    faltan: number;
    precio: string;
    total: string;
  }[];
  lotes: {
    productoId: string;
    numero: string;
    vencimiento: string;
    unidades: number;
    dias: number;
  }[];
  opGravada: string;
  opExonerada: string;
  opInafecta: string;
  igv: string;
  total: string;
}

export interface Equivalente {
  productoId: string;
  producto: string;
  laboratorio: string | null;
  condicionVenta: string;
  presentacionId: string;
  presentacion: string;
  cantidad: number;
  precio: string;
  precioMarca: string;
  ahorro: string;
}

export interface Alternativas {
  sedes: { sede: string; stock: number }[];
  equivalentes: { productoId: string; producto: string; stock: number }[];
}

/** Con su documento enmascarado para quien no puede ver pacientes. */
export interface Cliente {
  id: string;
  tipo_documento: 'DNI' | 'RUC';
  numero_documento: string;
  nombre: string;
}

export interface Cobro {
  sedeId: string;
  clave: string;
  tipo: '01' | '03';
  clienteId?: string;
  lineas: LineaPedida[];
  pagos: { medio: string; monto: string; referencia?: string }[];
}

export const buscar = async (texto: string): Promise<Opcion[]> => {
  const { productos } = await pedir<{ productos: Producto[] }>(
    'GET',
    `ventas/productos?buscar=${encodeURIComponent(texto)}`,
  );
  const opciones = productos.flatMap((producto) =>
    producto.presentaciones.map((presentacion) => ({ producto, presentacion })),
  );
  // El lector de barras escribe el código y da Enter: esa presentación va primero.
  const leida = opciones.findIndex(({ presentacion }) => presentacion.codigoBarras === texto);
  return leida > 0 ? [opciones[leida]!, ...opciones.filter((_, i) => i !== leida)] : opciones;
};
/** Lo que más sale y lo último cobrado, para arrancar. */
export interface AlEmpezar {
  frecuentes: { presentacionId: string; producto: string; presentacion: string; precio: string }[];
  ultimos: { id: string; numero: string; total: string; medios: string[] }[];
}
export const cotizar = (lineas: LineaPedida[]) =>
  pedir<Cotizacion>('POST', 'ventas/cotizar', { lineas });
export const cobrar = (cobro: Cobro) => pedir<Comprobante>('POST', 'ventas/cobrar', cobro);
export const equivalenteDe = async (presentacionId: string) =>
  (
    await pedir<{ equivalente: Equivalente | null }>(
      'GET',
      `ventas/presentaciones/${presentacionId}/equivalente`,
    )
  ).equivalente;
export const alternativasDe = (productoId: string) =>
  pedir<Alternativas>('GET', `ventas/productos/${productoId}/alternativas`);
export const encargar = (encargo: { productoId: string; unidades: number; telefono: string }) =>
  pedir<{ numero: string }>('POST', 'encargos', encargo);
export const consultarCliente = (documento: string) =>
  pedir<Cliente>('POST', 'clientes/consulta', { documento });
export const registrarCliente = (documento: string, nombre: string) =>
  pedir<Cliente>('POST', 'clientes', { documento, nombre });
