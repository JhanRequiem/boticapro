import { Elegir, useDatos } from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { BuscarProducto } from '../BuscarProducto';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { sinCeros } from '../inventario/costo';
import { useAccion } from '../useAccion';
import { avisoDeEncargos, type Llegaron } from './Compras';
import type { Proveedor } from './Proveedores';
import type { Orden } from './VerOrden';

interface Linea {
  clave: string;
  productoId: string;
  producto: string;
  lote: string;
  vencimiento: string;
  cantidad: string;
  costo: string;
}

interface Props {
  proveedores: Proveedor[];
  proveedorId?: string;
  ordenId?: string;
  alCerrar: () => void;
  alRecibir: (mensaje: string) => void;
}

/** Con orden, primero la lee: sus productos ya vienen puestos, pero nunca el lote ni el vencimiento. */
export function Recibir(props: Props) {
  const { datos: orden, falla } = useDatos<Orden>(
    props.ordenId ? `ordenes/${props.ordenId}` : null,
  );
  if (props.ordenId && !orden) {
    return (
      <Dialogo titulo="Recibir mercadería" alCerrar={props.alCerrar}>
        <Falla mensaje={falla} />
        <p className="tenue">Leyendo la orden…</p>
      </Dialogo>
    );
  }
  return <Formulario {...props} orden={orden} />;
}

const nueva = (productoId: string, producto: string, cantidad = '', costo = ''): Linea => ({
  clave: crypto.randomUUID(),
  productoId,
  producto,
  lote: '',
  vencimiento: '',
  cantidad,
  costo,
});

function Formulario({
  proveedores,
  orden,
  alCerrar,
  alRecibir,
  ...props
}: Props & { orden?: Orden }) {
  const [proveedorId, setProveedorId] = useState(
    props.proveedorId ?? (proveedores.length === 1 ? proveedores[0]!.id : ''),
  );
  const [d, setD] = useState({ documento: '', total: '', emitidaEl: '' });
  const [lineas, setLineas] = useState<Linea[]>(() =>
    (orden?.items ?? [])
      .filter((i) => i.recibidas < i.unidades)
      .map((i) =>
        nueva(
          i.productoId,
          i.producto,
          String(i.unidades - i.recibidas),
          sinCeros(i.costoEstimado),
        ),
      ),
  );
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (clave: string, cambios: Partial<Linea>) =>
    setLineas(lineas.map((l) => (l.clave === clave ? { ...l, ...cambios } : l)));

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      const respuesta = await pedir<Llegaron & { documento: string }>('POST', 'recepciones', {
        proveedorId,
        ordenId: orden?.id,
        documento: d.documento,
        total: d.total.trim().replace(',', '.'),
        emitidaEl: d.emitidaEl,
        items: lineas.map((l) => ({
          productoId: l.productoId,
          lote: l.lote,
          vencimiento: l.vencimiento,
          cantidad: Number(l.cantidad),
          costoUnitario: l.costo.trim().replace(',', '.'),
        })),
      });
      alRecibir(`${respuesta.documento} entró al inventario.${avisoDeEncargos(respuesta)}`);
    });
  }

  return (
    <Dialogo
      ancho
      titulo={orden ? `Recibir ${orden.numero}` : 'Recibir mercadería'}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <div className="dos-columnas">
          {orden ? (
            <p className="elegido">
              <b>{orden.proveedor}</b>
            </p>
          ) : (
            <Elegir
              etiqueta="Proveedor"
              vacia="Elige uno"
              value={proveedorId}
              alCambiar={setProveedorId}
              opciones={proveedores.map((p) => ({ valor: p.id, nombre: p.razonSocial }))}
            />
          )}
          <Campo
            etiqueta="Número de factura o guía"
            placeholder="F001-0001234"
            value={d.documento}
            alCambiar={(documento) => setD({ ...d, documento })}
          />
          <Campo
            etiqueta="Total de la factura (S/)"
            inputMode="decimal"
            nota="Con el total, entra a cuentas por pagar. Vacío si es una guía."
            value={d.total}
            alCambiar={(total) => setD({ ...d, total })}
          />
          <Campo
            etiqueta="Fecha de la factura"
            type="date"
            value={d.emitidaEl}
            alCambiar={(emitidaEl) => setD({ ...d, emitidaEl })}
          />
        </div>
        <p className="nota aviso">
          Copia el lote y el vencimiento de cada envase. Si llegaron dos lotes del mismo producto,
          agrégalo dos veces.
        </p>
        {lineas.map((l) => (
          <fieldset key={l.clave} className="linea-editable">
            <legend className="oculto">{l.producto}</legend>
            <div className="titulo">
              <b>{l.producto}</b>
              <button
                type="button"
                className="boton chico"
                aria-label={`Quitar ${l.producto}`}
                onClick={() => setLineas(lineas.filter((x) => x !== l))}
              >
                Quitar
              </button>
            </div>
            <div className="cuatro-columnas">
              <Campo
                etiqueta="Lote"
                value={l.lote}
                alCambiar={(lote) => cambiar(l.clave, { lote })}
              />
              <Campo
                etiqueta="Vencimiento"
                type="date"
                value={l.vencimiento}
                alCambiar={(vencimiento) => cambiar(l.clave, { vencimiento })}
              />
              <Campo
                etiqueta="Unidades"
                inputMode="numeric"
                value={l.cantidad}
                alCambiar={(cantidad) => cambiar(l.clave, { cantidad })}
              />
              <Campo
                etiqueta="Costo por unidad"
                inputMode="decimal"
                value={l.costo}
                alCambiar={(costo) => cambiar(l.clave, { costo })}
              />
            </div>
          </fieldset>
        ))}
        <BuscarProducto
          etiqueta="Agregar un producto o un segundo lote"
          alElegir={(p) => p && setLineas([...lineas, nueva(p.id, p.nombre)])}
        />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado || lineas.length === 0}>
            Ingresar al inventario
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
