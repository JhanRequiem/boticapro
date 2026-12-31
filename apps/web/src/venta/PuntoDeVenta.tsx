import { Sello, Titulo, useDatos } from '@boticapro/ui';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { esCodigo, mensajeDe } from '../api';
import { AbrirTurno } from '../caja/AbrirTurno';
import { consultarTurno, nombreDeMedio } from '../caja/turno';
import { Falla } from '../Campo';
import type { Comprobante } from '../comprobantes/comprobante';
import { VerComprobante } from '../comprobantes/VerComprobante';
import { soles } from '../dinero';
import { dia } from '../fechas';
import { puedeDispensar, puedeVerInventario } from '../permisos';
import { Cobrar } from './Cobrar';
import { OfrecerGenerico } from './OfrecerGenerico';
import { PedirReceta } from './PedirReceta';
import { SinStock } from './SinStock';
import { ponerCantidad, sumar, type VentaEnCurso } from './useVenta';
import {
  buscar,
  equivalenteDe,
  type AlEmpezar,
  type Equivalente,
  type Opcion,
  type Receta,
} from './venta';

interface Props {
  rol: string;
  sedeId: string;
  venta: VentaEnCurso;
}

type Ventana =
  | { tipo: 'receta'; opcion: Opcion }
  | { tipo: 'sin_stock'; opcion: Opcion }
  | { tipo: 'generico'; marca: Opcion; equivalente: Equivalente }
  | { tipo: 'cobrar' }
  | { tipo: 'cobrado'; comprobante: Comprobante; vuelto?: string };

