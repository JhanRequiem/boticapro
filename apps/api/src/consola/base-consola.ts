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
import type { Esquema } from '../plataforma/base-datos.js';

export const URL_BASE_CONSOLA = Symbol('URL_BASE_CONSOLA');

/**
 * La puerta a la base de la consola: otro proceso, otro rol (`boticapro_consola`) y ningún
 * permiso sobre los datos de las boticas (doc 08). Lo que necesita de ellas lo pide a las
 * funciones `consola.…`, que hacen una sola cosa cada una.
 */
@Injectable()
export class BaseConsola implements OnModuleInit, OnApplicationShutdown {
  private readonly kysely: Kysely<Esquema>;
  private readonly transaccionActual = new AsyncLocalStorage<Transaction<Esquema>>();

  constructor(@Inject(URL_BASE_CONSOLA) url: string) {
    const pool = new Pool({ connectionString: url });
    pool.on('error', (error) => new Logger(BaseConsola.name).error(error.message));
    this.kysely = new Kysely<Esquema>({ dialect: new PostgresDialect({ pool }) });
  }

  get tx(): Transaction<Esquema> {
    const tx = this.transaccionActual.getStore();
    if (!tx) throw new Error('Consulta de la consola fuera de una petición');
    return tx;
  }

  /** Si el trabajo falla, se deshace todo. */
  enTransaccion<T>(trabajo: () => Promise<T>): Promise<T> {
    return this.kysely.transaction().execute((tx) => this.transaccionActual.run(tx, trabajo));
  }

  /** Suelta y ya confirmada: el ingreso cuenta sus intentos aunque después falle. */
  async suelta<T>(consulta: RawBuilder<T>): Promise<T[]> {
    return (await consulta.execute(this.kysely)).rows;
  }

  async onModuleInit(): Promise<void> {
    const [rol] = await this.suelta(sql<{ ve: boolean }>`
      SELECT coalesce(bool_or(has_table_privilege(oid, 'SELECT')), false) AS ve
        FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relkind = 'r'`);
    if (rol!.ve) {
      throw new Error(
        'El rol de la consola puede leer datos de las boticas. Usa boticapro_consola.',
      );
    }
  }

  onApplicationShutdown(): Promise<void> {
    return this.kysely.destroy();
  }
}
