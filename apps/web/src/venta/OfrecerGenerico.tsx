import { Dialogo } from '../Dialogo';
import { soles } from '../dinero';
import type { Equivalente, Opcion } from './venta';

interface Props {
  marca: Opcion;
  equivalente: Equivalente;
  alCerrar: () => void;
  alCambiar: () => void;
}

/** Informa el ahorro por las mismas unidades; decide el paciente (RN-VEN-03). */
export function OfrecerGenerico({ marca, equivalente: e, alCerrar, alCambiar }: Props) {
  return (
    <Dialogo titulo="Hay un genérico equivalente" alCerrar={alCerrar}>
      <p>
        {marca.producto.nombre}, {marca.presentacion.nombre}: <b>{soles(e.precioMarca)}</b>
      </p>
      <p>
        {e.producto}, {e.cantidad > 1 ? `${e.cantidad} × ${e.presentacion}` : e.presentacion}:{' '}
        <b>{soles(e.precio)}</b>
      </p>
      <p className="nota bien">
        El cliente ahorra {soles(e.ahorro)} por las mismas {marca.presentacion.factor} unidades. La
        decisión es suya.
      </p>
      <div className="acciones">
        <button className="boton" data-foco onClick={alCerrar}>
          Mantener la marca
        </button>
        <button className="boton principal" onClick={alCambiar}>
          Cambiar al genérico
        </button>
      </div>
    </Dialogo>
  );
}
