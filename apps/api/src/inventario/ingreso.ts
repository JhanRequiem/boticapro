import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { fechaNegocio } from '@boticapro/dominio';
import { sql } from 'kysely';
import { MOTIVO_PROHIBICION, PROHIBIDO, prohibido } from '../catalogo/catalogo.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos, leerCantidad, leerDia, leerTexto } from '../plataforma/leer.js';
import { esUuid } from '../plataforma/uuid.js';

/** Una línea de mercadería tal como llega: el ingreso revisa cada dato. */
export interface LineaIngreso {
  productoId?: unknown;
  lote?: unknown;
  /** `AAAA-MM-DD`, o `AAAA-MM` si el envase solo trae mes y año. */
  vencimiento?: unknown;
  /** En unidad mínima. */
  cantidad?: unknown;
  /** Por unidad mínima, como texto. Cero si es bonificación. */
  costoUnitario?: unknown;
}

export interface LoteIngresado {
  loteId: string;
  productoId: string;
  lote: string;
  vencimiento: string;
  stock: number;
  costoUnitario: string;
}

/** Una entrada ya revisada. */
interface Entrada {
  productoId: string;
  lote: string;
  vencimiento: string;
  cantidad: number;
  costo: string;
}

/**
 * La única puerta de entrada de mercadería (RN-INV-07): ingreso manual, recepción de
 * órdenes, importación de XML, carga inicial y lo que llega de otra sede. No insertes lotes de compra desde otro lugar.
 */
@Injectable()
export class Ingreso {
  constructor(@Inject(BaseDatos) private readonly base: BaseDatos) {}

  /**
   * @param motivo Lo que dirá el kardex, p. ej. «Ingreso manual».
   * @param origen La recepción de donde viene, o que es la carga inicial de una botica nueva.
   */
  async registrar(
    linea: LineaIngreso,
    motivo: string,
    origen: { recepcionId?: string; inicial?: boolean } = {},
  ): Promise<LoteIngresado> {
    const productoId = await this.revisarProducto(linea.productoId);
    // En mayúsculas: «l-2291» y «L-2291» son el mismo lote, no dos.
    const lote = leerTexto(linea.lote, 'Escribe el número de lote', 50).toUpperCase();
    const vencimiento = leerVencimiento(linea.vencimiento);
    const cantidad = leerCantidad(
      linea.cantidad,
      'La cantidad va en unidades enteras y mayor que cero',
    );
    const costo = leerCosto(linea.costoUnitario);
    if (vencimiento < fechaNegocio(new Date())) {
      throw new ConflictException(
        cuerpoDeError(
          'LOTE_VENCIDO',
          `El lote ${lote} venció el ${enPeru(vencimiento)}: no se puede ingresar`,
        ),
      );
    }

    return this.entrar(
      { productoId, lote, vencimiento, cantidad, costo },
      origen.inicial ? 'ingreso_inicial' : 'ingreso_compra',
      motivo,
      origen.recepcionId ? { tipo: 'recepcion', id: origen.recepcionId } : undefined,
    );
  }

  /**
   * Lo que llega de otra sede: el mismo lote, vencimiento y costo con que salió (RN-INV-10).
   * No se revisa el vencimiento: si venció en el camino, igual está aquí y hay que contarlo.
   */
  porTraslado(entrada: Entrada, traslado: { id: string; guia: string }): Promise<LoteIngresado> {
    return this.entrar(entrada, 'traslado_entrada', `Traslado ${traslado.guia}`, {
      tipo: 'traslado',
      id: traslado.id,
    });
  }

