import { createContext } from 'react';

/** Los íconos del menú, tomados del prototipo. */
const TRAZOS: Record<string, string> = {
  inicio: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9.5 21v-6h5v6',
  pos: 'M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5V3zM9 8h6M9 12h5',
  inventario: 'M3 7l9-4 9 4v10l-9 4-9-4V7zM3 7l9 4 9-4M12 11v10',
  traslados: 'M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4',
  controlados:
    'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2zM8 10V7a4 4 0 0 1 8 0v3',
  comprobantes: 'M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5V3zM9 7h6M9 11h6M9 15h4',
  encargos: 'M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2',
  clientes:
    'M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M6 7.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M17 11a3.5 3.5 0 0 0 0-7M21 20v-1.5a4 4 0 0 0-3-3.8',
  crm: 'M3 11l18-7-7 18-2.5-7.5L3 11z',
  proveedores:
    'M3 16V8a2 2 0 0 1 2-2h8v10H3zM13 10h4l4 3v3h-8zM5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  cuentaspagar: 'M3 7h18v12H3zM3 11h18M7 15h4',
  compras: 'M4 5h16v14H4zM8 9h8M8 13h5',
  observatorio: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  genericos:
    'M12 3v18M7 21h10M4 8h16M4 8l-2 5a2.6 2.6 0 0 0 4 0L4 8zM20 8l-2 5a2.6 2.6 0 0 0 4 0L20 8z',
  temperatura: 'M14 14.8V4a2 2 0 1 0-4 0v10.8a4.5 4.5 0 1 0 4 0zM12 9v7',
  expediente: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
  panel: 'M3 17l6-6 4 4 8-8M21 7v5h-5',
  reportes: 'M6 3h9l5 5v13H6zM15 3v5h5M9 13h6M9 17h4',
  caja: 'M5 6h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2zM3 10.5h18M16 15h2',
  usuarios:
    'M15 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M5 7.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M18 8v6M15 11h6',
  suscripcion:
    'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM2 10h20M6 15h4',
  config:
    'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z',
  sapanel: 'M4 19V9M10 19V5M16 19v-7M22 19H2',
  sacuentas: 'M3 21V8l6-4 6 4v13M15 21V12h6v9M3 21h18M7 12h2M7 16h2',
  saonboarding:
    'M9 11l2 2 4-4M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z',
  samigracion: 'M12 3v12M8 11l4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  saplanes:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2zM3 10h18M9 10v10',
  sacobranza:
    'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM2 10h20M15.6 14a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0',
  saprospeccion: 'M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0m20 20-3.5-3.5M11 8v6M8 11h6',
  sacanal:
    'M3 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M9 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.5 8.8 11 15.4M15.5 8.8 13 15.4',
  saleads: 'M3 4h18l-7 8v6l-4 2v-8L3 4z',
  sasoporte: 'M21 12a9 9 0 1 0-3.3 6.9L21 21l-1-4M9 10h6M9 14h4',
  sacatalogo: 'M4 5h7v15H4zM13 5h7v15h-7zM6.5 9h2M15.5 9h2',
  sacomunicados: 'M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM17 9a4 4 0 0 1 0 6',
  sabitacora: 'M12 7v5l3 2M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
};

TRAZOS.luna = 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z';
TRAZOS.sol =
  'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4';
TRAZOS.buscar = 'M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M20 20l-3.8-3.8';
TRAZOS.alerta = 'M12 4 2.5 20h19L12 4zM12 10v4.5M12 17.2v.3';
TRAZOS.listo = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M8.5 12.2l2.4 2.4 4.8-5';
TRAZOS.reloj = TRAZOS.sabitacora!;
TRAZOS.dinero = 'M2.5 6h19v12h-19zM9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M6 9.5v5M18 9.5v5';
TRAZOS.producto = TRAZOS.sacatalogo!;

/** El de la pantalla abierta: lo pone `Marco` y lo usan el título y las ventanas. */
export const IconoDePantalla = createContext<string | undefined>(undefined);

export const Icono = ({ de }: { de: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={TRAZOS[de] ?? TRAZOS.inicio} />
  </svg>
);
