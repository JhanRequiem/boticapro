import {
  puedeEditarInventario,
  puedeVerControlados,
  puedeVerCostos,
  puedeVerExpediente,
  puedeVerInventario,
  puedeVerTemperatura,
} from './permisos';

interface Vista {
  id: string;
  nombre: string;
  icono?: string;
  /** Quién la ve. Sin esto, todos. */
  si?: (rol: string) => boolean;
}

/** El menú, en el orden del prototipo. Quien decide de verdad es la API (doc 05 §1). */
const GRUPOS: { nombre: string; vistas: Vista[] }[] = [
  { nombre: 'Hoy', vistas: [{ id: 'inicio', nombre: 'Inicio' }] },
  {
    nombre: 'Operación',
    vistas: [
      { id: 'venta', nombre: 'Venta', icono: 'pos' },
      { id: 'caja', nombre: 'Caja' },
      { id: 'comprobantes', nombre: 'Comprobantes' },
      { id: 'inventario', nombre: 'Inventario', si: puedeVerInventario },
      { id: 'productos', nombre: 'Productos', icono: 'sacatalogo', si: puedeEditarInventario },
      { id: 'controlados', nombre: 'Controlados', si: puedeVerControlados },
      { id: 'encargos', nombre: 'Encargos' },
    ],
  },
  {
    nombre: 'Abastecimiento',
    vistas: [
      { id: 'compras', nombre: 'Compras', si: puedeVerCostos },
      { id: 'proveedores', nombre: 'Proveedores', si: puedeVerCostos },
      { id: 'cuentaspagar', nombre: 'Cuentas por pagar', si: puedeVerCostos },
    ],
  },
  {
    nombre: 'Cumplimiento',
    vistas: [
      { id: 'observatorio', nombre: 'Observatorio', si: puedeVerCostos },
      { id: 'genericos', nombre: 'Genéricos', si: puedeVerCostos },
      { id: 'temperatura', nombre: 'Temperatura', si: puedeVerTemperatura },
      { id: 'expediente', nombre: 'Expediente', si: puedeVerExpediente },
    ],
  },
];

export const vistasDe = (rol: string) =>
  GRUPOS.map(({ nombre, vistas }) => ({
    nombre,
    vistas: vistas.filter(({ si }) => !si || si(rol)),
  }));
