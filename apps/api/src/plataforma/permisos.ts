import { SetMetadata } from '@nestjs/common';
import type { Rol, Sesion } from './sesiones.js';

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
  /** Panel del dueño y reportes. */
  panel: ['administrador', 'dueno'],
  crm: ['director_tecnico', 'administrador', 'dueno'],
  /** El libro. El dueño lo ve con los pacientes enmascarados. */
  controlados: ['quimico_farmaceutico', 'director_tecnico', 'dueno'],
  temperatura: ['quimico_farmaceutico', 'director_tecnico', 'administrador', 'dueno'],
  /** Observatorio y genéricos. */
  cumplimiento: ['director_tecnico', 'administrador', 'dueno'],
  expediente: ['director_tecnico', 'dueno'],
  configurar: ['director_tecnico', 'administrador', 'dueno'],
  /** Usuarios, y abrir otra sede. */
  usuarios: ['director_tecnico', 'dueno'],
  suscripcion: ['director_tecnico', 'dueno'],
} as const satisfies Record<string, readonly Rol[]>;

export type Permiso = keyof typeof ROLES_CON;

/** Una sesión de soporte no los tiene, sea cual sea el rol con que entre (RN-PLA-03). */
const NUNCA_EN_SOPORTE: readonly Permiso[] = [
  'dispensar',
  'paciente',
  'editar_inventario',
  'contar',
  'configurar',
  'usuarios',
  'suscripcion',
];

/** Quién opera, para saber qué puede: su rol y si es una sesión de soporte. */
export type Quien = Pick<Sesion, 'rol' | 'soporte'>;

/** Los permisos de una sesión. Sin sesión, ninguno. */
export function permisosDe(quien: Quien | undefined): ReadonlySet<Permiso> {
  const permisos = Object.keys(ROLES_CON) as Permiso[];
  return new Set(
    permisos.filter(
      (permiso) =>
        (ROLES_CON[permiso] as readonly (Rol | undefined)[]).includes(quien?.rol) &&
        !(quien?.soporte && NUNCA_EN_SOPORTE.includes(permiso)),
    ),
  );
}

export const EXIGE = 'exige_permiso';

/** Exige un permiso en la ruta o en todo el controlador; si está en los dos, se exigen ambos. */
export const Exige = (permiso: Permiso) => SetMetadata(EXIGE, permiso);

export const MODULO = 'modulo';
/** El módulo del plan al que pertenece la ruta (`consola.plan.modulos`). Fuera del plan, no responde. */
export const Modulo = (modulo: string) => SetMetadata(MODULO, modulo);

export const SIEMPRE = 'siempre';
/** Sigue funcionando con la cuenta suspendida o la prueba vencida: entrar, pagar y pedir ayuda. */
export const Siempre = () => SetMetadata(SIEMPRE, true);
