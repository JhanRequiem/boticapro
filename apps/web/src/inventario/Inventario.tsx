import { useEffect, useState, type FormEvent } from 'react';
import { mensajeDe, pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { dia } from '../fechas';
import { puedeEditarInventario } from '../permisos';
import { useAccion } from '../useAccion';

interface Lote {
  id: string;
  producto: string;
  lote: string;
  vencimiento: string;
  dias: number;
  stock: number;
  costoUnitario?: string;
  estado: 'vencido' | 'por_vencer' | 'vigente';
}

const ESTADOS = {
  vencido: ['Vencido, no se vende', 'mal'],
  por_vencer: ['Por vencer', 'aviso'],
  vigente: ['Vigente', 'bien'],
} as const;

export function Inventario({ rol }: { rol: string }) {
  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState<{ lotes: Lote[]; hayMas: boolean }>();
  const [falla, setFalla] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [ingresando, setIngresando] = useState(false);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(
      () =>
        pedir<{ lotes: Lote[]; hayMas: boolean }>(
          'GET',
          `lotes?buscar=${encodeURIComponent(texto)}`,
        ).then(
          (nueva) => {
            if (!vigente) return;
            setLista(nueva);
            setFalla(undefined);
          },
          (error: unknown) => vigente && setFalla(mensajeDe(error)),
        ),
      texto ? 200 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [texto, vez]);

  const conCosto = lista?.lotes.some(({ costoUnitario }) => costoUnitario !== undefined);

  return (
    <>
      <div className="titulo">
        <h1>Inventario por lote</h1>
        {puedeEditarInventario(rol) && (
          <button className="boton principal" onClick={() => setIngresando(true)}>
            Registrar ingreso
          </button>
        )}
      </div>
      {aviso && (
        <p className="nota bien" role="status">
          {aviso}
        </p>
      )}
      <Campo
        etiqueta="Buscar por producto o lote"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Falla mensaje={falla} />
      {lista?.lotes.length === 0 && <p className="vacio">No hay lotes con stock que mostrar.</p>}
      {!!lista?.lotes.length && (
        <div className="tarjeta ancha con-desborde">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Lote</th>
                <th>Vence</th>
                <th className="numero">Unidades</th>
                {conCosto && <th className="numero">Costo por unidad</th>}
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.lotes.map((l) => (
                <tr key={l.id}>
                  <td>
                    <b>{l.producto}</b>
                  </td>
                  <td>{l.lote}</td>
                  <td>
                    {dia(l.vencimiento)}
                    <small className="tenue">{plazo(l.dias)}</small>
                  </td>
                  <td className="numero">{l.stock}</td>
                  {conCosto && <td className="numero">S/ {sinCeros(l.costoUnitario!)}</td>}
                  <td>
                    <span className={`etiqueta ${ESTADOS[l.estado][1]}`}>
                      {ESTADOS[l.estado][0]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {lista.hayMas && <p className="tenue">Hay más. Busca para acortar la lista.</p>}
        </div>
      )}
      {ingresando && (
        <Ingresar
          alCerrar={() => setIngresando(false)}
          alIngresar={(mensaje) => {
            setIngresando(false);
            setAviso(mensaje);
            setVez(vez + 1);
          }}
        />
      )}
    </>
  );
}

function plazo(dias: number): string {
  if (dias === 0) return 'Vence hoy';
  const cuantos = Math.abs(dias) === 1 ? '1 día' : `${Math.abs(dias)} días`;
  return dias > 0 ? `En ${cuantos}` : `Hace ${cuantos}`;
}

/** `0.180000` → `0.18`; deja al menos dos decimales. */
const sinCeros = (costo: string) => costo.replace(/(\.\d\d\d*?)0+$/, '$1');

interface Producto {
  id: string;
  nombre: string;
  laboratorio: string | null;
}

/** El vencimiento empieza vacío a propósito: se copia del envase (RN-INV-07). */
function Ingresar({
  alCerrar,
  alIngresar,
}: {
  alCerrar: () => void;
  alIngresar: (mensaje: string) => void;
}) {
  const [texto, setTexto] = useState('');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [producto, setProducto] = useState<Producto>();
  const [datos, setDatos] = useState({ lote: '', vencimiento: '', cantidad: '', costo: '' });
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  const cambiar = (campo: keyof typeof datos) => (valor: string) =>
    setDatos({ ...datos, [campo]: valor });

  useEffect(() => {
    if (producto || texto.trim().length < 2) return;
    let vigente = true;
    const espera = setTimeout(
      () =>
        pedir<{ productos: Producto[] }>(
          'GET',
          `productos?buscar=${encodeURIComponent(texto)}`,
        ).then(
          (respuesta) => vigente && setProductos(respuesta.productos.slice(0, 8)),
          (error: unknown) => vigente && setMensaje(mensajeDe(error)),
        ),
      200,
    );
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [texto, producto, setMensaje]);

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!producto) return setMensaje('Busca el producto y elígelo de la lista');
    void ejecutar(async () => {
      const { lote, stock } = await pedir<{ lote: string; stock: number }>('POST', 'ingresos', {
        productoId: producto.id,
        lote: datos.lote,
        vencimiento: datos.vencimiento,
        cantidad: /^\d+$/.test(datos.cantidad.trim()) ? Number(datos.cantidad) : datos.cantidad,
        costoUnitario: datos.costo.trim().replace(',', '.'),
      });
      alIngresar(`${producto.nombre}: el lote ${lote} quedó con ${stock} unidades.`);
    });
  }

  return (
    <Dialogo titulo="Registrar ingreso" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        {producto ? (
          <p className="elegido">
            <b>{producto.nombre}</b>
            <button type="button" className="boton chico" onClick={() => setProducto(undefined)}>
              Cambiar
            </button>
          </p>
        ) : (
          <>
            <Campo
              etiqueta="Producto"
              placeholder="Escribe parte del nombre"
              autoFocus
              value={texto}
              alCambiar={setTexto}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (productos[0]) setProducto(productos[0]);
              }}
            />
            {texto.trim().length >= 2 && (
              <ul className="opciones compactas">
                {productos.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setProducto(p)}>
                      <span>
                        <b>{p.nombre}</b>
                        <small>{p.laboratorio}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="dos-columnas">
          <Campo
            key={producto?.id}
            etiqueta="Lote"
            autoFocus={!!producto}
            value={datos.lote}
            alCambiar={cambiar('lote')}
          />
          <Campo
            etiqueta="Vencimiento"
            type="date"
            nota="Cópialo del envase. Si solo dice mes y año, pon el último día del mes."
            value={datos.vencimiento}
            alCambiar={cambiar('vencimiento')}
          />
          <Campo
            etiqueta="Unidades"
            inputMode="numeric"
            nota="Tabletas o cápsulas sueltas: una caja de 100 son 100."
            value={datos.cantidad}
            alCambiar={cambiar('cantidad')}
          />
          <Campo
            etiqueta="Costo por unidad (S/)"
            inputMode="decimal"
            nota="De cada tableta, no de la caja."
            value={datos.costo}
            alCambiar={cambiar('costo')}
          />
        </div>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button type="button" className="boton" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </button>
          <button className="boton principal" disabled={ocupado}>
            Registrar
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
