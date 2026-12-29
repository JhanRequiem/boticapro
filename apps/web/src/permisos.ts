/** Solo para no mostrar lo que la API rechazaría: quien decide es la API (doc 05 §2). */
export const puedeVerInventario = (rol: string) => rol !== 'cajero';
export const puedeEditarInventario = (rol: string) =>
  ['director_tecnico', 'administrador', 'dueno'].includes(rol);
export const puedeDispensar = (rol: string) =>
  ['quimico_farmaceutico', 'director_tecnico'].includes(rol);
export const puedeVerPanel = (rol: string) => ['administrador', 'dueno'].includes(rol);
export const puedeVerCostos = puedeEditarInventario;
/** RN-INV-08: el dueño edita el inventario, pero no lo cuenta. */
export const puedeContar = (rol: string) => ['director_tecnico', 'administrador'].includes(rol);
