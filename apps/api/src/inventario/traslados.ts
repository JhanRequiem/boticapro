import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { siguienteCodigo } from '../plataforma/correlativo.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import { Ingreso } from './ingreso.js';
import { ordenados, Salidas, type LoteQueSale } from './salidas.js';

interface Linea {
  itemId: string;
  productoId: string;
  lote: string;
  vencimiento: string;
  unidades: number;
  costo: string;
}

/**
 * Mercadería de una sede a otra (RN-INV-10). Sale del origen al enviarla y entra al destino
 * cuando alguien de allá la recibe: mientras tanto está en camino y no se vende en ninguna.
 */
@Injectable()
export class Traslados {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
    @Inject(Salidas) private readonly salidas: Salidas,
    @Inject(Ingreso) private readonly ingreso: Ingreso,
  ) {}

  /** Los que salieron de esta sede y los que vienen a ella, y a dónde se puede enviar. */
  async listar() {
    const { tx } = this.base;
    const { rows: traslados } = await sql`
      SELECT t.id, t.numero_guia AS guia, o.nombre AS origen, d.nombre AS destino,
             t.sede_destino_id = app.sede_actual() AS entrante,
             t.enviado_en AS "enviadoEn", e.nombre AS "enviadoPor",
             t.recibido_en AS "recibidoEn", r.nombre AS "recibidoPor",
             (SELECT count(*)::int FROM app.traslado_item i WHERE i.traslado_id = t.id) AS lotes,
             (SELECT sum(i.unidades)::int FROM app.traslado_item i WHERE i.traslado_id = t.id) AS unidades
        FROM app.traslado t JOIN app.sede o ON o.id = t.sede_origen_id JOIN app.sede d ON d.id = t.sede_destino_id
        JOIN app.usuario e ON e.id = t.enviado_por LEFT JOIN app.usuario r ON r.id = t.recibido_por
       ORDER BY t.recibido_en IS NOT NULL, t.enviado_en DESC LIMIT 200`.execute(tx);
    const { rows: sedes } = await sql`
      SELECT id, nombre FROM app.sede WHERE activa AND id <> app.sede_actual() ORDER BY nombre
    `.execute(tx);
    return { traslados, sedes };
  }

  /** Lo que lleva la guía impresa. */
  async obtener(id: string) {
    const { rows } = await sql`
      SELECT t.id, t.numero_guia AS guia, t.enviado_en AS "enviadoEn", t.recibido_en AS "recibidoEn",
             e.nombre AS "enviadoPor", r.nombre AS "recibidoPor",
             t.sede_destino_id = app.sede_actual() AS entrante,
             json_build_object('razonSocial', em.razon_social, 'ruc', em.ruc) AS empresa,
             json_build_object('nombre', o.nombre, 'direccion', o.direccion) AS origen,
             json_build_object('nombre', d.nombre, 'direccion', d.direccion) AS destino
        FROM app.traslado t JOIN app.empresa em ON em.id = t.tenant_id
        JOIN app.sede o ON o.id = t.sede_origen_id JOIN app.sede d ON d.id = t.sede_destino_id
        JOIN app.usuario e ON e.id = t.enviado_por LEFT JOIN app.usuario r ON r.id = t.recibido_por
       WHERE t.id = ${id}`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: traslado');
    const items = (await this.lineas(id)).map(({ producto, lote, vencimiento, unidades }) => ({
      producto,
      lote,
      vencimiento,
      unidades,
    }));
    return { ...rows[0], items };
  }

  async enviar(destinoId: string, lotes: LoteQueSale[]) {
    const { tx } = this.base;
    const { rows: destino } = await sql<{ nombre: string }>`
      SELECT nombre FROM app.sede WHERE id = ${destinoId} AND activa AND id <> app.sede_actual()
    `.execute(tx);
    if (!destino[0]) throw datosInvalidos('Elige a qué otra sede va');
    const { rows: vencidos } = await sql<{ numero: string }>`
      SELECT numero FROM app.lote WHERE id = ANY(${lotes.map(({ loteId }) => loteId)}::uuid[])
         AND vencimiento < app.hoy_lima() LIMIT 1`.execute(tx);
    if (vencidos[0]) {
      throw new ConflictException(
        cuerpoDeError(
          'LOTE_VENCIDO',
          `El lote ${vencidos[0].numero} está vencido: no se traslada, se canjea o se da de baja aquí`,
        ),
      );
    }

    const guia = await siguienteCodigo(this.base, 'traslado');
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.traslado (tenant_id, sede_origen_id, sede_destino_id, numero_guia, enviado_por)
      VALUES (app.tenant_actual(), app.sede_actual(), ${destinoId}, ${guia}, app.usuario_actual())
      RETURNING id`.execute(tx);
    const id = rows[0]!.id;
    for (const lote of ordenados(lotes)) {
      await this.salidas.sacar(lote, 'traslado_salida', `Traslado ${guia} a ${destino[0].nombre}`, {
        tipo: 'traslado',
        id,
      });
      await sql`
        INSERT INTO app.traslado_item (tenant_id, traslado_id, lote_origen_id, unidades)
        VALUES (app.tenant_actual(), ${id}, ${lote.loteId}, ${lote.unidades})`.execute(tx);
    }
    await this.bitacora.registrar({
      accion: 'traslado_envio',
      entidad: 'traslado',
      entidadId: id,
      detalle: { guia, destino: destino[0].nombre, lotes: lotes.length },
    });
    return this.obtener(id);
  }

  /** Todo lo enviado entra a esta sede. Si algo llegó roto o de menos, se cuenta o se da de baja aquí. */
  async recibir(id: string) {
    const { tx } = this.base;
    const { rows } = await sql<{ guia: string; recibido: boolean; esDestino: boolean }>`
      SELECT numero_guia AS guia, recibido_en IS NOT NULL AS recibido,
             sede_destino_id = app.sede_actual() AS "esDestino"
        FROM app.traslado WHERE id = ${id} FOR UPDATE`.execute(tx);
    const [traslado] = rows;
    if (!traslado) throw new NotFoundException('No existe: traslado');
    if (!traslado.esDestino) {
      throw new ConflictException(
        cuerpoDeError('NO_ES_EL_DESTINO', 'Lo recibe la otra sede: cambia a ella para recibirlo'),
      );
    }
    if (traslado.recibido) {
      throw new ConflictException(cuerpoDeError('YA_RECIBIDO', 'Ese traslado ya se recibió'));
    }
    for (const { itemId, unidades, ...linea } of await this.lineas(id)) {
      const { loteId } = await this.ingreso.porTraslado(
        { ...linea, cantidad: unidades },
        { id, guia: traslado.guia },
      );
      await sql`UPDATE app.traslado_item SET lote_destino_id = ${loteId} WHERE id = ${itemId}`.execute(
        tx,
      );
    }
    await sql`
      UPDATE app.traslado SET recibido_en = now(), recibido_por = app.usuario_actual() WHERE id = ${id}
    `.execute(tx);
    await this.bitacora.registrar({
      accion: 'traslado_recepcion',
      entidad: 'traslado',
      entidadId: id,
      detalle: { guia: traslado.guia },
    });
    return this.obtener(id);
  }

  /** El lote de origen no se ve desde el destino. El costo es el que tenía al salir, no el de hoy. */
  private lineas(id: string) {
    return this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<Linea & { producto: string }>`
        SELECT i.id AS "itemId", l.producto_id AS "productoId", p.nombre AS producto, l.numero AS lote,
               l.vencimiento::text, i.unidades, m.costo_unitario::text AS costo
          FROM app.traslado_item i JOIN app.lote l ON l.id = i.lote_origen_id
          JOIN app.producto p ON p.id = l.producto_id
          JOIN app.movimiento_inventario m
            ON m.lote_id = l.id AND m.tipo = 'traslado_salida' AND m.documento_id = i.traslado_id
         WHERE i.traslado_id = ${id} ORDER BY l.producto_id, l.id`.execute(this.base.tx);
      return rows;
    });
  }
}
