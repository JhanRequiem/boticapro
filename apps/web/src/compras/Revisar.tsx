import { Elegir, Etiqueta, useDatos } from '@boticapro/ui';
import { useState } from 'react';
import { pedir } from '../api';
import { BuscarProducto, type Producto } from '../BuscarProducto';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { dia } from '../fechas';
import { costo } from '../inventario/costo';
import { useAccion } from '../useAccion';
import { avisoDeEncargos, type Llegaron } from './Compras';

interface Item {
  id: string;
  descripcion: string;
  productoId: string | null;
  producto: string | null;
  lote: string | null;
  vencimiento: string | null;
  unidades: number | null;
  costoUnitario: string | null;
  cantidadFacturada: number | null;
  costoFacturado: string | null;
  loteId: string | null;
  motivo?: string | null;
}
interface Recepcion {
  id: string;
  documento: string;
  proveedor: string;
  items: Item[];
}

/** Una factura importada: se completa lo que falta y entra solo lo que está completo (CA-20). */
export function Revisar({
  id,
  alCerrar,
  alConfirmar,
}: {
  id: string;
  alCerrar: () => void;
  alConfirmar: (mensaje: string) => void;
}) {
  const { datos, falla, recargar } = useDatos<Recepcion>(`recepciones/${id}`);
  const [motivos, setMotivos] = useState<Record<string, string | null>>({});
  const [editando, setEditando] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const pendientes = datos?.items.filter((i) => !i.loteId) ?? [];

  const confirmar = () =>
    void ejecutar(async () => {
      const r = await pedir<Recepcion & Llegaron & { ingresadas: number }>(
        'POST',
        `recepciones/${id}/confirmar`,
      );
      const faltan = r.items.filter((i) => !i.loteId).length;
      if (r.ingresadas > 0) {
        return alConfirmar(
          `${r.documento}: ${r.ingresadas === 1 ? 'entró 1 línea' : `entraron ${r.ingresadas} líneas`} al inventario${faltan ? ` y ${faltan} ${faltan === 1 ? 'sigue' : 'siguen'} en revisión` : ''}.${avisoDeEncargos(r)}`,
        );
      }
      setMotivos(Object.fromEntries(r.items.map((i) => [i.id, i.motivo ?? null])));
    });

  return (
    <Dialogo
      ancho
      titulo={datos ? `${datos.proveedor} · ${datos.documento}` : 'Recepción'}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <Falla mensaje={falla ?? mensaje} />
      {pendientes.length > 0 && (
        <p className="tenue">
          Compara con lo que llegó. Lo que no tenga producto, lote o vencimiento se queda aquí y no
          entra al inventario.
        </p>
      )}
      <ul className="lista">
        {datos?.items.map((i) => (
          <li key={i.id} className="bloque-linea">
            <div className="titulo">
              <span>
                <b>{i.producto ?? i.descripcion}</b>
                {i.producto && <small className="tenue">En la factura: {i.descripcion}</small>}
                <small className="tenue">
                  Lote {i.lote ?? '¿?'} · vence {i.vencimiento ? dia(i.vencimiento) : '¿?'} ·{' '}
                  {i.unidades ?? '¿?'} unidades
                  {i.costoUnitario && ` a ${costo(i.costoUnitario)}`}
                  {i.cantidadFacturada && i.costoFacturado
                    ? ` · facturaron ${i.cantidadFacturada} a ${costo(i.costoFacturado)}`
                    : ''}
                </small>
              </span>
              {i.loteId ? (
                <Etiqueta tono="bien">En inventario</Etiqueta>
              ) : (
                <span className="fila-acciones">
                  {!(i.productoId && i.lote && i.vencimiento) && (
                    <Etiqueta tono="aviso">Falta algo</Etiqueta>
                  )}
                  <button className="boton chico" onClick={() => setEditando(i.id)}>
                    Completar
                  </button>
                </span>
              )}
            </div>
            <Falla mensaje={motivos[i.id] ?? undefined} />
            {editando === i.id && (
              <Completar
                recepcionId={id}
                item={i}
                alGuardar={() => {
                  setEditando(undefined);
                  setMotivos({});
                  recargar();
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {pendientes.length > 0 && (
        <div className="acciones">
          <button className="boton principal" disabled={ocupado} onClick={confirmar}>
            Ingresar lo completo
          </button>
        </div>
      )}
    </Dialogo>
  );
}

function Completar({
  recepcionId,
  item,
  alGuardar,
}: {
  recepcionId: string;
  item: Item;
  alGuardar: () => void;
}) {
  const [elegido, setElegido] = useState<{ id: string; nombre: string } | undefined>(
    item.productoId ? { id: item.productoId, nombre: item.producto! } : undefined,
  );
  const { datos: producto } = useDatos<Producto>(elegido ? `productos/${elegido.id}` : null);
  const antes =
    item.unidades && item.cantidadFacturada ? String(item.unidades / item.cantidadFacturada) : '';
  const [factor, setFactor] = useState(antes);
  const [lote, setLote] = useState(item.lote ?? '');
  const [vencimiento, setVencimiento] = useState(item.vencimiento ?? '');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();

  const guardar = () => {
    if (!elegido) return setMensaje('Elige qué producto de tu catálogo es');
    if (item.cantidadFacturada && !factor) return setMensaje('Elige qué presentación facturaron');
    void ejecutar(async () => {
      await pedir('PUT', `recepciones/${recepcionId}/items/${item.id}`, {
        productoId: elegido.id,
        factor: Number(factor || 1),
        lote,
        vencimiento,
      });
      alGuardar();
    });
  };

  return (
    <div className="linea-editable">
      <BuscarProducto
        etiqueta="¿Qué producto de tu catálogo es?"
        elegido={elegido}
        alElegir={(p) => {
          setElegido(p);
          setFactor('');
        }}
      />
      <div className="dos-columnas">
        {!!item.cantidadFacturada && elegido && (
          <Elegir
            etiqueta={`¿Qué son las ${item.cantidadFacturada} que facturaron?`}
            vacia="Elige la presentación"
            value={factor}
            alCambiar={setFactor}
            opciones={[
              ...new Map(
                producto?.presentaciones.map((p) => [
                  String(p.factor),
                  { valor: String(p.factor), nombre: `${p.nombre} (${p.factor} unidades)` },
                ]),
              ).values(),
            ]}
          />
        )}
        <Campo etiqueta="Lote" value={lote} alCambiar={setLote} />
        <Campo
          etiqueta="Vencimiento"
          type="date"
          nota="Cópialo del envase."
          value={vencimiento}
          alCambiar={setVencimiento}
        />
      </div>
      <Falla mensaje={mensaje} />
      <div className="acciones">
        <button className="boton principal" disabled={ocupado} onClick={guardar}>
          Guardar línea
        </button>
      </div>
    </div>
  );
}
