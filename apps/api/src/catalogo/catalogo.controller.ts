import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { decimal } from '@boticapro/dominio';
import { Exige } from '../plataforma/permisos.js';
import { esUuid } from '../plataforma/uuid.js';
import { Catalogo, type DatosPresentacion } from './catalogo.js';

const MAXIMO_ENTERO = 2_147_483_647; // `integer` de PostgreSQL

@Controller()
export class CatalogoController {
  constructor(@Inject(Catalogo) private readonly catalogo: Catalogo) {}

  @Get('catalogo-maestro')
  @Exige('editar_inventario')
  buscarEnMaestro(@Query('buscar') texto: unknown) {
    return this.catalogo.buscarEnMaestro(leerBusqueda(texto));
  }

  @Get('productos')
  buscar(@Query('buscar') texto: unknown) {
    return this.catalogo.buscar(leerBusqueda(texto));
  }

  @Get('productos/:id')
  obtener(@Param('id') id: string) {
    return this.catalogo.obtener(leerId(id));
  }

  @Post('productos')
  @Exige('editar_inventario')
  darDeAlta(@Body() cuerpo: unknown) {
    const { productoMaestroId, nombre, presentaciones } = campos(cuerpo);
    if (!esUuid(productoMaestroId)) {
      throw new BadRequestException('Elige el producto del catálogo maestro');
    }
    if (!Array.isArray(presentaciones) || presentaciones.length === 0) {
      throw new BadRequestException('Agrega al menos una presentación');
    }
    return this.catalogo.darDeAlta(
      productoMaestroId,
      nombre === undefined ? undefined : leerNombre(nombre),
      presentaciones.map(leerPresentacion),
    );
  }

  @Patch('productos/:id')
  @Exige('editar_inventario')
  cambiar(@Param('id') id: string, @Body() cuerpo: unknown) {
    return this.catalogo.cambiar(
      leerId(id),
      leerCambios(cuerpo, { nombre: leerNombre, activo: leerSiNo }),
    );
  }

  @Post('productos/:id/presentaciones')
  @Exige('editar_inventario')
  agregarPresentacion(@Param('id') id: string, @Body() cuerpo: unknown) {
    return this.catalogo.agregarPresentacion(leerId(id), leerPresentacion(cuerpo));
  }

  @Patch('productos/:id/presentaciones/:presentacionId')
  @Exige('editar_inventario')
  cambiarPresentacion(
    @Param('id') id: string,
    @Param('presentacionId') presentacionId: string,
    @Body() cuerpo: unknown,
  ) {
    return this.catalogo.cambiarPresentacion(
      leerId(id),
      leerId(presentacionId),
      leerCambios(cuerpo, {
        nombre: leerNombre,
        factor: leerFactor,
        codigoBarras: leerCodigoBarras,
        precio: leerPrecio,
        activa: leerSiNo,
      }),
    );
  }
}

const campos = (cuerpo: unknown) => (cuerpo ?? {}) as Record<string, unknown>;

function leerPresentacion(cuerpo: unknown): DatosPresentacion {
  const { nombre, factor, codigoBarras, precio } = campos(cuerpo);
  return {
    nombre: leerNombre(nombre),
    factor: leerFactor(factor),
    codigoBarras: leerCodigoBarras(codigoBarras),
    precio: leerPrecio(precio),
  };
}

/** Solo los campos que llegaron, cada uno con su lector. */
function leerCambios<T extends object>(
  cuerpo: unknown,
  lectores: { [K in keyof T]: (valor: unknown) => T[K] },
): Partial<T> {
  const cambios: Partial<T> = {};
  for (const campo of Object.keys(lectores) as (keyof T & string)[]) {
    const valor = campos(cuerpo)[campo];
    if (valor !== undefined) cambios[campo] = lectores[campo](valor);
  }
  if (Object.keys(cambios).length === 0) throw new BadRequestException('No hay nada que cambiar');
  return cambios;
}

function leerId(id: string): string {
  if (!esUuid(id)) throw new NotFoundException('No existe');
  return id;
}

/** NFC: así una tilde escrita como dos caracteres (macOS) se busca y se guarda como una. */
const limpiar = (texto: string) => texto.normalize('NFC').trim().replace(/\s+/g, ' ');

function leerBusqueda(texto: unknown = ''): string {
  if (typeof texto !== 'string' || texto.length > 100 || texto.includes('\0')) {
    throw new BadRequestException('Escribe qué producto buscas');
  }
  return limpiar(texto);
}

function leerNombre(valor: unknown): string {
  const nombre = typeof valor === 'string' ? limpiar(valor) : '';
  if (nombre === '' || nombre.length > 200 || /\p{Cc}/u.test(nombre)) {
    throw new BadRequestException('Escribe el nombre');
  }
  return nombre;
}

function leerFactor(valor: unknown): number {
  if (!Number.isInteger(valor) || (valor as number) < 1 || (valor as number) > MAXIMO_ENTERO) {
    throw new BadRequestException('Indica cuántas unidades trae la presentación, en número entero');
  }
  return valor as number;
}

/** Llega como texto: el dinero nunca es `number`. */
function leerPrecio(valor: unknown): string {
  if (
    typeof valor !== 'string' ||
    !/^\d{1,10}(\.\d{1,2})?$/.test(valor) ||
    decimal(valor).isZero()
  ) {
    throw new BadRequestException(
      'El precio va como texto, mayor que cero y con hasta dos decimales',
    );
  }
  return valor;
}

function leerCodigoBarras(valor: unknown): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor !== 'string' || !/^[!-~]{1,48}$/.test(valor)) {
    throw new BadRequestException('El código de barras no lleva espacios ni tildes');
  }
  return valor;
}

function leerSiNo(valor: unknown): boolean {
  if (typeof valor !== 'boolean') throw new BadRequestException('Indica si queda activo o no');
  return valor;
}
