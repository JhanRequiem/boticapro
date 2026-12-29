import { pedir } from './api';

export interface Sede {
  id: string;
  nombre: string;
}

export interface Empresa {
  ruc: string;
  nombre: string;
}

/** Lo que la API dice de quien entró. La cookie de la sesión no la ve la página. */
export interface Sesion {
  usuario: { id: string; nombre: string; rol: string };
  empresa: string;
  sedeId: string | null;
  sedes: Sede[];
  /** Entró el equipo de BoticaPro: mira, pero no cambia nada (RN-PLA-03). */
  soporte: boolean;
  plan: string;
  modulos: string[];
  cuenta: string;
  pruebaHasta: string | null;
}

export interface Credenciales {
  email: string;
  clave: string;
  /** Solo si la misma persona trabaja en dos empresas. */
  ruc?: string;
}

export const consultarSesion = () => pedir<Sesion>('GET', 'sesion');
export const abrirSesion = (credenciales: Credenciales) =>
  pedir<Sesion>('POST', 'sesion', credenciales);
/** Con una venta en curso, la API rechaza el cambio (RN-VEN-02). */
export const elegirSede = (sedeId: string, ventaEnCurso = false) =>
  pedir<Sesion>('PUT', 'sesion/sede', { sedeId, ...(ventaEnCurso && { ventaEnCurso }) });
/** El enlace que da la consola al equipo de soporte. Sirve una vez. */
export const entrarComoSoporte = (pase: string) =>
  pedir<Sesion>('POST', 'sesion/soporte', { pase });
export const cerrarSesion = () => pedir<unknown>('DELETE', 'sesion');
