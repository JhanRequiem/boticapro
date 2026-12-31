import { useEffect, useState, type ReactNode } from 'react';
import { Icono, IconoDePantalla } from './Icono';
import { useTema } from './tema';

export interface Grupo {
  nombre: string;
  vistas: { id: string; nombre: string; icono?: string; senal?: ReactNode }[];
}

/**
 * La pantalla abierta va en la dirección (`#compras`): así «atrás» y recargar funcionan. Si no
 * está entre las que puede ver esta persona, se queda en la primera.
 */
export function useVista(ids: string[]): [string, (id: string) => void] {
  const [vista, setVista] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const alCambiar = () => setVista(location.hash.slice(1));
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  return [
    ids.includes(vista) ? vista : ids[0]!,
    (id) => {
      setVista(id);
      if (location.hash.slice(1) !== id) location.hash = id;
    },
  ];
}

interface Props {
  logo: string;
  grupos: Grupo[];
  vista: string;
  alElegir: (vista: string) => void;
  cabecera: ReactNode;
  /** Una franja sobre todo: sesión de soporte, prueba por vencer. */
  franja?: ReactNode;
  children: ReactNode;
}

/** El menú al costado, la cabecera y la pantalla. En un celular, el menú se abre con un botón. */
export function Marco({ logo, grupos, vista, alElegir, cabecera, franja, children }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [oscuro, cambiarTema] = useTema();
  const actual = grupos.flatMap(({ vistas }) => vistas).find(({ id }) => id === vista);
  return (
    <div className={abierto ? 'marco abierto' : 'marco'}>
      <aside className="lado">
        <img src={logo} alt="BoticaPro" />
        <nav aria-label="Pantallas">
          {grupos
            .filter(({ vistas }) => vistas.length > 0)
            .map(({ nombre, vistas }) => (
              <div key={nombre}>
                <p>{nombre}</p>
                {vistas.map(({ id, nombre: cual, icono, senal }) => (
                  <button
                    key={id}
                    aria-current={id === vista ? 'page' : undefined}
                    onClick={() => {
                      setAbierto(false);
                      alElegir(id);
                    }}
                  >
                    <Icono de={icono ?? id} />
                    <span>{cual}</span>
                    {senal}
                  </button>
                ))}
              </div>
            ))}
        </nav>
      </aside>
      <div className="contenido">
        {franja}
        <header className="cabecera">
          <button
            className="boton abre-menu"
            aria-expanded={abierto}
            onClick={() => setAbierto(!abierto)}
          >
            Menú
          </button>
          {cabecera}
          <button
            className="boton cambia-tema"
            aria-label={oscuro ? 'Usar modo claro' : 'Usar modo oscuro'}
            title={oscuro ? 'Usar modo claro' : 'Usar modo oscuro'}
            onClick={cambiarTema}
          >
            <Icono de={oscuro ? 'sol' : 'luna'} />
          </button>
        </header>
        <IconoDePantalla.Provider value={actual?.icono ?? vista}>
          {children}
        </IconoDePantalla.Provider>
      </div>
    </div>
  );
}
