import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  etiqueta: string;
  nota?: ReactNode;
  alCambiar: (valor: string) => void;
}

export function Campo({ etiqueta, nota, alCambiar, ...resto }: Props) {
  const id = useId();
  return (
    <div className="campo">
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
    <p className="nota error" role="alert">
      {mensaje}
    </p>
  ) : null;
