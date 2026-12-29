import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { rucValido } from '@boticapro/dominio';
import {
  campos,
  datosInvalidos,
  leerCantidad,
  leerDia,
  leerId,
  leerMonto,
  leerOpcional,
  leerTexto,
} from '../plataforma/leer.js';
import { Exige, Modulo } from '../plataforma/permisos.js';
import { esUuid } from '../plataforma/uuid.js';
import { leerFactura } from './factura-xml.js';
import { Ordenes, type LineaOrden } from './ordenes.js';
import { Proveedores, TIPOS_DOCUMENTO } from './proveedores.js';
import { Recepciones, type Correccion } from './recepciones.js';

/** Todo el abastecimiento muestra costos (doc 05 §1); para cambiar algo hace falta además poder editar. */
@Controller()
@Exige('costos')
export class ComprasController {
  constructor(
    @Inject(Proveedores) private readonly proveedores: Proveedores,
    @Inject(Ordenes) private readonly ordenes: Ordenes,
    @Inject(Recepciones) private readonly recepciones: Recepciones,
  ) {}

  @Get('proveedores')
  listarProveedores() {
    return this.proveedores.listar();
  }

  @Post('proveedores')
  @Exige('editar_inventario')
  registrarProveedor(@Body() cuerpo: unknown) {
    const { ruc, razonSocial, diasCredito = 0, telefono } = campos(cuerpo);
    if (typeof ruc !== 'string' || !rucValido(ruc)) {
      throw datosInvalidos('Revisa el RUC: tiene 11 dígitos y ese no es válido');
    }
    if (!Number.isInteger(diasCredito) || Number(diasCredito) < 0 || Number(diasCredito) > 365) {
      throw datosInvalidos('Los días de crédito van de 0 a 365');
    }
    return this.proveedores.registrar({
      ruc,
      razonSocial: leerTexto(razonSocial, 'Escribe la razón social'),
      diasCredito: diasCredito as number,
      telefono: leerOpcional(telefono, 'Revisa el teléfono', 20),
    });
  }

  @Get('productos/:id/precios-de-compra')
  precios(@Param('id') id: string) {
    return this.proveedores.precios(leerId(id));
  }

  @Get('cuentas-por-pagar')
  @Modulo('cuentaspagar')
  cuentas(@Query('todos') todos: unknown) {
    return this.proveedores.cuentas(todos === 'si');
  }

  @Post('cuentas-por-pagar')
  @Modulo('cuentaspagar')
  @Exige('editar_inventario')
  registrarDocumento(@Body() cuerpo: unknown) {
    const { proveedorId, tipo, numero, emitidoEl, venceEl, monto } = campos(cuerpo);
    if (!esUuid(proveedorId)) throw datosInvalidos('Elige el proveedor');
    const cual = TIPOS_DOCUMENTO.find((conocido) => conocido === tipo);
    if (!cual) throw datosInvalidos('Elige si es factura, letra o nota de crédito');
    const emision = leerDia(emitidoEl, 'Escribe la fecha de emisión');
    return this.proveedores.registrarDocumento({
      proveedorId,
      tipo: cual,
      numero: leerTexto(numero, 'Escribe el número del documento', 30).toUpperCase(),
      emitidoEl: emision,
      venceEl: leerVencimiento(venceEl, emision),
      monto: leerMonto(monto, 'Escribe el monto'),
    });
  }

  @Post('cuentas-por-pagar/:id/pagos')
  @Modulo('cuentaspagar')
  @Exige('editar_inventario')
  pagar(@Param('id') id: string, @Body() cuerpo: unknown) {
    const { pagadoEl, monto, medio } = campos(cuerpo);
    return this.proveedores.pagar(leerId(id), {
      pagadoEl: leerDia(pagadoEl, 'Escribe cuándo se pagó'),
      monto: leerMonto(monto, 'Escribe cuánto se pagó'),
      medio: leerTexto(medio, 'Escribe cómo se pagó', 40),
    });
  }

  @Get('ordenes/sugerencia')
  sugerir() {
    return this.ordenes.sugerir();
  }

  @Get('ordenes')
  listarOrdenes() {
    return this.ordenes.listar();
  }

  @Get('ordenes/:id')
  obtenerOrden(@Param('id') id: string) {
    return this.ordenes.obtener(leerId(id));
  }

