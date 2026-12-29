import { Aviso, Etiqueta, Tabla, Titulo, useDatos } from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import type { Producto as Basico } from '../BuscarProducto';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { soles } from '../dinero';
import { useAccion } from '../useAccion';

interface Presentacion {
  id: string;
  nombre: string;
  factor: number;
  codigoBarras: string | null;
  precio: string;
  activa: boolean;
}
interface Producto extends Omit<Basico, 'presentaciones'> {
  principioActivo: string | null;
  concentracion: string | null;
  registroSanitario: string | null;
  esGenerico: boolean | null;
  condicionVenta: string | null;
  activo: boolean;
  prohibido: boolean;
  presentaciones: Presentacion[];
}
interface DelMaestro {
  id: string;
  nombre: string;
  laboratorio: string | null;
  principioActivo: string | null;
  concentracion: string | null;
  registroSanitario: string | null;
  condicionVenta: string | null;
  prohibido: boolean;
  motivoProhibicion: string | null;
  productoId: string | null;
}

const CONDICION: Record<string, string> = {
  sin_receta: 'Sin receta',
  receta: 'Con receta',
  receta_especial: 'Controlado',
};

/** El catálogo de la botica: lo que vende, en qué presentaciones y a qué precio. */
export function Productos() {
  const [texto, setTexto] = useState('');
  const { datos, falla, recargar } = useDatos<{ productos: Producto[]; hayMas: boolean }>(
    `productos?buscar=${encodeURIComponent(texto)}`,
    texto ? 200 : 0,
  );
  const [creando, setCreando] = useState(false);
  const [viendo, setViendo] = useState<string>();
  const [aviso, setAviso] = useState<string>();

  return (
    <>
      <Titulo
        detalle="Lo que vendes, en qué presentaciones y a qué precio. El stock se carga aparte, por lote."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Nuevo producto
          </button>
        }
      >
        Productos
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Campo
        etiqueta="Buscar por nombre, principio activo, laboratorio o código de barras"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Falla mensaje={falla} />
      <Tabla
        filas={datos?.productos}
        clave={(p) => p.id}
        vacio="Ningún producto coincide."
        columnas={[
          {
            titulo: 'Producto',
            celda: (p) => (
              <>
                <b>{p.nombre}</b>
                <small className="tenue">
                  {[p.principioActivo, p.laboratorio, p.registroSanitario]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </>
            ),
          },
          {
            titulo: 'Venta',
            celda: (p) => (
              <>
                {CONDICION[p.condicionVenta ?? 'sin_receta']}
                {p.esGenerico && <small className="tenue">Genérico</small>}
              </>
            ),
          },
          {
            titulo: 'Presentaciones',
            celda: (p) =>
              p.presentaciones.map((e) => (
                <small key={e.id}>
                  {e.nombre} · {soles(e.precio)}
                </small>
              )),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (p) => (
              <button
                className="boton chico"
                onClick={() => setViendo(p.id)}
                aria-label={`Editar ${p.nombre}`}
              >
                Editar
              </button>
            ),
          },
        ]}
      />
      {datos?.hayMas && <p className="tenue">Hay más. Busca para acortar la lista.</p>}
      {creando && (
        <Crear
          alCerrar={() => setCreando(false)}
          alCrear={(p) => {
            setCreando(false);
            setAviso(
              `${p.nombre} quedó en tu catálogo. Para venderlo, registra su ingreso en «Inventario».`,
            );
            recargar();
          }}
        />
      )}
      {viendo && (
        <Editar
          id={viendo}
          alCerrar={() => {
            setViendo(undefined);
            recargar();
          }}
        />
      )}
    </>
  );
}

const PRESENTACION_VACIA = { nombre: '', factor: '', precio: '', codigoBarras: '' };
type Borrador = typeof PRESENTACION_VACIA;
const paraEnviar = (b: Borrador) => ({
  nombre: b.nombre,
  factor: Number(b.factor),
  precio: b.precio.trim().replace(',', '.'),
  codigoBarras: b.codigoBarras.trim(),
});

