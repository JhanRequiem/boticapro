import { useCallback, useEffect, useState } from 'react';
import { mensajeDe, pedir } from './api';

/**
 * Lee de la API y vuelve a leer cuando cambia la ruta o se llama a `recargar`. Mientras llega
 * lo nuevo se sigue viendo lo anterior. Con `espera`, no pregunta por cada tecla.
 */
export function useDatos<T>(ruta: string | null, espera = 0) {
  const [estado, setEstado] = useState<{ datos?: T; falla?: string; de?: string }>({});
  const [vez, setVez] = useState(0);

  useEffect(() => {
    if (!ruta) return;
    let vigente = true;
    const reloj = setTimeout(
      () =>
        pedir<T>('GET', ruta).then(
          (datos) => vigente && setEstado({ datos, de: ruta }),
          (error: unknown) => vigente && setEstado({ falla: mensajeDe(error), de: ruta }),
        ),
      espera,
    );
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [ruta, espera, vez]);

  const recargar = useCallback(() => setVez((antes) => antes + 1), []);
  return { datos: ruta ? estado.datos : undefined, falla: estado.falla, recargar };
}
