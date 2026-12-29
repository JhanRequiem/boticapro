import {
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { sql } from 'kysely';
import { CONSULTA, type Consulta } from '../integraciones/consulta.js';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';
import { permisosDe } from '../plataforma/permisos.js';
import type { Rol } from '../plataforma/sesiones.js';

/** `numero_documento` va con ese nombre: es lo que hace enmascarar la ficha (doc 05 §2). */
export interface Cliente {
  id: string;
  tipo_documento: 'DNI' | 'RUC';
  numero_documento: string;
  nombre: string;
}

export function leerDocumento(valor: unknown): string {
  if (typeof valor !== 'string' || !/^(\d{8}|(10|15|17|20)\d{9})$/.test(valor)) {
    throw datosInvalidos('Un DNI tiene 8 dígitos y un RUC tiene 11');
  }
  return valor;
}

@Injectable()
export class Clientes {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
    @Inject(CONSULTA) private readonly consulta: Consulta | null,
  ) {}

  /** El cliente con ese documento. Si es nuevo, pregunta su nombre al servicio y lo crea (RN-CLI-03). */
  async consultar(documento: string, rol: Rol): Promise<Cliente> {
    const cliente =
      (await this.buscar(documento)) ??
      (await this.crear(documento, await this.nombreDe(documento)));
    return this.entregar(cliente, rol);
  }

  /** Con el nombre escrito a mano, si el servicio no lo encontró o no respondió. */
  async registrar(documento: string, nombre: string, rol: Rol): Promise<Cliente> {
    return this.entregar(await this.crear(documento, nombre), rol);
  }

  private async nombreDe(documento: string): Promise<string> {
    let nombre: string | null;
    try {
      if (!this.consulta) throw new Error('Sin servicio de consulta');
      nombre = await this.consulta.consultar(documento);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(
        cuerpoDeError(
          'CONSULTA_NO_DISPONIBLE',
          'La consulta no responde. Escribe el nombre a mano',
        ),
      );
    }
    if (!nombre) {
      throw new NotFoundException(
        cuerpoDeError(
          'DOCUMENTO_NO_ENCONTRADO',
          'No encontramos ese documento. Revísalo o escribe el nombre a mano',
        ),
      );
    }
    return nombre;
  }

  private async buscar(documento: string): Promise<Cliente | undefined> {
    const { rows } = await sql<Cliente>`
      SELECT id, tipo_documento, numero_documento, nombre FROM app.cliente
       WHERE tipo_documento = ${tipoDe(documento)} AND numero_documento = ${documento}
    `.execute(this.base.tx);
    return rows[0];
  }

  private async crear(documento: string, nombre: string): Promise<Cliente> {
    await sql`
      INSERT INTO app.cliente (tenant_id, tipo_documento, numero_documento, nombre)
      VALUES (app.tenant_actual(), ${tipoDe(documento)}, ${documento}, ${nombre})
      ON CONFLICT (tenant_id, tipo_documento, numero_documento) DO NOTHING`.execute(this.base.tx);
    return (await this.buscar(documento))!;
  }

  /** El serializador enmascara a quien no puede ver pacientes; a los demás se les anota (RN-CLI-01). */
  private async entregar(cliente: Cliente, rol: Rol): Promise<Cliente> {
    if (permisosDe(rol).has('paciente')) {
      await this.bitacora.registrar({
        accion: 'ver_paciente',
        entidad: 'cliente',
        entidadId: cliente.id,
      });
    }
    return cliente;
  }
}

const tipoDe = (documento: string) => (documento.length === 8 ? 'DNI' : 'RUC');
