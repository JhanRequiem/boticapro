import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { aMonto, decimal } from '@boticapro/dominio';
import { sql } from 'kysely';
import { Caja } from '../caja/caja.js';
import type { Quien } from '../plataforma/permisos.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import { Comprobantes, type Comprobante } from './comprobantes.js';
import { prepararLineas, totalDe, totalizar, type Linea, type LineaPedida } from './lineas.js';

export const MEDIOS = ['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia', 'credito'] as const;

export interface Pago {
  medio: (typeof MEDIOS)[number];
  monto: string;
  /** Número de operación de Yape, Plin, el POS o el banco. */
  referencia: string | null;
}

export interface DatosCobro {
  /** Dónde se armó la venta: si la sesión cambió de sede, no se cobra (RN-VEN-02). */
  sedeId: string;
  /** Una por venta: reintentar con la misma no cobra dos veces (D-01). */
  clave: string;
  tipo: '01' | '03';
  clienteId: string | null;
  lineas: LineaPedida[];
  pagos: Pago[];
}

/** El cobro, todo en la transacción de la petición (doc 02 §5): o queda completo o no queda nada. */
@Injectable()
export class Cobro {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Caja) private readonly caja: Caja,
    @Inject(Comprobantes) private readonly comprobantes: Comprobantes,
  ) {}

  async cobrar(datos: DatosCobro, quien: Quien): Promise<Comprobante> {
    const { tx } = this.base;
    // Dos envíos de la misma venta pasan de a uno: el segundo encuentra la que hizo el primero.
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${datos.clave}, 0))`.execute(tx);
    const { rows: hechas } = await sql<{ id: string }>`
      SELECT id FROM app.comprobante WHERE clave_cobro = ${datos.clave}`.execute(tx);
    if (hechas[0]) return this.comprobantes.obtener(hechas[0].id);

    const { rows: sede } = await sql<{ es: boolean }>`
      SELECT app.sede_actual() = ${datos.sedeId}::uuid AS es`.execute(tx);
    if (!sede[0]!.es) {
      throw new ConflictException(
        cuerpoDeError(
          'VENTA_DE_OTRA_SEDE',
          'Esta venta se armó en otra sede. Vuelve a esa sede para cobrarla',
        ),
      );
    }
    const turno = await this.caja.exigirTurno();
    const lineas = await prepararLineas(tx, datos.lineas, quien);
    const totales = await totalizar(tx, lineas);
    this.revisarPagos(datos.pagos, totales.total);
    const cliente = await this.cliente(datos);

    const { serie, numero } = await this.comprobantes.siguiente(datos.tipo);
    const { rows } = await sql<{ id: string }>`
      INSERT INTO app.comprobante
        (tenant_id, sede_id, tipo, serie, numero, turno_id, cliente_id, cliente_doc, cliente_nombre,
         op_gravada, op_exonerada, op_inafecta, igv, total, usuario_id, clave_cobro)
      VALUES (app.tenant_actual(), app.sede_actual(), ${datos.tipo}, ${serie}, ${numero}, ${turno.id},
              ${cliente?.id ?? null}, ${cliente?.documento ?? null}, ${cliente?.nombre ?? null},
              ${totales.opGravada}, ${totales.opExonerada}, ${totales.opInafecta}, ${totales.igv},
              ${totales.total}, app.usuario_actual(), ${datos.clave})
      RETURNING id`.execute(tx);
    const id = rows[0]!.id;

    // Siempre en el mismo orden de producto: dos ventas que comparten productos esperan una
    // a la otra en vez de bloquearse mutuamente.
    for (const linea of lineas.toSorted((a, b) => a.productoId.localeCompare(b.productoId))) {
      await this.vender(id, linea);
    }
    for (const { medio, monto, referencia } of datos.pagos) {
      await sql`
        INSERT INTO app.pago (tenant_id, comprobante_id, medio, monto, referencia)
        VALUES (app.tenant_actual(), ${id}, ${medio}, ${monto}, ${referencia})`.execute(tx);
    }
    return this.comprobantes.obtener(id);
  }

  private async vender(comprobanteId: string, linea: Linea): Promise<void> {
    const { tx } = this.base;
    const { rows: items } = await sql<{ id: string }>`
      INSERT INTO app.comprobante_item
        (tenant_id, comprobante_id, producto_id, presentacion_id, descripcion, cantidad, factor,
         precio_unitario, afectacion_igv, total)
      VALUES (app.tenant_actual(), ${comprobanteId}, ${linea.productoId}, ${linea.presentacionId},
              ${linea.descripcion}, ${linea.cantidad}, ${linea.factor}, ${linea.precio},
              ${linea.afectacionIgv}, ${aMonto(totalDe(linea))})
      RETURNING id`.execute(tx);
    const itemId = items[0]!.id;

    // El movimiento descuenta el lote al instante: otra línea del mismo producto ya ve lo que queda.
    for (const lote of await this.asignar(linea)) {
      await sql`
        INSERT INTO app.comprobante_item_lote (tenant_id, item_id, lote_id, unidades, costo_unitario)
        VALUES (app.tenant_actual(), ${itemId}, ${lote.lote_id}, ${lote.unidades}, ${lote.costo})
      `.execute(tx);
      await sql`
        INSERT INTO app.movimiento_inventario
          (tenant_id, sede_id, lote_id, producto_id, tipo, cantidad, costo_unitario,
           documento_tipo, documento_id, usuario_id)
        VALUES (app.tenant_actual(), app.sede_actual(), ${lote.lote_id}, ${linea.productoId}, 'venta',
                ${-lote.unidades}, ${lote.costo}, 'comprobante', ${comprobanteId}, app.usuario_actual())
      `.execute(tx);
    }
    if (linea.receta) {
      const r = linea.receta;
      const { rows: recetas } = await sql<{ id: string }>`
        INSERT INTO app.receta
          (tenant_id, sede_id, tipo, numero_receta, fecha_emision, paciente_nombre, paciente_documento,
           diagnostico, prescriptor_nombre, prescriptor_colegiatura, adquiriente, comprobante_item_id,
           registrado_por)
        VALUES (app.tenant_actual(), app.sede_actual(), ${r.tipo}, ${r.numeroReceta}, ${r.fechaEmision},
                ${r.pacienteNombre}, ${r.pacienteDocumento}, ${r.diagnostico}, ${r.prescriptorNombre},
                ${r.prescriptorColegiatura}, ${r.adquiriente}, ${itemId}, app.usuario_actual())
        RETURNING id`.execute(tx);
      if (linea.libro) {
        // El correlativo se toma recién aquí: una venta abandonada no deja hueco (CA-35).
        await sql`
          INSERT INTO app.dispensacion_controlado
            (tenant_id, sede_id, libro, correlativo, receta_id, producto_id, unidades, comprobante_id,
             qf_usuario_id)
          VALUES (app.tenant_actual(), app.sede_actual(), ${linea.libro}::catalogo.tipo_fiscalizado,
                  app.siguiente_correlativo_libro(${linea.libro}::catalogo.tipo_fiscalizado),
                  ${recetas[0]!.id}, ${linea.productoId}, ${linea.cantidad * linea.factor},
                  ${comprobanteId}, app.usuario_actual())`.execute(tx);
      }
    }
  }

  private async asignar(linea: Linea) {
    try {
      const { rows } = await sql<{ lote_id: string; unidades: number; costo: string }>`
        SELECT lote_id, unidades, costo_unitario::text AS costo
          FROM app.fefo_asignar(${linea.productoId}, ${linea.cantidad * linea.factor})
      `.execute(this.base.tx);
      return rows;
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      if (code !== 'P0001') throw error;
      const faltan = Number(/faltan (\d+)/.exec(message)?.[1]);
      throw new ConflictException(
        cuerpoDeError(
          'STOCK_INSUFICIENTE',
          `No alcanza el stock de ${linea.descripcion}: faltan ${faltan} unidades`,
          { faltan, productoId: linea.productoId },
        ),
      );
    }
  }

  private revisarPagos(pagos: Pago[], total: string): void {
    const suma = sumar(pagos);
    if (!suma.equals(decimal(total))) {
      throw new ConflictException(
        cuerpoDeError(
          'PAGOS_NO_CUADRAN',
          `La venta es de S/ ${total} y los pagos suman S/ ${aMonto(suma)}`,
          { total },
        ),
      );
    }
  }

  private async cliente({ clienteId, tipo, pagos }: DatosCobro) {
    const falta = (mensaje: string) =>
      new ConflictException(cuerpoDeError('CLIENTE_REQUERIDO', mensaje));
    if (!clienteId) {
      if (tipo === '01') throw falta('Una factura necesita el RUC del cliente');
      if (pagos.some(({ medio }) => medio === 'credito')) {
        throw falta('Una venta a crédito necesita el cliente');
      }
      return undefined;
    }
    const { rows } = await sql<{ id: string; tipo: string; documento: string; nombre: string }>`
      SELECT id, tipo_documento AS tipo, numero_documento AS documento, nombre
        FROM app.cliente WHERE id = ${clienteId}`.execute(this.base.tx);
    if (!rows[0]) throw datosInvalidos('Ese cliente no está en tu botica');
    const aCredito = pagos.filter(({ medio }) => medio === 'credito');
    if (aCredito.length > 0) await this.exigirCredito(clienteId, aMonto(sumar(aCredito)));
    if (tipo === '01' && rows[0].tipo !== 'RUC') {
      throw falta('Una factura necesita el RUC del cliente');
    }
    return rows[0];
  }

  /** RN-CLI-04: la venta a crédito cabe en la línea. No dice cuánto debe: el cajero no lo ve. */
  private async exigirCredito(clienteId: string, monto: string) {
    // La fila queda tomada: dos ventas a la vez no usan el mismo saldo libre.
    await sql`SELECT 1 FROM app.cliente WHERE id = ${clienteId} FOR UPDATE`.execute(this.base.tx);
    const alcanza = await this.base.leyendoTodasLasSedes(async () => {
      const { rows } = await sql<{ alcanza: boolean }>`
        SELECT c.limite_credito >= coalesce((SELECT saldo FROM app.v_saldo_cliente WHERE cliente_id = c.id), 0)
               + ${monto}::numeric AS alcanza
          FROM app.cliente c WHERE c.id = ${clienteId}`.execute(this.base.tx);
      return rows[0]!.alcanza;
    });
    if (!alcanza) {
      throw new ConflictException(
        cuerpoDeError(
          'CREDITO_INSUFICIENTE',
          'La venta no cabe en la línea de crédito del cliente. Cobra con otro medio o pide que se la amplíen',
        ),
      );
    }
  }
}

const sumar = (pagos: Pago[]) =>
  pagos.reduce((total, { monto }) => total.plus(decimal(monto)), decimal('0'));
