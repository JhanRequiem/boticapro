import { XMLParser } from 'fast-xml-parser';
import { decimal } from '@boticapro/dominio';
import { datosInvalidos, limpiar } from '../plataforma/leer.js';

export interface LineaFactura {
  descripcion: string;
  cantidad: number;
  /** Por lo que factura la droguería (caja, frasco…), sin IGV. */
  costo: string;
  lote: string | null;
  vencimiento: string | null;
}

export interface Factura {
  ruc: string;
  numero: string;
  emitidaEl: string;
  venceEl: string | null;
  total: string;
  lineas: LineaFactura[];
}

type Nodo = Record<string, unknown>;

const lector = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true, // cbc:ID e ID son lo mismo: cada emisor usa sus prefijos
  parseTagValue: false, // el dinero y los códigos se quedan como texto
  trimValues: true,
});

/**
 * Lee una factura electrónica UBL 2.1. Es tolerante: lo que falta en una línea queda vacío y
 * la línea se revisa a mano (RN-INV-07). Dónde pone cada droguería el lote y el vencimiento
 * está por confirmar con facturas reales (D-04): se aceptan las tres formas conocidas.
 */
export function leerFactura(xml: string): Factura {
  // Sin DTD no hay entidades que expandir ni archivos externos que leer.
  if (/<!DOCTYPE/i.test(xml)) throw noEsFactura();
  let documento: Nodo;
  try {
    documento = lector.parse(xml, true) as Nodo;
  } catch {
    throw noEsFactura();
  }
  const factura = nodo(documento.Invoice);
  const emisor = nodo(nodo(factura.AccountingSupplierParty).Party);
  const ruc =
    lista(emisor.PartyIdentification)
      .map((id) => texto(nodo(id).ID))
      .find((id) => /^\d{11}$/.test(id)) ?? '';
  const numero = limpiar(texto(factura.ID), 30);
  const emitidaEl = fecha(texto(factura.IssueDate));
  const moneda = texto(factura.DocumentCurrencyCode);
  if (moneda && moneda !== 'PEN') {
    throw datosInvalidos(`La factura está en ${limpiar(moneda, 3)}. Regístrala a mano, en soles`);
  }
  const total = numeroDe(texto(nodo(factura.LegalMonetaryTotal).PayableAmount), 2);
  const lineas = lista(factura.InvoiceLine).map(leerLinea);
  if (!ruc || !numero || !emitidaEl || !total || lineas.length === 0) throw noEsFactura();
  if (lineas.length > 500) throw datosInvalidos('La factura tiene demasiadas líneas');
  return { ruc, numero, emitidaEl, venceEl: vencimientoDePago(factura), total, lineas };
}

function leerLinea(valor: unknown): LineaFactura {
  const linea = nodo(valor);
  const item = nodo(linea.Item);
  const descripcion = limpiar(lista(item.Description).map(texto).join(' '), 300);
  const cantidad = Number(texto(linea.InvoicedQuantity));
  if (!descripcion || !Number.isInteger(cantidad) || cantidad < 1) {
    throw datosInvalidos(
      `La factura tiene una línea que no se puede leer: «${descripcion || 'sin descripción'}»`,
    );
  }
  const instancia = nodo(lista(item.ItemInstance)[0]);
  const lote = nodo(instancia.LotIdentification);
  const propiedades = lista(item.AdditionalItemProperty).map(nodo);
  const propiedad = (nombre: RegExp) =>
    texto(propiedades.find((p) => nombre.test(texto(p.Name)))?.Value);
  // «LOTE: G-7120 VCTO: 31/12/2027», dentro de la descripción.
  const escrito = /\b(?:LOTE|LT)\s*[:.]?\s*([A-Z0-9][A-Z0-9/-]*)/i.exec(descripcion)?.[1] ?? '';
  const escrita =
    /\b(?:VCTO|VENCE|VENC|VTO|FV|F\.V)\s*[:.]*\s*(\d{4}-\d{2}(?:-\d{2})?|\d{2}\/(?:\d{2}\/)?\d{4})/i.exec(
      descripcion,
    )?.[1] ?? '';
  return {
    descripcion,
    cantidad,
    costo: costoDe(linea, cantidad),
    lote: limpiar(texto(lote.LotNumberID) || propiedad(/lote/i) || escrito, 50) || null,
    vencimiento: fecha(texto(lote.ExpiryDate) || propiedad(/venc|vto|vcto|expir/i) || escrita),
  };
}

/**
 * Lo que se paga por cada uno: el valor de la línea ya trae su descuento, el precio no. Si el
 * precio es cero es una bonificación, aunque la línea lleve su valor de referencia.
 */
function costoDe(linea: Nodo, cantidad: number): string {
  const precio = numeroDe(texto(nodo(linea.Price).PriceAmount), 6) ?? '0';
  const valor = numeroDe(texto(linea.LineExtensionAmount), 6);
  if (!valor || Number(precio) === 0) return precio;
  const conDescuento = decimal(valor).div(cantidad);
  // El valor viene en céntimos: si la diferencia es solo ese redondeo, manda el precio.
  return conDescuento.minus(precio).abs().times(cantidad).lt('0.02')
    ? precio
    : conDescuento.toFixed(6);
}

/** En UBL va en `DueDate`; con cuotas, SUNAT lo pone en `PaymentTerms`: cuenta la última. */
function vencimientoDePago(factura: Nodo): string | null {
  const cuotas = lista(factura.PaymentTerms)
    .map((cuota) => fecha(texto(nodo(cuota).PaymentDueDate)))
    .filter((dia) => dia !== null)
    .sort();
  return fecha(texto(factura.DueDate)) ?? cuotas.at(-1) ?? null;
}

const noEsFactura = () =>
  datosInvalidos('Ese archivo no es una factura electrónica (XML) de una droguería');

const nodo = (valor: unknown): Nodo =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? (valor as Nodo) : {};
const lista = (valor: unknown): unknown[] =>
  valor === undefined ? [] : Array.isArray(valor) ? valor : [valor];
const texto = (valor: unknown): string =>
  typeof valor === 'string' ? valor : String(nodo(valor)['#text'] ?? '');

/** `2027-12-31`, `2027-12`, `31/12/2027` o `12/2027`. Si solo trae mes y año, su último día (RN-INV-04). */
function fecha(valor: string): string | null {
  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(valor);
  const peru = /^(?:(\d{2})\/)?(\d{2})\/(\d{4})$/.exec(valor);
  const [anio, mes, dia] = iso
    ? [Number(iso[1]), Number(iso[2]), iso[3]]
    : peru
      ? [Number(peru[3]), Number(peru[2]), peru[1]]
      : [];
  if (!anio || !mes || mes > 12) return null;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const cual = dia === undefined ? ultimo : Number(dia);
  if (cual < 1 || cual > ultimo) return null;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(cual).padStart(2, '0')}`;
}

/** El número como texto, cortado a los decimales que guarda la base. */
function numeroDe(valor: string, decimales: number): string | null {
  const partes = /^(\d{1,8})(?:\.(\d+))?$/.exec(valor);
  if (!partes) return null;
  return partes[2] ? `${partes[1]}.${partes[2].slice(0, decimales)}` : partes[1]!;
}
