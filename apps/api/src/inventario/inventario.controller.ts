import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import {
  campos,
  datosInvalidos,
  leerCantidad,
  leerDia,
  leerId,
  leerTexto,
  limpiar,
  MAXIMO_ENTERO,
} from '../plataforma/leer.js';
import { Exige, Modulo } from '../plataforma/permisos.js';
import { esUuid } from '../plataforma/uuid.js';
import { Conteo, type LoteContado } from './conteo.js';
import { Ingreso } from './ingreso.js';
import { Kardex } from './kardex.js';
import { Lotes, ORDENES, PLAZOS, type Vence } from './lotes.js';
import { Salidas, type LoteQueSale } from './salidas.js';
import { Traslados } from './traslados.js';

const VENCE = [...Object.keys(PLAZOS), 'por_vencer', 'vigentes'] as Vence[];

@Controller()
export class InventarioController {
  constructor(
    @Inject(Ingreso) private readonly ingreso: Ingreso,
    @Inject(Lotes) private readonly lotes: Lotes,
    @Inject(Conteo) private readonly conteo: Conteo,
    @Inject(Salidas) private readonly salidas: Salidas,
    @Inject(Kardex) private readonly kardex: Kardex,
    @Inject(Traslados) private readonly traslados: Traslados,
  ) {}

  @Get('lotes')
  @Exige('ver_inventario')
  listar(@Query() consulta: unknown) {
    const { buscar, vence, orden } = campos(consulta);
    return this.lotes.listar(
      limpiar(buscar, 100),
      VENCE.find((posible) => posible === vence),
      (Object.keys(ORDENES) as (keyof typeof ORDENES)[]).find((posible) => posible === orden),
    );
  }

  @Get('inventario/resumen')
  @Exige('ver_inventario')
  resumen() {
    return this.lotes.resumen();
  }

  @Post('ingresos')
  @Exige('editar_inventario')
  ingresar(@Body() cuerpo: unknown) {
    return this.ingreso.registrar(campos(cuerpo), 'Ingreso manual');
  }

  @Get('productos/:id/kardex')
  @Exige('ver_inventario')
  verKardex(@Param('id') id: string, @Query() consulta: unknown) {
    const { desde, hasta } = campos(consulta);
    return this.kardex.de(
      leerId(id),
      leerDia(desde, 'Elige desde qué día'),
      leerDia(hasta, 'Elige hasta qué día'),
    );
  }

  @Put('productos/:id/reposicion')
  @Exige('editar_inventario')
  reponer(@Param('id') id: string, @Body() cuerpo: unknown) {
    return this.lotes.fijarReposicion(
      leerId(id),
      leerEntero(campos(cuerpo).punto, 'Escribe con cuántas unidades hay que volver a pedir'),
    );
  }

  @Post('conteos')
  @Exige('contar')
  contar(@Body() cuerpo: unknown) {
    const contados = leerLotes(campos(cuerpo).lotes).map((lote): LoteContado => {
      const { stockVisto, contado } = campos(lote);
      return {
        loteId: leerLoteId(lote),
        stockVisto: leerEntero(stockVisto, 'Falta el stock que se mostró al contar'),
        contado: leerEntero(contado, 'Lo contado va en unidades enteras; si no hay, escribe 0'),
      };
    });
    return this.conteo.registrar(contados);
  }

  @Get('canjes/por-canjear')
  @Exige('editar_inventario')
  porCanjear() {
    return this.salidas.porCanjear();
  }

  @Get('canjes')
  @Exige('ver_inventario')
  listarCanjes() {
    return this.salidas.listarCanjes();
  }

  @Get('canjes/:id')
  @Exige('ver_inventario')
  verCanje(@Param('id') id: string) {
    return this.salidas.obtenerCanje(leerId(id));
  }

  @Post('canjes')
  @Exige('editar_inventario')
  canjear(@Body() cuerpo: unknown) {
    const { proveedorId, lotes } = campos(cuerpo);
    if (!esUuid(proveedorId)) throw datosInvalidos('Elige el proveedor');
    return this.salidas.canjear(proveedorId, leerLotes(lotes).map(leerSalida));
  }

  @Post('bajas')
  @Exige('editar_inventario')
  darDeBaja(@Body() cuerpo: unknown) {
    return this.salidas.darDeBaja(
      leerSalida(cuerpo),
      leerTexto(campos(cuerpo).motivo, 'Escribe por qué se da de baja'),
    );
  }

  @Get('traslados')
  @Exige('ver_inventario')
  @Modulo('traslados')
  listarTraslados() {
    return this.traslados.listar();
  }

  @Get('traslados/:id')
  @Exige('ver_inventario')
  @Modulo('traslados')
  verTraslado(@Param('id') id: string) {
    return this.traslados.obtener(leerId(id));
  }

  @Post('traslados')
  @Exige('editar_inventario')
  @Modulo('traslados')
  trasladar(@Body() cuerpo: unknown) {
    const { destinoId, lotes } = campos(cuerpo);
    if (!esUuid(destinoId)) throw datosInvalidos('Elige a qué otra sede va');
    return this.traslados.enviar(destinoId, leerLotes(lotes).map(leerSalida));
  }

  @Post('traslados/:id/recibir')
  @Exige('editar_inventario')
  @Modulo('traslados')
  @HttpCode(200)
  recibirTraslado(@Param('id') id: string) {
    return this.traslados.recibir(leerId(id));
  }
}

/** Una lista de lotes sin repetir. */
export function leerLotes(valor: unknown): unknown[] {
  if (!Array.isArray(valor) || valor.length === 0) throw datosInvalidos('Elige al menos un lote');
  if (valor.length > 1000) throw datosInvalidos('Son demasiados lotes a la vez');
  if (new Set(valor.map((lote) => leerLoteId(lote).toLowerCase())).size !== valor.length) {
    throw datosInvalidos('Cada lote va una sola vez');
  }
  return valor;
}

export const leerSalida = (lote: unknown): LoteQueSale => ({
  loteId: leerLoteId(lote),
  unidades: leerCantidad(campos(lote).unidades, 'Escribe cuántas unidades salen'),
});

function leerLoteId(lote: unknown): string {
  const { loteId } = campos(lote);
  if (!esUuid(loteId)) throw datosInvalidos('Elige el lote');
  return loteId;
}

function leerEntero(valor: unknown, motivo: string): number {
  if (!Number.isInteger(valor) || (valor as number) < 0 || (valor as number) > MAXIMO_ENTERO) {
    throw datosInvalidos(motivo);
  }
  return valor as number;
}
