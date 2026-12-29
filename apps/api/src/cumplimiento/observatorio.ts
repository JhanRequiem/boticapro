import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface ProductoAReportar {
  id: string;
  nombre: string;
  principioActivo: string | null;
  codigo: string | null;
  presentacion: string;
  factor: number;
  precio: string;
}

/**
 * Reporte de precios al Observatorio (RN-CUM-04). El formato oficial del archivo está pendiente
 * (D-02): este es provisional y se cambia en `armarArchivo`, sin tocar nada más.
 */
@Injectable()
export class Observatorio {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Los medicamentos que vende la botica, con el precio de su presentación más grande. */
  async productos(): Promise<ProductoAReportar[]> {
    const { rows } = await sql<ProductoAReportar>`
      SELECT p.id, p.nombre, pa.nombre AS "principioActivo",
             coalesce(m.codigo_oppf, p.codigo_oppf) AS codigo,
             e.nombre AS presentacion, e.factor, e.precio::text
        FROM app.producto p
        JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
        JOIN catalogo.principio_activo pa ON pa.id = m.principio_activo_id
        JOIN LATERAL (SELECT nombre, factor, precio FROM app.presentacion
                       WHERE producto_id = p.id AND activa ORDER BY factor DESC, nombre LIMIT 1) e ON true
       WHERE p.activo AND NOT p.prohibido AND NOT m.prohibido
       ORDER BY (coalesce(m.codigo_oppf, p.codigo_oppf) IS NULL) DESC, p.nombre`.execute(
      this.base.tx,
    );
    return rows;
  }

  async reportes() {
    const { rows } = await sql`
      SELECT r.id, r.periodo, r.archivo_ruta AS archivo, r.productos, r.sin_codigo AS "sinCodigo",
             r.generado_en AS "generadoEn", u.nombre AS "generadoPor"
        FROM app.reporte_observatorio r JOIN app.usuario u ON u.id = r.generado_por
       ORDER BY r.generado_en DESC LIMIT 24`.execute(this.base.tx);
    return rows as { periodo: string; generadoEn: Date; sinCodigo: number; productos: number }[];
  }

  async descargar(id: string): Promise<{ archivo: string; contenido: string }> {
    const { rows } = await sql<{ archivo: string; contenido: string }>`
      SELECT archivo_ruta AS archivo, contenido FROM app.reporte_observatorio WHERE id = ${id}`.execute(
      this.base.tx,
    );
    if (!rows[0]) throw new NotFoundException('Ese reporte no existe en esta sede');
    return rows[0];
  }

  /** Solo para lo que el catálogo maestro todavía no trae: el código oficial manda. */
  async mapear(productoId: string, codigo: string): Promise<void> {
    const { rows } = await sql<{ delMaestro: string | null }>`
      SELECT m.codigo_oppf AS "delMaestro" FROM app.producto p
        LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
       WHERE p.id = ${productoId}`.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('Ese producto no está en tu catálogo');
    if (rows[0].delMaestro) {
      throw datosInvalidos(`El catálogo nacional ya le da el código ${rows[0].delMaestro}`);
    }
    await sql`UPDATE app.producto SET codigo_oppf = ${codigo} WHERE id = ${productoId}`.execute(
      this.base.tx,
    );
    await this.bitacora.registrar({
      accion: 'mapeo_oppf',
      entidad: 'producto',
      entidadId: productoId,
      detalle: { codigo },
    });
  }

  async generar(periodo: string) {
    const productos = await this.productos();
    const conCodigo = productos.filter(({ codigo }) => codigo);
    if (conCodigo.length === 0) {
      throw datosInvalidos('Ningún producto tiene su código del Observatorio todavía');
    }
    const { rows: hoy } = await sql<{ hoy: string; actual: string }>`
      SELECT app.hoy_lima()::text AS hoy, to_char(app.hoy_lima(), 'YYYYMM') AS actual`.execute(
      this.base.tx,
    );
    if (periodo > hoy[0]!.actual) {
      throw datosInvalidos('Ese mes todavía no llega');
    }
    const sinCodigo = productos.length - conCodigo.length;
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.reporte_observatorio
        (tenant_id, sede_id, periodo, archivo_ruta, contenido, productos, sin_codigo, generado_por)
      VALUES (app.tenant_actual(), app.sede_actual(), ${periodo}, ${`observatorio-${periodo}.csv`},
              ${armarArchivo(conCodigo, hoy[0]!.hoy)}, ${conCodigo.length}, ${sinCodigo},
              app.usuario_actual())
      RETURNING id`.execute(this.base.tx);
    await this.bitacora.registrar({
      accion: 'reporte_observatorio',
      entidad: 'reporte_observatorio',
      entidadId: rows[0]!.id,
      detalle: { periodo, productos: conCodigo.length, sinCodigo },
    });
    return { id: rows[0]!.id, periodo, productos: conCodigo.length, sinCodigo };
  }
}

function armarArchivo(productos: ProductoAReportar[], fecha: string): string {
  const celda = (valor: string) => `"${valor.replaceAll('"', '""')}"`;
  return [
    'codigo;producto;presentacion;unidades;precio;fecha',
    ...productos.map((p) =>
      [p.codigo!, celda(p.nombre), celda(p.presentacion), p.factor, p.precio, fecha].join(';'),
    ),
  ].join('\r\n');
}
