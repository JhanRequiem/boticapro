import { sql } from 'kysely';
import type { BaseDatos } from './base-datos.js';

/** Los documentos internos que se numeran por empresa: prefijo y dónde está su número. */
const DOCUMENTOS = {
  encargo: ['E-', 'encargo', 'numero'],
  orden: ['OC-', 'orden_compra', 'numero'],
  canje: ['CJ-', 'canje', 'numero_acta'],
  traslado: ['TR-', 'traslado', 'numero_guia'],
} as const;

/**
 * El siguiente número de un documento interno: `E-00012`. Uno a la vez por empresa: no se
 * repite ni entre sedes. RLS solo deja ver los de esta sede, así que el último se busca en
 * todas. No es para comprobantes: esos van con `app.siguiente_numero`.
 */
export async function siguienteCodigo(
  base: BaseDatos,
  documento: keyof typeof DOCUMENTOS,
): Promise<string> {
  const [prefijo, tabla, columna] = DOCUMENTOS[documento];
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${documento}::text || app.tenant_actual(), 0))
  `.execute(base.tx);
  const ultimo = await base.leyendoTodasLasSedes(async () => {
    const numero = sql.ref(columna);
    const { rows } = await sql<{ ultimo: number }>`
      SELECT coalesce(max(substr(${numero}, ${prefijo.length + 1}::int)::int), 0) AS ultimo
        FROM ${sql.table(`app.${tabla}`)}
       WHERE ${numero} ~ ${`^${prefijo}[0-9]{1,9}$`}`.execute(base.tx);
    return rows[0]!.ultimo;
  });
  return `${prefijo}${String(ultimo + 1).padStart(5, '0')}`;
}