function CamposPresentacion({
  de,
  alCambiar,
}: {
  de: Borrador;
  alCambiar: (nueva: Borrador) => void;
}) {
  return (
    <div className="cuatro-columnas">
      <Campo
        etiqueta="Nombre"
        placeholder="Caja x 100"
        value={de.nombre}
        alCambiar={(nombre) => alCambiar({ ...de, nombre })}
      />
      <Campo
        etiqueta="Unidades que trae"
        inputMode="numeric"
        placeholder="100"
        value={de.factor}
        alCambiar={(factor) => alCambiar({ ...de, factor })}
      />
      <Campo
        etiqueta="Precio (S/)"
        inputMode="decimal"
        value={de.precio}
        alCambiar={(precio) => alCambiar({ ...de, precio })}
      />
      <Campo
        etiqueta="Código de barras"
        value={de.codigoBarras}
        alCambiar={(codigoBarras) => alCambiar({ ...de, codigoBarras })}
      />
    </div>
  );
}

/** El producto sale del catálogo maestro: de ahí vienen su receta, su IGV y si está prohibido. */
function Crear({ alCerrar, alCrear }: { alCerrar: () => void; alCrear: (p: Producto) => void }) {
  const [texto, setTexto] = useState('');
  const { datos, falla } = useDatos<{ productos: DelMaestro[] }>(
    texto.trim().length >= 2 ? `catalogo-maestro?buscar=${encodeURIComponent(texto)}` : null,
    200,
  );
  const [maestro, setMaestro] = useState<DelMaestro>();
  const [presentaciones, setPresentaciones] = useState<Borrador[]>([PRESENTACION_VACIA]);
  const { ocupado, mensaje, ejecutar } = useAccion();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!maestro) return;
    void ejecutar(async () =>
      alCrear(
        await pedir<Producto>('POST', 'productos', {
          productoMaestroId: maestro.id,
          presentaciones: presentaciones.map(paraEnviar),
        }),
      ),
    );
  }

  return (
    <Dialogo ancho titulo="Nuevo producto" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        {maestro ? (
          <>
            <p className="elegido">
              <span>
                <b>{maestro.nombre}</b>
                <small>
                  {[
                    maestro.laboratorio,
                    maestro.registroSanitario,
                    CONDICION[maestro.condicionVenta ?? ''],
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <button type="button" className="boton chico" onClick={() => setMaestro(undefined)}>
                Cambiar
              </button>
            </p>
            <h3>Cómo lo vendes</h3>
            <p className="tenue">
              Una fila por presentación: la caja entera, el blíster, la tableta suelta. Las unidades
              son las tabletas o cápsulas que trae cada una.
            </p>
            {presentaciones.map((p, i) => (
              <CamposPresentacion
                key={i}
                de={p}
                alCambiar={(nueva) =>
                  setPresentaciones(presentaciones.map((antes, j) => (j === i ? nueva : antes)))
                }
              />
            ))}
            <button
              type="button"
              className="boton chico"
              onClick={() => setPresentaciones([...presentaciones, PRESENTACION_VACIA])}
            >
              Agregar otra presentación
            </button>
          </>
        ) : (
          <>
            <Campo
              etiqueta="Buscar en el catálogo nacional"
              nota="Por nombre, principio activo o registro sanitario."
              value={texto}
              alCambiar={setTexto}
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            />
            <Falla mensaje={falla} />
            {datos?.productos.length === 0 && (
              <p className="tenue">
                No está en el catálogo nacional. Lo agrega el equipo de BoticaPro.
              </p>
            )}
            <ul className="opciones compactas">
              {datos?.productos.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={p.prohibido || !!p.productoId}
                    onClick={() => setMaestro(p)}
                  >
                    <span>
                      <b>{p.nombre}</b>
                      <small>
                        {[p.laboratorio, p.registroSanitario].filter(Boolean).join(' · ')}
                      </small>
                      {p.prohibido && <small>Prohibido en boticas: {p.motivoProhibicion}</small>}
                    </span>
                    {p.productoId && <Etiqueta>Ya lo tienes</Etiqueta>}
                    {p.prohibido && <Etiqueta tono="mal">Prohibido</Etiqueta>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Falla mensaje={mensaje} />
        {maestro && (
          <div className="acciones">
            <button className="boton principal" disabled={ocupado}>
              Crear producto
            </button>
          </div>
        )}
      </form>
    </Dialogo>
  );
}

function Editar({ id, alCerrar }: { id: string; alCerrar: () => void }) {
  const {
    datos: producto,
    falla,
    recargar,
  } = useDatos<Producto & { puntoReposicion: number }>(`productos/${id}`);
  const [escrito, setPunto] = useState<string>();
  const punto = escrito ?? String(producto?.puntoReposicion ?? '');
  const [nueva, setNueva] = useState<Borrador>();
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const guardar = (accion: () => Promise<unknown>, listo: string) =>
    void ejecutar(async () => {
      setAviso(undefined);
      await accion();
      setAviso(listo);
      recargar();
    });

  return (
    <Dialogo
      ancho
      titulo={producto?.nombre ?? 'Producto'}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <Falla mensaje={falla ?? mensaje} />
      <Aviso>{aviso}</Aviso>
      {producto?.presentaciones.map((p) => (
        <EditarPresentacion
          key={`${p.id}${p.precio}${p.activa}`}
          de={p}
          ocupado={ocupado}
          alGuardar={(cambios, listo) =>
            guardar(() => pedir('PATCH', `productos/${id}/presentaciones/${p.id}`, cambios), listo)
          }
        />
      ))}
      {nueva ? (
        <>
          <CamposPresentacion de={nueva} alCambiar={setNueva} />
          <button
            className="boton chico"
            disabled={ocupado}
            onClick={() =>
              guardar(async () => {
                await pedir('POST', `productos/${id}/presentaciones`, paraEnviar(nueva));
                setNueva(undefined);
              }, 'Presentación agregada.')
            }
          >
            Guardar presentación
          </button>
        </>
      ) : (
        <button className="boton chico" onClick={() => setNueva(PRESENTACION_VACIA)}>
          Agregar presentación
        </button>
      )}
      <h3>Cuándo volver a pedir</h3>
      <div className="con-accion">
        <Campo
          etiqueta="Avisar cuando queden estas unidades o menos, en esta sede"
          inputMode="numeric"
          value={punto}
          alCambiar={setPunto}
        />
        <button
          className="boton"
          disabled={ocupado || !/^\d+$/.test(punto)}
          onClick={() =>
            guardar(
              () => pedir('PUT', `productos/${id}/reposicion`, { punto: Number(punto) }),
              `Se sugerirá comprarlo cuando queden ${punto}.`,
            )
          }
        >
          Guardar
        </button>
      </div>
      {producto && (
        <div className="acciones">
          <button
            className="boton"
            disabled={ocupado}
            onClick={() =>
              guardar(
                () => pedir('PATCH', `productos/${id}`, { activo: !producto.activo }),
                producto.activo ? 'Ya no aparece en la venta.' : 'Vuelve a aparecer en la venta.',
              )
            }
          >
            {producto.activo ? 'Dejar de vender' : 'Volver a vender'}
          </button>
        </div>
      )}
    </Dialogo>
  );
}

function EditarPresentacion({
  de,
  ocupado,
  alGuardar,
}: {
  de: Presentacion;
  ocupado: boolean;
  alGuardar: (cambios: object, listo: string) => void;
}) {
  const [precio, setPrecio] = useState(de.precio);
  return (
    <div className="linea-editable con-accion">
      <Campo
        etiqueta={`${de.nombre} · ${de.factor} ${de.factor === 1 ? 'unidad' : 'unidades'}: precio (S/)`}
        nota={de.codigoBarras ? `Código de barras ${de.codigoBarras}` : 'Sin código de barras'}
        inputMode="decimal"
        value={precio}
        alCambiar={setPrecio}
      />
      <button
        className="boton"
        disabled={ocupado || precio === de.precio}
        onClick={() =>
          alGuardar({ precio: precio.trim().replace(',', '.') }, `${de.nombre}: precio cambiado.`)
        }
      >
        Guardar
      </button>
      <button
        className="boton"
        disabled={ocupado}
        onClick={() =>
          alGuardar(
            { activa: !de.activa },
            `${de.nombre}: ${de.activa ? 'ya no se vende' : 'se vende otra vez'}.`,
          )
        }
      >
        {de.activa ? 'Desactivar' : 'Activar'}
      </button>
    </div>
  );
}
