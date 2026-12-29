export const ROLES: Record<string, string> = {
  cajero: 'Cajero',
  quimico_farmaceutico: 'Químico farmacéutico',
  director_tecnico: 'Director técnico',
  administrador: 'Administrador',
  dueno: 'Dueño',
};

/** Solo para no mostrar lo que la API rechazaría: quien decide es la API (doc 05 §2). */
export const puedeVerInventario = (rol: string) => rol !== 'cajero';
export const puedeEditarInventario = (rol: string) =>
  ['director_tecnico', 'administrador', 'dueno'].includes(rol);
export const puedeDispensar = (rol: string) =>
  ['quimico_farmaceutico', 'director_tecnico'].includes(rol);
/** Datos de pacientes sin máscara. */
export const puedeVerPacientes = puedeDispensar;
export const puedeVerPanel = (rol: string) => ['administrador', 'dueno'].includes(rol);
export const puedeVerCostos = puedeEditarInventario;
export const puedeVerControlados = (rol: string) =>
  ['quimico_farmaceutico', 'director_tecnico', 'dueno'].includes(rol);
export const puedeVerTemperatura = puedeVerInventario;
export const puedeConfigurar = puedeEditarInventario;
export const puedeVerExpediente = (rol: string) => ['director_tecnico', 'dueno'].includes(rol);
/** RN-INV-08: el dueño edita el inventario, pero no lo cuenta. */
export const puedeContar = (rol: string) => ['director_tecnico', 'administrador'].includes(rol);
/** Usuarios, sedes y suscripción. */
export const puedeAdministrar = puedeVerExpediente;
