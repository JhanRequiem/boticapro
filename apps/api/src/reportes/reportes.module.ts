import { Controller, ForbiddenException, Get, Inject, Module, Query, Req } from '@nestjs/common';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { campos, datosInvalidos, leerDia } from '../plataforma/leer.js';
import { Exige, Modulo, permisosDe, type Quien } from '../plataforma/permisos.js';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import { Inicio } from './inicio.js';
import { Panel } from './panel.js';
import { Reportes } from './reportes.js';

const DIA = 86_400_000;

@Controller()
class ReportesController {
  constructor(
    @Inject(Inicio) private readonly inicio: Inicio,
    @Inject(Panel) private readonly panel: Panel,
    @Inject(Reportes) private readonly reportes: Reportes,
  ) {}

  @Get('inicio')
  resumen(@Req() peticion: PeticionConSesion) {
    return this.inicio.resumen(peticion.sesion!);
  }

  @Get('inicio/pendientes')
  porPantalla(@Req() peticion: PeticionConSesion) {
    return this.inicio.porPantalla(peticion.sesion!);
  }

  @Get('panel')
  @Exige('panel')
  @Modulo('panel')
  verPanel(@Query() consulta: unknown, @Req() peticion: PeticionConSesion) {
    return this.panel.leer(pideTodas(consulta, peticion.sesion!));
  }

  @Get('reportes')
  @Exige('panel')
  @Modulo('reportes')
  verReportes(@Query() consulta: unknown, @Req() peticion: PeticionConSesion) {
    const desde = leerDia(campos(consulta).desde, 'Elige desde qué día');
    const hasta = leerDia(campos(consulta).hasta, 'Elige hasta qué día');
    const dias = (Date.parse(hasta) - Date.parse(desde)) / DIA;
    if (dias < 0) throw datosInvalidos('El periodo empieza después de terminar');
    if (dias > 366) throw datosInvalidos('Elige un periodo de un año o menos');
    return this.reportes.leer(desde, hasta, pideTodas(consulta, peticion.sesion!));
  }
}

/** Varias sedes a la vez solo las lee el dueño (RN-REP-02). */
function pideTodas(consulta: unknown, quien: Quien): boolean {
  const todas = campos(consulta).sedes === 'todas';
  if (todas && !permisosDe(quien).has('lectura_consolidada')) {
    throw new ForbiddenException(
      cuerpoDeError('PERMISO_LECTURA_CONSOLIDADA', 'Solo el dueño ve todas las sedes a la vez'),
    );
  }
  return todas;
}

@Module({ controllers: [ReportesController], providers: [Inicio, Panel, Reportes] })
export class ReportesModule {}
