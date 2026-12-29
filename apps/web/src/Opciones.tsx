import { useEffect, useRef } from 'react';

interface Props {
  titulo: string;
  detalle: string;
  opciones: { id: string; nombre: string; nota?: string }[];
  ocupado: boolean;
  alElegir: (id: string) => void;
}

/** Una pregunta de una sola respuesta: al pulsar la opción se sigue, sin botón aparte. */
export function Opciones({ titulo, detalle, opciones, ocupado, alElegir }: Props) {
  const encabezado = useRef<HTMLHeadingElement>(null);
  // Quien usa teclado o lector de pantalla se entera de que cambió la pregunta. No se
  // enfoca la primera opción: un Enter de más elegiría por la persona.
  useEffect(() => encabezado.current?.focus(), []);

  return (
    <>
      <h1 ref={encabezado} tabIndex={-1}>
        {titulo}
      </h1>
      <p className="tenue">{detalle}</p>
      <ul className="opciones">
        {opciones.map(({ id, nombre, nota }) => (
          <li key={id}>
            <button disabled={ocupado} onClick={() => alElegir(id)}>
              <span>
                <b>{nombre}</b>
                {nota && <small>{nota}</small>}
              </span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m9 5 7 7-7 7" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
