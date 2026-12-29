import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BaseDatos } from '../plataforma/base-datos.js';
import { Bitacora } from '../plataforma/bitacora.js';
import { cuerpoDeError } from '../plataforma/error-http.js';
import { datosInvalidos } from '../plataforma/leer.js';

interface Cuenta {
  plan: string;
  planNombre: string;
  modulos: string[];
  maxSedes: number | null;
  maxUsuarios: number | null;
  estado: string;
  pruebaHasta: string | null;
  tarjeta: { marca: string; ultimos4: string; venceMes: number; venceAnio: number } | null;
  cobros: { periodo: string; monto: string; estado: string; razon: string | null }[];
  planes: { codigo: string; nombre: string; precio: string; porSede: boolean }[];
}

export interface Tarjeta {
  token: string;
  marca: string;
  ultimos4: string;
  venceMes: number;
  venceAnio: number;
}

const EN_PALABRAS = {
  sedes: (n: number) => `${n} ${n === 1 ? 'sede' : 'sedes'}`,
  usuarios: (n: number) => `${n} usuarios activos`,
};

/** El contrato de la botica con BoticaPro: su plan, sus límites y su forma de pago. */
@Injectable()
export class MiCuenta {
  constructor(
    @Inject(BaseDatos) private readonly base: BaseDatos,
    @Inject(Bitacora) private readonly bitacora: Bitacora,
  ) {}

  async ver() {
    return { ...(await this.leer()), uso: await this.uso() };
  }

  /**
   * RN-PLA-02: el límite se revisa en la operación, no solo al contratar. `leer` bloquea la
   * cuenta hasta el final de la petición: dos altas a la vez no pasan juntas.
   */
  async exigirCupo(que: 'sedes' | 'usuarios'): Promise<void> {
    const cuenta = await this.leer();
    const maximo = que === 'sedes' ? cuenta.maxSedes : cuenta.maxUsuarios;
    if (maximo !== null && (await this.uso())[que] >= maximo) {
      throw new ConflictException(
        cuerpoDeError(
          'LIMITE_PLAN',
          `Tu plan ${cuenta.planNombre} incluye hasta ${EN_PALABRAS[que](maximo)}. Sube de plan para agregar más`,
        ),
      );
    }
  }

  /** Bajar de plan no borra nada: los módulos se cierran y sus datos se siguen exportando. */
  async cambiarPlan(plan: string): Promise<void> {
    const antes = await this.leer();
    const { rows } = await sql<{ impide: string | null }>`
      SELECT app.mi_plan_cambiar(${plan}) AS impide`.execute(this.base.tx);
    const { impide } = rows[0]!;
    if (impide === 'plan') throw datosInvalidos('Elige un plan');
    const nuevo = antes.planes.find(({ codigo }) => codigo === plan)!;
    if (impide) {
      throw new ConflictException(
        cuerpoDeError(
          'LIMITE_PLAN',
          `Tienes más ${impide} activos de los que incluye el plan ${nuevo.nombre}. Desactiva los que sobren y vuelve a intentar`,
        ),
      );
    }
    await this.anotar('cambio_plan', { antes: antes.planNombre, despues: nuevo.nombre });
  }

  /** RN-PLA-04: aquí solo llega lo que devolvió la pasarela, nunca el número. */
  async guardarTarjeta(t: Tarjeta): Promise<void> {
    await sql`
      SELECT app.mi_tarjeta_guardar(${t.token}, ${t.marca}, ${t.ultimos4}, ${t.venceMes}, ${t.venceAnio})
    `.execute(this.base.tx);
    await this.anotar('tarjeta', { marca: t.marca, ultimos4: t.ultimos4 });
  }

