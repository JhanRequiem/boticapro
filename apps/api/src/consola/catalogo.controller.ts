import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import {
  campos,
  datosInvalidos,
  leerId,
  leerOpcional,
  leerTexto,
  limpiar,
} from '../plataforma/leer.js';
import { esUuid } from '../plataforma/uuid.js';
import { CatalogoMaestro, type DatosProducto } from './catalogo-maestro.js';
import { Para, type PeticionDeOperador } from './operador.guard.js';

function leerUno<T extends string>(valor: unknown, opciones: readonly T[], motivo: string): T {
  if (!opciones.includes(valor as T)) throw datosInvalidos(motivo);
  return valor as T;
}

/** Las mismas condiciones que exige la base, dichas antes y en palabras. */
export function leerProducto(cuerpo: unknown): DatosProducto {
  const d = campos(cuerpo);
  const opcional = (valor: unknown, maximo = 120) =>
    leerOpcional(valor, 'Revisa los datos: hay un texto demasiado largo', maximo);
  const condicionVenta = leerUno(
    d.condicionVenta,
    ['sin_receta', 'receta', 'receta_especial'],
    'Elige cómo se vende',
  );
  const controlado = condicionVenta === 'receta_especial';
  const prohibido = d.prohibido === true;
  return {
    nombre: leerTexto(d.nombre, 'Escribe el nombre'),
    principioActivo: opcional(d.principioActivo),
    concentracion: opcional(d.concentracion, 60),
    formaFarmaceutica: opcional(d.formaFarmaceutica, 60),
    laboratorio: opcional(d.laboratorio),
    registroSanitario: opcional(d.registroSanitario, 30),
    codigoOppf: opcional(d.codigoOppf, 20),
    esGenerico: d.esGenerico === true,
    condicionVenta,
    tipoFiscalizado: controlado
      ? leerUno(
          d.tipoFiscalizado,
          ['estupefaciente', 'psicotropico'] as const,
          'Elige en qué libro se anota',
        )
      : null,
    listaFiscalizacion: controlado
      ? leerTexto(d.listaFiscalizacion, 'Escribe la lista de fiscalización', 30)
      : null,
    afectacionIgv: leerUno(
      d.afectacionIgv,
      ['gravado', 'exonerado', 'inafecto'],
      'Elige cómo lo afecta el IGV',
    ),
    requiereFrio: d.requiereFrio === true,
    prohibido,
    motivoProhibicion: prohibido
      ? leerTexto(d.motivoProhibicion, 'Escribe la norma que lo prohíbe', 300)
      : null,
  };
}

const leerReferencia = (valor: unknown) => {
  if (valor === undefined || valor === null) return null;
  if (!esUuid(valor)) throw datosInvalidos('Ese registro no está en el catálogo');
  return valor;
};

@Controller('catalogo')
@Para('catalogo')
export class CatalogoController {
  constructor(@Inject(CatalogoMaestro) private readonly catalogo: CatalogoMaestro) {}

  @Get('productos')
  buscar(@Query('buscar') buscar: unknown) {
    return this.catalogo.buscar(limpiar(buscar));
  }

  @Get('principios')
  async principios() {
    return { principios: await this.catalogo.principios() };
  }

  @Get('versiones')
  versiones() {
    return this.catalogo.versiones();
  }

  @Post('cambios')
  proponer(@Body() cuerpo: unknown, @Req() { operador }: PeticionDeOperador) {
    const { tipo, referenciaId, datos } = campos(cuerpo);
    const referencia = leerReferencia(referenciaId);
    if (tipo === 'principio') {
      const { nombre, enListadoEsencial } = campos(datos);
      return this.catalogo.proponer(
        'principio',
        referencia,
        {
          nombre: leerTexto(nombre, 'Escribe el principio activo', 120),
          enListadoEsencial: enListadoEsencial === true,
        },
        operador!.id,
      );
    }
    return this.catalogo.proponer('producto', referencia, leerProducto(datos), operador!.id);
  }

  @Post('cambios/:id/descartar')
  @HttpCode(204)
  async descartar(@Param('id') id: string) {
    await this.catalogo.descartar(leerId(id));
  }

  @Post('publicar')
  publicar(@Body() cuerpo: unknown, @Req() { operador }: PeticionDeOperador) {
    return this.catalogo.publicar(
      leerTexto(campos(cuerpo).nota, 'Escribe qué cambia y por qué norma', 300),
      operador!.id,
    );
  }
}
