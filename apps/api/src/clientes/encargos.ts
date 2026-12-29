import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface DatosEncargo {
  productoId: string;
  unidades: number;
  clienteId: string | null;
  telefono: string | null;
}

/** Lo que el cliente pidió y no había (RN-VEN-04). Su seguimiento es la tarea F2-04. */
@Injectable()
export class Encargos {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  async registrar({ productoId, unidades, clienteId, telefono }: DatosEncargo) {
    if (!clienteId && !telefono) {
      throw new BadRequestException(
        cuerpoDeError(
          'CONTACTO_REQUERIDO',
          'Elige el cliente o escribe un teléfono: sin contacto no hay a quién avisar',
        ),
      );
    }
    // Uno a la vez por empresa: el número no se repite ni entre sedes. RLS solo deja ver
    // los encargos de esta sede, así que el último número se busca en todas.
    await sql`SELECT pg_advisory_xact_lock(hashtextextended('encargo' || app.tenant_actual(), 0))
    `.execute(this.base.tx);
    const ultimo = await this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<{ ultimo: number }>`
        SELECT coalesce(max(substr(numero, 3)::int), 0) AS ultimo FROM app.encargo
         WHERE numero ~ '^E-[0-9]{1,9}$'`.execute(this.base.tx);
      return rows[0]!.ultimo;
    });
    const { rows } = await sql<{ id: string; numero: string }>`
      INSERT INTO app.encargo
        (tenant_id, sede_id, numero, cliente_id, telefono, descripcion, producto_id, unidades, creado_por)
      SELECT app.tenant_actual(), app.sede_actual(), ${`E-${String(ultimo + 1).padStart(5, '0')}`},
             (SELECT id FROM app.cliente WHERE id = ${clienteId}), ${telefono}, p.nombre, p.id,
             ${unidades}, app.usuario_actual()
        FROM app.producto p
       WHERE p.id = ${productoId}
         AND (${clienteId}::uuid IS NULL OR EXISTS (SELECT 1 FROM app.cliente WHERE id = ${clienteId}))
      RETURNING id, numero`.execute(this.base.tx);
    if (!rows[0]) throw datosInvalidos('Ese producto o cliente no está en tu botica');
    return rows[0];
  }
}
