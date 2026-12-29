import { fechaYHora } from '../fechas';

export interface Establecimiento {
  razonSocial: string;
  ruc: string;
  sede: string;
  direccion: string;
  directorTecnico: string | null;
}

/** El encabezado de lo que se imprime para una inspección. */
export function Membrete({ titulo, de }: { titulo: string; de: Establecimiento }) {
  return (
    <header className="membrete">
      <h1>{titulo}</h1>
      <p>
        <b>{de.razonSocial}</b> · RUC {de.ruc}
        <br />
        {de.sede}, {de.direccion}
        <br />
        Director técnico: {de.directorTecnico ?? 'sin registrar'} · Generado el{' '}
        {fechaYHora(new Date().toISOString())}
      </p>
    </header>
  );
}

export const Firmas = ({ de }: { de: Establecimiento }) => (
  <div className="firmas">
    <span>{de.directorTecnico ?? 'Director técnico'}</span>
    <span>Sello del establecimiento</span>
  </div>
);