export function Venta({ rol, sedeId, venta }: Props) {
  const { lineas, cotizacion, cambiar, vaciar } = venta;
  const [abierta, setAbierta] = useState<boolean>();
  const [texto, setTexto] = useState('');
  const [resultado, setResultado] = useState<{ texto: string; opciones: Opcion[] }>();
  const [marcada, setMarcada] = useState(0);
  const [ventana, setVentana] = useState<Ventana>();
  const [falla, setFalla] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  // Es una ayuda: si no llega, se busca igual.
  const { datos: inicial, recargar } = useDatos<AlEmpezar>('ventas/mostrador');
  const ofrecidas = useRef(new Set<string>());

  useEffect(() => {
    consultarTurno().then(
      ({ turno }) => setAbierta(turno !== null),
      (error: unknown) => setFalla(mensajeDe(error)),
    );
  }, []);

  const buscarAhora = useCallback(async (consulta: string) => {
    const opciones = await buscar(consulta);
    setResultado({ texto: consulta, opciones });
    setMarcada(0);
    return opciones;
  }, []);

  useEffect(() => {
    const consulta = texto.trim();
    if (!abierta || consulta === resultado?.texto) return;
    let vigente = true;
    const espera = setTimeout(
      () =>
        buscar(consulta).then(
          (opciones) => {
            if (!vigente) return;
            setResultado({ texto: consulta, opciones });
            setMarcada(0);
          },
          (error: unknown) => vigente && setFalla(mensajeDe(error)),
        ),
      consulta ? 150 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [texto, abierta, resultado?.texto]);

  // F2 cobra y F3 vuelve a la búsqueda. F4 (inventario) lo atiende `Inicio`.
  // Antes de pintar: F2 tiene que servir apenas se ve el producto agregado.
  useLayoutEffect(() => {
    const alPulsar = (evento: KeyboardEvent) => {
      if (evento.key !== 'F2' && evento.key !== 'F3') return;
      evento.preventDefault(); // F3 abriría la búsqueda del navegador
      if (ventana || !abierta) return;
      if (evento.key === 'F3') {
        campo.current?.focus();
        campo.current?.select();
      } else if (lineas.length > 0) {
        setVentana({ tipo: 'cobrar' });
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [ventana, abierta, lineas.length]);

  useEffect(() => {
    lista.current?.querySelector('[aria-selected=true]')?.scrollIntoView?.({ block: 'nearest' });
  }, [marcada]);

  /** Si mientras respondía la API ya se abrió otra ventana, no la tapa. */
  const ofrecer = (nueva: Ventana) => setVentana((actual) => actual ?? nueva);

  function cerrarVentana() {
    setVentana(undefined);
    // El diálogo devuelve el foco a donde estaba; la siguiente venta empieza buscando.
    setTimeout(() => campo.current?.focus());
  }

  async function intentar(accion: () => Promise<void>) {
    setFalla(undefined);
    setAviso(undefined);
    try {
      await accion();
    } catch (error) {
      setFalla(mensajeDe(error));
    }
  }

  const agregar = (opcion: Opcion, receta?: Receta) =>
    intentar(async () => {
      const { producto, presentacion } = opcion;
      const yaEsta = lineas.find(({ presentacionId }) => presentacionId === presentacion.id);
      if (
        (producto.condicionVenta === 'receta' || producto.condicionVenta === 'receta_especial') &&
        !receta &&
        !yaEsta &&
        puedeDispensar(rol) &&
        producto.stock >= presentacion.factor
      ) {
        return setVentana({ tipo: 'receta', opcion });
      }
      const cotizada = await cambiar(
        sumar({ presentacionId: presentacion.id, cantidad: 1, receta }),
      );
      setTexto('');
      if (cotizada?.lineas.some((l) => l.presentacionId === presentacion.id && l.faltan > 0)) {
        return ofrecer({ tipo: 'sin_stock', opcion });
      }
      campo.current?.focus();
      avisarVencimiento(cotizada, producto.id);
      if (producto.esGenerico === false && !ofrecidas.current.has(presentacion.id)) {
        ofrecidas.current.add(presentacion.id);
        // Es una sugerencia: si falla, la venta sigue igual.
        const equivalente = await equivalenteDe(presentacion.id).catch(() => null);
        if (equivalente) ofrecer({ tipo: 'generico', marca: opcion, equivalente });
      }
    });

  const agregarFrecuente = ({ producto, presentacionId }: AlEmpezar['frecuentes'][number]) =>
    intentar(async () => {
      const opcion = (await buscar(producto)).find((o) => o.presentacion.id === presentacionId);
      if (opcion) await agregar(opcion);
    });

  function avisarVencimiento(cotizada: typeof cotizacion, productoId: string) {
    const pronto = cotizada?.lotes.find((l) => l.productoId === productoId && l.dias <= 60);
    if (pronto) setAviso(`El lote ${pronto.numero} vence el ${dia(pronto.vencimiento)}.`);
  }

  const cambiarCantidad = (presentacionId: string, cantidad: number) =>
    intentar(async () => {
      const cotizada = await cambiar(ponerCantidad(presentacionId, cantidad));
      const corta = cotizada?.lineas.find(
        (linea) => linea.presentacionId === presentacionId && linea.faltan > 0,
      );
      if (corta) setAviso(`Solo alcanza para ${corta.cantidad} de ${corta.descripcion}.`);
    });

  const opciones = resultado?.opciones ?? [];

  function alTeclear(evento: React.KeyboardEvent) {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      const paso = evento.key === 'ArrowDown' ? 1 : -1;
      setMarcada(Math.max(0, Math.min(opciones.length - 1, marcada + paso)));
    } else if (evento.key === 'Enter') {
      evento.preventDefault();
      const consulta = texto.trim();
      if (resultado?.texto === consulta) {
        if (consulta && opciones[marcada]) void agregar(opciones[marcada]);
        return;
      }
      // El lector da Enter antes de que lleguen los resultados. Solo se agrega sin mirar si
      // el código coincide completo; con un texto a medias, primero se muestran.
      void intentar(async () => {
        const [primera] = await buscarAhora(consulta);
        if (primera?.presentacion.codigoBarras === consulta && consulta) await agregar(primera);
      });
    }
  }

  if (abierta === undefined) return <Falla mensaje={falla} />;
  if (!abierta) {
    return (
      <>
        <Titulo detalle="Para vender, primero abre tu turno de caja.">Venta</Titulo>
        <AbrirTurno alAbrir={() => setAbierta(true)} />
      </>
    );
  }

  return (
    <div className="mostrador">
      <section aria-label="Buscar productos">
        <Titulo detalle="Busca el producto, agrégalo y cobra.">Venta</Titulo>
        <div className="tarjeta ancha">
          <div className="campo">
            <label htmlFor="buscar">Nombre, principio activo, laboratorio o código de barras</label>
            <input
              id="buscar"
              ref={campo}
              type="search"
              role="combobox"
              aria-expanded={opciones.length > 0}
              aria-controls="resultados"
              aria-activedescendant={opciones[marcada] && `opcion-${marcada}`}
              autoComplete="off"
              autoFocus
              placeholder="Ej. paracetamol, omeprazol, amoxi…"
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setFalla(undefined);
              }}
              onKeyDown={alTeclear}
            />
            <small className="tenue teclas">
              <kbd>↑</kbd> <kbd>↓</kbd> elige · <kbd>Enter</kbd> agrega · <kbd>F2</kbd> cobra ·{' '}
              <kbd>F3</kbd> busca
              {puedeVerInventario(rol) && (
                <>
                  {' '}
                  · <kbd>F4</kbd> inventario
                </>
              )}
            </small>
          </div>
          {!!inicial?.frecuentes.length && (
            <div className="frecuentes">
              <p className="tenue">Lo que más sale</p>
              {inicial.frecuentes.map((f) => (
                <button
                  key={f.presentacionId}
                  type="button"
                  title={f.producto}
                  onClick={() => void agregarFrecuente(f)}
                >
                  {f.producto}
                  <small>
                    {f.presentacion} · {soles(f.precio)}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>
        <Falla mensaje={falla} />
        {aviso && (
          <p className="nota aviso" role="status">
            {aviso}
          </p>
        )}
        {resultado?.texto && opciones.length === 0 && (
          <p className="vacio">No hay ningún producto con «{resultado.texto}».</p>
        )}
        <ul
          id="resultados"
          className="resultados"
          role="listbox"
          aria-label="Productos"
          ref={lista}
        >
          {opciones.map(({ producto, presentacion }, i) => (
            <li
              key={presentacion.id}
              id={`opcion-${i}`}
              role="option"
              aria-selected={i === marcada}
              onClick={() => void agregar({ producto, presentacion })}
            >
              <span className="con-sello">
                <Sello nombre={producto.nombre} grupo={producto.principioActivo} />
                <span>
                  <b>{producto.nombre}</b> · {presentacion.nombre}
                  <small className="tenue">
                    {[producto.principioActivo, producto.laboratorio].filter(Boolean).join(' · ')}
                    {producto.lote &&
                      ` · Lote ${producto.lote}, vence ${dia(producto.vencimiento!)}`}
                  </small>
                </span>
              </span>
              <span className="senales">
                {producto.prohibido && <span className="etiqueta mal">Prohibido</span>}
                {producto.condicionVenta === 'receta' && (
                  <span className="etiqueta aviso">Con receta</span>
                )}
                {producto.condicionVenta === 'receta_especial' && (
                  <span className="etiqueta mal">Controlado</span>
                )}
                <small className={producto.stock < presentacion.factor ? 'sin-stock' : 'tenue'}>
                  {producto.stock === 0 ? 'Sin stock' : `${producto.stock} unidades`}
                </small>
              </span>
              <b className="numero">{soles(presentacion.precio)}</b>
              {/* Toda la fila agrega; el botón solo lo hace evidente. */}
              <span className="agregar" aria-hidden="true">
                Agregar
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="tarjeta en-curso" aria-label="Venta en curso">
        <h2>Venta en curso</h2>
        {cotizacion ? (
          <>
            <ul className="lineas">
              {cotizacion.lineas.map((linea) => (
                <li key={linea.presentacionId}>
                  <b>{linea.descripcion}</b>
                  <b className="numero">{soles(linea.total)}</b>
                  <small className="tenue">
                    {cotizacion.lotes
                      .filter((lote) => lote.productoId === linea.productoId)
                      .map((lote) => `${lote.unidades} del lote ${lote.numero}`)
                      .join(', ')}
                  </small>
                  <Cantidad
                    key={linea.cantidad}
                    linea={linea}
                    alCambiar={(cantidad) => void cambiarCantidad(linea.presentacionId, cantidad)}
                  />
                </li>
              ))}
            </ul>
            <dl className="totales">
              <dt>IGV incluido</dt>
              <dd>{soles(cotizacion.igv)}</dd>
              <dt>Total</dt>
              <dd>{soles(cotizacion.total)}</dd>
            </dl>
            <button
              className="boton principal ancho"
              onClick={() => setVentana({ tipo: 'cobrar' })}
            >
              Cobrar (F2)
            </button>
            <button className="boton enlace" onClick={vaciar}>
              Vaciar la venta
            </button>
          </>
        ) : (
          <>
            <p className="vacio">Busca un producto y pulsa Enter para agregarlo.</p>
            {!!inicial?.ultimos.length && (
              <ul className="ultimos">
                <li className="tenue">Últimas ventas de esta sede</li>
                {inicial.ultimos.map((c) => (
                  <li key={c.id}>
                    <span>
                      {c.numero}{' '}
                      <span className="tenue">· {c.medios.map(nombreDeMedio).join(' + ')}</span>
                    </span>
                    <b className="numero">{soles(c.total)}</b>
                  </li>
                ))}
              </ul>
            )}
            <dl className="totales">
              <dt>Total</dt>
              <dd>{soles('0.00')}</dd>
            </dl>
            <button className="boton principal ancho" disabled>
              Cobrar (F2)
            </button>
          </>
        )}
      </section>

      {ventana?.tipo === 'receta' && (
        <PedirReceta
          producto={ventana.opcion.producto.nombre}
          especial={ventana.opcion.producto.condicionVenta === 'receta_especial'}
          alCerrar={cerrarVentana}
          alAceptar={async (receta) => {
            // Se revisa en la API antes de cerrar la ventana, para no perder lo escrito.
            await cambiar(
              sumar({ presentacionId: ventana.opcion.presentacion.id, cantidad: 1, receta }),
            );
            setTexto('');
            cerrarVentana();
          }}
        />
      )}
      {ventana?.tipo === 'sin_stock' && (
        <SinStock
          opcion={ventana.opcion}
          alCerrar={cerrarVentana}
          alElegir={(nombre) => {
            cerrarVentana();
            setTexto(nombre);
          }}
          alEncargar={(numero) => {
            cerrarVentana();
            setAviso(`Encargo ${numero} registrado.`);
          }}
        />
      )}
      {ventana?.tipo === 'generico' && (
        <OfrecerGenerico
          marca={ventana.marca}
          equivalente={ventana.equivalente}
          alCerrar={cerrarVentana}
          alCambiar={() => {
            const { marca, equivalente } = ventana;
            cerrarVentana();
            void intentar(async () => {
              await cambiar((antes) => {
                const deMarca = antes.find((l) => l.presentacionId === marca.presentacion.id);
                // Se quita solo la unidad recién agregada (RN-VEN-03). La receta es la misma:
                // el principio activo y la concentración no cambian.
                return sumar({
                  presentacionId: equivalente.presentacionId,
                  cantidad: equivalente.cantidad,
                  receta: deMarca?.receta,
                })(ponerCantidad(marca.presentacion.id, (deMarca?.cantidad ?? 1) - 1)(antes));
              });
            });
          }}
        />
      )}
      {ventana?.tipo === 'cobrar' && cotizacion && (
        <Cobrar
          sedeId={sedeId}
          lineas={lineas}
          total={cotizacion.total}
          alCerrar={cerrarVentana}
          alFallar={(error) => {
            if (esCodigo(error, 'TURNO_CERRADO')) {
              setVentana(undefined);
              setAbierta(false);
            }
            // Otra caja vendió lo que quedaba, o cambió un precio: se vuelve a cotizar.
            if (esCodigo(error, 'STOCK_INSUFICIENTE') || esCodigo(error, 'PAGOS_NO_CUADRAN')) {
              cerrarVentana();
              void cambiar((antes) => antes).catch(() => {});
              setFalla(`${error.message}. Revisa la venta y vuelve a cobrar.`);
            }
          }}
          alCobrar={(comprobante, vuelto) => {
            vaciar();
            ofrecidas.current.clear();
            setResultado(undefined);
            recargar();
            setFalla(undefined);
            setAviso(undefined);
            setVentana({ tipo: 'cobrado', comprobante, vuelto });
          }}
        />
      )}
      {ventana?.tipo === 'cobrado' && (
        <VerComprobante
          comprobante={ventana.comprobante}
          vuelto={ventana.vuelto}
          titulo={`Venta cobrada: ${ventana.comprobante.numero}`}
          alCerrar={cerrarVentana}
        />
      )}
    </div>
  );
}

function Cantidad({
  linea,
  alCambiar,
}: {
  linea: { descripcion: string; cantidad: number };
  alCambiar: (cantidad: number) => void;
}) {
  const [texto, setTexto] = useState(String(linea.cantidad));

  function aplicar() {
    const cantidad = Number(texto);
    if (!Number.isInteger(cantidad) || cantidad < 1) return setTexto(String(linea.cantidad));
    if (cantidad !== linea.cantidad) alCambiar(cantidad);
  }

  return (
    <span className="cantidad">
      <button
        aria-label={`Una menos de ${linea.descripcion}`}
        onClick={() => alCambiar(linea.cantidad - 1)}
      >
        −
      </button>
      <input
        aria-label={`Cantidad de ${linea.descripcion}`}
        inputMode="numeric"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={aplicar}
        onKeyDown={(e) => e.key === 'Enter' && aplicar()}
      />
      <button
        aria-label={`Una más de ${linea.descripcion}`}
        onClick={() => alCambiar(linea.cantidad + 1)}
      >
        +
      </button>
      <button
        className="quitar"
        aria-label={`Quitar ${linea.descripcion}`}
        onClick={() => alCambiar(0)}
      >
        Quitar
      </button>
    </span>
  );
}
