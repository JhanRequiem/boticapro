import { useState } from 'react';
import { mensajeDe } from './api';

/** Una acción a la vez: mientras corre `ocupado` es cierto, y si falla queda su mensaje. */
export function useAccion(mensajeInicial?: string) {
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState(mensajeInicial);

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true);
    setMensaje(undefined);
    try {
      await accion();
    } catch (error) {
      setMensaje(mensajeDe(error));
    } finally {
      setOcupado(false);
    }
  }
  return { ocupado, mensaje, setMensaje, ejecutar };
}
