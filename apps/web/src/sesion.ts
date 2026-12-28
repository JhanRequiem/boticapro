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
export const elegirSede = (sedeId: string) => pedir<Sesion>('PUT', 'sesion/sede', { sedeId });
export const cerrarSesion = () => pedir<unknown>('DELETE', 'sesion');
