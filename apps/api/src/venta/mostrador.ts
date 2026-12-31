import { Inject, Injectable } from '@nestjs/common';
import { aMonto, decimal } from '@boticapro/dominio';
import { sql } from 'kysely';
import { Catalogo, PROHIBIDO, type Producto } from '../catalogo/catalogo.js';
import type { Quien } from '../plataforma/permisos.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { prepararLineas, totalDe, totalizar, type LineaPedida } from './lineas.js';

export interface ProductoEnVenta extends Producto {
  /** Unidades vigentes en esta sede: lo vencido no cuenta. */
  stock: number;
  /** El lote que sale primero. */
  lote: string | null;
  vencimiento: string | null;
}

/** Stock vigente de un producto en la sede activa. */
const vigente = sql`
  coalesce((SELECT sum(l.stock) FROM app.lote l
             WHERE l.producto_id = p.id AND l.sede_id = app.sede_actual()
               AND l.vencimiento >= app.hoy_lima()), 0)::int`;

/** Otros productos con el mismo principio activo y la misma concentración (T-08). */
const equivalentesDe = (productoId: string) => sql`
  app.producto o
  JOIN catalogo.producto_maestro om ON om.id = o.producto_maestro_id
  JOIN catalogo.producto_maestro m
    ON m.principio_activo_id = om.principio_activo_id AND m.concentracion = om.concentracion
  JOIN app.producto p ON p.producto_maestro_id = m.id AND p.id <> o.id
 WHERE o.id = ${productoId} AND p.activo AND NOT p.prohibido AND NOT m.prohibido`;

