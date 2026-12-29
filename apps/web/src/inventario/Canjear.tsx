import { Elegir, Tabla, useDatos } from '@boticapro/ui';
import { useState } from 'react';
import { pedir } from '../api';
import { Falla } from '../Campo';
import type { Proveedor } from '../compras/Proveedores';
import { Dialogo } from '../Dialogo';
import { dia, fechaYHora } from '../fechas';
import { useAccion } from '../useAccion';
import { plazo } from './Inventario';

interface PorCanjear {
  id: string;
  producto: string;
  lote: string;
  vencimiento: string;
  dias: number;
  stock: number;
  proveedorId: string | null;
  proveedor: string | null;
}
interface Acta {
  acta: string;
  creadoEn: string;
  creadoPor: string;
  empresa: { razonSocial: string; ruc: string };
  sede: { nombre: string; direccion: string };
  proveedor: { razonSocial: string; ruc: string };
  items: { producto: string; lote: string; vencimiento: string; unidades: number }[];
}

/** Lo vencido y lo que vence pronto vuelve a la droguería con un acta (RN-INV-04). */
export function Canjear({
  alCerrar,
  alCanjear,
}: {
  alCerrar: () => void;
  alCanjear: (mensaje: string) => void;
}) {
  const { datos, falla } = useDatos<{ lotes: PorCanjear[] }>('canjes/por-canjear');
  const { datos: lista } = useDatos<{ proveedores: Proveedor[] }>('proveedores');
  const [proveedorId, setProveedorId] = useState('');
  const [salen, setSalen] = useState<Record<string, string>>({});
  const [acta, setActa] = useState<Acta>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const elegidos = Object.entries(salen).filter(([, unidades]) => unidades.trim());

  if (acta) {
    return (
      <Dialogo
        ancho
        titulo={`Acta ${acta.acta}`}
        alCerrar={() =>
          alCanjear(`Acta ${acta.acta} registrada: esos lotes ya salieron del inventario.`)
        }
      >
        <div className="hoja">
          <h1>Acta de canje {acta.acta}</h1>
          <p>
            <b>{acta.empresa.razonSocial}</b> · RUC {acta.empresa.ruc}
          </p>
          <p>
            {acta.sede.nombre}, {acta.sede.direccion} · {fechaYHora(acta.creadoEn)}
          </p>
          <p>
            Entrega a <b>{acta.proveedor.razonSocial}</b> (RUC {acta.proveedor.ruc}) para su canje:
          </p>
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Lote</th>
                <th>Vencimiento</th>
                <th className="numero">Unidades</th>
              </tr>
            </thead>
            <tbody>
              {acta.items.map((i) => (
                <tr key={i.producto + i.lote}>
                  <td>{i.producto}</td>
                  <td>{i.lote}</td>
                  <td>{dia(i.vencimiento)}</td>
                  <td className="numero">{i.unidades}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="firmas">
            <span>Entrega: {acta.creadoPor}</span>
            <span>Recibe: {acta.proveedor.razonSocial}</span>
          </div>
        </div>
        <div className="acciones">
          <button className="boton principal" onClick={() => window.print()}>
            Imprimir acta
          </button>
        </div>
      </Dialogo>
    );
  }

  return (
    <Dialogo ancho titulo="Canje con droguería" alCerrar={ocupado ? undefined : alCerrar}>
      <Falla mensaje={falla} />
      <Elegir
        etiqueta="Droguería que recibe"
        vacia="Elige una"
        value={proveedorId}
        alCambiar={setProveedorId}
        opciones={lista?.proveedores.map((p) => ({ valor: p.id, nombre: p.razonSocial })) ?? []}
      />
      <Tabla
        filas={datos?.lotes}
        clave={(l) => l.id}
        vacio="No hay lotes vencidos ni por vencer en esta sede."
        columnas={[
          {
            titulo: 'Producto',
            celda: (l) => (
              <>
                <b>{l.producto}</b>
                <small className="tenue">
                  {l.proveedor ? `Lo trajo ${l.proveedor}` : 'Sin factura registrada'}
                </small>
              </>
            ),
          },
          { titulo: 'Lote', celda: (l) => l.lote },
          {
            titulo: 'Vence',
            celda: (l) => (
              <>
                {dia(l.vencimiento)}
                <small className="tenue">{plazo(l.dias)}</small>
              </>
            ),
          },
          { titulo: 'Hay', numero: true, celda: (l) => l.stock },
          {
            titulo: 'Salen',
            celda: (l) => (
              <input
                className="corto"
                inputMode="numeric"
                aria-label={`Salen de ${l.producto}, lote ${l.lote}`}
                placeholder="0"
                value={salen[l.id] ?? ''}
                onChange={(e) => setSalen({ ...salen, [l.id]: e.target.value })}
              />
            ),
          },
        ]}
      />
      <Falla mensaje={mensaje} />
      <div className="acciones">
        <button
          className="boton principal"
          disabled={ocupado || elegidos.length === 0}
          onClick={() =>
            void ejecutar(async () =>
              setActa(
                await pedir<Acta>('POST', 'canjes', {
                  proveedorId,
                  lotes: elegidos.map(([loteId, unidades]) => ({
                    loteId,
                    unidades: Number(unidades),
                  })),
                }),
              ),
            )
          }
        >
          Sacar y hacer el acta
        </button>
      </div>
    </Dialogo>
  );
}
