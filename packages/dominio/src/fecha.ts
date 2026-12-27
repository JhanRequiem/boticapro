const LIMA = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Día de Lima (`AAAA-MM-DD`) en que ocurre un momento (RN-VEN-09). Equivale a
 * `app.hoy_lima()` y no depende de la zona horaria del equipo.
 */
export function fechaNegocio(momento: Date): string {
  const partes = Object.fromEntries(LIMA.formatToParts(momento).map((p) => [p.type, p.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}
