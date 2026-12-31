import {
  Etiqueta,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  coincide,
  Elegir,
  Filtros,
  useFiltros,
} from '@boticapro/ui';
import { Falla } from '../Campo';

export interface Cobertura {
  principioActivo: string;
  genericos: number;
  marca: number;
  cobertura: string;
  faltan: number;
  opciones?: { id: string; nombre: string }[];
}

export const porciento = (cobertura: string) =>
  `${(Number(cobertura) * 100).toFixed(1).replace(/\.0$/, '')} %`;

export function Genericos({ alPedir }: { alPedir: () => void }) {
  const { datos, falla } = useDatos<{ principios: Cobertura[] }>('genericos');
  const lista = datos?.principios;
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', cumple: '' });
  const visibles = lista?.filter(
    (p) =>
      (!filtros.cumple || (p.faltan === 0) === (filtros.cumple === 'si')) &&
      coincide(filtros.buscar, p.principioActivo),
  );
  const cumplen = lista?.filter((p) => p.faltan === 0).length ?? 0;
  return (
    <>
      <Titulo
        detalle="De cada principio activo del listado que ofreces en marca, el genérico debe cubrir al menos el 30 % de tus unidades."
        acciones={
          cumplen < (lista?.length ?? 0) && (
            <button className="boton principal" onClick={alPedir}>
              Pedir a la droguería
            </button>
          )
        }
      >
        Stock mínimo de genéricos
      </Titulo>
      <Falla mensaje={falla} />
      {lista && (
        <Indicadores
          de={[
            {
              nombre: 'Principios activos evaluados',
              valor: lista.length,
              nota: 'Los que ofreces en marca',
              icono: 'genericos',
            },
            {
              nombre: 'Cumplen el 30 %',
              valor: cumplen,
              tono: cumplen === lista.length ? 'bien' : undefined,
              nota: 'Tienen genérico suficiente',
              icono: 'listo',
            },
            {
              nombre: 'No cumplen',
              valor: lista.length - cumplen,
              tono: cumplen < lista.length ? 'mal' : 'bien',
              nota: 'Hay que comprar genérico',
              icono: 'alerta',
            },
          ]}
        />
      )}
      <Filtros
        etiqueta="Principio activo"
        ejemplo="Ej. amoxicilina"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[visibles?.length, 'principio activo', 'principios activos']}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Estado"
          vacia="Todos"
          value={filtros.cumple}
          alCambiar={(cumple) => poner({ cumple })}
          opciones={[
            { valor: 'no', nombre: 'No cumplen' },
            { valor: 'si', nombre: 'Cumplen' },
          ]}
        />
      </Filtros>
      <Tabla
        titulo="Cobertura por principio activo"
        tono={(p) => (p.faltan ? 'mal' : undefined)}
        filas={visibles}
        clave={(p) => p.principioActivo}
        vacio={
          hay
            ? 'Ningún principio activo coincide. Cambia o limpia los filtros.'
            : 'No ofreces en marca ningún principio activo del listado: no hay nada que cubrir.'
        }
        columnas={[
          { titulo: 'Principio activo', celda: (p) => <b>{p.principioActivo}</b> },
          { titulo: 'Marca', numero: true, celda: (p) => p.marca },
          { titulo: 'Genérico', numero: true, celda: (p) => p.genericos },
          {
            titulo: 'Cobertura',
            celda: (p) => (
              <span className="medidor">
                {porciento(p.cobertura)}
                <i>
                  <i
                    className={p.faltan ? 'mal' : ''}
                    style={{ width: `${Math.min(Number(p.cobertura) * 100, 100)}%` }}
                  />
                </i>
              </span>
            ),
          },
          {
            titulo: 'Falta comprar',
            celda: (p) =>
              p.faltan ? (
                <>
                  <b>{p.faltan} unidades</b>
                  <small className="tenue">
                    {p.opciones?.map(({ nombre }) => nombre).join(', ') ||
                      'Primero agrega un genérico a tu catálogo'}
                  </small>
                </>
              ) : (
                '—'
              ),
          },
          {
            titulo: 'Estado',
            celda: (p) => (
              <Etiqueta tono={p.faltan ? 'mal' : 'bien'}>
                {p.faltan ? 'No cumple' : 'Cumple'}
              </Etiqueta>
            ),
          },
        ]}
      />
      <p className="tenue">
        Se mide sobre las unidades en estante que no están vencidas. El DS 020-2024-SA exceptúa a
        las microempresas: confirma con tu contador si la tuya lo es.
      </p>
    </>
  );
}
