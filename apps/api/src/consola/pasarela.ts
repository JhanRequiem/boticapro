/** Quien cobra la suscripción. El adaptador real espera la decisión D-06. */
export interface Pasarela {
  /**
   * Cobra a una tarjeta ya tokenizada. `clave` identifica el intento: si se repite, la pasarela
   * no cobra dos veces.
   */
  cobrar(token: string, monto: string, clave: string): Promise<ResultadoCobro>;
}
export type ResultadoCobro =
  { pagado: true; referencia: string } | { pagado: false; razon: string };

export const PASARELA = Symbol('PASARELA');

/** No mueve dinero. Rechaza las tarjetas terminadas en 0002, para poder ver qué pasa. */
export class PasarelaDePrueba implements Pasarela {
  cobrar(token: string, _monto: string, clave: string): Promise<ResultadoCobro> {
    return Promise.resolve(
      token.endsWith('_rechaza')
        ? { pagado: false, razon: 'Fondos insuficientes (prueba)' }
        : { pagado: true, referencia: `PRUEBA-${clave.slice(0, 8)}` },
    );
  }
}
