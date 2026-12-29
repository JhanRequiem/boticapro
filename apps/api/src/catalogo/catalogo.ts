import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { aMonto, decimal, type CodigoError } from '@boticapro/dominio';
import { sql, type RawBuilder } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';

export interface DatosPresentacion {
  nombre: string;
  /** Unidades mínimas que descuenta (RN-INV-06): Caja x 100 = 100, Tableta = 1. */
  factor: number;
  codigoBarras: string | null;
  /** Precio de venta, con IGV si es gravado. */
  precio: string;
}

export interface Presentacion extends DatosPresentacion {
  id: string;
  activa: boolean;
}

/** Lo que dice el maestro. Es `null` solo en un producto sin vincular. */
interface DatosDelMaestro {
  principioActivo: string | null;
  concentracion: string | null;
  formaFarmaceutica: string | null;
  laboratorio: string | null;
  registroSanitario: string | null;
  esGenerico: boolean | null;
  condicionVenta: 'sin_receta' | 'receta' | 'receta_especial' | null;
  tipoFiscalizado: 'estupefaciente' | 'psicotropico' | null;
  afectacionIgv: 'gravado' | 'exonerado' | 'inafecto' | null;
  requiereFrio: boolean | null;
}

export interface Producto extends DatosDelMaestro {
  id: string;
  productoMaestroId: string | null;
  nombre: string;
  activo: boolean;
  prohibido: boolean;
  presentaciones: Presentacion[];
  /** Con cuántas unidades se vuelve a pedir en la sede activa. */
  puntoReposicion: number;
}

export interface ProductoDelMaestro extends DatosDelMaestro {
  id: string;
  nombre: string;
  prohibido: boolean;
  motivoProhibicion: string | null;
  /** El producto de la botica, si ya lo dio de alta. */
  productoId: string | null;
}

export interface Pagina<T> {
  productos: T[];
  /** Hay más resultados que los entregados: conviene escribir algo más preciso. */
  hayMas: boolean;
}

const MAXIMO = 50;

const DATOS_DEL_MAESTRO = sql`
  pa.nombre AS "principioActivo", m.concentracion, m.forma_farmaceutica AS "formaFarmaceutica",
  l.nombre AS laboratorio, m.registro_sanitario AS "registroSanitario", m.es_generico AS "esGenerico",
  m.condicion_venta AS "condicionVenta", m.tipo_fiscalizado AS "tipoFiscalizado",
  m.afectacion_igv AS "afectacionIgv", m.requiere_frio AS "requiereFrio"`;

const JUNTO_AL_MAESTRO = sql`
  LEFT JOIN catalogo.principio_activo pa ON pa.id = m.principio_activo_id
  LEFT JOIN catalogo.laboratorio l ON l.id = m.laboratorio_id`;

const sinTildes = (texto: RawBuilder<unknown>) => sql`lower(unaccent(${texto}))`;

/** Cada palabra buscada está en el nombre, la DCI, el laboratorio, la concentración o el registro. */
const contieneTodo = (texto: string, nombre: RawBuilder<unknown>) => sql`NOT EXISTS (
  SELECT 1 FROM unnest(string_to_array(${sinTildes(sql`${texto}::text`)}, ' ')) palabra
   WHERE strpos(${sinTildes(
     sql`concat_ws(' ', ${nombre}, pa.nombre, m.concentracion, l.nombre, m.registro_sanitario)`,
   )}, palabra) = 0)`;

/** Primero los que empiezan con lo que se escribió. */
const orden = (texto: string, nombre: RawBuilder<unknown>) =>
  sql`starts_with(${sinTildes(nombre)}, ${sinTildes(sql`${texto}::text`)}) DESC, ${nombre}`;