/** Lo que la pantalla de venta pregunta antes de cobrar. Informa: lo que vale es el cobro. */
@Injectable()
export class Mostrador {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Catalogo) private readonly catalogo: Catalogo,
  ) {}

  async buscar(texto: string): Promise<{ productos: ProductoEnVenta[]; hayMas: boolean }> {
    const { productos, hayMas } = await this.catalogo.buscar(texto);
    const { rows } = await sql<{
      id: string;
      stock: number;
      lote: string | null;
      vencimiento: string | null;
    }>`
      SELECT p.id, ${vigente} AS stock, f.numero AS lote, f.vencimiento::text
        FROM app.producto p
        LEFT JOIN LATERAL (
          SELECT l.numero, l.vencimiento FROM app.lote l
           WHERE l.producto_id = p.id AND l.sede_id = app.sede_actual() AND l.stock > 0
             AND l.vencimiento >= app.hoy_lima()
           ORDER BY l.vencimiento, l.creado_en, l.id LIMIT 1) f ON true
       WHERE p.id = ANY(${productos.map(({ id }) => id)}::uuid[])`.execute(this.base.tx);
    const porId = new Map(rows.map(({ id, ...datos }) => [id, datos]));
    return { productos: productos.map((p) => ({ ...p, ...porId.get(p.id)! })), hayMas };
  }

  /**
   * Con qué arranca la pantalla: lo que más sale en 30 días, cada producto en su presentación
   * más pedida, y los últimos comprobantes de la sede.
   */
  async mostrador() {
    const { rows: frecuentes } = await sql`
      SELECT * FROM (
        SELECT DISTINCT ON (p.id) pr.id AS "presentacionId", p.nombre AS producto,
               pr.nombre AS presentacion, pr.precio::text, v.veces
          FROM (SELECT i.presentacion_id, count(*)::int AS veces
                  FROM app.comprobante_item i JOIN app.comprobante c ON c.id = i.comprobante_id
                 WHERE c.tipo <> '07' AND c.sede_id = app.sede_actual()
                   AND c.fecha_negocio >= app.hoy_lima() - 30
                 GROUP BY 1) v
          JOIN app.presentacion pr ON pr.id = v.presentacion_id AND pr.activa
          JOIN app.producto p ON p.id = pr.producto_id AND p.activo
          LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
         WHERE NOT ${PROHIBIDO} AND ${vigente} >= pr.factor
         ORDER BY p.id, v.veces DESC, pr.id) x
       ORDER BY veces DESC, producto LIMIT 8`.execute(this.base.tx);
    const { rows: ultimos } = await sql`
      SELECT c.id, c.serie || '-' || lpad(c.numero::text, 8, '0') AS numero, c.total::text,
             ARRAY(SELECT p.medio::text FROM app.pago p WHERE p.comprobante_id = c.id ORDER BY 1) AS medios
        FROM app.comprobante c WHERE c.tipo <> '07'
       ORDER BY c.emitido_en DESC, c.numero DESC LIMIT 4`.execute(this.base.tx);
    return { frecuentes, ultimos };
  }

  /**
   * La venta en curso con precios, totales y lotes del servidor. Si el stock no alcanza, la
   * línea se limita a lo que queda después de las anteriores (CA-04) y dice cuánto falta.
   */
  async cotizar(pedidas: LineaPedida[], quien: Quien) {
    const { tx } = this.base;
    const lineas = await prepararLineas(tx, pedidas, quien);
    const ids = [...new Set(lineas.map(({ productoId }) => productoId))].sort();
    const { rows } = await sql<{ id: string; stock: number }>`
      SELECT p.id, ${vigente} AS stock FROM app.producto p WHERE p.id = ANY(${ids}::uuid[])
    `.execute(tx);
    const queda = new Map(rows.map(({ id, stock }) => [id, stock]));

    const limitadas = lineas.map((linea) => {
      const disponible = queda.get(linea.productoId)!;
      const cantidad = Math.min(linea.cantidad, Math.floor(disponible / linea.factor));
      queda.set(linea.productoId, disponible - cantidad * linea.factor);
      return { ...linea, cantidad, faltan: linea.cantidad - cantidad };
    });

    const lotes = [];
    for (const productoId of ids) {
      const unidades = limitadas
        .filter((linea) => linea.productoId === productoId)
        .reduce((suma, linea) => suma + linea.cantidad * linea.factor, 0);
      if (unidades === 0) continue;
      const { rows: asignados } = await sql<{
        productoId: string;
        numero: string;
        vencimiento: string;
        unidades: number;
        /** Días que le quedan, contados en Lima. */
        dias: number;
      }>`
        SELECT l.producto_id AS "productoId", l.numero, l.vencimiento::text, f.unidades,
               l.vencimiento - app.hoy_lima() AS dias
          FROM app.fefo_asignar(${productoId}, ${unidades}) f JOIN app.lote l ON l.id = f.lote_id
         ORDER BY l.vencimiento, l.creado_en, l.id`.execute(tx);
      lotes.push(...asignados);
    }
    return {
      lineas: limitadas.map((linea) => ({
        presentacionId: linea.presentacionId,
        productoId: linea.productoId,
        descripcion: linea.descripcion,
        cantidad: linea.cantidad,
        faltan: linea.faltan,
        precio: linea.precio,
        total: aMonto(totalDe(linea)),
      })),
      lotes,
      ...(await totalizar(tx, limitadas)),
    };
  }

  /** El genérico más barato para lo mismo que trae esta presentación de marca (RN-VEN-03). */
  async equivalente(presentacionId: string) {
    const { rows: marcas } = await sql<{
      productoId: string;
      factor: number;
      precio: string;
      esGenerico: boolean | null;
    }>`
      SELECT p.id AS "productoId", pr.factor, pr.precio::text, m.es_generico AS "esGenerico"
        FROM app.presentacion pr JOIN app.producto p ON p.id = pr.producto_id
        LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
       WHERE pr.id = ${presentacionId}`.execute(this.base.tx);
    const marca = marcas[0];
    if (!marca || marca.esGenerico !== false) return { equivalente: null };

    // La misma presentación una vez, o la unidad suelta tantas veces como unidades trae la marca.
    const { rows } = await sql<{
      productoId: string;
      producto: string;
      laboratorio: string | null;
      condicionVenta: string;
      presentacionId: string;
      presentacion: string;
      cantidad: number;
      precio: string;
    }>`
      SELECT g.*, (g.cantidad * pr.precio)::numeric(12,2)::text AS precio
        FROM (SELECT p.id AS "productoId", p.nombre AS producto,
                     (SELECT nombre FROM catalogo.laboratorio WHERE id = m.laboratorio_id) AS laboratorio,
                     m.condicion_venta AS "condicionVenta", e.id AS "presentacionId",
                     e.nombre AS presentacion, (${marca.factor}::int / e.factor) AS cantidad
                FROM app.presentacion e, ${equivalentesDe(marca.productoId)}
                 AND e.producto_id = p.id AND e.activa AND e.factor IN (1, ${marca.factor})
                 AND m.es_generico AND ${vigente} >= ${marca.factor}) g
        JOIN app.presentacion pr ON pr.id = g."presentacionId"
       WHERE g.cantidad * pr.precio < ${marca.precio}::numeric
       ORDER BY g.cantidad * pr.precio, g.cantidad, g.producto LIMIT 1`.execute(this.base.tx);
    const mejor = rows[0];
    return {
      equivalente: mejor
        ? {
            ...mejor,
            precioMarca: marca.precio,
            ahorro: aMonto(decimal(marca.precio).minus(decimal(mejor.precio))),
          }
        : null,
    };
  }

  /** Si no alcanza: cuánto hay en las otras sedes y qué equivalentes hay en esta (RN-VEN-04). */
  async alternativas(productoId: string) {
    const sedes = await this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<{ sede: string; stock: number }>`
        SELECT s.nombre AS sede, sum(l.stock)::int AS stock
          FROM app.lote l JOIN app.sede s ON s.id = l.sede_id
         WHERE l.producto_id = ${productoId} AND l.sede_id <> app.sede_actual() AND s.activa
           AND l.vencimiento >= app.hoy_lima()
         GROUP BY s.id, s.nombre HAVING sum(l.stock) > 0 ORDER BY s.nombre`.execute(this.base.tx);
      return rows;
    });
    const { rows: equivalentes } = await sql<{
      productoId: string;
      producto: string;
      stock: number;
    }>`
      SELECT * FROM (SELECT p.id AS "productoId", p.nombre AS producto, ${vigente} AS stock
                       FROM ${equivalentesDe(productoId)}) e
       WHERE stock > 0 ORDER BY producto`.execute(this.base.tx);
    return { sedes, equivalentes };
  }
}
