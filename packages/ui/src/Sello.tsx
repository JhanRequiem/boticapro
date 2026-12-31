/** Legibles con letra blanca. */
const COLORES = [
  '#0b7f7f',
  '#a63a50',
  '#b3591c',
  '#7a5c10',
  '#2f7a45',
  '#6a4bb0',
  '#1f5fa8',
  '#8a3f8f',
  '#3f5b73',
];

/**
 * Las iniciales en un cuadro de color, para reconocer la fila de un vistazo. Con `grupo`, los que
 * lo comparten van del mismo color: un genérico y su marca, por principio activo.
 */
export function Sello({
  nombre,
  grupo,
  redondo,
}: {
  nombre: string;
  grupo?: string | null;
  redondo?: boolean;
}) {
  const palabras = nombre.match(/\p{L}{3,}/gu) ?? [nombre];
  const letras = palabras[1] ? palabras[0]![0]! + palabras[1][0]! : palabras[0]!.slice(0, 2);
  let suma = 7;
  for (const letra of (grupo || nombre).toLowerCase())
    suma = (suma * 31 + letra.charCodeAt(0)) >>> 0;
  return (
    <span
      className={redondo ? 'sello redondo' : 'sello'}
      style={{ background: COLORES[suma % COLORES.length] }}
      aria-hidden="true"
    >
      {letras.toUpperCase()}
    </span>
  );
}
