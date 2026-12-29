const EN_LIMA = { timeZone: 'America/Lima' } as const;

/** Un momento, en hora de Lima: `28/12/2026 16:05`. */
export function fechaYHora(momento: string): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      ...EN_LIMA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date(momento))
      .map(({ type, value }) => [type, value]),
  );
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}

/** Un día sin hora (`2027-03-31`), que no depende de ninguna zona. */
export const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/** El día de hoy en Lima, como lo espera la API: `2026-12-28`. Con `dias`, ese día corrido. */
export function hoyEnLima(dias = 0): string {
  const partes = new Intl.DateTimeFormat('en-CA', { ...EN_LIMA }).format(
    new Date(Date.now() + dias * 86_400_000),
  );
  return partes;
}