  /**
   * Todo lo de la botica, de todas sus sedes y también de los módulos cerrados (CA-17). Los
   * datos de pacientes salen enmascarados para quien no los puede ver.
   */
  async exportar(veePacientes: boolean) {
    const tabla = async (consulta: ReturnType<typeof sql>) =>
      (await consulta.execute(this.base.tx)).rows;
    const datos = await this.base.leyendoTodasLasSedes(async () => ({
      productos: await tabla(sql`
        SELECT p.nombre AS producto, pr.nombre AS presentacion, pr.factor AS unidades, pr.precio::text,
               pr.codigo_barras AS "codigoBarras", p.activo
          FROM app.producto p LEFT JOIN app.presentacion pr ON pr.producto_id = p.id ORDER BY 1, 3`),
      lotes: await tabla(sql`
        SELECT s.nombre AS sede, p.nombre AS producto, l.numero AS lote, l.vencimiento::text, l.stock,
               l.costo_unitario::text AS "costoUnitario"
          FROM app.lote l JOIN app.producto p ON p.id = l.producto_id JOIN app.sede s ON s.id = l.sede_id ORDER BY 1, 2, 4`),
      comprobantes: await tabla(sql`
        SELECT s.nombre AS sede, c.tipo, c.serie, c.numero, c.fecha_negocio::text AS fecha, c.cliente_doc AS documento,
               c.cliente_nombre AS cliente, c.igv::text, c.total::text, c.estado_sunat AS sunat
          FROM app.comprobante c JOIN app.sede s ON s.id = c.sede_id ORDER BY c.emitido_en`),
      clientes: await tabla(sql`
        SELECT id, tipo_documento, numero_documento, nombre, telefono FROM app.cliente ORDER BY nombre`),
      tratamientos: await tabla(sql`
        SELECT c.numero_documento, c.nombre, t.descripcion AS tratamiento, t.creado_en AS desde, t.terminado_en AS hasta
          FROM app.tratamiento_cliente t JOIN app.cliente c ON c.id = t.cliente_id ORDER BY t.creado_en`),
      abonos: await tabla(sql`
        SELECT s.nombre AS sede, c.numero_documento, c.nombre, a.creado_en AS fecha, a.medio, a.monto::text
          FROM app.abono_cliente a JOIN app.cliente c ON c.id = a.cliente_id JOIN app.sede s ON s.id = a.sede_id ORDER BY a.creado_en`),
      traslados: await tabla(sql`
        SELECT t.numero_guia AS guia, o.nombre AS origen, d.nombre AS destino, t.enviado_en AS enviado, t.recibido_en AS recibido,
               p.nombre AS producto, l.numero AS lote, i.unidades
          FROM app.traslado t JOIN app.traslado_item i ON i.traslado_id = t.id JOIN app.lote l ON l.id = i.lote_origen_id
          JOIN app.producto p ON p.id = l.producto_id JOIN app.sede o ON o.id = t.sede_origen_id
          JOIN app.sede d ON d.id = t.sede_destino_id ORDER BY 1, 6`),
      recetas: await tabla(sql`
        SELECT s.nombre AS sede, r.tipo, r.numero_receta AS "numeroReceta", r.fecha_emision::text AS fecha,
               r.paciente_nombre AS "pacienteNombre", r.paciente_documento AS "pacienteDocumento", r.diagnostico,
               r.prescriptor_nombre AS prescriptor
          FROM app.receta r JOIN app.sede s ON s.id = r.sede_id ORDER BY r.registrado_en`),
      controlados: await tabla(sql`
        SELECT s.nombre AS sede, d.libro, d.correlativo, d.fecha::text, p.nombre AS producto, d.unidades,
               r.numero_receta AS "numeroReceta"
          FROM app.dispensacion_controlado d JOIN app.producto p ON p.id = d.producto_id
          JOIN app.receta r ON r.id = d.receta_id JOIN app.sede s ON s.id = d.sede_id ORDER BY 1, 2, 3`),
      temperatura: await tabla(sql`
        SELECT s.nombre AS sede, a.nombre AS ambiente, t.tomado_en AS fecha, t.temperatura::text, t.humedad::text,
               t.accion_correctiva AS "accionCorrectiva"
          FROM app.registro_ambiental t JOIN app.ambiente a ON a.id = t.ambiente_id JOIN app.sede s ON s.id = t.sede_id
         ORDER BY t.tomado_en`),
      proveedores: await tabla(
        sql`SELECT ruc, razon_social AS "razonSocial", telefono FROM app.proveedor ORDER BY 2`,
      ),
    }));
    await this.anotar('exportacion_datos', {});
    if (veePacientes) await this.anotar('ver_paciente', { origen: 'exportacion' });
    return datos;
  }

  private async leer(): Promise<Cuenta> {
    const { rows } = await sql<{ cuenta: Cuenta }>`SELECT app.mi_cuenta() AS cuenta`.execute(
      this.base.tx,
    );
    return rows[0]!.cuenta;
  }

  private async uso() {
    const { rows } = await sql<{ sedes: number; usuarios: number; comprobantesMes: number }>`
      SELECT (SELECT count(*) FROM app.sede WHERE activa)::int AS sedes,
             (SELECT count(*) FROM app.usuario WHERE activo)::int AS usuarios,
             (SELECT count(*) FROM app.comprobante
               WHERE fecha_negocio >= date_trunc('month', app.hoy_lima()))::int AS "comprobantesMes"
    `.execute(this.base.tx);
    return rows[0]!;
  }

  private async anotar(
    accion: 'cambio_plan' | 'tarjeta' | 'exportacion_datos' | 'ver_paciente',
    detalle: Record<string, unknown>,
  ) {
    const { rows } = await sql<{ id: string }>`SELECT app.tenant_actual() AS id`.execute(
      this.base.tx,
    );
    await this.bitacora.registrar({ accion, entidad: 'cuenta', entidadId: rows[0]!.id, detalle });
  }
}
