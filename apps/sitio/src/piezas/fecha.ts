export const fecha = (d: Date) =>
  d.toLocaleDateString('es-PE', { dateStyle: 'long', timeZone: 'UTC' });
