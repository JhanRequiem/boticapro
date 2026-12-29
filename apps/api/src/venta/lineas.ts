import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { aMonto, calcularIgv, decimal, fechaNegocio, type AfectacionIgv } from '@boticapro/dominio';
import { sql, type Transaction } from 'kysely';
import { prohibido } from '../catalogo/catalogo.js';
import type { Esquema } from '../plataforma/base-datos.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import {
  campos,
  datosInvalidos,
  leerCantidad,
  leerDia,
  leerOpcional,
  leerTexto,
  MAXIMO_ENTERO,
} from '../plataforma/leer.js';
import { permisosDe } from '../plataforma/permisos.js';
import type { Rol } from '../plataforma/sesiones.js';
import { esUuid } from '../plataforma/uuid.js';

export interface Receta {
  /** «especial»: producto controlado, con su libro (RN-DIS-02). */
  tipo: 'simple' | 'especial';
  numeroReceta: string | null;
  diagnostico: string | null;
  adquiriente: string | null;
  pacienteNombre: string;
  pacienteDocumento: string | null;
  prescriptorNombre: string;
  prescriptorColegiatura: string;
  fechaEmision: string;
}

export interface LineaPedida {
  presentacionId: string;
  cantidad: number;
  receta?: unknown;
}

/** La línea con lo que dice el servidor: precio, factor, afectación y receta ya revisada. */
export interface Linea {
  presentacionId: string;
  productoId: string;
  descripcion: string;
  cantidad: number;
  factor: number;
  precio: string;
  afectacionIgv: AfectacionIgv;
  receta: Receta | null;
  /** En qué libro se asienta, si es un controlado. */
  libro: string | null;
}

export function leerLineas(valor: unknown): LineaPedida[] {
  if (!Array.isArray(valor) || valor.length === 0) {
    throw datosInvalidos('Agrega al menos un producto');
  }
  if (valor.length > 200) throw datosInvalidos('Son demasiadas líneas para una sola venta');
  return valor.map((linea) => {
    const { presentacionId, cantidad, receta } = campos(linea);
    if (!esUuid(presentacionId)) throw datosInvalidos('Elige la presentación');
    return {
      presentacionId,
      cantidad: leerCantidad(cantidad, 'La cantidad va en números enteros y mayor que cero'),
      receta,
    };
  });
}

/**
 * Lo que toda línea debe cumplir para agregarse o cobrarse: existe, no está prohibida, y si
 * es de receta la vende quien puede dispensar y con sus datos. La cotización y el cobro
 * pasan por aquí, así que la pantalla no puede agregar algo que después no se cobre.
 */
export async function prepararLineas(
  tx: Transaction<Esquema>,
  pedidas: LineaPedida[],
  rol: Rol,
): Promise<Linea[]> {
  const { rows } = await sql<{
    id: string;
    productoId: string;
    producto: string;
    descripcion: string;
    factor: number;
    precio: string;
    afectacionIgv: AfectacionIgv;
    condicionVenta: string;
    prohibido: boolean;
    motivo: string | null;
    libro: string | null;
    vendible: boolean;
  }>`
    SELECT pr.id, p.id AS "productoId", p.nombre AS producto,
           p.nombre || ' · ' || pr.nombre AS descripcion, pr.factor, pr.precio::text,
           coalesce(m.afectacion_igv, 'gravado') AS "afectacionIgv",
           coalesce(m.condicion_venta, 'sin_receta') AS "condicionVenta",
           p.prohibido OR coalesce(m.prohibido, false) AS prohibido, m.motivo_prohibicion AS motivo,
           m.tipo_fiscalizado AS libro,
           p.activo AND pr.activa AS vendible
      FROM app.presentacion pr
      JOIN app.producto p ON p.id = pr.producto_id
      LEFT JOIN catalogo.producto_maestro m ON m.id = p.producto_maestro_id
     WHERE pr.id = ANY(${pedidas.map(({ presentacionId }) => presentacionId)}::uuid[])`.execute(tx);
  const porId = new Map(rows.map((fila) => [fila.id, fila]));

  return pedidas.map(({ presentacionId, cantidad, receta }) => {
    const fila = porId.get(presentacionId.toLowerCase());
    if (!fila) throw datosInvalidos('Esa presentación no está en tu catálogo');
    if (fila.prohibido) throw prohibido(fila.motivo);
    if (!fila.vendible) throw datosInvalidos(`${fila.descripcion} está desactivado`);
    if (cantidad * fila.factor > MAXIMO_ENTERO)
      throw datosInvalidos('La cantidad es demasiado grande');
    return {
      presentacionId: fila.id,
      productoId: fila.productoId,
      descripcion: fila.descripcion,
      cantidad,
      factor: fila.factor,
      precio: fila.precio,
      afectacionIgv: fila.afectacionIgv,
      libro: fila.libro,
      receta: revisarReceta(fila.condicionVenta, fila.producto, receta, rol),
    };
  });
}

