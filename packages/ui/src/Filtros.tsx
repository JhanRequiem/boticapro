import { useState, type ReactNode } from 'react';
import { Campo } from './Campo';
import { Icono } from './Icono';

/**
 * Lo elegido en los filtros de una lista. `hay` dice si alguno está puesto y `limpiar` los
 * devuelve a como empezaron.
 */
export function useFiltros<T extends Record<string, string>>(inicial: T) {
  const [filtros, setFiltros] = useState(inicial);
  const [primero] = useState(inicial);
  return {
    filtros,
    poner: (cambios: Partial<T>) => setFiltros((antes) => ({ ...antes, ...cambios })),
    limpiar: () => setFiltros(primero),
    hay: Object.keys(primero).some((campo) => filtros[campo] !== primero[campo]),
  };
}

/** `lotes?buscar=para&vence=vencidos`: `buscar` va siempre; los demás, solo si están puestos. */
export function conFiltros(ruta: string, { buscar = '', ...otros }: Record<string, string>) {
  const partes = Object.entries(otros).filter(([, valor]) => valor);
  return [
    `${ruta}?buscar=${encodeURIComponent(buscar)}`,
    ...partes.map(([campo, valor]) => `${campo}=${encodeURIComponent(valor)}`),
  ].join('&');
}

const llano = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Cada palabra buscada está en alguno de los textos, sin fijarse en tildes ni mayúsculas. */
export function coincide(buscado: string, ...textos: (string | null | undefined)[]) {
  const donde = llano(textos.filter(Boolean).join(' '));
  return llano(buscado)
    .split(/\s+/)
    .every((palabra) => donde.includes(palabra));
}

interface Props {
  /** Qué se puede escribir: «Producto o número de lote». */
  etiqueta: string;
  ejemplo?: string;
  texto: string;
  alBuscar: (texto: string) => void;
  /** Cuántas filas quedaron, y cómo se llaman: `[3, 'lote', 'lotes']`. */
  hallados?: [cuantos: number | undefined, uno: string, varios: string];
  /** La lista viene cortada: hay más de las que se muestran. */
  hayMas?: boolean;
  hay: boolean;
  alLimpiar: () => void;
  /** Los demás filtros: `Elegir`, fechas. */
  children?: ReactNode;
}

/** El recuadro para encontrar un registro: qué se busca, con qué se acorta y cuántos quedaron. */
export function Filtros({
  etiqueta,
  ejemplo,
  texto,
  alBuscar,
  hallados,
  hayMas,
  hay,
  alLimpiar,
  children,
}: Props) {
  const [cuantos, uno, varios] = hallados ?? [];
  return (
    <section className="buscador" aria-label="Buscar y filtrar">
      <header>
        <Icono de="buscar" />
        <h2>Buscar y filtrar</h2>
        {cuantos !== undefined && (
          <span className="buscador-cuantos" aria-live="polite">
            {hayMas
              ? `Se muestran los primeros ${cuantos}`
              : `${cuantos} ${cuantos === 1 ? uno : varios}`}
          </span>
        )}
        {hay && (
          <button type="button" className="boton chico" onClick={alLimpiar}>
            Limpiar filtros
          </button>
        )}
      </header>
      <div className="buscador-campos">
        <Campo
          etiqueta={etiqueta}
          placeholder={ejemplo}
          type="search"
          value={texto}
          alCambiar={alBuscar}
        />
        {children}
      </div>
    </section>
  );
}
