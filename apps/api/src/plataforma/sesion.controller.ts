import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Put,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { SinContexto, SinSede } from './contexto.js';
import { Siempre } from './permisos.js';
import { cuerpoDeError } from './error-http.js';
import { COOKIE_SESION, type PeticionConSesion } from './sesion.guard.js';
import { Sesiones, type Sesion } from './sesiones.js';
import { esUuid } from './uuid.js';

/** Lo que dura la sesión en la base (`app.sesion.vence_en`): un turno largo. */
const DURACION_MS = 12 * 60 * 60 * 1000;
const ATRIBUTOS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

/** Lo que se usa de la respuesta de Express. */
interface Respuesta {
  cookie(nombre: string, valor: string, opciones: object): void;
  clearCookie(nombre: string, opciones: object): void;
  setHeader(nombre: string, valor: string): void;
}

@Controller('sesion')
@Siempre()
export class SesionController {
  constructor(@Inject(Sesiones) private readonly sesiones: Sesiones) {}

  @Post()
  @HttpCode(200)
  @SinContexto()
  async ingresar(@Body() cuerpo: unknown, @Res({ passthrough: true }) respuesta: Respuesta) {
    const { email, clave, ruc } = leerIngreso(cuerpo);
    const ingreso = await this.sesiones.ingresar(email, clave, ruc);

    switch (ingreso.resultado) {
      case 'invalido':
        throw new UnauthorizedException(
          cuerpoDeError('CREDENCIALES_INVALIDAS', 'El correo o la clave no son correctos'),
        );
      case 'bloqueado':
        respuesta.setHeader('Retry-After', String(ingreso.segundos));
        throw new HttpException(
          cuerpoDeError(
            'INGRESO_BLOQUEADO',
            `Demasiados intentos. Espera ${Math.ceil(ingreso.segundos / 60)} min y vuelve a probar`,
          ),
          429,
        );
      case 'elegir_empresa':
        throw new ConflictException(
          cuerpoDeError('EMPRESA_REQUERIDA', 'Elige con qué empresa entrar', {
            empresas: ingreso.empresas,
          }),
        );
    }
    const sesion = await this.sesiones.leer(ingreso.token);
    // Lo desactivaron entre la clave y la apertura de la sesión.
    if (!sesion)
      throw new UnauthorizedException(cuerpoDeError('SESION_REQUERIDA', 'Inicia sesión'));
    respuesta.cookie(COOKIE_SESION, ingreso.token, { ...ATRIBUTOS, maxAge: DURACION_MS });
    return this.describir(sesion, ingreso.token);
  }

  /** El equipo de soporte entra con el enlace que le dio la consola (doc 05 §5). */
  @Post('soporte')
  @HttpCode(200)
  @SinContexto()
  async entrarComoSoporte(
    @Body() cuerpo: unknown,
    @Res({ passthrough: true }) respuesta: Respuesta,
  ) {
    const { pase } = (cuerpo ?? {}) as Record<string, unknown>;
    const token = esTexto(pase, 100) ? await this.sesiones.abrirSoporte(pase) : undefined;
    const sesion = token && (await this.sesiones.leer(token));
    if (!sesion) {
      throw new UnauthorizedException(
        cuerpoDeError('SESION_REQUERIDA', 'Ese enlace de soporte ya se usó o venció'),
      );
    }
    respuesta.cookie(COOKIE_SESION, token, { ...ATRIBUTOS, maxAge: 60 * 60 * 1000 });
    return this.describir(sesion, token);
  }

  @Get()
  @SinSede()
  consultar(@Req() peticion: PeticionConSesion) {
    return this.describir(peticion.sesion!, peticion.token!);
  }

  @Put('sede')
  @SinSede()
  async elegirSede(@Req() peticion: PeticionConSesion, @Body() cuerpo: unknown) {
    const { sedeId, ventaEnCurso } = (cuerpo ?? {}) as Record<string, unknown>;
    // RN-VEN-02. La otra mitad está en el cobro: una venta solo se cobra en su sede.
    if (ventaEnCurso) {
      throw new ConflictException(
        cuerpoDeError(
          'VENTA_EN_CURSO',
          'Hay una venta en curso. Cóbrala o vacíala antes de cambiar de sede',
        ),
      );
    }
    if (!esUuid(sedeId)) {
      throw new BadRequestException('Indica la sede');
    }
    if (!(await this.sesiones.elegirSede(peticion.token!, sedeId))) {
      throw new ForbiddenException(cuerpoDeError('PERMISO_SEDE', 'No tienes acceso a esa sede'));
    }
    return this.describir({ ...peticion.sesion!, sedeId }, peticion.token!);
  }

  @Delete()
  @HttpCode(204)
  @SinSede()
  async salir(
    @Req() peticion: PeticionConSesion,
    @Res({ passthrough: true }) respuesta: Respuesta,
  ) {
    await this.sesiones.cerrar(peticion.token!);
    respuesta.clearCookie(COOKIE_SESION, ATRIBUTOS);
  }

  private async describir(sesion: Sesion, token: string) {
    const { usuarioId, nombre, rol, empresa, sedeId, soporte, plan, modulos, cuenta } = sesion;
    return {
      usuario: { id: usuarioId, nombre, rol },
      empresa,
      sedeId,
      soporte,
      plan,
      modulos,
      cuenta,
      pruebaHasta: sesion.pruebaHasta,
      sedes: await this.sesiones.sedesDe(token),
    };
  }
}

function leerIngreso(cuerpo: unknown): { email: string; clave: string; ruc?: string } {
  const { email, clave, ruc } = (cuerpo ?? {}) as Record<string, unknown>;
  if (
    !esTexto(email, 254) ||
    email.includes('\0') ||
    !esTexto(clave, 1000) ||
    (ruc !== undefined && typeof ruc !== 'string')
  ) {
    throw new BadRequestException('Escribe tu correo y tu clave');
  }
  return { email: email.trim(), clave, ruc };
}

const esTexto = (valor: unknown, maximo: number): valor is string =>
  typeof valor === 'string' && valor !== '' && valor.length <= maximo;
