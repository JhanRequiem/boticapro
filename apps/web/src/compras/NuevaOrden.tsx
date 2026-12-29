import { Elegir, useDatos } from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { BuscarProducto } from '../BuscarProducto';
import { Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { costo, sinCeros } from '../inventario/costo';
import { useAccion } from '../useAccion';
import type { Proveedor } from './Proveedores';

interface Sugerencia {
  productoId: string;
  producto: string;
  stock: number;
  enCamino: number;
  vendido: number;
  encargado: number;
  sugerido: number;
  proveedorId: string | null;
  proveedor: string | null;
  costoUnitario: string | null;
}
interface Linea {
  productoId: string;
  producto: string;
  unidades: string;
  costo: string;
}

/** Parte de lo que conviene pedir (RN-COM-02): se quita, se cambia o se agrega antes de guardar. */
export function NuevaOrden({
  proveedores,
  alCerrar,
  alCrear,
}: {
  proveedores: Proveedor[];
  alCerrar: () => void;
  alCrear: (mensaje: string) => void;
}) {
  const { datos, falla } = useDatos<{ sugerencias: Sugerencia[] }>('ordenes/sugerencia');
  const [proveedorId, setProveedorId] = useState(
    proveedores.length === 1 ? proveedores[0]!.id : '',
  );
  const [lineas, setLineas] = useState<Linea[]>([]);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const esta = (id: string) => lineas.some((l) => l.productoId === id);
  const agregar = (l: Linea) => !esta(l.productoId) && setLineas((antes) => [...antes, l]);
  const cambiar = (id: string, cambios: Partial<Linea>) =>
    setLineas((antes) => antes.map((l) => (l.productoId === id ? { ...l, ...cambios } : l)));
  const pendientes = datos?.sugerencias.filter((s) => !esta(s.productoId)) ?? [];
  const deSugerencia = (s: Sugerencia): Linea => ({
    productoId: s.productoId,
    producto: s.producto,
    unidades: String(s.sugerido),
    costo: sinCeros(s.costoUnitario),
  });

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      const { numero } = await pedir<{ numero: string }>('POST', 'ordenes', {
        proveedorId,
        items: lineas.map((l) => ({
          productoId: l.productoId,
          unidades: Number(l.unidades),
          costoEstimado: l.costo.trim().replace(',', '.') || null,
        })),
      });
      alCrear(`Orden ${numero} creada.`);
    });
  }

  return (
    <Dialogo ancho titulo="Nueva orden de compra" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Elegir
          etiqueta="Proveedor"
          vacia="Elige uno"
          value={proveedorId}
          alCambiar={setProveedorId}
          opciones={proveedores.map((p) => ({ valor: p.id, nombre: p.razonSocial }))}
        />
        <Falla mensaje={falla} />
        {pendientes.length > 0 && (
          <section>
            <div className="titulo">
              <h3>Conviene pedir</h3>
              <button
                type="button"
                className="boton chico"
                onClick={() => pendientes.forEach((s) => agregar(deSugerencia(s)))}
              >
                Agregar todo
              </button>
            </div>
            <ul className="lista">
              {pendientes.map((s) => (
                <li key={s.productoId}>
                  <span>
                    <b>{s.producto}</b>
                    <small className="tenue">{porQue(s)}</small>
                  </span>
                  <button
                    type="button"
                    className="boton chico"
                    onClick={() => agregar(deSugerencia(s))}
                  >
                    Agregar {s.sugerido}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <BuscarProducto
          etiqueta="Agregar otro producto"
          alElegir={(p) =>
            p && agregar({ productoId: p.id, producto: p.nombre, unidades: '', costo: '' })
          }
        />
        {lineas.length > 0 && (
          <div className="con-desborde">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Unidades</th>
                  <th>Costo por unidad</th>
                  <th>
                    <span className="oculto">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lineas.map((l) => (
                  <tr key={l.productoId}>
                    <td>{l.producto}</td>
                    <td>
                      <input
                        className="corto"
                        inputMode="numeric"
                        aria-label={`Unidades de ${l.producto}`}
                        value={l.unidades}
                        onChange={(e) => cambiar(l.productoId, { unidades: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="corto"
                        inputMode="decimal"
                        aria-label={`Costo de ${l.producto}`}
                        value={l.costo}
                        onChange={(e) => cambiar(l.productoId, { costo: e.target.value })}
                      />
                    </td>
                    <td className="numero">
                      <button
                        type="button"
                        className="boton chico"
                        aria-label={`Quitar ${l.producto}`}
                        onClick={() => setLineas(lineas.filter((x) => x !== l))}
                      >
                        Quitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado || lineas.length === 0}>
            Crear orden
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

const porQue = (s: Sugerencia) =>
  [
    `Hay ${s.stock}`,
    s.enCamino > 0 && `vienen ${s.enCamino}`,
    s.vendido > 0 && `se vendieron ${s.vendido} en 30 días`,
    s.encargado > 0 && `encargados ${s.encargado}`,
    s.proveedor && `más barato: ${s.proveedor} a ${costo(s.costoUnitario!)}`,
  ]
    .filter(Boolean)
    .join(' · ');
