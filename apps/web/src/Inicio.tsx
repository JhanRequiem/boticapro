import { useEffect, useState } from 'react';
import { Caja } from './caja/Caja';
import { Comprobantes } from './comprobantes/Comprobantes';
import logo from './img/logo.png';
import { Inventario } from './inventario/Inventario';
import { puedeVerInventario } from './permisos';
import type { Sesion } from './sesion';
import { useAccion } from './useAccion';
import { useVenta } from './venta/useVenta';
import { Venta } from './venta/PuntoDeVenta';

const VISTAS = {
  inicio: ['Inicio', ''],
  venta: ['Venta', 'Busca, agrega y cobra.'],
  comprobantes: ['Comprobantes', 'Boletas y facturas de esta sede: ver, imprimir o anular.'],
  caja: ['Caja', 'Abre y cierra el turno, y registra salidas de efectivo.'],
  inventario: ['Inventario', 'Lotes, vencimientos e ingreso de mercadería.'],
} as const;
type Vista = keyof typeof VISTAS;

const ROLES: Record<string, string> = {
  cajero: 'Cajero',
  quimico_farmaceutico: 'Químico farmacéutico',
  director_tecnico: 'Director técnico',
  administrador: 'Administrador',
  dueno: 'Dueño',
};

interface Props {
  sesion: Sesion;
  alElegirSede: (sedeId: string, ventaEnCurso?: boolean) => Promise<void>;
  alSalir: () => Promise<void>;
}

export function Inicio({ sesion, alElegirSede, alSalir }: Props) {
  const { usuario, empresa, sedes, sedeId } = sesion;
  const { ocupado, mensaje, ejecutar } = useAccion();
  const sede = sedes.find(({ id }) => id === sedeId)?.nombre;
  const [vista, setVista] = useState<Vista>('inicio');
  // Vive aquí para no perderla al mirar otra pantalla.
  const venta = useVenta();
  const ventaEnCurso = venta.lineas.length > 0;
  const vistas = (Object.keys(VISTAS) as Vista[]).filter(
    (cual) => cual !== 'inventario' || puedeVerInventario(usuario.rol),
  );

  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent) => {
      if (evento.key !== 'F4' || evento.altKey) return; // Alt + F4 cierra el navegador
      evento.preventDefault();
      if (puedeVerInventario(usuario.rol) && !document.querySelector('dialog[open]')) {
        setVista('inventario');
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [usuario.rol]);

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
            onChange={(e) => void ejecutar(() => alElegirSede(e.target.value, ventaEnCurso))}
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
      <nav className="menu" aria-label="Pantallas">
        {vistas.map((cual) => (
          <button
            key={cual}
            aria-current={cual === vista ? 'page' : undefined}
            onClick={() => setVista(cual)}
          >
            {VISTAS[cual][0]}
            {cual === 'venta' && ventaEnCurso && vista !== 'venta' && (
              <span className="etiqueta aviso">En curso</span>
            )}
          </button>
        ))}
      </nav>
      {/* La sede en la clave: al cambiarla, cada pantalla vuelve a leer lo suyo. */}
      <main className="vista" key={sedeId}>
        {mensaje && (
          <p className="nota error" role="alert">
            {mensaje}
          </p>
        )}
        {vista === 'inicio' && (
          <>
            <h1>Hola, {nombres[0]}</h1>
            <p className="tenue">{empresa}</p>
            <ul className="opciones accesos">
              {vistas
                .filter((cual) => cual !== 'inicio')
                .map((cual) => (
                  <li key={cual}>
                    <button onClick={() => setVista(cual)}>
                      <span>
                        <b>{VISTAS[cual][0]}</b>
                        <small>{VISTAS[cual][1]}</small>
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
        {vista === 'venta' && <Venta rol={usuario.rol} sedeId={sedeId!} venta={venta} />}
        {vista === 'comprobantes' && <Comprobantes />}
        {vista === 'caja' && <Caja rol={usuario.rol} ventaEnCurso={ventaEnCurso} />}
        {vista === 'inventario' && <Inventario rol={usuario.rol} />}
      </main>
    </>
  );
}