const productos = (soloActivas: boolean) => sql`
  SELECT p.id, p.producto_maestro_id AS "productoMaestroId", p.nombre, p.activo,
         p.prohibido OR coalesce(m.prohibido, false) AS prohibido, ${DATOS_DEL_MAESTRO},
         -- El precio viaja como texto: un número de JSON perdería céntimos.
         (SELECT coalesce(json_agg(json_build_object(
                   'id', pr.id, 'nombre', pr.nombre, 'factor', pr.factor,
                   'codigoBarras', pr.codigo_barras, 'precio', pr.precio::text, 'activa', pr.activa)
                 ORDER BY pr.factor DESC, pr.nombre), '[]')
            FROM app.presentacion pr
           WHERE pr.producto_id = p.id AND (pr.activa OR NOT ${soloActivas}::boolean)) AS presentaciones,
         coalesce((SELECT ps.punto_reposicion FROM app.producto_sede ps
                    WHERE ps.producto_id = p.id AND ps.sede_id = app.sede_actual()), 0) AS "puntoReposicion"
    FROM app.producto p
    LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
    ${JUNTO_AL_MAESTRO}`;

/** El catálogo de la botica: qué vende, en qué presentaciones y a qué precio. */
@Injectable()
export class Catalogo {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  /** Productos y presentaciones activos. El código de barras debe coincidir completo. */
  async buscar(texto: string): Promise<Pagina<Producto>> {
    const nombre = sql`p.nombre`;
    return pagina(
      await this.filas<Producto>(sql`
        ${productos(true)}
         WHERE p.activo AND (
           ${contieneTodo(texto, sql`p.nombre, m.nombre`)}
           OR EXISTS (SELECT 1 FROM app.presentacion pr
                       WHERE pr.producto_id = p.id AND pr.activa AND pr.codigo_barras = ${texto}))
         ORDER BY ${orden(texto, nombre)}, p.id LIMIT ${MAXIMO + 1}`),
    );
  }

  /** Lo que ofrece el maestro para dar de alta, incluido lo prohibido, para poder decir por qué no. */
  async buscarEnMaestro(texto: string): Promise<Pagina<ProductoDelMaestro>> {
    const nombre = sql`m.nombre`;
    return pagina(
      await this.filas<ProductoDelMaestro>(sql`
        SELECT m.id, m.nombre, m.prohibido, m.motivo_prohibicion AS "motivoProhibicion",
               p.id AS "productoId", ${DATOS_DEL_MAESTRO}
          FROM catalogo.producto_maestro m
          LEFT JOIN app.producto p ON p.producto_maestro_id = m.id
          ${JUNTO_AL_MAESTRO}
         WHERE ${contieneTodo(texto, nombre)}
         ORDER BY ${orden(texto, nombre)}, m.id LIMIT ${MAXIMO + 1}`),
    );
  }

  /** Un producto con todas sus presentaciones, también las desactivadas. */
  async obtener(id: string): Promise<Producto> {
    const [producto] = await this.filas<Producto>(sql`${productos(false)} WHERE p.id = ${id}`);
    if (!producto) throw noExiste('producto');
    return producto;
  }

  async darDeAlta(
    productoMaestroId: string,
    nombre: string | undefined,
    presentaciones: DatosPresentacion[],
  ): Promise<Producto> {
    const [maestro] = await this.filas<{ nombre: string; prohibido: boolean; motivo: string }>(sql`
      SELECT nombre, prohibido, motivo_prohibicion AS motivo
        FROM catalogo.producto_maestro WHERE id = ${productoMaestroId}`);
    if (!maestro) throw new BadRequestException('Ese producto no está en el catálogo maestro');
    if (maestro.prohibido) throw prohibido(maestro.motivo);

    const [producto] = await this.filas<{ id: string }>(sql`
      INSERT INTO app.producto (tenant_id, producto_maestro_id, nombre)
      VALUES (app.tenant_actual(), ${productoMaestroId}, ${nombre ?? maestro.nombre}) RETURNING id`);
    for (const presentacion of presentaciones) await this.insertar(producto!.id, presentacion);
    return this.obtener(producto!.id);
  }

  async cambiar(id: string, cambios: { nombre?: string; activo?: boolean }): Promise<Producto> {
    const antes = await this.obtener(id);
    // Reactivar es volver a dar de alta (RN-CUM-01).
    if (cambios.activo && !antes.activo && antes.prohibido) throw prohibido();
    await this.filas(sql`
      UPDATE app.producto
         SET nombre = coalesce(${cambios.nombre ?? null}, nombre),
             activo = coalesce(${cambios.activo ?? null}::boolean, activo)
       WHERE id = ${id}`);
    return this.obtener(id);
  }

