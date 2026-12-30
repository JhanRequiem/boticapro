import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { campos } from '../plataforma/leer.js';
import { COOKIE_OPERADOR, Publica, type PeticionDeOperador } from './operador.guard.js';
import { Operadores } from './operadores.js';

const ATRIBUTOS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;
const DURACION_MS = 8 * 60 * 60 * 1000;

interface Respuesta {
  cookie(nombre: string, valor: string, opciones: object): void;
  clearCookie(nombre: string, opciones: object): void;
}

@Controller('sesion')
export class IngresoController {
  constructor(@Inject(Operadores) private readonly operadores: Operadores) {}

  @Post()
  @HttpCode(200)
  @Publica()
  async ingresar(@Body() cuerpo: unknown, @Res({ passthrough: true }) respuesta: Respuesta) {
    const { email, clave, codigo } = campos(cuerpo);
    const texto = (valor: unknown) => (typeof valor === 'string' ? valor : '').slice(0, 200);
    const cifras = texto(codigo).replace(/\s/g, '');
    // Antes de mirar la clave: así no revela si era buena.
    if (this.operadores.segundoFactor && !cifras) {
      throw new UnauthorizedException(
        cuerpoDeError('CODIGO_REQUERIDO', 'Escribe el código de tu celular'),
      );
    }
    const token = await this.operadores.ingresar(texto(email).trim(), texto(clave), cifras);
    if (!token) {
      throw new UnauthorizedException(
        cuerpoDeError(
          'CREDENCIALES_INVALIDAS',
          `${this.operadores.segundoFactor ? 'El correo, la clave o el código' : 'El correo o la clave'} no son correctos. Si fallaste varias veces, espera unos minutos`,
        ),
      );
    }
    respuesta.cookie(COOKIE_OPERADOR, token, { ...ATRIBUTOS, maxAge: DURACION_MS });
    return { operador: await this.operadores.leer(token) };
  }

  @Get()
  consultar(@Req() { operador }: PeticionDeOperador) {
    return { operador };
  }

  @Delete()
  @HttpCode(204)
  async salir(
    @Req() { token }: PeticionDeOperador,
    @Res({ passthrough: true }) respuesta: Respuesta,
  ) {
    await this.operadores.cerrar(token!);
    respuesta.clearCookie(COOKIE_OPERADOR, ATRIBUTOS);
  }
}
