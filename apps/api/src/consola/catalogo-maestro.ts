import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { BaseConsola } from './base-consola.js';

export interface DatosProducto {
  nombre: string;
  principioActivo: string | null;
  concentracion: string | null;
  formaFarmaceutica: string | null;
  laboratorio: string | null;
  registroSanitario: string | null;
  codigoOppf: string | null;
  esGenerico: boolean;
  condicionVenta: 'sin_receta' | 'receta' | 'receta_especial';
  tipoFiscalizado: 'estupefaciente' | 'psicotropico' | null;
  listaFiscalizacion: string | null;
  afectacionIgv: 'gravado' | 'exonerado' | 'inafecto';
  requiereFrio: boolean;
  prohibido: boolean;
  motivoProhibicion: string | null;
}
export interface DatosPrincipio {
  nombre: string;
  enListadoEsencial: boolean;
}

const PRODUCTO = sql`
  SELECT m.id, m.nombre, pa.nombre AS "principioActivo", m.concentracion,
         m.forma_farmaceutica AS "formaFarmaceutica", l.nombre AS laboratorio,
         m.registro_sanitario AS "registroSanitario", m.codigo_oppf AS "codigoOppf",
         m.es_generico AS "esGenerico", m.condicion_venta AS "condicionVenta",
         m.tipo_fiscalizado AS "tipoFiscalizado", m.lista_fiscalizacion AS "listaFiscalizacion",
         m.afectacion_igv AS "afectacionIgv", m.requiere_frio AS "requiereFrio", m.prohibido,
         m.motivo_prohibicion AS "motivoProhibicion", m.version
    FROM catalogo.producto_maestro m
    LEFT JOIN catalogo.principio_activo pa ON pa.id = m.principio_activo_id
    LEFT JOIN catalogo.laboratorio l ON l.id = m.laboratorio_id`;
const PENDIENTE = sql`c.version IS NULL AND c.descartado_en IS NULL`;

/**
 * El catálogo que usan todas las boticas: única fuente de lo regulatorio (T-10, RN-CUM-01).
 * Lo que se edita espera como cambio; al publicar, entra todo junto y rige de inmediato.
 */
@Injectable()
export class CatalogoMaestro {
  constructor(@Inject(BaseConsola) private readonly base: BaseConsola) {}

  async buscar(texto: string) {
    const { rows: productos } = await sql`
      ${PRODUCTO}
       WHERE ${texto} = '' OR strpos(lower(public.unaccent(concat_ws(' ', m.nombre, pa.nombre, l.nombre,
             m.registro_sanitario, m.codigo_oppf))), lower(public.unaccent(${texto}))) > 0
       ORDER BY m.nombre, m.id LIMIT 201`.execute(this.base.tx);
    return { productos: productos.slice(0, 200), hayMas: productos.length > 200 };
  }

  async principios() {
    const { rows } = await sql`
      SELECT id, nombre, en_listado_esencial AS "enListadoEsencial",
             (SELECT count(*)::int FROM catalogo.producto_maestro m WHERE m.principio_activo_id = pa.id) AS productos
        FROM catalogo.principio_activo pa ORDER BY nombre`.execute(this.base.tx);
    return rows;
  }

  /** Lo que espera ser publicado y lo ya publicado. */
  async versiones() {
    const { rows: pendientes } = await sql`
      SELECT c.id, c.tipo, c.referencia_id AS "referenciaId", c.datos, c.creado_en AS "creadoEn",
             o.nombre AS operador
        FROM catalogo.cambio c JOIN consola.operador o ON o.id = c.operador_id
       WHERE ${PENDIENTE} ORDER BY c.creado_en`.execute(this.base.tx);
    const { rows: versiones } = await sql<{ numero: number }>`
      SELECT v.numero, v.publicado_en AS "publicadoEn", v.nota, v.cambios, o.nombre AS operador
        FROM catalogo.version v LEFT JOIN consola.operador o ON o.id = v.operador_id
       ORDER BY v.numero DESC LIMIT 20`.execute(this.base.tx);
    return { pendientes, versiones };
  }

  /** Un producto tiene un solo cambio en espera: el segundo reemplaza al primero. */
  async proponer(
    tipo: 'producto' | 'principio',
    referenciaId: string | null,
    datos: DatosProducto | DatosPrincipio,
    operadorId: string,
  ): Promise<{ id: string }> {
    if (referenciaId) {
      const tabla = tipo === 'producto' ? sql`producto_maestro` : sql`principio_activo`;
      const { rows } =
        await sql`SELECT 1 FROM catalogo.${tabla} WHERE id = ${referenciaId}`.execute(this.base.tx);
      if (!rows[0]) throw new NotFoundException('Ese registro no está en el catálogo');
    }
    const { rows } = await sql<{ id: string }>`
      INSERT INTO catalogo.cambio AS c (tipo, referencia_id, datos, operador_id)
      VALUES (${tipo}, ${referenciaId}, ${JSON.stringify(datos)}, ${operadorId})
      ON CONFLICT (tipo, referencia_id) WHERE ${PENDIENTE} AND referencia_id IS NOT NULL
      DO UPDATE SET datos = excluded.datos, operador_id = excluded.operador_id, creado_en = now()
      RETURNING c.id`.execute(this.base.tx);
    return rows[0]!;
  }

