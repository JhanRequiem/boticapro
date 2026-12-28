import logo from './img/logo.png';
import type { Sesion } from './sesion';
import { useAccion } from './useAccion';

const ROLES: Record<string, string> = {
  cajero: 'Cajero',
  quimico_farmaceutico: 'Químico farmacéutico',
  director_tecnico: 'Director técnico',
  administrador: 'Administrador',
  dueno: 'Dueño',
};

interface Props {
  sesion: Sesion;
  alElegirSede: (sedeId: string) => Promise<void>;
  alSalir: () => Promise<void>;
}

export function Inicio({ sesion, alElegirSede, alSalir }: Props) {
  const { usuario, empresa, sedes, sedeId } = sesion;
  const { ocupado, mensaje, ejecutar } = useAccion();
  const sede = sedes.find(({ id }) => id === sedeId)?.nombre;
  // «QF. Rosa Mendoza» → Rosa, Mendoza
  const nombres = usuario.nombre.replace(/^QF\.\s*/, '').split(/\s+/);

  return (
    <>
      <header className="cabecera">
        <img src={logo} alt="BoticaPro" />
        {sedes.length > 1 ? (
          <select
            aria-label="Sede activa"
            value={sedeId ?? ''}
            disabled={ocupado}
            onChange={(e) => void ejecutar(() => alElegirSede(e.target.value))}
          >
            {sedes.map(({ id, nombre }) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </select>
        ) : (
          <b className="sede-unica">{sede}</b>
        )}
        <div className="quien">
          <div>
            <b>{usuario.nombre}</b>
            <span>{ROLES[usuario.rol] ?? usuario.rol}</span>
          </div>
          <span className="iniciales" aria-hidden="true">
            {nombres
              .slice(0, 2)
              .map((nombre) => nombre[0])
              .join('')}
          </span>
          <button className="boton" disabled={ocupado} onClick={() => void ejecutar(alSalir)}>
            Salir
          </button>
        </div>
      </header>
      <main className="vista">
        {mensaje && (
          <p className="nota error" role="alert">
            {mensaje}
          </p>
        )}
        <h1>Hola, {nombres[0]}</h1>
        <p className="tenue">{empresa}</p>
        <section className="tarjeta">
          <h2>Lo que viene</h2>
          <p>El catálogo y el punto de venta aparecerán aquí a medida que estén listos.</p>
        </section>
      </main>
    </>
  );
}
