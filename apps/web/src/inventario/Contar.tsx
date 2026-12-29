import { useDatos } from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { esCodigo, pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { dia } from '../fechas';
import { useAccion } from '../useAccion';
import type { Lote } from './Inventario';

/** Conteo cíclico por lote (RN-INV-08): lo que se deja en blanco no se ajusta. */
export function Contar({
  alCerrar,
  alContar,
}: {
  alCerrar: () => void;
  alContar: (mensaje: string) => void;
}) {
  const [texto, setTexto] = useState('');
  const { datos, falla, recargar } = useDatos<{ lotes: Lote[]; hayMas: boolean }>(
    `lotes?buscar=${encodeURIComponent(texto)}`,
    texto ? 200 : 0,
  );
  // Con el stock que se mostró al escribir: si después se vende, la API pide contar otra vez.
  const [contados, setContados] = useState<Record<string, { stockVisto: number; valor: string }>>(
    {},
  );
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  const llenos = Object.entries(contados).filter(([, { valor }]) => valor.trim() !== '');

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (llenos.some(([, { valor }]) => !/^\d+$/.test(valor.trim()))) {
      return setMensaje('Lo contado va en unidades enteras; si no hay, escribe 0');
    }
    void ejecutar(async () => {
      try {
        const { contados: cuantos, ajustes } = await pedir<{
          contados: number;
          ajustes: { diferencia: number }[];
        }>('POST', 'conteos', {
          lotes: llenos.map(([loteId, { stockVisto, valor }]) => ({
            loteId,
            stockVisto,
            contado: Number(valor),
          })),
        });
        alContar(
          `Contaste ${cuantos} ${cuantos === 1 ? 'lote' : 'lotes'}: ${ajustes.length === 0 ? 'todo cuadra' : ajustes.length === 1 ? '1 se ajustó' : `${ajustes.length} se ajustaron`}.`,
        );
      } catch (error) {
        if (esCodigo(error, 'STOCK_CAMBIO')) {
          const cambiaron = (error.datos.lotes as { id: string }[]).map(({ id }) => id);
          setContados(Object.fromEntries(llenos.filter(([id]) => !cambiaron.includes(id))));
          recargar();
        }
        throw error;
      }
    });
  }

  return (
    <Dialogo ancho titulo="Contar el inventario" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <p className="tenue">
          Cuenta lote por lote, también los vencidos. Lo que dejes en blanco no cambia.
        </p>
        <Campo
          etiqueta="Buscar por producto o lote"
          type="search"
          value={texto}
          alCambiar={setTexto}
        />
        <Falla mensaje={falla} />
        <div className="con-desborde">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Lote</th>
                <th className="numero">Sistema</th>
                <th>Contado</th>
                <th className="numero">Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {datos?.lotes.map((l) => {
                const valor = contados[l.id]?.valor ?? '';
                const diferencia = /^\d+$/.test(valor.trim()) ? Number(valor) - l.stock : 0;
                return (
                  <tr key={l.id}>
                    <td>{l.producto}</td>
                    <td>
                      {l.lote}
                      <small className="tenue">{dia(l.vencimiento)}</small>
                    </td>
                    <td className="numero">{l.stock}</td>
                    <td>
                      <input
                        className="corto"
                        inputMode="numeric"
                        aria-label={`Contado de ${l.producto}, lote ${l.lote}`}
                        value={valor}
                        onChange={(e) =>
                          setContados({
                            ...contados,
                            [l.id]: { stockVisto: l.stock, valor: e.target.value },
                          })
                        }
                      />
                    </td>
                    <td className={`numero ${diferencia ? 'sin-stock' : ''}`}>
                      {valor && (diferencia > 0 ? `+${diferencia}` : diferencia)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {datos?.hayMas && <p className="tenue">Hay más. Busca para acortar la lista.</p>}
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado || llenos.length === 0}>
            Guardar conteo
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
