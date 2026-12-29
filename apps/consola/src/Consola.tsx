import { Falla, Marco, useAccion, useVista } from '@boticapro/ui';
import type { ReactNode } from 'react';
import type { Operador } from './App';
import { Catalogo } from './catalogo/Catalogo';
import { Bitacora, Operadores, ROLES } from './gestion/Administracion';
import { Comunicados, Soporte } from './gestion/Atencion';
import { Cobranza } from './gestion/Cobranza';
import { Cuentas } from './gestion/Cuentas';
import { Leads } from './gestion/Leads';
import { Panel } from './gestion/Panel';
import { Planes } from './gestion/Planes';
import { PuestaEnMarcha } from './gestion/PuestaEnMarcha';
import logo from './img/logo-blanco.png';

interface Vista {
  id: string;
  nombre: string;
  icono?: string;
  /** Además del administrador, que ve todo. */
  roles: Operador['rol'][];
  pantalla: (operador: Operador, ir: (vista: string) => void) => ReactNode;
}
const GRUPOS: { nombre: string; vistas: Vista[] }[] = [
  {
    nombre: 'Negocio',
    vistas: [
      {
        id: 'sapanel',
        nombre: 'Panel del negocio',
        roles: ['comercial'],
        pantalla: (_, ir) => <Panel alVerCuentas={() => ir('sacuentas')} />,
      },
      {
        id: 'sacuentas',
        nombre: 'Boticas suscritas',
        roles: ['comercial', 'soporte'],
        pantalla: ({ rol }) => <Cuentas rol={rol} />,
      },
      {
        id: 'saonboarding',
        nombre: 'Puesta en marcha',
        roles: ['comercial', 'soporte'],
        pantalla: () => <PuestaEnMarcha />,
      },
      {
        id: 'saplanes',
        nombre: 'Planes y módulos',
        roles: ['comercial'],
        pantalla: () => <Planes />,
      },
      { id: 'sacobranza', nombre: 'Cobros', roles: ['comercial'], pantalla: () => <Cobranza /> },
      { id: 'saleads', nombre: 'Contactos', roles: ['comercial'], pantalla: () => <Leads /> },
    ],
  },
  {
    nombre: 'Atención',
    vistas: [
      { id: 'sasoporte', nombre: 'Soporte', roles: ['soporte'], pantalla: () => <Soporte /> },
      {
        id: 'sacomunicados',
        nombre: 'Comunicados',
        roles: ['soporte', 'comercial'],
        pantalla: () => <Comunicados />,
      },
    ],
  },
  {
    nombre: 'Producto',
    vistas: [
      {
        id: 'sacatalogo',
        nombre: 'Catálogo maestro',
        roles: ['catalogo'],
        pantalla: () => <Catalogo />,
      },
    ],
  },
  {
    nombre: 'Administración',
    vistas: [
      {
        id: 'operadores',
        nombre: 'Operadores',
        icono: 'usuarios',
        roles: [],
        pantalla: ({ id }) => <Operadores yo={id} />,
      },
      { id: 'sabitacora', nombre: 'Bitácora', roles: [], pantalla: () => <Bitacora /> },
    ],
  },
];

export function Consola({
  operador,
  alSalir,
}: {
  operador: Operador;
  alSalir: () => Promise<void>;
}) {
  const grupos = GRUPOS.map(({ nombre, vistas }) => ({
    nombre,
    vistas: vistas.filter(
      ({ roles }) => operador.rol === 'administrador' || roles.includes(operador.rol),
    ),
  }));
  const todas = grupos.flatMap(({ vistas }) => vistas);
  const [vista, ir] = useVista(todas.map(({ id }) => id));
  const { ocupado, mensaje, ejecutar } = useAccion();
  return (
    <Marco
      logo={logo}
      grupos={grupos}
      vista={vista}
      alElegir={ir}
      cabecera={
        <>
          <b className="sede-unica">Consola del proveedor</b>
          <div className="quien">
            <div>
              <b>{operador.nombre}</b>
              <span>{ROLES[operador.rol]}</span>
            </div>
            <button className="boton" disabled={ocupado} onClick={() => void ejecutar(alSalir)}>
              Salir
            </button>
          </div>
        </>
      }
    >
      <main className="vista" key={vista}>
        <Falla mensaje={mensaje} />
        {todas.find(({ id }) => id === vista)?.pantalla(operador, ir) ?? (
          <p className="vacio">Tu rol todavía no tiene pantallas en la consola.</p>
        )}
      </main>
    </Marco>
  );
}