  async agregarPresentacion(id: string, presentacion: DatosPresentacion): Promise<Producto> {
    await this.obtener(id); // la llave foránea no revisa que sea de esta empresa
    await this.insertar(id, presentacion);
    return this.obtener(id);
  }

  /**
   * Las ventas ya hechas no cambian: guardaron su factor y su precio. Cambiar el factor
   * también cambia lo que cuesta cada unidad, así que se anota igual que el precio.
   */
  async cambiarPresentacion(
    productoId: string,
    id: string,
    cambios: Partial<Omit<Presentacion, 'id'>>,
  ): Promise<Producto> {
    const [antes] = await this.filas<Presentacion>(sql`
      SELECT id, nombre, factor, codigo_barras AS "codigoBarras", precio::text, activa
        FROM app.presentacion WHERE id = ${id} AND producto_id = ${productoId} FOR UPDATE`);
    if (!antes) throw noExiste('presentación');

    const despues = { ...antes, ...cambios };
    despues.precio = aMonto(decimal(despues.precio));
    await this.filas(sql`
      UPDATE app.presentacion
         SET nombre = ${despues.nombre}, factor = ${despues.factor}, precio = ${despues.precio},
             codigo_barras = ${despues.codigoBarras}, activa = ${despues.activa}
       WHERE id = ${id}`);
    if (antes.precio !== despues.precio || antes.factor !== despues.factor) {
      await this.bitacora.registrar({
        accion: 'cambio_precio',
        entidad: 'presentacion',
        entidadId: id,
        detalle: {
          presentacion: antes.nombre,
          antes: { precio: antes.precio, factor: antes.factor },
          despues: { precio: despues.precio, factor: despues.factor },
        },
      });
    }
    return this.obtener(productoId);
  }

  private insertar(productoId: string, p: DatosPresentacion): Promise<unknown> {
    return this.filas(sql`
      INSERT INTO app.presentacion (tenant_id, producto_id, nombre, factor, codigo_barras, precio)
      VALUES (app.tenant_actual(), ${productoId}, ${p.nombre}, ${p.factor}, ${p.codigoBarras}, ${p.precio})`);
  }

  private async filas<T>(consulta: RawBuilder<unknown>): Promise<T[]> {
    try {
      return (await consulta.execute(this.base.tx)).rows as T[];
    } catch (error) {
      const duplicado = DUPLICADOS[(error as { constraint?: string }).constraint ?? ''];
      throw duplicado ? new ConflictException(cuerpoDeError(...duplicado)) : error;
    }
  }
}

/** Lo que la base no deja repetir, por el nombre de su restricción. */
const DUPLICADOS: Record<string, [CodigoError, string]> = {
  producto_tenant_id_producto_maestro_id_key: [
    'PRODUCTO_DUPLICADO',
    'Ese producto ya está en tu catálogo. Si no aparece al buscar, está desactivado',
  ],
  presentacion_producto_id_nombre_key: [
    'PRESENTACION_DUPLICADA',
    'El producto ya tiene una presentación con ese nombre',
  ],
  presentacion_codigo_barras_unico: [
    'CODIGO_BARRAS_DUPLICADO',
    'Ese código de barras ya está en otra presentación, quizá de un producto desactivado',
  ],
};

const pagina = <T>(filas: T[]): Pagina<T> => ({
  productos: filas.slice(0, MAXIMO),
  hayMas: filas.length > MAXIMO,
});

const noExiste = (que: string) => new NotFoundException(`No existe: ${que}`);

/** Lo usa también quien ingresa o vende: el rechazo es el mismo (RN-CUM-01). */
export const prohibido = (motivo?: string | null) =>
  new ConflictException(
    cuerpoDeError(
      'PRODUCTO_PROHIBIDO',
      `Este producto no se puede vender en una botica${motivo ? `. ${motivo}` : ''}`,
    ),
  );
