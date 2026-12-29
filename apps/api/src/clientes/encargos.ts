import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { siguienteCodigo } from '../plataforma/correlativo.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { type Quien } from '../plataforma/permisos.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface DatosEncargo {
  productoId: string;
  unidades: number;
  clienteId: string | null;
  telefono: string | null;
}

export type EstadoEncargo =
  'pendiente' | 'en_orden' | 'llego' | 'avisado' | 'entregado' | 'cancelado';

/** Los pasos que da una persona. A «en orden» y «llegó» también se pasa solo, al comprar y recibir (RN-COM-01). */
const PASOS: Record<string, EstadoEncargo[]> = {
  llego: ['pendiente', 'en_orden'],
  avisado: ['llego'],
  entregado: ['llego', 'avisado'],
  cancelado: ['pendiente', 'en_orden', 'llego', 'avisado'],
};
export const PASOS_A_MANO = Object.keys(PASOS) as EstadoEncargo[];

/** Lo que el cliente pidió y no había (RN-VEN-04). */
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
    const codigo = await siguienteCodigo(this.base, 'encargo');
    const { rows } = await sql<{ id: string; numero: string }>`
      INSERT INTO app.encargo
        (tenant_id, sede_id, numero, cliente_id, telefono, descripcion, producto_id, unidades, creado_por)
      SELECT app.tenant_actual(), app.sede_actual(), ${codigo},
             (SELECT id FROM app.cliente WHERE id = ${clienteId}), ${telefono}, p.nombre, p.id,
             ${unidades}, app.usuario_actual()
        FROM app.producto p
       WHERE p.id = ${productoId}
         AND (${clienteId}::uuid IS NULL OR EXISTS (SELECT 1 FROM app.cliente WHERE id = ${clienteId}))
      RETURNING id, numero`.execute(this.base.tx);
    if (!rows[0]) throw datosInvalidos('Ese producto o cliente no está en tu botica');
    return rows[0];
  }

  /**
   * Los que siguen abiertos primero. El contacto va sin máscara para todos los roles, igual
   * que el nombre en un comprobante: el mostrador es quien llama al cliente. Soporte no lo ve
   * (RN-PLA-03).
   */
  async listar(quien: Quien) {
    const { rows } = await sql<{
      id: string;
      numero: string;
      estado: EstadoEncargo;
      telefono: string | null;
      empresa: string;
    }>`
      SELECT e.id, e.numero, e.descripcion AS producto, e.unidades, e.estado, e.creado_en AS "creadoEn",
             c.nombre AS cliente_nombre, coalesce(e.telefono, c.telefono) AS telefono,
             o.numero AS orden, coalesce(em.nombre_comercial, em.razon_social) AS empresa
        FROM app.encargo e
        JOIN app.empresa em ON em.id = e.tenant_id
        LEFT JOIN app.cliente c ON c.id = e.cliente_id
        LEFT JOIN app.orden_compra o ON o.id = e.orden_compra_id
       ORDER BY e.estado IN ('entregado', 'cancelado'), e.estado = 'llego' DESC, e.creado_en DESC, e.numero
       LIMIT 200`.execute(this.base.tx);
    return {
      encargos: rows.map(({ empresa, ...encargo }) => ({
        ...encargo,
        ...(quien.soporte && { cliente_nombre: null, telefono: null }),
        whatsapp:
          !quien.soporte &&
          encargo.telefono &&
          (encargo.estado === 'llego' || encargo.estado === 'avisado')
            ? enlaceWhatsapp(
                encargo.telefono,
                // Sin el producto: el mensaje no dice qué medicamento es (RN-CLI-02).
                `Hola, le escribimos de ${empresa}. Su encargo ${encargo.numero} ya llegó y puede pasar a recogerlo.`,
              )
            : null,
      })),
    };
  }

  async pasarA(id: string, estado: EstadoEncargo) {
    const { rows } = await sql<{ antes: EstadoEncargo }>`
      SELECT estado AS antes FROM app.encargo WHERE id = ${id} FOR UPDATE`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: encargo');
    if (!PASOS[estado]?.includes(rows[0].antes)) {
      throw new ConflictException(
        cuerpoDeError('ENCARGO_NO_AVANZA', 'Ese encargo ya cambió. Actualiza la lista y revísalo'),
      );
    }
    await sql`UPDATE app.encargo SET estado = ${estado} WHERE id = ${id}`.execute(this.base.tx);
    return { id, estado };
  }

  /**
   * Con lo que acaba de entrar en una recepción, marca «llegó» los encargos de esos productos,
   * del más antiguo al más nuevo y hasta donde alcanzan las unidades. Devuelve a quién llamar.
   */
  async llego(recepcionId: string) {
    const { rows } = await sql<{ numero: string; producto: string }>`
      WITH entro AS (
        SELECT producto_id, sum(unidades) AS unidades FROM app.recepcion_item
         WHERE recepcion_id = ${recepcionId} AND lote_id IS NOT NULL GROUP BY producto_id
      ), espera AS (
        SELECT e.id, n.unidades AS hay,
               sum(e.unidades) OVER (PARTITION BY e.producto_id ORDER BY e.creado_en, e.numero) AS acumulado
          FROM app.encargo e JOIN entro n ON n.producto_id = e.producto_id
         WHERE e.estado IN ('pendiente', 'en_orden')
      )
      UPDATE app.encargo e SET estado = 'llego' FROM espera w
       WHERE w.id = e.id AND w.acumulado <= w.hay
      RETURNING e.numero, e.descripcion AS producto`.execute(this.base.tx);
    return rows;
  }
}

/** Abre WhatsApp con el mensaje escrito. Un celular de 9 dígitos es de Perú. */
export function enlaceWhatsapp(telefono: string, mensaje: string): string {
  const digitos = telefono.replace(/\D/g, '');
  const numero = digitos.length === 9 ? `51${digitos}` : digitos;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}
