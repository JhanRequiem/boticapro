import {
  useId,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export type Tono = 'bien' | 'aviso' | 'mal';

export const Titulo = ({
  children,
  detalle,
  acciones,
}: {
  children: ReactNode;
  detalle?: ReactNode;
  acciones?: ReactNode;
}) => (
  <div className="encabezado">
    <div>
      <h1>{children}</h1>
      {detalle && <p className="tenue">{detalle}</p>}
    </div>
    {acciones && <div className="encabezado-acciones">{acciones}</div>}
  </div>
);

export const Etiqueta = ({ tono, children }: { tono?: Tono; children: ReactNode }) => (
  <span className={`etiqueta ${tono ?? ''}`}>{children}</span>
);

/** Lo que salió bien. Un lector de pantalla lo dice al aparecer. */
export const Aviso = ({ children }: { children?: ReactNode }) =>
  children ? (
    <p className="nota bien" role="status">
      {children}
    </p>
  ) : null;

interface Indicador {
  nombre: string;
  valor: ReactNode;
  nota?: ReactNode;
  tono?: Tono;
}

/** Las cifras de arriba. Una sin valor (el rol no la puede ver) no se muestra. */
export const Indicadores = ({ de }: { de: (Indicador | false | undefined)[] }) => (
  <dl className="indicadores">
    {de
      .filter((i): i is Indicador => !!i && i.valor !== undefined)
      .map(({ nombre, valor, nota, tono }) => (
        <div key={nombre}>
          <dt>{nombre}</dt>
          <dd className={tono}>
            {valor}
            {nota && <small>{nota}</small>}
          </dd>
        </div>
      ))}
  </dl>
);

export interface Columna<T> {
  titulo: ReactNode;
  numero?: boolean;
  celda: (fila: T) => ReactNode;
}

/** Una columna en `false` no va: así se quitan las de costo a quien no las recibe. */
export function Tabla<T>({
  titulo,
  columnas,
  filas,
  clave,
  vacio,
}: {
  titulo?: ReactNode;
  columnas: (Columna<T> | false | undefined)[];
  filas: T[] | undefined;
  clave: (fila: T) => string;
  vacio: ReactNode;
}) {
  const visibles = columnas.filter((c): c is Columna<T> => !!c);
  return (
    <div className="tarjeta ancha con-desborde">
      {titulo && <h2>{titulo}</h2>}
      {!filas ? (
        <p className="tenue">Cargando…</p>
      ) : filas.length === 0 ? (
        <p className="vacio">{vacio}</p>
      ) : (
        <table>
          <thead>
            <tr>
              {visibles.map((c, i) => (
                <th key={i} className={c.numero ? 'numero' : undefined}>
                  {c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={clave(fila)}>
                {visibles.map((c, i) => (
                  <td key={i} className={c.numero ? 'numero' : undefined}>
                    {c.celda(fila)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Barras horizontales para comparar cantidades. `valor` solo da el largo; se lee `texto`. */
export function Barras({
  de,
}: {
  de: { nombre: string; valor: number; texto: string; tono?: Tono }[];
}) {
  const mayor = Math.max(...de.map(({ valor }) => valor), 0) || 1;
  return (
    <ul className="barras">
      {de.map(({ nombre, valor, texto, tono }) => (
        <li key={nombre}>
          <span>{nombre}</span>
          <b>{texto}</b>
          <i className={tono} style={{ width: `${Math.max((valor / mayor) * 100, 0)}%` }} />
        </li>
      ))}
    </ul>
  );
}

/** Columnas en el tiempo. El valor exacto está en `detalle`, para el lector de pantalla y al pasar encima. */
export function Columnas({
  nombre,
  de,
}: {
  nombre: string;
  de: { nombre: string; detalle: string; valor: number; texto?: string; destacada?: boolean }[];
}) {
  const mayor = Math.max(...de.map(({ valor }) => valor), 0) || 1;
  return (
    <ul className="columnas" aria-label={nombre}>
      {de.map((c, i) => (
        <li key={i} title={c.detalle}>
          <span className="oculto">{c.detalle}</span>
          <span aria-hidden="true">
            {c.texto && <b>{c.texto}</b>}
            <i
              className={c.destacada ? 'destacada' : undefined}
              style={{ height: `${Math.max((c.valor / mayor) * 130, 2)}px` }}
            />
            {c.nombre}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface PropsElegir extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  etiqueta: string;
  opciones: { valor: string; nombre: string }[];
  /** Lo que se lee mientras no se elige nada. */
  vacia?: string;
  alCambiar: (valor: string) => void;
}

export function Elegir({ etiqueta, opciones, vacia, alCambiar, ...resto }: PropsElegir) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <select id={id} {...resto} onChange={(e) => alCambiar(e.target.value)}>
        {vacia !== undefined && <option value="">{vacia}</option>}
        {opciones.map(({ valor, nombre }) => (
          <option key={valor} value={valor}>
            {nombre}
          </option>
        ))}
      </select>
    </div>
  );
}

interface PropsArea extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> {
  etiqueta: string;
  alCambiar: (valor: string) => void;
}

export function Area({ etiqueta, alCambiar, ...resto }: PropsArea) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <textarea id={id} rows={3} {...resto} onChange={(e) => alCambiar(e.target.value)} />
    </div>
  );
}

export const Marcar = ({
  children,
  marcado,
  alCambiar,
}: {
  children: ReactNode;
  marcado: boolean;
  alCambiar: (marcado: boolean) => void;
}) => (
  <label className="marcar">
    <input type="checkbox" checked={marcado} onChange={(e) => alCambiar(e.target.checked)} />
    <span>{children}</span>
  </label>
);
