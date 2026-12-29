import { AsyncLocalStorage } from 'node:async_hooks';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Kysely, PostgresDialect, sql, type RawBuilder, type Transaction } from 'kysely';
import { Pool } from 'pg';
import type { Contexto } from './contexto.js';

export const URL_BASE_DATOS = Symbol('URL_BASE_DATOS');

/** Tablas con tipos. Cada tarea agrega aquí las que usa. */
export type Esquema = unknown;

/**
 * Única puerta a la base (RN-PLA-01). Los datos de la botica solo se consultan dentro
 * de una transacción con tenant, sede y usuario fijados.
 */
@Injectable()
export class BaseDatos implements OnModuleInit, OnApplicationShutdown {
  private readonly pool: Pool;
  private readonly kysely: Kysely<Esquema>;
  private readonly transaccionActual = new AsyncLocalStorage<Transaction<Esquema>>();

  constructor(@Inject(URL_BASE_DATOS) url: string) {
    this.pool = new Pool({ connectionString: url });
    // Sin este aviso, un corte de la base con conexiones libres tumbaría la API.
    this.pool.on('error', (error) => new Logger(BaseDatos.name).error(error.message));
    this.kysely = new Kysely<Esquema>({ dialect: new PostgresDialect({ pool: this.pool }) });
  }

  /** La transacción de la petición en curso. Fuera de `enContexto`, falla. */
  get tx(): Transaction<Esquema> {
    const tx = this.transaccionActual.getStore();
    if (!tx) throw new Error('Consulta sin contexto de tenant y sede (RN-PLA-01)');
    return tx;
  }

  /**
   * Abre una transacción con el contexto fijado y ejecuta el trabajo dentro. Si el
   * trabajo falla, se deshace todo. Las peticiones pasan por aquí con el interceptor;
   * las tareas en segundo plano lo llaman con el tenant y la sede de su trabajo.
   */
  enContexto<T>(contexto: Contexto, trabajo: () => Promise<T>): Promise<T> {
    return this.kysely.transaction().execute(async (tx) => {
      // set_config(…, true) es SET LOCAL, que no admite parámetros.
      await sql`
        SELECT set_config('app.tenant_id', ${contexto.tenantId}, true),
               set_config('app.sede_id', ${contexto.sedeId}, true),
               set_config('app.usuario_id', ${contexto.usuarioId}, true)
      `.execute(tx);
      return this.transaccionActual.run(tx, trabajo);
    });
  }

  /**
   * Una lectura que abarca todas las sedes de la empresa, dentro de la petición en curso.
   * Solo amplía lo que se ve, nunca dónde se escribe, y se cierra al terminar. Quien la
   * use entrega totales, no filas de otra sede.
   */
  async leyendoTodasLasSedes<T>(lectura: () => Promise<T>): Promise<T> {
    await sql`
      SELECT set_config('app.sedes_ids', (SELECT array_agg(id)::text FROM app.sede), true)
    `.execute(this.tx);
    // Si la lectura falla, la transacción entera se deshace y con ella este permiso.
    const resultado = await lectura();
    await sql`SELECT set_config('app.sedes_ids', '', true)`.execute(this.tx);
    return resultado;
  }

  /** La sede donde se opera: lo que se anota de una lista entera se anota en ella. */
  async sedeActual(): Promise<string> {
    const { rows } = await sql<{ sede: string }>`SELECT app.sede_actual() AS sede`.execute(this.tx);
    return rows[0]!.sede;
  }

  /**
   * Solo para lo que existe antes de conocer el tenant: llama a las funciones
   * `app.sesion_…` (migración 0002) y `app.envios_…` (migración 0004). Cualquier tabla con RLS falla aquí, sin contexto.
   */
  async sinContexto<T>(consulta: RawBuilder<T>): Promise<T[]> {
    return (await consulta.execute(this.kysely)).rows;
  }

  /** La API no arranca si su rol de base puede saltarse el aislamiento. */
  async onModuleInit(): Promise<void> {
    const { rows } = await sql<{ salta_rls: boolean; es_duenio: boolean }>`
      SELECT EXISTS (SELECT 1 FROM pg_roles r
                      WHERE (r.rolsuper OR r.rolbypassrls)
                        AND pg_has_role(current_user, r.oid, 'MEMBER')) AS salta_rls,
             EXISTS (SELECT 1 FROM pg_class c
                      WHERE c.relnamespace = 'app'::regnamespace
                        AND pg_has_role(current_user, c.relowner, 'MEMBER')) AS es_duenio
    `.execute(this.kysely);
    if (rows[0]?.salta_rls !== false) {
      throw new Error('El rol de la base es superusuario o tiene BYPASSRLS. Usa boticapro_app.');
    }
    if (rows[0].es_duenio) {
      throw new Error('El rol de la base es dueño de las tablas. Usa boticapro_app.');
    }
  }

  onApplicationShutdown(): Promise<void> {
    return this.kysely.destroy();
  }
}