  private async entrar(
    { productoId, lote, vencimiento, cantidad, costo }: Entrada,
    tipo: 'ingreso_inicial' | 'ingreso_compra' | 'traslado_entrada',
    motivo: string,
    documento?: { tipo: 'recepcion' | 'traslado'; id: string },
  ): Promise<LoteIngresado> {
    // El lote nace con stock 0 (RN-INV-02). Si ya existe con el mismo vencimiento, su costo
    // pasa a ser el promedio ponderado del lote (RN-INV-05). Todo en una orden, que deja la
    // fila bloqueada: dos ingresos a la vez no calculan sobre el mismo stock.
    const { rows } = await sql<{ id: string; costo: string }>`
      INSERT INTO app.lote AS l (tenant_id, sede_id, producto_id, numero, vencimiento, costo_unitario)
      VALUES (app.tenant_actual(), app.sede_actual(), ${productoId}, ${lote}, ${vencimiento}, ${costo})
      ON CONFLICT (sede_id, producto_id, numero) DO UPDATE
         SET costo_unitario = round(
               (l.stock * l.costo_unitario + ${cantidad}::integer * EXCLUDED.costo_unitario)
               / (l.stock::numeric + ${cantidad}::integer), 6)
       WHERE l.vencimiento = EXCLUDED.vencimiento
      RETURNING id, costo_unitario::text AS costo`.execute(this.base.tx);
    const [fila] = rows;
    if (!fila) throw await this.otroVencimiento(productoId, lote);

    // El movimiento guarda lo que costó esta compra; el lote, su promedio.
    await sql`
      INSERT INTO app.movimiento_inventario
        (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario, documento_tipo,
         documento_id, motivo, usuario_id)
      VALUES (app.tenant_actual(), app.sede_actual(), ${fila.id}, ${productoId},
              ${tipo}, ${cantidad}, ${costo}, ${documento?.tipo ?? null}, ${documento?.id ?? null}, ${motivo},
              app.usuario_actual())`.execute(this.base.tx);
    const { rows: stock } = await sql<{ stock: number }>`
      SELECT stock FROM app.lote WHERE id = ${fila.id}`.execute(this.base.tx);
    return {
      loteId: fila.id,
      productoId,
      lote,
      vencimiento,
      stock: stock[0]!.stock,
      costoUnitario: fila.costo,
    };
  }

  private async revisarProducto(id: unknown): Promise<string> {
    if (!esUuid(id)) throw datosInvalidos('Elige el producto');
    const { rows } = await sql<{ prohibido: boolean; motivo: string | null }>`
      SELECT ${PROHIBIDO} AS prohibido, ${MOTIVO_PROHIBICION} AS motivo
        FROM app.producto p LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
       WHERE p.id = ${id}`.execute(this.base.tx);
    if (!rows[0]) throw datosInvalidos('Ese producto no está en tu catálogo');
    if (rows[0].prohibido) throw prohibido(rows[0].motivo);
    return id;
  }

  private async otroVencimiento(productoId: string, lote: string) {
    const { rows } = await sql<{ vencimiento: string }>`
      SELECT vencimiento::text FROM app.lote
       WHERE producto_id = ${productoId} AND sede_id = app.sede_actual() AND numero = ${lote}
    `.execute(this.base.tx);
    return new ConflictException(
      cuerpoDeError(
        'LOTE_CON_OTRO_VENCIMIENTO',
        `El lote ${lote} ya existe y vence el ${enPeru(rows[0]!.vencimiento)}. Revisa la fecha en el envase`,
      ),
    );
  }
}

const enPeru = (dia: string) => dia.split('-').reverse().join('/');

function leerVencimiento(valor: unknown): string {
  const falta = 'Copia la fecha de vencimiento del envase';
  if (typeof valor === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor)) {
    const [anio, mes] = valor.split('-').map(Number);
    // El día 0 del mes siguiente es el último de este (RN-INV-04).
    const ultimo = new Date(Date.UTC(anio!, mes!, 0)).getUTCDate();
    return leerDia(`${valor}-${ultimo}`, falta);
  }
  return leerDia(valor, falta);
}

function leerCosto(valor: unknown): string {
  if (typeof valor !== 'string' || !/^\d{1,8}(\.\d{1,6})?$/.test(valor)) {
    throw datosInvalidos('Escribe el costo por unidad, con hasta seis decimales');
  }
  return valor;
}
