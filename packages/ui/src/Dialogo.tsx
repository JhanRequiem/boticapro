import { useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { Icono, IconoDePantalla } from './Icono';

interface Props {
  titulo: string;
  /** Para qué sirve la ventana, en una línea. */
  detalle?: ReactNode;
  children: ReactNode;
  /** Para tablas y hojas. */
  ancho?: boolean;
  /** Sin esto no se puede cerrar: ni con Escape ni con la equis. */
  alCerrar?: () => void;
}

/**
 * Ventana sobre la pantalla. El navegador encierra el foco y lo devuelve al cerrar. Al abrir
 * lo pondría en la equis: aquí va a lo que lleve `data-foco` o, si nada, al primer campo.
 * (`autoFocus` no sirve: React lo aplica cuando la ventana todavía no se ve.)
 */
export function Dialogo({ titulo, detalle, children, ancho, alCerrar }: Props) {
  const ventana = useRef<HTMLDialogElement>(null);
  const id = useId();
  const icono = useContext(IconoDePantalla);

  useEffect(() => {
    const actual = ventana.current!;
    actual.showModal();
    (
      actual.querySelector<HTMLElement>('[data-foco]') ??
      actual.querySelector<HTMLElement>('input, select')
    )?.focus();
    return () => actual.close();
  }, []);

  return (
    <dialog
      ref={ventana}
      className={ancho ? 'dialogo ancho' : 'dialogo'}
      aria-labelledby={id}
      onCancel={(evento) => {
        evento.preventDefault();
        alCerrar?.();
      }}
    >
      <header>
        {icono && (
          <span className="dialogo-icono">
            <Icono de={icono} />
          </span>
        )}
        <div>
          <h2 id={id}>{titulo}</h2>
          {detalle && <p>{detalle}</p>}
        </div>
        {alCerrar && (
          <button type="button" aria-label="Cerrar" onClick={alCerrar}>
            ×
          </button>
        )}
      </header>
      <div className="dialogo-cuerpo">{children}</div>
    </dialog>
  );
}