  async descartar(id: string): Promise<void> {
    await sql`
      UPDATE catalogo.cambio c SET descartado_en = now() WHERE id = ${id} AND ${PENDIENTE}`.execute(
      this.base.tx,
    );
  }

  async publicar(nota: string, operadorId: string) {
    const { tx } = this.base;
    // Dos personas que publican a la vez pasan de a una.
    await sql`LOCK TABLE catalogo.version IN SHARE ROW EXCLUSIVE MODE`.execute(tx);
    const { rows: cambios } = await sql<{
      id: string;
      tipo: 'producto' | 'principio';
      referenciaId: string | null;
      datos: DatosProducto & DatosPrincipio;
    }>`
      SELECT c.id, c.tipo, c.referencia_id AS "referenciaId", c.datos FROM catalogo.cambio c
       WHERE ${PENDIENTE} ORDER BY c.tipo, c.creado_en FOR UPDATE`.execute(tx);
    if (cambios.length === 0) {
      throw new ConflictException(
        cuerpoDeError('NADA_QUE_PUBLICAR', 'No hay cambios esperando ser publicados'),
      );
    }
    const { rows: version } = await sql<{ numero: number }>`
      INSERT INTO catalogo.version (numero, operador_id, nota, cambios)
      SELECT max(numero) + 1, ${operadorId}::uuid, ${nota}, ${cambios.length} FROM catalogo.version
      RETURNING numero`.execute(tx);
    const { numero } = version[0]!;
    for (const { tipo, referenciaId, datos } of cambios) {
      if (tipo === 'principio') await this.guardarPrincipio(referenciaId, datos);
      else await this.guardarProducto(referenciaId, datos);
    }
    await sql`
      UPDATE catalogo.cambio c SET version = ${numero}
       WHERE id = ANY(${cambios.map(({ id }) => id)}::uuid[])`.execute(tx);
    return { version: numero, cambios: cambios.length };
  }

  private async guardarPrincipio(id: string | null, { nombre, enListadoEsencial }: DatosPrincipio) {
    await (
      id
        ? sql`UPDATE catalogo.principio_activo
                 SET nombre = ${nombre}, en_listado_esencial = ${enListadoEsencial}, actualizado_en = now()
               WHERE id = ${id}`
        : sql`INSERT INTO catalogo.principio_activo (nombre, en_listado_esencial)
              VALUES (${nombre}, ${enListadoEsencial})
              ON CONFLICT (nombre) DO UPDATE SET en_listado_esencial = excluded.en_listado_esencial`
    ).execute(this.base.tx);
  }

  private async guardarProducto(id: string | null, d: DatosProducto) {
    const { tx } = this.base;
    const idDe = async (tabla: 'principio_activo' | 'laboratorio', nombre: string | null) => {
      if (!nombre) return null;
      // DO UPDATE y no DO NOTHING: así devuelve el que ya existía.
      const { rows } = await sql<{ id: string }>`
        INSERT INTO catalogo.${sql.raw(tabla)} AS t (nombre) VALUES (${nombre})
        ON CONFLICT (nombre) DO UPDATE SET nombre = t.nombre RETURNING id`.execute(tx);
      return rows[0]!.id;
    };
    const principio = await idDe('principio_activo', d.principioActivo);
    const laboratorio = await idDe('laboratorio', d.laboratorio);
    const columnas = sql`(nombre, principio_activo_id, concentracion, forma_farmaceutica, laboratorio_id,
      registro_sanitario, codigo_oppf, es_generico, condicion_venta, tipo_fiscalizado, lista_fiscalizacion,
      afectacion_igv, requiere_frio, prohibido, motivo_prohibicion, version, publicado_en)`;
    const valores = (version: ReturnType<typeof sql>) => sql`(${d.nombre}, ${principio}::uuid,
      ${d.concentracion}, ${d.formaFarmaceutica}, ${laboratorio}::uuid, ${d.registroSanitario},
      ${d.codigoOppf}, ${d.esGenerico}, ${d.condicionVenta}::catalogo.condicion_venta,
      ${d.tipoFiscalizado}::catalogo.tipo_fiscalizado, ${d.listaFiscalizacion},
      ${d.afectacionIgv}::catalogo.afectacion_igv, ${d.requiereFrio}, ${d.prohibido},
      ${d.motivoProhibicion}, ${version}, now())`;
    try {
      await (
        id
          ? sql`UPDATE catalogo.producto_maestro SET ${columnas} = ${valores(sql`version + 1`)} WHERE id = ${id}`
          : sql`INSERT INTO catalogo.producto_maestro ${columnas} VALUES ${valores(sql`1`)}`
      ).execute(tx);
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      throw new ConflictException(
        cuerpoDeError(
          'REGISTRO_DUPLICADO',
          `${d.nombre}: el registro sanitario ${d.registroSanitario} ya es de otro producto. No se publicó nada`,
        ),
      );
    }
  }
}
