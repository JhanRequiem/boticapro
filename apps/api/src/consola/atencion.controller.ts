import {
  Body,
  ConflictException,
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
import { hashearClave } from '../plataforma/clave.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import {
  campos,
  datosInvalidos,
  leerDia,
  leerId,
  leerOpcional,
  leerTexto,
  leerClave,
  leerCorreo,
  leerParrafo,
} from '../plataforma/leer.js';
import { BaseConsola } from './base-consola.js';
import { BitacoraConsola } from './bitacora-consola.js';
import { Para, type PeticionDeOperador } from './operador.guard.js';
import { SEGUNDO_FACTOR, type RolOperador } from './operadores.js';
import { nuevoSecreto } from './totp.js';

const PRIORIDADES = ['alta', 'media', 'baja'];
const ROLES: readonly RolOperador[] = ['soporte', 'comercial', 'catalogo', 'administrador'];

/** Lo que las boticas piden, lo que se les avisa y quién trabaja en la consola. */
@Controller()
export class AtencionController {
  constructor(
    @Inject(BaseConsola) private readonly base: BaseConsola,
    @Inject(BitacoraConsola) private readonly bitacora: BitacoraConsola,
    @Inject(SEGUNDO_FACTOR) private readonly segundoFactor: boolean,
  ) {}

  @Get('tickets')
  @Para('soporte')
  async tickets() {
    const { rows } = await sql`
      SELECT t.id, t.numero, t.asunto, t.categoria, t.prioridad, t.estado, t.autor, t.creado_en AS "creadoEn",
             t.respondido_en AS "respondidoEn", t.tenant_id AS "tenantId", consola.botica_uso(t.tenant_id)->>'nombre' AS cuenta,
             (SELECT json_agg(json_build_object('deBotica', m.de_botica, 'autor', m.autor, 'texto', m.texto, 'creadoEn', m.creado_en) ORDER BY m.creado_en)
                FROM consola.ticket_mensaje m WHERE m.ticket_id = t.id) AS mensajes
        FROM consola.ticket t
       ORDER BY t.estado = 'cerrado', t.estado = 'respondido', array_position(ARRAY['alta','media','baja'], t.prioridad), t.creado_en
       LIMIT 200`.execute(this.base.tx);
    return { tickets: rows };
  }

  @Post('tickets/:id/respuesta')
  @Para('soporte')
  @HttpCode(204)
  async responder(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const { texto, cerrar } = campos(cuerpo);
    await this.cambiar(sql`
      UPDATE consola.ticket SET estado = ${cerrar === true ? 'cerrado' : 'respondido'},
             respondido_en = coalesce(respondido_en, now()) WHERE id = ${leerId(id)} RETURNING id`);
    await sql`
      INSERT INTO consola.ticket_mensaje (ticket_id, de_botica, autor, texto)
      VALUES (${id}, false, ${operador!.nombre}, ${leerParrafo(texto, 'Escribe la respuesta', 2000)})`.execute(
      this.base.tx,
    );
  }

  @Put('tickets/:id/prioridad')
  @Para('soporte')
  @HttpCode(204)
  async prioridad(@Param('id') id: string, @Body() cuerpo: unknown) {
    const { prioridad } = campos(cuerpo);
    if (!PRIORIDADES.includes(prioridad as string)) throw datosInvalidos('Elige la prioridad');
    await this.cambiar(
      sql`UPDATE consola.ticket SET prioridad = ${prioridad} WHERE id = ${leerId(id)} RETURNING id`,
    );
  }

  @Get('reclamos')
  @Para('soporte')
  async reclamos() {
    const { rows } = await sql`
      SELECT id, numero, tipo, nombre, documento, domicilio, telefono, correo, apoderado, monto::text, servicio, detalle,
             pedido, creado_en AS "creadoEn", respuesta, respondido_en AS "respondidoEn"
        FROM consola.reclamo ORDER BY respondido_en IS NOT NULL, creado_en LIMIT 200`.execute(
      this.base.tx,
    );
    return { reclamos: rows };
  }

  @Post('reclamos/:id/respuesta')
  @Para('soporte')
  @HttpCode(204)
  async responderReclamo(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const respuesta = leerParrafo(campos(cuerpo).respuesta, 'Escribe la respuesta', 3000);
    await this.cambiar(sql`
      UPDATE consola.reclamo SET respuesta = ${respuesta}, respondido_en = now(), operador_id = ${operador!.id}
       WHERE id = ${leerId(id)} AND respondido_en IS NULL RETURNING id`);
  }

