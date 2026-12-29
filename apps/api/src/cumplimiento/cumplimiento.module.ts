import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { DispensacionModule } from '../dispensacion/dispensacion.module.js';
import {
  campos,
  datosInvalidos,
  leerDia,
  leerId,
  leerOpcional,
  leerTexto,
} from '../plataforma/leer.js';
import { Exige, Modulo } from '../plataforma/permisos.js';
import { esUuid } from '../plataforma/uuid.js';
import { Expediente } from './expediente.js';
import { Genericos } from './genericos.js';
import { Observatorio } from './observatorio.js';
import { Temperatura } from './temperatura.js';

/** «4.5» o «-2»: una cifra decimal, como la guarda la base. */
function leerMedida(valor: unknown, motivo: string, minimo: number, maximo: number): string {
  const texto = String(valor ?? '').trim();
  if (!/^-?\d{1,3}(\.\d)?$/.test(texto) || Number(texto) < minimo || Number(texto) > maximo) {
    throw datosInvalidos(motivo);
  }
  return texto;
}
const leerTemperatura = (valor: unknown) =>
  leerMedida(valor, 'La temperatura va en grados, con un decimal: 21.5', -40, 60);
const leerHumedad = (valor: unknown) =>
  leerMedida(valor, 'La humedad va de 0 a 100 %, con un decimal', 0, 100);

@Controller()
export class CumplimientoController {
  constructor(
    @Inject(Temperatura) private readonly temperatura: Temperatura,
    @Inject(Genericos) private readonly genericos: Genericos,
    @Inject(Observatorio) private readonly observatorio: Observatorio,
    @Inject(Expediente) private readonly expediente: Expediente,
  ) {}

  @Get('temperatura')
  @Modulo('temperatura')
  @Exige('temperatura')
  async verTemperatura(@Query('desde') desde: unknown, @Query('hasta') hasta: unknown) {
    const inicio = leerDia(desde, 'Elige desde qué día');
    const fin = leerDia(hasta, 'Elige hasta qué día');
    if (Date.parse(fin) - Date.parse(inicio) > 366 * 86_400_000) {
      throw datosInvalidos('Elige hasta un año');
    }
    return {
      ambientes: await this.temperatura.ambientes(),
      registros: await this.temperatura.registros(inicio, fin),
      huecos: await this.temperatura.huecos(inicio, fin),
    };
  }

  @Post('temperatura')
  @Modulo('temperatura')
  @Exige('temperatura')
  registrarTemperatura(@Body() cuerpo: unknown) {
    const { ambienteId, temperatura, humedad, accionCorrectiva } = campos(cuerpo);
    if (!esUuid(ambienteId)) throw datosInvalidos('Elige el ambiente');
    return this.temperatura.registrar({
      ambienteId,
      temperatura: leerTemperatura(temperatura),
      humedad: leerHumedad(humedad),
      accionCorrectiva: leerOpcional(accionCorrectiva, 'Revisa la acción correctiva', 500),
    });
  }

  @Post('ambientes')
  @Modulo('temperatura')
  @Exige('configurar')
  crearAmbiente(@Body() cuerpo: unknown) {
    const { nombre, tMin, tMax, hMin, hMax } = campos(cuerpo);
    const ambiente = {
      nombre: leerTexto(nombre, 'Escribe el nombre del ambiente', 80),
      tMin: leerTemperatura(tMin),
      tMax: leerTemperatura(tMax),
      hMin: leerHumedad(hMin),
      hMax: leerHumedad(hMax),
    };
    if (Number(ambiente.tMin) >= Number(ambiente.tMax)) {
      throw datosInvalidos('La temperatura mínima tiene que ser menor que la máxima');
    }
    if (Number(ambiente.hMin) >= Number(ambiente.hMax)) {
      throw datosInvalidos('La humedad mínima tiene que ser menor que la máxima');
    }
    return this.temperatura.crearAmbiente(ambiente);
  }

  @Get('genericos')
  @Modulo('genericos')
  @Exige('cumplimiento')
  async verGenericos() {
    return { principios: await this.genericos.cobertura() };
  }

  @Get('observatorio')
  @Modulo('observatorio')
  @Exige('cumplimiento')
  async verObservatorio() {
    return {
      productos: await this.observatorio.productos(),
      reportes: await this.observatorio.reportes(),
    };
  }

  @Put('observatorio/productos/:id')
  @Modulo('observatorio')
  @Exige('cumplimiento')
  @HttpCode(204)
  async mapear(@Param('id') id: string, @Body() cuerpo: unknown) {
    const codigo = leerTexto(campos(cuerpo).codigo, 'Escribe el código', 20).toUpperCase();
    if (!/^[A-Z0-9-]{3,20}$/.test(codigo)) {
      throw datosInvalidos('El código lleva solo letras y números, como EN02341');
    }
    await this.observatorio.mapear(leerId(id), codigo);
  }

  @Post('observatorio/reportes')
  @Modulo('observatorio')
  @Exige('cumplimiento')
  generar(@Body() cuerpo: unknown) {
    const { periodo } = campos(cuerpo);
    if (typeof periodo !== 'string' || !/^20\d\d(0[1-9]|1[0-2])$/.test(periodo)) {
      throw datosInvalidos('Elige el mes');
    }
    return this.observatorio.generar(periodo);
  }

  @Get('observatorio/reportes/:id')
  @Modulo('observatorio')
  @Exige('cumplimiento')
  descargar(@Param('id') id: string) {
    return this.observatorio.descargar(leerId(id));
  }

  @Get('expediente')
  @Modulo('expediente')
  @Exige('expediente')
  verExpediente() {
    return this.expediente.armar();
  }
}

@Module({
  imports: [DispensacionModule],
  controllers: [CumplimientoController],
  providers: [Temperatura, Genericos, Observatorio, Expediente],
})
export class CumplimientoModule {}
