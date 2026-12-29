import { useCallback, useRef, useState } from 'react';
import { cotizar, type Cotizacion, type LineaPedida } from './venta';

type Cambio = (lineas: LineaPedida[]) => LineaPedida[];

interface EnCurso {
  lineas: LineaPedida[];
  cotizacion?: Cotizacion;
}

const VACIA: EnCurso = { lineas: [] };

/**
 * La venta en curso. Cada cambio pasa por la API antes de verse: precios, totales, lotes y
 * límites son los suyos. Si la API lo rechaza, la venta queda como estaba y el error sale
 * de `cambiar`.
 */
export function useVenta() {
  const [venta, setVenta] = useState(VACIA);
  const actual = useRef(VACIA);
  // De a uno: con el lector se agregan productos más rápido de lo que responde la API.
  const cola = useRef<Promise<unknown>>(Promise.resolve());

  const poner = useCallback((nueva: EnCurso) => {
    actual.current = nueva;
    setVenta(nueva);
  }, []);

  const cambiar = useCallback(
    (cambio: Cambio): Promise<Cotizacion | undefined> => {
      const turno = cola.current.then(async () => {
        const pedidas = cambio(actual.current.lineas);
        if (pedidas.length === 0) {
          poner(VACIA);
          return undefined;
        }
        const cotizacion = await cotizar(pedidas);
        // Lo que no alcanza no se queda en la venta; la respuesta dice cuánto faltó.
        const lineas = pedidas
          .map((linea, i) => ({ ...linea, cantidad: cotizacion.lineas[i]!.cantidad }))
          .filter(({ cantidad }) => cantidad > 0);
        poner(
          lineas.length === 0
            ? VACIA
            : {
                lineas,
                cotizacion: {
                  ...cotizacion,
                  lineas: cotizacion.lineas.filter(({ cantidad }) => cantidad > 0),
                },
              },
        );
        return cotizacion;
      });
      cola.current = turno.catch(() => {});
      return turno;
    },
    [poner],
  );

  const vaciar = useCallback(() => poner(VACIA), [poner]);
  return { ...venta, cambiar, vaciar };
}

export type VentaEnCurso = ReturnType<typeof useVenta>;

/** Suma a la línea que ya existe de esa presentación, o agrega una. */
export const sumar =
  (nueva: LineaPedida): Cambio =>
  (lineas) =>
    lineas.some(({ presentacionId }) => presentacionId === nueva.presentacionId)
      ? lineas.map((linea) =>
          linea.presentacionId === nueva.presentacionId
            ? {
                ...linea,
                cantidad: linea.cantidad + nueva.cantidad,
                receta: nueva.receta ?? linea.receta,
              }
            : linea,
        )
      : [...lineas, nueva];

/** Con cantidad 0, la quita. */
export const ponerCantidad =
  (presentacionId: string, cantidad: number): Cambio =>
  (lineas) =>
    lineas
      .map((linea) => (linea.presentacionId === presentacionId ? { ...linea, cantidad } : linea))
      .filter((linea) => linea.cantidad > 0);
