import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { campos, leerMonto, leerTexto } from '../plataforma/leer.js';
import { Exige, Modulo } from '../plataforma/permisos.js';
import { Caja, MEDIOS_DE_ARQUEO, type Declarado } from './caja.js';

@Controller('caja')
@Modulo('caja')
export class CajaController {
  constructor(@Inject(Caja) private readonly caja: Caja) {}

  @Get('turno')
  async turno() {
    return { turno: await this.caja.turno() };
  }

  @Post('turno')
  async abrir(@Body() cuerpo: unknown) {
    const monto = leerMonto(
      campos(cuerpo).montoInicial,
      'Escribe con cuánto efectivo empieza la caja, aunque sea 0',
      { cero: true },
    );
    return { turno: await this.caja.abrir(monto) };
  }

  @Post('egresos')
  async egreso(@Body() cuerpo: unknown) {
    const { monto, motivo } = campos(cuerpo);
    return {
      turno: await this.caja.registrarEgreso(
        leerMonto(monto, 'Escribe cuánto sale de la caja'),
        leerTexto(motivo, 'Escribe para qué sale el dinero'),
      ),
    };
  }

  @Post('cierre')
  cerrar(@Body() cuerpo: unknown) {
    const declarado = campos(campos(cuerpo).declarado);
    return this.caja.cerrar(
      Object.fromEntries(
        MEDIOS_DE_ARQUEO.map((medio) => [
          medio,
          leerMonto(declarado[medio], `Escribe lo que contaste en ${medio}, aunque sea 0`, {
            cero: true,
          }),
        ]),
      ) as Declarado,
    );
  }

  @Get('diferencias')
  @Exige('panel')
  diferencias() {
    return this.caja.diferencias();
  }
}
