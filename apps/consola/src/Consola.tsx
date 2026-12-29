import { Falla, Marco, useAccion, useVista } from '@boticapro/ui';
import type { ReactNode } from 'react';
import type { Operador } from './App';
import { Catalogo } from './catalogo/Catalogo';
import logo from './img/logo-blanco.png';

export const ROLES: Record<Operador['rol'], string> = {
  administrador: 'Administración',
  soporte: 'Soporte',
  comercial: 'Comercial',
  catalogo: 'Catálogo',
};

interface Vista {
  id: string;
  nombre: string;
  /** Además del administrador, que ve todo. */
  roles: Operador['rol'][];
  pantalla: () => ReactNode;
}
const GRUPOS: { nombre: string; vistas: Vista[] }[] = [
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
        {todas.find(({ id }) => id === vista)?.pantalla() ?? (
          <p className="vacio">Tu rol todavía no tiene pantallas en la consola.</p>
        )}
      </main>
    </Marco>
  );
}
