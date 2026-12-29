import { HttpException, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Catalogo } from '../catalogo/catalogo.js';
import { Ingreso, type LineaIngreso } from '../inventario/ingreso.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';

export interface Reconocido {
  id: string;
  nombre: string;
  laboratorio: string | null;
  prohibido: boolean;
}

export interface FilaParaIngresar extends LineaIngreso {
  /** El número de la fila en el archivo: sale en el mensaje si algo falla. */
  fila: number;
  productoMaestroId: string;
  /** Lo que vale una unidad mínima en el mostrador. */
  precio: string;
}

/**
 * Traer el inventario del sistema anterior (F4-09). Reconoce cada producto contra el catálogo
 * nacional; lo que no se reconoce con certeza lo decide la persona, nunca el programa.
 */
@Injectable()
export class Migracion {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Catalogo) private readonly catalogo: Catalogo,
    @Inject(Ingreso) private readonly ingreso: Ingreso,
  ) {}

  /** Seguro solo si coincide el registro sanitario o el nombre completo. Si no, hasta cinco parecidos. */
  async reconocer(buscados: { nombre: string; registroSanitario: string }[]) {
    const { rows } = await sql<{ n: number; seguro: boolean; opciones: Reconocido[] | null }>`
      WITH buscado AS (
        SELECT ordinality::int AS n, upper(btrim(x->>'registroSanitario')) AS registro,
               ${llano(sql`x->>'nombre'`)} AS nombre
          FROM jsonb_array_elements(${JSON.stringify(buscados)}::jsonb) WITH ORDINALITY AS t(x, ordinality)
      ), candidato AS (
        SELECT b.n, m.id, m.nombre, l.nombre AS laboratorio, m.prohibido,
               (b.registro <> '' AND m.registro_sanitario = b.registro) AS por_registro,
               ${llano(sql`m.nombre`)} = b.nombre AS por_nombre,
               (SELECT count(*) FROM unnest(string_to_array(b.nombre, ' ')) p
                 WHERE length(p) > 2 AND strpos(${llano(sql`concat_ws(' ', m.nombre, l.nombre)`)}, p) > 0) AS palabras
          FROM buscado b CROSS JOIN catalogo.producto_maestro m LEFT JOIN catalogo.laboratorio l ON l.id = m.laboratorio_id
      ), elegido AS (
        SELECT *, row_number() OVER (PARTITION BY n ORDER BY por_registro DESC, por_nombre DESC, palabras DESC, nombre) AS puesto
          FROM candidato WHERE por_registro OR por_nombre OR palabras > 0
      )
      SELECT b.n, coalesce(bool_or((e.por_registro OR e.por_nombre) AND e.puesto = 1), false) AS seguro,
             json_agg(json_build_object('id', e.id, 'nombre', e.nombre, 'laboratorio', e.laboratorio, 'prohibido', e.prohibido)
                      ORDER BY e.puesto) FILTER (WHERE e.puesto <= 5) AS opciones
        FROM buscado b LEFT JOIN elegido e ON e.n = b.n GROUP BY b.n ORDER BY b.n`.execute(
      this.base.tx,
    );
    return rows.map(({ seguro, opciones }) => ({ seguro, opciones: opciones ?? [] }));
  }

  /** Todas o ninguna: si una fila falla, dice cuál y no entra nada de este envío. */
  async ingresar(filas: FilaParaIngresar[]): Promise<{ ingresadas: number }> {
    for (const { fila, productoMaestroId, precio, ...linea } of filas) {
      try {
        const productoId = await this.producto(productoMaestroId, precio);
        await this.ingreso.registrar({ ...linea, productoId }, 'Traído del sistema anterior', {
          inicial: true,
        });
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        const cuerpo = error.getResponse() as { codigo?: string; message?: string };
        throw new HttpException(
          cuerpoDeError(
            (cuerpo.codigo ?? 'DATOS_INVALIDOS') as 'DATOS_INVALIDOS',
            `Fila ${fila}: ${cuerpo.message ?? error.message}`,
            { fila },
          ),
          error.getStatus(),
        );
      }
    }
    return { ingresadas: filas.length };
  }

  private async producto(maestroId: string, precio: string): Promise<string> {
    const { rows } = await sql<{ id: string }>`
      SELECT id FROM app.producto WHERE producto_maestro_id = ${maestroId} LIMIT 1`.execute(
      this.base.tx,
    );
    if (rows[0]) return rows[0].id;
    if (!precio) throw datosInvalidos('Falta el precio de venta de un producto nuevo');
    const presentacion = { nombre: 'Unidad', factor: 1, codigoBarras: null, precio };
    return (await this.catalogo.darDeAlta(maestroId, undefined, [presentacion])).id;
  }
}

/** Sin tildes, mayúsculas ni signos: «Paracetamol 500mg» y «PARACETAMOL 500 MG» son lo mismo. */
const llano = (texto: ReturnType<typeof sql>) =>
  sql`btrim(regexp_replace(regexp_replace(lower(unaccent(${texto})), '([0-9])([a-z])', '\\1 \\2', 'g'), '[^a-z0-9]+', ' ', 'g'))`;
