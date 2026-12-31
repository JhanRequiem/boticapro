import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  etiqueta: string;
  nota?: ReactNode;
  /** Lo marca con un asterisco. Quien lo exige es la API. */
  obligatorio?: boolean;
  alCambiar: (valor: string) => void;
}

/** En una ventana larga el error queda bajo los botones: hay que traerlo a la vista. */
function alVer(parrafo: HTMLElement | null) {
  // jsdom no lo tiene.
  parrafo?.scrollIntoView?.({ block: 'nearest' });
}

export function Campo({ etiqueta, nota, obligatorio, alCambiar, ...resto }: Props) {
  const id = useId();
  return (
    <div className={obligatorio ? 'campo obligatorio' : 'campo'}>
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        autoComplete="off"
        aria-describedby={nota ? `${id}-nota` : undefined}
        {...resto}
        onChange={(evento) => alCambiar(evento.target.value)}
      />
      {nota && (
        <small id={`${id}-nota`} className="tenue">
          {nota}
        </small>
      )}
    </div>
  );
}

export const Falla = ({ mensaje }: { mensaje?: string }) =>
  mensaje ? (
    <p ref={alVer} className="nota error" role="alert">
      {mensaje}
    </p>
  ) : null;
