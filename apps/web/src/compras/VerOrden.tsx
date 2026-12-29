import { Etiqueta, useDatos } from '@boticapro/ui';
import { pedir } from '../api';
import { Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { fechaYHora } from '../fechas';
import { costo } from '../inventario/costo';
import { useAccion } from '../useAccion';
import { ESTADOS_ORDEN, type EstadoOrden } from './Compras';

export interface Orden {
  id: string;
  numero: string;
  estado: EstadoOrden;
  creadoEn: string;
  proveedorId: string;
  proveedor: string;
  empresa: string;
  direccion: string;
  items: {
    productoId: string;
    producto: string;
    unidades: number;
    recibidas: number;
    costoEstimado: string | null;
  }[];
  encargos: { numero: string; producto: string; unidades: number }[];
}

export function VerOrden({
  id,
  alCerrar,
  alAnular,
}: {
  id: string;
  alCerrar: () => void;
  alAnular: (mensaje: string) => void;
}) {
  const { datos: orden, falla } = useDatos<Orden>(`ordenes/${id}`);
  const { ocupado, mensaje, ejecutar } = useAccion();
  return (
    <Dialogo ancho titulo={orden ? `Orden ${orden.numero}` : 'Orden'} alCerrar={alCerrar}>
      <Falla mensaje={falla ?? mensaje} />
      {orden && (
        <div className="hoja">
          <h1>Orden de compra {orden.numero}</h1>
          <p>
            <b>{orden.empresa}</b> · entregar en {orden.direccion}
          </p>
          <p>
            Para <b>{orden.proveedor}</b> · {fechaYHora(orden.creadoEn)}{' '}
            <Etiqueta tono={ESTADOS_ORDEN[orden.estado][1]}>
              {ESTADOS_ORDEN[orden.estado][0]}
            </Etiqueta>
          </p>
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th className="numero">Unidades</th>
                <th className="numero">Recibidas</th>
                <th className="numero">Costo estimado</th>
              </tr>
            </thead>
            <tbody>
              {orden.items.map((i) => (
                <tr key={i.productoId}>
                  <td>{i.producto}</td>
                  <td className="numero">{i.unidades}</td>
                  <td className="numero">{i.recibidas}</td>
                  <td className="numero">{i.costoEstimado ? costo(i.costoEstimado) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!orden?.encargos.length && (
        <p className="tenue">
          Incluye los encargos {orden.encargos.map((e) => `${e.numero} (${e.producto})`).join(', ')}
          .
        </p>
      )}
      <div className="acciones">
        {orden?.estado === 'enviada' && (
          <button
            className="boton"
            disabled={ocupado}
            onClick={() =>
              void ejecutar(async () => {
                await pedir('POST', `ordenes/${id}/anular`);
                alAnular(`Orden ${orden.numero} anulada.`);
              })
            }
          >
            Anular orden
          </button>
        )}
        <button className="boton principal" onClick={() => window.print()}>
          Imprimir
        </button>
      </div>
    </Dialogo>
  );
}
