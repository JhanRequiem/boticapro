import { useDatos } from '@boticapro/ui';
import { useState } from 'react';
import { Campo, Falla } from './Campo';

export interface Producto {
  id: string;
  nombre: string;
  laboratorio: string | null;
  presentaciones: { id: string; nombre: string; factor: number; precio: string }[];
}

interface Props {
  elegido?: { nombre: string };
  alElegir: (producto: Producto | undefined) => void;
  etiqueta?: string;
}

/** Escribe, y Enter elige el primero. */
export function BuscarProducto({ elegido, alElegir, etiqueta = 'Producto' }: Props) {
  const [texto, setTexto] = useState('');
  const buscando = !elegido && texto.trim().length >= 2;
  const { datos, falla } = useDatos<{ productos: Producto[] }>(
    buscando ? `productos?buscar=${encodeURIComponent(texto)}` : null,
    200,
  );
  const productos = datos?.productos.slice(0, 8) ?? [];
  const elegir = (producto: Producto) => {
    setTexto('');
    alElegir(producto);
  };

  if (elegido) {
    return (
      <p className="elegido">
        <b>{elegido.nombre}</b>
        <button type="button" className="boton chico" onClick={() => alElegir(undefined)}>
          Cambiar
        </button>
      </p>
    );
  }
  return (
    <>
      <Campo
        etiqueta={etiqueta}
        placeholder="Escribe parte del nombre"
        value={texto}
        alCambiar={setTexto}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (productos[0]) elegir(productos[0]);
        }}
      />
      <Falla mensaje={falla} />
      {buscando && datos && (
        <ul className="opciones compactas">
          {productos.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => elegir(p)}>
                <span>
                  <b>{p.nombre}</b>
                  <small>{p.laboratorio}</small>
                </span>
              </button>
            </li>
          ))}
          {productos.length === 0 && (
            <li className="tenue">No está en tu catálogo. Créalo en «Productos».</li>
          )}
        </ul>
      )}
    </>
  );
}
