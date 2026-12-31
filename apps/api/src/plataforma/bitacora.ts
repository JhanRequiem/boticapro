import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from './base-datos.js';

/** Lo que se registra (doc 05 §7). Cada tarea agrega aquí las acciones que usa. */
export type Accion =
  | 'ver_paciente'
  | 'cambio_precio'
  | 'producto_propio'
  | 'nota_credito'
  | 'cierre_con_diferencia'
  | 'ajuste_inventario'
  | 'canje'
  | 'baja'
  | 'traslado_envio'
  | 'traslado_recepcion'
  | 'consentimiento'
  | 'limite_credito'
  | 'abono_cliente'
  | 'mensaje_cliente'
  | 'mapeo_oppf'
  | 'reporte_observatorio'
  | 'ambiente'
  | 'usuario_alta'
  | 'usuario_cambio'
  | 'usuario_desactivado'
  | 'sede_alta'
  | 'sede_cambio'
  | 'cambio_plan'
  | 'tarjeta'
  | 'exportacion_datos';

export interface Asiento {
  accion: Accion;
  /** Tabla de lo que se vio o cambió, sin esquema: `receta`, `cliente`… */
  entidad: string;
  entidadId: string;
  /** Lo que ayude a entender el asiento. Nunca datos del paciente: la bitácora no se enmascara. */
  detalle?: Record<string, unknown>;
}

/**
 * Quién hizo qué. Solo se agrega: la base no deja editar ni borrar (RN-PLA-06).
 *
 * El asiento va en la transacción de la petición: si no se puede guardar, la operación
 * falla. Empresa, sede y usuario salen de la sesión; quien llama no los puede elegir.
 */
@Injectable()
export class Bitacora {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  async registrar({ accion, entidad, entidadId, detalle = {} }: Asiento): Promise<void> {
    await sql`
      INSERT INTO app.bitacora (tenant_id, sede_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
      VALUES (app.tenant_actual(), app.sede_actual(), 'usuario', app.usuario_actual(),
              ${accion}, ${entidad}, ${entidadId}, ${JSON.stringify(detalle)})
    `.execute(this.base.tx);
  }
}
