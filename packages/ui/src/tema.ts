import { useState } from 'react';

/**
 * El modo oscuro es de cada navegador, no de la cuenta: en una caja compartida lo ven todos los
 * que entran. Los colores están en `tokens.css` y `index.html` lo aplica antes de pintar.
 */
export function useTema(): [oscuro: boolean, cambiar: () => void] {
  const [oscuro, setOscuro] = useState(() => document.documentElement.dataset.tema === 'oscuro');
  return [
    oscuro,
    () => {
      const tema = oscuro ? 'claro' : 'oscuro';
      document.documentElement.dataset.tema = tema;
      try {
        localStorage.setItem('tema', tema);
      } catch {
        // Sin permiso para guardar, dura hasta recargar.
      }
      setOscuro(!oscuro);
    },
  ];
}
