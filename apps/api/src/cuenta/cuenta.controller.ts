import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import {
  campos,
  datosInvalidos,
  leerClave,
  leerCorreo,
  leerId,
  leerMonto,
  leerOpcional,
  leerParrafo,
  leerTexto,
  limpiar,
} from '../plataforma/leer.js';
import { Exige, permisosDe, Siempre } from '../plataforma/permisos.js';
import type { PeticionConSesion } from '../plataforma/sesion.guard.js';
import type { Rol } from '../plataforma/sesiones.js';
import { esUuid } from '../plataforma/uuid.js';
import { MiCuenta, type Tarjeta } from './mi-cuenta.js';
import { Migracion } from './migracion.js';
import { Sedes, type DatosSede } from './sedes.js';
import { Usuarios, type DatosUsuario } from './usuarios.js';

const ROLES: readonly Rol[] = [
  'cajero',
  'quimico_farmaceutico',
  'director_tecnico',
  'administrador',
  'dueno',
];

@Controller()
export class CuentaController {
  constructor(
    @Inject(Usuarios) private readonly usuarios: Usuarios,
    @Inject(Sedes) private readonly sedes: Sedes,
    @Inject(MiCuenta) private readonly cuenta: MiCuenta,
    @Inject(Migracion) private readonly migracion: Migracion,
    @Inject(BaseDatos) private readonly base: BaseDatos,
  ) {}

  @Get('usuarios')
  @Exige('usuarios')
  async listarUsuarios() {
    return { usuarios: await this.usuarios.listar(), sedes: await this.sedes.listar() };
  }

  @Post('usuarios')
  @Exige('usuarios')
  crearUsuario(@Body() cuerpo: unknown) {
    const { email, documento, clave } = campos(cuerpo);
    return this.usuarios.crear({
      ...leerUsuario(cuerpo),
      email: leerCorreo(email),
      documento: leerTexto(documento, 'Escribe su documento de identidad', 15),
      clave: leerClave(clave),
    });
  }

  @Put('usuarios/:id')
  @Exige('usuarios')
  @HttpCode(204)
  async cambiarUsuario(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { sesion }: PeticionConSesion,
  ) {
    await this.usuarios.cambiar(leerId(id), leerUsuario(cuerpo), sesion!.usuarioId);
  }

  @Put('usuarios/:id/activo')
  @Exige('usuarios')
  @HttpCode(204)
  async activarUsuario(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { sesion }: PeticionConSesion,
  ) {
    await this.usuarios.activar(leerId(id), campos(cuerpo).activo === true, sesion!.usuarioId);
  }

  @Put('usuarios/:id/clave')
  @Exige('usuarios')
  @HttpCode(204)
  async cambiarClave(@Param('id') id: string, @Body() cuerpo: unknown) {
    await this.usuarios.cambiarClave(leerId(id), leerClave(campos(cuerpo).clave));
  }

  @Post('sedes')
  @Exige('usuarios')
  abrirSede(@Body() cuerpo: unknown) {
    return this.sedes.abrir(leerSede(cuerpo));
  }

  @Get('configuracion')
  @Exige('cumplimiento')
  configuracion() {
    return this.sedes.configuracion();
  }

  @Put('configuracion')
  @Exige('configurar')
  @HttpCode(204)
  async cambiarSede(@Body() cuerpo: unknown) {
    const { umbralVencimiento } = campos(cuerpo);
    if (![30, 60, 90].includes(umbralVencimiento as number)) {
      throw datosInvalidos('Elige con cuántos días se avisa un vencimiento');
    }
    await this.sedes.cambiar({
      ...leerSede(cuerpo),
      umbralVencimiento: umbralVencimiento as number,
    });
  }

  @Get('suscripcion')
  @Exige('suscripcion')
  verSuscripcion() {
    return this.cuenta.ver();
  }

  @Put('suscripcion/plan')
  @Exige('suscripcion')
  @Siempre()
  @HttpCode(204)
  async cambiarPlan(@Body() cuerpo: unknown) {
    await this.cuenta.cambiarPlan(leerTexto(campos(cuerpo).plan, 'Elige un plan', 30));
  }

  @Post('suscripcion/tarjeta')
  @Exige('suscripcion')
  @Siempre()
  @HttpCode(204)
  async guardarTarjeta(@Body() cuerpo: unknown) {
    await this.cuenta.guardarTarjeta(leerTarjeta(cuerpo));
  }

  @Get('suscripcion/exportar')
  @Exige('suscripcion')
  exportar(@Req() { sesion }: PeticionConSesion) {
    return this.cuenta.exportar(permisosDe(sesion).has('paciente'));
  }

  @Post('migracion/reconocer')
  @Exige('editar_inventario')
  @HttpCode(200)
  async reconocer(@Body() cuerpo: unknown) {
    const filas = leerFilas(campos(cuerpo).filas).map((fila) => ({
      nombre: limpiar(fila.nombre),
      registroSanitario: limpiar(fila.registroSanitario, 30),
    }));
    return { filas: await this.migracion.reconocer(filas) };
  }

