import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface LoteContado {
  loteId: string;
  /** Lo que decía el sistema cuando la persona empezó a contar. */
  stockVisto: number;
  contado: number;
}

/** Conteo cíclico por lote (RN-INV-08). */
@Injectable()
export class Conteo {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Solo llegan los lotes contados: los que se dejaron en blanco no se tocan. */
  async registrar(contados: LoteContado[]) {
    const { tx } = this.base;
    const ids = contados.map(({ loteId }) => loteId);
    const { rows: lotes } = await sql<{
      id: string;
      numero: string;
      producto: string;
      stock: number;
    }>`
      SELECT l.id, l.numero, p.nombre AS producto, l.stock
        FROM app.lote l JOIN app.producto p ON p.id = l.producto_id
       WHERE l.id = ANY(${ids}::uuid[]) AND l.sede_id = app.sede_actual()
       ORDER BY l.producto_id, l.id FOR UPDATE OF l`.execute(tx);
    if (lotes.length !== ids.length) throw datosInvalidos('Uno de esos lotes no es de esta sede');
    const porId = new Map(contados.map((contado) => [contado.loteId.toLowerCase(), contado]));

    // Si se vendió mientras se contaba, lo contado ya no se compara con el stock de ahora.
    const cambiaron = lotes.filter((lote) => porId.get(lote.id)!.stockVisto !== lote.stock);
    if (cambiaron.length > 0) {
      throw new ConflictException(
        cuerpoDeError(
          'STOCK_CAMBIO',
          `Mientras contabas se movió ${cambiaron.map((l) => `${l.producto}, lote ${l.numero}`).join('; ')}. Vuelve a contar ${cambiaron.length === 1 ? 'ese lote' : 'esos lotes'}`,
          { lotes: cambiaron.map(({ id, stock }) => ({ id, stock })) },
        ),
      );
    }

    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.conteo (tenant_id, sede_id, creado_por, cerrado_en)
      VALUES (app.tenant_actual(), app.sede_actual(), app.usuario_actual(), now()) RETURNING id
    `.execute(tx);
    const conteoId = rows[0]!.id;
    const ajustes = [];
    for (const lote of lotes) {
      const { contado } = porId.get(lote.id)!;
      const diferencia = contado - lote.stock;
      await sql`
        INSERT INTO app.conteo_item (tenant_id, conteo_id, lote_id, stock_sistema, contado)
        VALUES (app.tenant_actual(), ${conteoId}, ${lote.id}, ${lote.stock}, ${contado})`.execute(
        tx,
      );
      if (diferencia === 0) continue;
      await sql`
        INSERT INTO app.movimiento_inventario
          (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo,
           documento_id, motivo, usuario_id)
        SELECT tenant_id, sede_id, id, producto_id, 'ajuste_conteo', ${diferencia}, costo_unitario, 'conteo',
               ${conteoId}, 'Conteo cíclico', app.usuario_actual() FROM app.lote WHERE id = ${lote.id}
      `.execute(tx);
      ajustes.push({
        loteId: lote.id,
        producto: lote.producto,
        lote: lote.numero,
        antes: lote.stock,
        contado,
        diferencia,
      });
    }
    if (ajustes.length > 0) {
      await this.bitacora.registrar({
        accion: 'ajuste_inventario',
        entidad: 'conteo',
        entidadId: conteoId,
        detalle: { ajustes: ajustes.map(({ lote, diferencia }) => ({ lote, diferencia })) },
      });
    }
    return { id: conteoId, contados: lotes.length, ajustes };
  }
}
