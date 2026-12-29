import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { BaseConsola } from './base-consola.js';
import { Cobranza } from './cobranza.js';
import { Cuentas } from './cuentas.js';

const CADA_HORA = 60 * 60 * 1000;

/** Lo que corre solo: los cobros del día y los accesos de soporte que nadie cerró. */
@Injectable()
export class Tareas implements OnModuleInit, OnApplicationShutdown {
  private reloj?: NodeJS.Timeout;

  constructor(
    @Inject(BaseConsola) private readonly base: BaseConsola,
    @Inject(Cobranza) private readonly cobranza: Cobranza,
    @Inject(Cuentas) private readonly cuentas: Cuentas,
  ) {}

  onModuleInit() {
    if (process.env.TAREAS !== 'si') return;
    void this.correr();
    this.reloj = setInterval(() => void this.correr(), CADA_HORA);
  }

  onApplicationShutdown() {
    clearInterval(this.reloj);
  }

  async correr(): Promise<void> {
    const tareas = [() => this.cobranza.cobrarLoDeHoy(), () => this.cuentas.cerrarSoporte(null)];
    for (const tarea of tareas) {
      await this.base.enTransaccion<unknown>(tarea).catch((error: unknown) => {
        new Logger(Tareas.name).error(error instanceof Error ? error.message : String(error));
      });
    }
  }
}
