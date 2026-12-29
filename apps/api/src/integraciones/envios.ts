import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { EMISOR, type DocumentoElectronico, type Emisor } from './emisor.js';

const CADA_MS = 5_000;
const POR_VUELTA = 20;

interface Tomado {
  comprobante_id: string;
  tenant_id: string;
  sede_id: string;
  usuario_id: string;
}

/**
 * Envía a SUNAT, después de la venta, lo que quedó pendiente (doc 02 §6). La cola es la
 * tabla de comprobantes (migración 0004): si la API se detiene, no se pierde nada.
 */
@Injectable()
export class Envios implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly registro = new Logger(Envios.name);
  private reloj?: NodeJS.Timeout;
  private enCurso?: Promise<void>;

  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(EMISOR) private readonly emisor: Emisor | null,
  ) {}

  /** Sin emisor configurado no se envía nada: los comprobantes esperan como «pendiente». */
  onApplicationBootstrap(): void {
    if (!this.emisor || process.env.VITEST) return;
    this.reloj = setInterval(() => {
      this.enCurso ??= this.enviarPendientes()
        .catch((error: unknown) => this.registro.error(error))
        .finally(() => (this.enCurso = undefined));
    }, CADA_MS);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.reloj);
    await this.enCurso;
  }

  async enviarPendientes(): Promise<void> {
    if (!this.emisor) return;
    const tomados = await this.base.sinContexto(
      sql<Tomado>`SELECT * FROM app.envios_tomar(${POR_VUELTA})`,
    );
    for (const tomado of tomados) await this.enviar(this.emisor, tomado);
  }

  private async enviar(emisor: Emisor, tomado: Tomado): Promise<void> {
    const id = tomado.comprobante_id;
    const contexto = {
      tenantId: tomado.tenant_id,
      sedeId: tomado.sede_id,
      usuarioId: tomado.usuario_id,
    };
    // La respuesta se espera fuera de toda transacción: puede tardar.
    let estado: string;
    let respuesta: string;
    try {
      const documento = await this.base.enContexto(contexto, () => this.leer(id));
      ({ estado, mensaje: respuesta } = await emisor.enviar(documento));
    } catch (error) {
      this.registro.warn(`Comprobante ${id} sin enviar: ${String(error)}`);
      estado = 'pendiente';
      respuesta = 'El servicio no respondió. Se volverá a intentar';
    }
    await this.base.enContexto(contexto, () =>
      sql`UPDATE app.comprobante
             SET estado_sunat = ${estado}::app.estado_sunat, sunat_respuesta = ${respuesta}
           WHERE id = ${id} AND estado_sunat = 'enviado'`.execute(this.base.tx),
    );
  }

  private async leer(id: string): Promise<DocumentoElectronico> {
    const { rows } = await sql<DocumentoElectronico>`
      SELECT c.tipo, c.serie || '-' || lpad(c.numero::text, 8, '0') AS numero,
             c.fecha_negocio::text AS fecha, c.cliente_doc AS "clienteDoc",
             c.cliente_nombre AS "clienteNombre", c.op_gravada::text AS "opGravada",
             c.op_exonerada::text AS "opExonerada", c.op_inafecta::text AS "opInafecta",
             c.igv::text, c.total::text,
             r.serie || '-' || lpad(r.numero::text, 8, '0') AS afecta,
             c.motivo_codigo AS "motivoCodigo", c.motivo_detalle AS "motivoDetalle",
             (SELECT json_agg(json_build_object(
                       'descripcion', i.descripcion, 'cantidad', i.cantidad,
                       'precioUnitario', i.precio_unitario::text,
                       'afectacionIgv', i.afectacion_igv, 'total', i.total::text))
                FROM app.comprobante_item i WHERE i.comprobante_id = c.id) AS items
        FROM app.comprobante c LEFT JOIN app.comprobante r ON r.id = c.referencia_id
       WHERE c.id = ${id}`.execute(this.base.tx);
    return rows[0]!;
  }
}