  @Get('comunicados')
  @Para('soporte', 'comercial')
  async comunicados() {
    const { rows } = await sql`
      SELECT k.id, k.titulo, k.cuerpo, p.nombre AS plan, k.hasta::text, k.publicado_en AS "publicadoEn",
             k.retirado_en AS "retiradoEn", o.nombre AS operador
        FROM consola.comunicado k JOIN consola.operador o ON o.id = k.operador_id
        LEFT JOIN consola.plan p ON p.codigo = k.plan_codigo ORDER BY k.publicado_en DESC LIMIT 100`.execute(
      this.base.tx,
    );
    return { comunicados: rows };
  }

  @Post('comunicados')
  @Para('soporte', 'comercial')
  @HttpCode(204)
  async publicar(@Body() cuerpo: unknown, @Req() { operador }: PeticionDeOperador) {
    const { titulo, cuerpo: texto, plan, hasta } = campos(cuerpo);
    const nombre = leerTexto(titulo, 'Escribe el título', 120);
    await sql`
      INSERT INTO consola.comunicado (titulo, cuerpo, plan_codigo, hasta, operador_id)
      VALUES (${nombre}, ${leerParrafo(texto, 'Escribe el aviso', 1000)},
              (SELECT codigo FROM consola.plan WHERE codigo = ${leerOpcional(plan, 'Elige el plan', 30)}),
              ${leerDia(hasta, 'Elige hasta qué día se muestra')}, ${operador!.id})`.execute(
      this.base.tx,
    );
    await this.bitacora.anotar('comunicado', null, nombre, operador!.id);
  }

  @Post('comunicados/:id/retirar')
  @Para('soporte', 'comercial')
  @HttpCode(204)
  async retirar(@Param('id') id: string) {
    await this.cambiar(sql`
      UPDATE consola.comunicado SET retirado_en = now() WHERE id = ${leerId(id)} AND retirado_en IS NULL RETURNING id`);
  }

  @Get('operadores')
  @Para()
  async operadores() {
    const { rows } = await sql`
      SELECT id, nombre, email AS correo, rol, activo,
             (SELECT max(s.creado_en) FROM consola.sesion s WHERE s.operador_id = o.id) AS "ultimoAcceso"
        FROM consola.operador o ORDER BY activo DESC, nombre`.execute(this.base.tx);
    return { operadores: rows };
  }

  /** Con el segundo factor activo, su secreto se muestra una sola vez, para cargarlo en el celular. */
  @Post('operadores')
  @Para()
  async crearOperador(@Body() cuerpo: unknown, @Req() { operador }: PeticionDeOperador) {
    const { nombre, correo, rol, clave } = campos(cuerpo);
    const secreto = this.segundoFactor ? nuevoSecreto() : null;
    const d = {
      nombre: leerTexto(nombre, 'Escribe el nombre', 120),
      correo: leerCorreo(correo),
      rol: leerRol(rol),
      hash: await hashearClave(leerClave(clave)),
    };
    const { rows } = await sql`
      INSERT INTO consola.operador (nombre, email, rol, hash_clave, mfa_secreto)
      VALUES (${d.nombre}, ${d.correo}, ${d.rol}, ${d.hash}, ${secreto}) ON CONFLICT (email) DO NOTHING RETURNING id
    `.execute(this.base.tx);
    if (!rows[0]) {
      throw new ConflictException(
        cuerpoDeError('USUARIO_DUPLICADO', 'Ya hay un operador con ese correo'),
      );
    }
    await this.bitacora.anotar('operador', null, `Alta de ${d.nombre} (${d.rol})`, operador!.id);
    return { secreto };
  }

  @Put('operadores/:id')
  @Para()
  @HttpCode(204)
  async cambiarOperador(
    @Param('id') id: string,
    @Body() cuerpo: unknown,
    @Req() { operador }: PeticionDeOperador,
  ) {
    const { rol, activo } = campos(cuerpo);
    if (leerId(id) === operador!.id) throw datosInvalidos('No puedes cambiar tu propio acceso');
    const { nombre } = await this.cambiar<{ nombre: string }>(sql`
      UPDATE consola.operador SET rol = ${leerRol(rol)}, activo = ${activo === true} WHERE id = ${id} RETURNING nombre`);
    await this.bitacora.anotar(
      'operador',
      null,
      `${nombre}: ${leerRol(rol)}, ${activo === true ? 'activo' : 'desactivado'}`,
      operador!.id,
    );
  }

  private async cambiar<T>(consulta: ReturnType<typeof sql<T>>): Promise<T> {
    const { rows } = await consulta.execute(this.base.tx);
    if (!rows[0]) throw new NotFoundException('Ya no existe o ya se atendió');
    return rows[0];
  }
}

function leerRol(valor: unknown): RolOperador {
  if (!ROLES.includes(valor as RolOperador)) throw datosInvalidos('Elige el rol');
  return valor as RolOperador;
}