  @Post('migracion/ingresar')
  @Exige('editar_inventario')
  ingresar(@Body() cuerpo: unknown) {
    return this.migracion.ingresar(
      leerFilas(campos(cuerpo).filas).map((fila, i) => {
        const n = Number.isInteger(fila.fila) ? (fila.fila as number) : i + 1;
        if (!esUuid(fila.productoMaestroId)) throw datosInvalidos(`Fila ${n}: elige el producto`);
        return {
          fila: n,
          productoMaestroId: fila.productoMaestroId,
          precio: fila.precio
            ? leerMonto(fila.precio, `Fila ${n}: el precio lleva hasta dos decimales`)
            : '',
          lote: fila.lote,
          vencimiento: fila.vencimiento,
          cantidad: fila.cantidad,
          costoUnitario: fila.costoUnitario,
        };
      }),
    );
  }

  @Get('ayuda')
  async pedidosDeAyuda() {
    const { rows } = await sql<{ tickets: unknown }>`SELECT app.mis_tickets() AS tickets`.execute(
      this.base.tx,
    );
    return rows[0]!;
  }

  @Post('ayuda')
  @Siempre()
  @HttpCode(204)
  async pedirAyuda(@Body() cuerpo: unknown, @Req() { sesion }: PeticionConSesion) {
    if (sesion!.soporte) throw datosInvalidos('Responde este pedido desde la consola');
    const { ticketId, asunto, categoria, texto } = campos(cuerpo);
    const nuevo = ticketId === undefined;
    if (!nuevo && !esUuid(ticketId)) throw new NotFoundException('Ese pedido no existe');
    const { rows } = await sql<{ hecho: boolean }>`
      SELECT app.mi_ticket_escribir(
        ${nuevo ? null : ticketId}::uuid, ${nuevo ? leerTexto(asunto, 'Escribe el asunto', 120) : null},
        ${nuevo ? leerCategoria(categoria) : null}, ${sesion!.nombre},
        ${leerParrafo(texto, 'Cuenta qué pasó', 2000)}) AS hecho`.execute(this.base.tx);
    if (!rows[0]!.hecho) throw new NotFoundException('Ese pedido no existe');
  }
}

function leerUsuario(cuerpo: unknown): DatosUsuario {
  const { nombre, rol, colegiatura, sedes } = campos(cuerpo);
  if (!ROLES.includes(rol as Rol)) throw datosInvalidos('Elige el rol');
  const colegiado = rol === 'quimico_farmaceutico' || rol === 'director_tecnico';
  if (!Array.isArray(sedes) || !sedes.length || !sedes.every(esUuid)) {
    throw datosInvalidos('Elige al menos una sede');
  }
  return {
    nombre: leerTexto(nombre, 'Escribe el nombre', 120),
    rol: rol as Rol,
    colegiatura: colegiado
      ? leerTexto(colegiatura, 'Escribe el número de colegiatura (CQFP)', 20)
      : leerOpcional(colegiatura, 'Revisa la colegiatura', 20),
    sedes: [...new Set(sedes as string[])],
  };
}

const leerSede = (cuerpo: unknown): DatosSede => {
  const { nombre, direccion, registroDigemid } = campos(cuerpo);
  return {
    nombre: leerTexto(nombre, 'Escribe el nombre de la sede', 80),
    direccion: leerTexto(direccion, 'Escribe la dirección', 200),
    registroDigemid: leerOpcional(registroDigemid, 'Revisa el registro del establecimiento', 40),
  };
};

const CATEGORIAS = [
  'comprobantes',
  'inventario',
  'caja',
  'cumplimiento',
  'configuracion',
  'otro',
] as const;
function leerCategoria(valor: unknown): string {
  if (!CATEGORIAS.includes(valor as 'otro')) throw datosInvalidos('Elige sobre qué es');
  return valor as string;
}

/** RN-PLA-04: si en algún campo viene algo que parece un número de tarjeta, no se guarda nada. */
function leerTarjeta(cuerpo: unknown): Tarjeta {
  const { token, marca, ultimos4, venceMes, venceAnio } = campos(cuerpo);
  const motivo = 'No se pudo guardar la tarjeta. Vuelve a escribirla';
  if (/\d{12}/.test(JSON.stringify(cuerpo ?? '').replace(/[\s-]/g, ''))) {
    throw datosInvalidos('El número de la tarjeta no debe llegar a BoticaPro');
  }
  const hoy = new Date();
  if (
    typeof ultimos4 !== 'string' ||
    !/^\d{4}$/.test(ultimos4) ||
    !Number.isInteger(venceMes) ||
    !Number.isInteger(venceAnio) ||
    (venceMes as number) < 1 ||
    (venceMes as number) > 12 ||
    (venceAnio as number) > 2100
  ) {
    throw datosInvalidos(motivo);
  }
  if (
    (venceAnio as number) * 12 + (venceMes as number) <
    hoy.getFullYear() * 12 + hoy.getMonth() + 1
  ) {
    throw datosInvalidos('Esa tarjeta ya venció');
  }
  return {
    token: leerTexto(token, motivo, 100),
    marca: leerTexto(marca, motivo, 30),
    ultimos4,
    venceMes: venceMes as number,
    venceAnio: venceAnio as number,
  };
}

function leerFilas(valor: unknown): Record<string, unknown>[] {
  if (!Array.isArray(valor) || !valor.length || valor.length > 200) {
    throw datosInvalidos('Envía entre 1 y 200 filas a la vez');
  }
  return valor.map(campos);
}
