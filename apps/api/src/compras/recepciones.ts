import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { decimal } from '@boticapro/dominio';
import { sql } from 'kysely';
import { Encargos } from '../clientes/encargos.js';
import { Ingreso, type LineaIngreso } from '../inventario/ingreso.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos, MAXIMO_ENTERO } from '../plataforma/leer.js';
import type { Factura } from './factura-xml.js';
import { Ordenes } from './ordenes.js';
import { Proveedores } from './proveedores.js';

export interface DatosRecepcion {
  proveedorId: string;
  ordenId: string | null;
  documento: string;
  /** Si se escribe el total, la factura entra a las cuentas por pagar. */
  factura: { total: string; emitidaEl: string; venceEl: string | null } | null;
  items: LineaIngreso[];
}

export interface Correccion {
  productoId: string;
  /** Unidades mínimas que trae cada una de lo que factura la droguería. */
  factor: number;
  lote: string | null;
  vencimiento: string | null;
}

export interface Item {
  id: string;
  descripcion: string;
  productoId: string | null;
  producto: string | null;
  lote: string | null;
  vencimiento: string | null;
  unidades: number | null;
  costoUnitario: string | null;
  loteId: string | null;
}

/** Lo que llegó físicamente. Todo entra al inventario por `Ingreso` (RN-INV-07). */
@Injectable()
export class Recepciones {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Ingreso) private readonly ingreso: Ingreso,
    @Inject(Ordenes) private readonly ordenes: Ordenes,
    @Inject(Proveedores) private readonly proveedores: Proveedores,
    @Inject(Encargos) private readonly encargos: Encargos,
  ) {}

  /** Las que tienen algo por revisar, primero. */
  async listar() {
    const { rows } = await sql`
      SELECT * FROM (
        SELECT r.id, r.documento_proveedor AS documento, p.razon_social AS proveedor, o.numero AS orden,
               r.desde_xml AS "desdeXml", r.confirmado_en AS "confirmadoEn", u.nombre AS "recibidoPor",
               count(i.*)::int AS lineas, (count(i.*) FILTER (WHERE i.lote_id IS NULL))::int AS "enRevision"
          FROM app.recepcion r
          JOIN app.proveedor p ON p.id = r.proveedor_id
          JOIN app.usuario u ON u.id = r.recibido_por
          LEFT JOIN app.orden_compra o ON o.id = r.orden_compra_id
          LEFT JOIN app.recepcion_item i ON i.recepcion_id = r.id
         GROUP BY r.id, p.razon_social, o.numero, u.nombre) x
       ORDER BY "enRevision" = 0, "confirmadoEn" DESC NULLS FIRST, documento LIMIT 100`.execute(
      this.base.tx,
    );
    return { recepciones: rows };
  }

  async obtener(id: string) {
    const { rows } = await sql<{ documento: string; proveedorId: string }>`
      SELECT r.id, r.documento_proveedor AS documento, r.proveedor_id AS "proveedorId",
             p.razon_social AS proveedor, r.orden_compra_id AS "ordenId", r.desde_xml AS "desdeXml",
             r.confirmado_en AS "confirmadoEn"
        FROM app.recepcion r JOIN app.proveedor p ON p.id = r.proveedor_id WHERE r.id = ${id}
    `.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('No existe: recepción');
    return { ...rows[0], items: await this.items(id) };
  }

  /** Recepción a mano, contra la mercadería: si una línea no se puede ingresar, no entra ninguna (CA-21). */
  async registrar(datos: DatosRecepcion) {
    await this.proveedores.exigir(datos.proveedorId);
    if (datos.ordenId) await this.ordenes.exigirAbierta(datos.ordenId, datos.proveedorId);
    const id = await this.crear(datos, false);
    for (const linea of datos.items) {
      const lote = await this.ingreso.registrar(linea, `Recepción ${datos.documento}`, {
        recepcionId: id,
      });
      await sql`
        INSERT INTO app.recepcion_item
          (tenant_id, recepcion_id, descripcion_origen, producto_id, lote_numero, vencimiento, unidades,
           costo_unitario, lote_id)
        SELECT app.tenant_actual(), ${id}, p.nombre, p.id, ${lote.lote}, ${lote.vencimiento},
               ${linea.cantidad as number}, ${linea.costoUnitario as string}, ${lote.loteId}
          FROM app.producto p WHERE p.id = ${lote.productoId}`.execute(this.base.tx);
    }
    const llegaron = await this.terminar(id);
    return { ...(await this.obtener(id)), encargosQueLlegaron: llegaron };
  }

  /**
   * Factura electrónica de la droguería. Reconoce al proveedor por su RUC y los productos por
   * lo que ya se vinculó antes. No ingresa nada: eso se decide al confirmar.
   */
  async importar(factura: Factura, ordenId: string | null) {
    const { rows } = await sql<{ id: string }>`
      SELECT id FROM app.proveedor WHERE ruc = ${factura.ruc}`.execute(this.base.tx);
    if (!rows[0]) {
      throw new ConflictException(
        cuerpoDeError(
          'PROVEEDOR_NO_REGISTRADO',
          `La factura es del RUC ${factura.ruc}, que no está entre tus proveedores. Regístralo y vuelve a importarla`,
          { ruc: factura.ruc },
        ),
      );
    }
    const proveedorId = rows[0].id;
    if (ordenId) await this.ordenes.exigirAbierta(ordenId, proveedorId);
    const id = await this.crear(
      { proveedorId, ordenId, documento: factura.numero, factura, items: [] },
      true,
    );
    for (const l of factura.lineas) {
      await sql`
        INSERT INTO app.recepcion_item
          (tenant_id, recepcion_id, descripcion_origen, cantidad_origen, costo_origen, lote_numero,
           vencimiento, producto_id, unidades, costo_unitario)
        SELECT app.tenant_actual(), ${id}, x.descripcion, x.cantidad, x.costo, ${l.lote},
               ${l.vencimiento}::date, a.producto_id,
               CASE WHEN x.cantidad::bigint * a.factor <= ${MAXIMO_ENTERO} THEN x.cantidad * a.factor END,
               round(x.costo / a.factor, 6)
          FROM (SELECT ${l.descripcion}::citext AS descripcion, ${l.cantidad}::int AS cantidad,
                       ${l.costo}::numeric AS costo) x
          LEFT JOIN app.alias_proveedor a
            ON a.proveedor_id = ${proveedorId} AND a.descripcion = x.descripcion`.execute(
        this.base.tx,
      );
    }
    return this.obtener(id);
  }

  /** Completa una línea en revisión y aprende la equivalencia para la próxima factura. */
  async corregir(
    id: string,
    itemId: string,
    { productoId, factor, lote, vencimiento }: Correccion,
  ) {
    const { tx } = this.base;
    const recepcion = await this.obtener(id);
    const { rows } = await sql<{ loteId: string | null; cantidad: number | null }>`
      SELECT lote_id AS "loteId", cantidad_origen AS cantidad FROM app.recepcion_item
       WHERE id = ${itemId} AND recepcion_id = ${id} FOR UPDATE`.execute(tx);
    if (!rows[0]) throw new NotFoundException('No existe: línea');
    if (rows[0].loteId) {
      throw new ConflictException(
        cuerpoDeError('LINEA_INGRESADA', 'Esa línea ya entró al inventario'),
      );
    }
    if ((rows[0].cantidad ?? 1) * factor > MAXIMO_ENTERO) {
      throw datosInvalidos('Revisa cuántas unidades trae la presentación');
    }
    const { rows: productos } = await sql`
      SELECT 1 FROM app.producto WHERE id = ${productoId}`.execute(tx);
    if (!productos[0]) throw datosInvalidos('Ese producto no está en tu catálogo');

    await sql`
      UPDATE app.recepcion_item
         SET producto_id = ${productoId}, lote_numero = ${lote}, vencimiento = ${vencimiento}::date,
             unidades = CASE WHEN cantidad_origen IS NULL THEN unidades ELSE cantidad_origen * ${factor}::int END,
             costo_unitario = CASE WHEN costo_origen IS NULL THEN costo_unitario
                                   ELSE round(costo_origen / ${factor}::int, 6) END
       WHERE id = ${itemId}`.execute(tx);
    await sql`
      INSERT INTO app.alias_proveedor (tenant_id, proveedor_id, descripcion, producto_id, factor)
      SELECT tenant_id, ${recepcion.proveedorId}, descripcion_origen, ${productoId}, ${factor}
        FROM app.recepcion_item WHERE id = ${itemId}
      ON CONFLICT (proveedor_id, descripcion)
      DO UPDATE SET producto_id = EXCLUDED.producto_id, factor = EXCLUDED.factor`.execute(tx);
    return this.obtener(id);
  }

  /**
   * Entra lo que está completo. Lo que no tiene producto o vencimiento, o no se puede ingresar,
   * se queda en revisión sin lote ni movimiento (CA-20), con su motivo.
   */
  async confirmar(id: string) {
    // Bloqueada: confirmar dos veces a la vez no ingresa la misma línea dos veces.
    await sql`SELECT 1 FROM app.recepcion WHERE id = ${id} FOR UPDATE`.execute(this.base.tx);
    const recepcion = await this.obtener(id);
    const motivos: Record<string, string> = {};
    let ingresadas = 0;
    for (const item of recepcion.items.filter(({ loteId }) => !loteId)) {
      const falta = loQueFalta(item);
      if (falta) {
        motivos[item.id] = falta;
        continue;
      }
      try {
        const lote = await this.ingreso.registrar(
          {
            productoId: item.productoId,
            lote: item.lote,
            vencimiento: item.vencimiento,
            cantidad: item.unidades,
            costoUnitario: decimal(item.costoUnitario!).toFixed(),
          },
          `Recepción ${recepcion.documento}`,
          { recepcionId: id },
        );
        await sql`UPDATE app.recepcion_item SET lote_id = ${lote.loteId} WHERE id = ${item.id}`.execute(
          this.base.tx,
        );
        ingresadas++;
      } catch (error) {
        // `Ingreso` rechaza antes de escribir: la línea queda como estaba y las demás siguen.
        if (!(error instanceof HttpException)) throw error;
        motivos[item.id] = error.message;
      }
    }
    const llegaron = ingresadas > 0 ? await this.terminar(id) : [];
    const { items, ...resto } = await this.obtener(id);
    return {
      ...resto,
      ingresadas,
      encargosQueLlegaron: llegaron,
      items: items.map((item) => ({ ...item, motivo: motivos[item.id] ?? null })),
    };
  }

  private async items(id: string): Promise<Item[]> {
    const { rows } = await sql<Item>`
      SELECT i.id, i.descripcion_origen AS descripcion, i.producto_id AS "productoId", p.nombre AS producto,
             i.lote_numero AS lote, i.vencimiento::text, i.unidades, i.costo_unitario::text AS "costoUnitario",
             i.cantidad_origen AS "cantidadFacturada", i.costo_origen::text AS "costoFacturado",
             i.lote_id AS "loteId"
        FROM app.recepcion_item i LEFT JOIN app.producto p ON p.id = i.producto_id
       WHERE i.recepcion_id = ${id} ORDER BY i.lote_id IS NOT NULL, i.descripcion_origen, i.id
    `.execute(this.base.tx);
    return rows;
  }

  private async crear(datos: DatosRecepcion, desdeXml: boolean): Promise<string> {
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.recepcion
        (tenant_id, sede_id, proveedor_id, orden_compra_id, documento_proveedor, desde_xml, recibido_por)
      VALUES (app.tenant_actual(), app.sede_actual(), ${datos.proveedorId}, ${datos.ordenId},
              ${datos.documento}, ${desdeXml}, app.usuario_actual())
      ON CONFLICT (tenant_id, proveedor_id, documento_proveedor) DO NOTHING RETURNING id`.execute(
      this.base.tx,
    );
    if (!rows[0]) {
      throw new ConflictException(
        cuerpoDeError(
          'DOCUMENTO_DUPLICADO',
          `La factura ${datos.documento} de ese proveedor ya se registró`,
        ),
      );
    }
    if (datos.factura && !decimal(datos.factura.total).isZero()) {
      try {
        await this.proveedores.registrarDocumento({
          proveedorId: datos.proveedorId,
          tipo: 'factura',
          numero: datos.documento,
          emitidoEl: datos.factura.emitidaEl,
          venceEl: datos.factura.venceEl,
          monto: datos.factura.total,
        });
      } catch (error) {
        // Ya la habían anotado en cuentas por pagar: no se duplica la deuda.
        if (!(error instanceof ConflictException)) throw error;
      }
    }
    return rows[0].id;
  }

  /** Cierra la recepción si ya no queda nada por revisar, y mueve la orden y los encargos. */
  private async terminar(id: string) {
    const { rows } = await sql<{ ordenId: string | null }>`
      UPDATE app.recepcion r
         SET confirmado_en = CASE WHEN EXISTS (SELECT 1 FROM app.recepcion_item i
                                                WHERE i.recepcion_id = r.id AND i.lote_id IS NULL)
                                  THEN NULL ELSE now() END
       WHERE r.id = ${id} RETURNING orden_compra_id AS "ordenId"`.execute(this.base.tx);
    if (rows[0]!.ordenId) await this.ordenes.actualizarEstado(rows[0]!.ordenId);
    return this.encargos.llego(id);
  }
}

function loQueFalta(item: Item): string | null {
  if (!item.productoId) return 'Falta decir qué producto es';
  if (!item.vencimiento) return 'Falta el vencimiento: cópialo del envase';
  if (!item.lote) return 'Falta el número de lote';
  if (!item.unidades || item.costoUnitario === null) return 'Falta la cantidad o el costo';
  return null;
}
