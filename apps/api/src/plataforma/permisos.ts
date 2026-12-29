import { SetMetadata } from '@nestjs/common';
import type { Rol } from './sesiones.js';

/** Permisos finos (doc 05 §2): quién tiene cada uno. Única definición. */
const ROLES_CON = {
  costos: ['director_tecnico', 'administrador', 'dueno'],
  dispensar: ['quimico_farmaceutico', 'director_tecnico'],
  paciente: ['quimico_farmaceutico', 'director_tecnico'],
  editar_inventario: ['director_tecnico', 'administrador', 'dueno'],
  /** RN-INV-08: quien cuenta no es el dueño, aunque pueda editar el inventario. */
  contar: ['director_tecnico', 'administrador'],
  anular: ['cajero', 'quimico_farmaceutico', 'director_tecnico', 'administrador', 'dueno'],
  lectura_consolidada: ['dueno'],
  ver_inventario: ['quimico_farmaceutico', 'director_tecnico', 'administrador', 'dueno'],
  panel: ['administrador', 'dueno'],
  /** El libro. El dueño lo ve con los pacientes enmascarados. */
  controlados: ['quimico_farmaceutico', 'director_tecnico', 'dueno'],
  temperatura: ['quimico_farmaceutico', 'director_tecnico', 'administrador', 'dueno'],
  /** Observatorio y genéricos. */
  cumplimiento: ['director_tecnico', 'administrador', 'dueno'],
  expediente: ['director_tecnico', 'dueno'],
  configurar: ['director_tecnico', 'administrador', 'dueno'],
} as const satisfies Record<string, readonly Rol[]>;

export type Permiso = keyof typeof ROLES_CON;

/** Los permisos de un rol. Sin rol (ruta sin sesión), ninguno. */
export function permisosDe(rol: Rol | undefined): ReadonlySet<Permiso> {
  const permisos = Object.keys(ROLES_CON) as Permiso[];
  return new Set(
    permisos.filter((permiso) =>
      (ROLES_CON[permiso] as readonly (Rol | undefined)[]).includes(rol),
    ),
  );
}

export const EXIGE = 'exige_permiso';

/** Exige un permiso en la ruta o en todo el controlador; si está en los dos, se exigen ambos. */
export const Exige = (permiso: Permiso) => SetMetadata(EXIGE, permiso);