  @Post('ordenes')
  @Exige('editar_inventario')
  crearOrden(@Body() cuerpo: unknown) {
    const { proveedorId, items } = campos(cuerpo);
    if (!esUuid(proveedorId)) throw datosInvalidos('Elige el proveedor');
    return this.ordenes.crear(proveedorId, leerLista(items).map(leerLineaDeOrden));
  }

  @Post('ordenes/:id/anular')
  @HttpCode(200)
  @Exige('editar_inventario')
  anularOrden(@Param('id') id: string) {
    return this.ordenes.anular(leerId(id));
  }

  @Get('recepciones')
  listarRecepciones() {
    return this.recepciones.listar();
  }

  @Get('recepciones/:id')
  obtenerRecepcion(@Param('id') id: string) {
    return this.recepciones.obtener(leerId(id));
  }

  @Post('recepciones')
  @Exige('editar_inventario')
  recibir(@Body() cuerpo: unknown) {
    const { proveedorId, ordenId, documento, total, emitidaEl, venceEl, items } = campos(cuerpo);
    if (!esUuid(proveedorId)) throw datosInvalidos('Elige el proveedor');
    const conTotal = total !== undefined && total !== null && total !== '';
    const emision = conTotal ? leerDia(emitidaEl, 'Escribe la fecha de la factura') : '';
    return this.recepciones.registrar({
      proveedorId,
      ordenId: leerIdOpcional(ordenId),
      documento: leerTexto(documento, 'Escribe el número de la factura o guía', 30).toUpperCase(),
      factura: conTotal
        ? {
            total: leerMonto(total, 'Revisa el total de la factura'),
            emitidaEl: emision,
            venceEl: leerVencimiento(venceEl, emision),
          }
        : null,
      items: leerLista(items).map(campos), // cada dato lo revisa el ingreso
    });
  }

  @Post('recepciones/xml')
  @Exige('editar_inventario')
  importar(@Body() cuerpo: unknown) {
    const { xml, ordenId } = campos(cuerpo);
    if (typeof xml !== 'string' || !xml.trim()) throw datosInvalidos('Elige el archivo XML');
    return this.recepciones.importar(leerFactura(xml), leerIdOpcional(ordenId));
  }

  @Put('recepciones/:id/items/:itemId')
  @Exige('editar_inventario')
  corregir(@Param('id') id: string, @Param('itemId') itemId: string, @Body() cuerpo: unknown) {
    const { productoId, factor = 1, lote, vencimiento } = campos(cuerpo);
    if (!esUuid(productoId)) throw datosInvalidos('Elige el producto');
    const correccion: Correccion = {
      productoId,
      factor: leerCantidad(factor, 'Escribe cuántas unidades trae la presentación'),
      lote: leerOpcional(lote, 'Revisa el número de lote', 50)?.toUpperCase() ?? null,
      vencimiento: vencimiento ? leerDia(vencimiento, 'Revisa el vencimiento') : null,
    };
    return this.recepciones.corregir(leerId(id), leerId(itemId), correccion);
  }

  @Post('recepciones/:id/confirmar')
  @HttpCode(200)
  @Exige('editar_inventario')
  confirmar(@Param('id') id: string) {
    return this.recepciones.confirmar(leerId(id));
  }
}

function leerLista(valor: unknown): unknown[] {
  if (!Array.isArray(valor) || valor.length === 0) {
    throw datosInvalidos('Agrega al menos un producto');
  }
  if (valor.length > 500) throw datosInvalidos('Son demasiadas líneas');
  return valor;
}

function leerLineaDeOrden(linea: unknown): LineaOrden {
  const { productoId, unidades, costoEstimado } = campos(linea);
  if (!esUuid(productoId)) throw datosInvalidos('Elige el producto');
  if (
    costoEstimado !== undefined &&
    costoEstimado !== null &&
    (typeof costoEstimado !== 'string' || !/^\d{1,8}(\.\d{1,6})?$/.test(costoEstimado))
  ) {
    throw datosInvalidos('Revisa el costo estimado');
  }
  return {
    productoId,
    unidades: leerCantidad(unidades, 'Las unidades van en números enteros y mayor que cero'),
    costoEstimado: costoEstimado ?? null,
  };
}

function leerIdOpcional(valor: unknown): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  if (!esUuid(valor)) throw datosInvalidos('Elige la orden de compra');
  return valor;
}

function leerVencimiento(valor: unknown, emision: string): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  const dia = leerDia(valor, 'Revisa la fecha en que vence');
  if (dia < emision) throw datosInvalidos('El documento no puede vencer antes de emitirse');
  return dia;
}
