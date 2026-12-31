import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { PROHIBIDO } from '../catalogo/catalogo.js';
import { Libro } from '../dispensacion/libro.js';
import { leerTrimestre } from '../dispensacion/dispensacion.module.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { establecimiento } from '../plataforma/establecimiento.js';
import { Genericos } from './genericos.js';
import { Observatorio } from './observatorio.js';
import { Temperatura } from './temperatura.js';

const DIAS = 30;

/** Todo lo que pide una inspección, solo de la sede activa y armado al momento (RN-CUM-05). */
@Injectable()
export class Expediente {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Libro) private readonly libro: Libro,
    @Inject(Genericos) private readonly genericos: Genericos,
    @Inject(Temperatura) private readonly temperatura: Temperatura,
    @Inject(Observatorio) private readonly observatorio: Observatorio,
  ) {}

  async armar() {
    const { rows: fechas } = await sql<{ hoy: string; desde: string; trimestre: string }>`
      SELECT app.hoy_lima()::text AS hoy, (app.hoy_lima() - ${DIAS - 1}::int)::text AS desde,
             to_char(app.hoy_lima(), 'YYYY-Q') AS trimestre`.execute(this.base.tx);
    const { hoy, desde, trimestre } = fechas[0]!;
    const registros = (await this.temperatura.registros(desde, hoy)) as {
      fueraDeRango: boolean;
    }[];
    const productos = await this.observatorio.productos();
    return {
      establecimiento: await establecimiento(this.base),
      generadoEn: new Date(),
      controlados: {
        trimestre,
        productos: await this.libro.balance(leerTrimestre(trimestre)),
      },
      genericos: await this.genericos.cobertura(),
      temperatura: {
        desde,
        hasta: hoy,
        ambientes: await this.temperatura.ambientes(),
        registros: registros.length,
        fueraDeRango: registros.filter((registro) => registro.fueraDeRango),
        huecos: await this.temperatura.huecos(desde, hoy),
      },
      prohibidos: await this.prohibidos(),
      vencimientos: await this.vencimientos(),
      observatorio: {
        ultimo: (await this.observatorio.reportes())[0] ?? null,
        productos: productos.length,
        sinCodigo: productos.filter(({ codigo }) => !codigo).map(({ nombre }) => nombre),
      },
    };
  }

  /** Los que alguna vez estuvieron en el catálogo de la botica, con lo que quede en estante. */
  private async prohibidos() {
    const { rows } = await sql<{ enCatalogo: object[]; enListaNacional: number; version: number }>`
      SELECT coalesce((SELECT json_agg(json_build_object('nombre', p.nombre, 'motivo', m.motivo_prohibicion,
                         'stock', (SELECT coalesce(sum(l.stock), 0) FROM app.lote l
                                    WHERE l.producto_id = p.id AND l.sede_id = app.sede_actual())) ORDER BY p.nombre)
                         FROM app.producto p LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
                        WHERE ${PROHIBIDO}), '[]') AS "enCatalogo",
             (SELECT count(*)::int FROM catalogo.producto_maestro WHERE prohibido) AS "enListaNacional",
             (SELECT max(numero) FROM catalogo.version) AS version`.execute(this.base.tx);
    return rows[0]!;
  }

  private async vencimientos() {
    const { rows } = await sql`
      SELECT p.nombre AS producto, l.numero AS lote, l.vencimiento::text, l.stock,
             l.vencimiento < app.hoy_lima() AS vencido
        FROM app.lote l JOIN app.producto p ON p.id = l.producto_id JOIN app.sede s ON s.id = l.sede_id
       WHERE l.sede_id = app.sede_actual() AND l.stock > 0
         AND l.vencimiento <= app.hoy_lima() + s.umbral_vencimiento_dias
       ORDER BY l.vencimiento, p.nombre`.execute(this.base.tx);
    return rows;
  }
}
