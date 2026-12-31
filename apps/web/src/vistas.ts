import {
  puedeAdministrar,
  puedeConfigurar,
  puedeEditarInventario,
  puedeVerControlados,
  puedeVerCostos,
  puedeVerExpediente,
  puedeVerInventario,
  puedeVerPanel,
  puedeVerTemperatura,
} from './permisos';
import type { Sesion } from './sesion';

interface Vista {
  id: string;
  nombre: string;
  icono?: string;
  /** El módulo del plan, si no se llama igual que la vista. */
  modulo?: string;
  /** Está en todos los planes. */
  siempre?: boolean;
  /** Quién la ve. Sin esto, todos. */
  si?: (rol: string) => boolean;
}

/** El menú, en el orden del prototipo. Quien decide de verdad es la API (doc 05 §1). */
const GRUPOS: { nombre: string; vistas: Vista[] }[] = [
  { nombre: 'Hoy', vistas: [{ id: 'inicio', nombre: 'Inicio', siempre: true }] },
  {
    nombre: 'Operación',
    vistas: [
      { id: 'venta', nombre: 'Venta', icono: 'pos', modulo: 'pos' },
      { id: 'caja', nombre: 'Caja' },
      { id: 'comprobantes', nombre: 'Comprobantes' },
      { id: 'inventario', nombre: 'Inventario', si: puedeVerInventario },
      {
        id: 'productos',
        nombre: 'Productos',
        icono: 'sacatalogo',
        modulo: 'inventario',
        si: puedeEditarInventario,
      },
      { id: 'traslados', nombre: 'Traslados', si: puedeVerInventario },
      { id: 'controlados', nombre: 'Controlados', si: puedeVerControlados },
      { id: 'encargos', nombre: 'Encargos' },
    ],
  },
  {
    nombre: 'Clientes',
    vistas: [
      { id: 'clientes', nombre: 'Clientes' },
      { id: 'crm', nombre: 'CRM y mensajes', si: puedeVerCostos },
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
  {
    nombre: 'Gestión',
    vistas: [
      { id: 'panel', nombre: 'Panel del dueño', si: puedeVerPanel },
      { id: 'reportes', nombre: 'Reportes', si: puedeVerPanel },
    ],
  },
  {
    nombre: 'Mi botica',
    vistas: [
      {
        id: 'migracion',
        nombre: 'Traer inventario',
        icono: 'samigracion',
        si: puedeEditarInventario,
        siempre: true,
      },
      { id: 'usuarios', nombre: 'Usuarios y sedes', si: puedeAdministrar, siempre: true },
      { id: 'config', nombre: 'Configuración', si: puedeConfigurar, siempre: true },
      { id: 'suscripcion', nombre: 'Mi suscripción', si: puedeAdministrar },
      { id: 'ayuda', nombre: 'Ayuda', icono: 'sasoporte', siempre: true },
    ],
  },
];

/** Lo que ve esta sesión: según su rol y según el plan de la botica (RN-PLA-02). */
export const vistasDe = ({ usuario, modulos, soporte }: Sesion) =>
  GRUPOS.map(({ nombre, vistas }) => ({
    nombre,
    vistas: vistas.filter(
      ({ id, si, modulo = id, siempre }) =>
        (!si || si(usuario.rol)) &&
        (siempre || modulos.includes(modulo)) &&
        !(soporte && NO_EN_SOPORTE.includes(id)),
    ),
  }));

/** Las pantallas de un rol con el plan completo, para explicar los perfiles. */
export const pantallasDe = (rol: string) =>
  GRUPOS.flatMap(({ vistas }) => vistas)
    .filter(({ si }) => !si || si(rol))
    .map(({ nombre }) => nombre);

const NO_EN_SOPORTE = ['migracion', 'usuarios', 'suscripcion', 'ayuda'];
