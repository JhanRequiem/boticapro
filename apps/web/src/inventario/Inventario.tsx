import { Aviso, Barras, Indicadores, Marcar, Tabla, Titulo, useDatos } from '@boticapro/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { mensajeDe, pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { dia } from '../fechas';
import { soles } from '../dinero';
import { puedeContar, puedeEditarInventario } from '../permisos';
import { useAccion } from '../useAccion';
import { Canjear } from './Canjear';
import { Contar } from './Contar';
import { costo } from './costo';
import { DarDeBaja } from './DarDeBaja';
import { Kardex } from './Kardex';

interface Resumen {
  productos: number;
  lotes: number;
  vencidos: number;
  porVencer: number;
  umbral: number | null;
  valorizado?: string;
  tramos: { tramo: string; unidades: number }[];
}

export interface Lote {
  id: string;
  productoId: string;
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

type Ventana = { cual: 'ingreso' | 'conteo' | 'canje' } | { cual: 'kardex' | 'baja'; lote: Lote };

export function Inventario({ rol }: { rol: string }) {
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState<string>();
  const [ventana, setVentana] = useState<Ventana>();
  const [soloPorVencer, setSoloPorVencer] = useState(false);
  const {
    datos: lista,
    falla,
    recargar,
  } = useDatos<{ lotes: Lote[]; hayMas: boolean }>(
    `lotes?buscar=${encodeURIComponent(texto)}`,
    texto ? 200 : 0,
  );
  const { datos: resumen, recargar: recargarResumen } = useDatos<Resumen>('inventario/resumen');
  const edita = puedeEditarInventario(rol);
  const conCosto = lista?.lotes.some(({ costoUnitario }) => costoUnitario !== undefined);
  const cerrar = () => setVentana(undefined);
  const listo = (mensaje: string) => {
    cerrar();
    setAviso(mensaje);
    recargar();
    recargarResumen();
  };

  return (
    <>
      <Titulo
        detalle="El stock vive en el lote. Siempre sale primero el que vence antes."
        acciones={
          <>
            {puedeContar(rol) && (
              <button className="boton" onClick={() => setVentana({ cual: 'conteo' })}>
                Contar
              </button>
            )}
            {edita && (
              <>
                <button className="boton" onClick={() => setVentana({ cual: 'canje' })}>
                  Canje con droguería
                </button>
                <button className="boton principal" onClick={() => setVentana({ cual: 'ingreso' })}>
                  Registrar ingreso
                </button>
              </>
            )}
          </>
        }
      >
        Inventario por lote
      </Titulo>
      <Aviso>{aviso}</Aviso>
      {resumen && (
        <Indicadores
          de={[
            {
              nombre: 'Productos con stock',
              valor: resumen.productos,
              nota: `En ${resumen.lotes} lotes`,
            },
            {
              nombre: 'Lotes vencidos',
              valor: resumen.vencidos,
              nota: 'Bloqueados para la venta',
              tono: resumen.vencidos ? 'mal' : undefined,
            },
            {
              nombre: 'Lotes por vencer',
              valor: resumen.porVencer,
              nota: `En los próximos ${resumen.umbral ?? 60} días`,
              tono: resumen.porVencer ? 'aviso' : undefined,
            },
            {
              nombre: 'Valorizado',
              valor: resumen.valorizado && soles(resumen.valorizado),
              nota: 'Al costo de cada lote',
            },
          ]}
        />
      )}
      <Campo
        etiqueta="Buscar por producto o lote"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Marcar marcado={soloPorVencer} alCambiar={setSoloPorVencer}>
        Solo vencidos y por vencer
      </Marcar>
      <Falla mensaje={falla} />
      <Tabla
        filas={lista?.lotes.filter((l) => !soloPorVencer || l.estado !== 'vigente')}
        clave={(l) => l.id}
        vacio="No hay lotes con stock que mostrar."
        columnas={[
          { titulo: 'Producto', celda: (l) => <b>{l.producto}</b> },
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
          { titulo: 'Unidades', numero: true, celda: (l) => l.stock },
          conCosto && {
            titulo: 'Costo por unidad',
            numero: true,
            celda: (l) => costo(l.costoUnitario!),
          },
          {
            titulo: 'Estado',
            celda: (l) => (
              <span className={`etiqueta ${ESTADOS[l.estado][1]}`}>{ESTADOS[l.estado][0]}</span>
            ),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            celda: (lote) => (
              <div className="fila-acciones">
                <button
                  className="boton chico"
                  aria-label={`Kardex de ${lote.producto}`}
                  onClick={() => setVentana({ cual: 'kardex', lote })}
                >
                  Kardex
                </button>
                {edita && (
                  <button
                    className="boton chico"
                    aria-label={`Dar de baja ${lote.lote}`}
                    onClick={() => setVentana({ cual: 'baja', lote })}
                  >
                    Baja
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      {lista?.hayMas && <p className="tenue">Hay más. Busca para acortar la lista.</p>}
      {resumen && (
        <section className="tarjeta ancha">
          <h2>Cuándo vence lo que tienes</h2>
          <p className="tenue">Unidades por tramo de vencimiento.</p>
          <Barras
            de={resumen.tramos.map(({ tramo, unidades }, i) => ({
              nombre: tramo,
              valor: unidades,
              texto: `${unidades}`,
              tono: i === 0 ? 'mal' : i === 1 ? 'aviso' : undefined,
            }))}
          />
        </section>
      )}
      {ventana?.cual === 'ingreso' && <Ingresar alCerrar={cerrar} alIngresar={listo} />}
      {ventana?.cual === 'conteo' && <Contar alCerrar={cerrar} alContar={listo} />}
      {ventana?.cual === 'canje' && <Canjear alCerrar={cerrar} alCanjear={listo} />}
      {ventana?.cual === 'kardex' && <Kardex lote={ventana.lote} alCerrar={cerrar} />}
      {ventana?.cual === 'baja' && (
        <DarDeBaja lote={ventana.lote} alCerrar={cerrar} alSalir={listo} />
      )}
    </>
  );
}

export function plazo(dias: number): string {
  if (dias === 0) return 'Vence hoy';
  const cuantos = Math.abs(dias) === 1 ? '1 día' : `${Math.abs(dias)} días`;
  return dias > 0 ? `En ${cuantos}` : `Hace ${cuantos}`;
}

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
