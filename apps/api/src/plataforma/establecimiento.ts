import { sql } from 'kysely';
import type { BaseDatos } from './base-datos.js';

export interface Establecimiento {
  razonSocial: string;
  ruc: string;
  sede: string;
  direccion: string;
  /** El director técnico activo de la sede: firma lo que se imprime. */
  directorTecnico: string | null;
}

/** El encabezado de todo documento que se imprime para la sede activa. */
export async function establecimiento(base: BaseDatos): Promise<Establecimiento> {
  const { rows } = await sql<Establecimiento>`
    SELECT e.razon_social AS "razonSocial", e.ruc, s.nombre AS sede, s.direccion,
           (SELECT u.nombre FROM app.usuario u JOIN app.usuario_sede us ON us.usuario_id = u.id
             WHERE us.sede_id = s.id AND u.rol = 'director_tecnico' AND u.activo
             ORDER BY u.nombre LIMIT 1) AS "directorTecnico"
      FROM app.sede s JOIN app.empresa e ON e.id = s.tenant_id
     WHERE s.id = app.sede_actual()`.execute(base.tx);
  return rows[0]!;
}