/** RN-DIS-01 y RN-DIS-02: la especial pide más datos y vence a los tres días. */
function revisarReceta(
  condicion: string,
  producto: string,
  receta: unknown,
  rol: Rol,
): Receta | null {
  if (condicion === 'sin_receta') return null;
  if (!permisosDe(rol).has('dispensar')) {
    throw new ForbiddenException(
      cuerpoDeError(
        'PERMISO_DISPENSAR',
        `${producto} se vende con receta: lo atiende el químico farmacéutico`,
      ),
    );
  }
  const especial = condicion === 'receta_especial';
  if (!receta) {
    throw new BadRequestException(
      cuerpoDeError(
        'RECETA_REQUERIDA',
        `${producto} se vende con receta${especial ? ' especial' : ''}. Escribe sus datos`,
      ),
    );
  }
  const datos = campos(receta);
  const fechaEmision = leerDia(datos.fechaEmision, 'Escribe la fecha de la receta');
  if (fechaEmision > fechaNegocio(new Date())) {
    throw datosInvalidos('La fecha de la receta no puede ser futura');
  }
  if (especial) {
    const comunes = {
      tipo: 'especial' as const,
      numeroReceta: leerTexto(datos.numeroReceta, 'Escribe el número de la receta especial', 40),
      pacienteDocumento: leerTexto(
        datos.pacienteDocumento,
        'Escribe el documento del paciente',
        15,
      ),
      diagnostico: leerTexto(datos.diagnostico, 'Escribe el diagnóstico'),
      adquiriente: leerTexto(datos.adquiriente, 'Escribe quién recoge el producto'),
      ...firmada(datos, fechaEmision),
    };
    if (diasEntre(fechaEmision, fechaNegocio(new Date())) > VIGENCIA_RECETA_ESPECIAL) {
      throw new ConflictException(
        cuerpoDeError(
          'RECETA_VENCIDA',
          `La receta especial vale ${VIGENCIA_RECETA_ESPECIAL} días desde su emisión y esta ya venció`,
        ),
      );
    }
    return comunes;
  }
  const documento = leerOpcional(datos.pacienteDocumento, 'Revisa el DNI del paciente');
  if (documento && !/^\d{8}$/.test(documento)) {
    throw datosInvalidos('El DNI del paciente tiene 8 dígitos');
  }
  return {
    tipo: 'simple',
    numeroReceta: null,
    diagnostico: null,
    adquiriente: null,
    pacienteDocumento: documento,
    ...firmada(datos, fechaEmision),
  };
}

/** Desde su emisión (DS 023-2001-SA). La base lo vuelve a comprobar al asentar. */
const VIGENCIA_RECETA_ESPECIAL = 3;
const diasEntre = (desde: string, hasta: string) =>
  (Date.parse(hasta) - Date.parse(desde)) / 86_400_000;

function firmada(datos: Record<string, unknown>, fechaEmision: string) {
  return {
    pacienteNombre: leerTexto(datos.pacienteNombre, 'Escribe el nombre del paciente'),
    prescriptorNombre: leerTexto(datos.prescriptorNombre, 'Escribe el médico que firma la receta'),
    prescriptorColegiatura: leerTexto(
      datos.prescriptorColegiatura,
      'Escribe la colegiatura del médico',
      20,
    ),
    fechaEmision,
  };
}

export const totalDe = ({ precio, cantidad }: Pick<Linea, 'precio' | 'cantidad'>) =>
  decimal(precio).times(cantidad);

/** Los totales por afectación, con la tasa de IGV vigente hoy (RN-VEN-07). */
export async function totalizar(tx: Transaction<Esquema>, lineas: Linea[]) {
  const { rows } = await sql<{ tasa: string }>`
    SELECT tasa::text FROM catalogo.tasa_igv WHERE desde <= app.hoy_lima() ORDER BY desde DESC LIMIT 1
  `.execute(tx);
  const totales = calcularIgv(
    lineas.map((linea) => ({ afectacion: linea.afectacionIgv, total: totalDe(linea) })),
    decimal(rows[0]!.tasa),
  );
  return {
    opGravada: aMonto(totales.opGravada),
    opExonerada: aMonto(totales.opExonerada),
    opInafecta: aMonto(totales.opInafecta),
    igv: aMonto(totales.igv),
    total: aMonto(totales.total),
  };
}
