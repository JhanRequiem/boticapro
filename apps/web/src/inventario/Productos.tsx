import {
  Aviso,
  conFiltros,
  Elegir,
  Etiqueta,
  Filtros,
  Seccion,
  Sello,
  Tabla,
  Titulo,
  useDatos,
  useFiltros,
  type Tono,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { mensajeDe, pedir } from '../api';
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
  /** `null` en los que registró la botica a mano. */
  productoMaestroId: string | null;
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
const TONO: Record<string, Tono> = {
  sin_receta: 'bien',
  receta: 'aviso',
  receta_especial: 'mal',
};

/** El catálogo de la botica: lo que vende, en qué presentaciones y a qué precio. */
export function Productos() {
  const { filtros, poner, limpiar, hay } = useFiltros({
    buscar: '',
    condicion: '',
    tipo: '',
    estado: '',
  });
  const { datos, falla, recargar } = useDatos<{ productos: Producto[]; hayMas: boolean }>(
    conFiltros('productos', filtros),
    filtros.buscar ? 200 : 0,
  );
  const [creando, setCreando] = useState(false);
  const [viendo, setViendo] = useState<string>();
  const [aviso, setAviso] = useState<string>();

  return (
    <>
      <Titulo
        detalle="Lo que vende tu botica, en qué presentaciones y a qué precio. Las unidades que hay de cada uno se ven en «Inventario»."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Nuevo producto
          </button>
        }
      >
        Productos
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Filtros
        etiqueta="Nombre, principio activo, laboratorio o código de barras"
        ejemplo="Ej. paracetamol"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[datos?.productos.length, 'producto', 'productos']}
        hayMas={datos?.hayMas}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Receta"
          vacia="Todas"
          value={filtros.condicion}
          alCambiar={(condicion) => poner({ condicion })}
          opciones={Object.entries(CONDICION).map(([valor, nombre]) => ({ valor, nombre }))}
        />
        <Elegir
          etiqueta="Tipo"
          vacia="Todos"
          value={filtros.tipo}
          alCambiar={(tipo) => poner({ tipo })}
          opciones={[
            { valor: 'generico', nombre: 'Genéricos' },
            { valor: 'marca', nombre: 'De marca' },
            { valor: 'propio', nombre: 'Registrados a mano' },
          ]}
        />
        <Elegir
          etiqueta="Estado"
          vacia="En venta"
          value={filtros.estado}
          alCambiar={(estado) => poner({ estado })}
          opciones={[{ valor: 'inactivos', nombre: 'Dejaron de venderse' }]}
        />
      </Filtros>
      <Falla mensaje={falla} />
      <Tabla
        filas={datos?.productos}
        clave={(p) => p.id}
        titulo="Catálogo de tu botica"
        tono={(p) => (p.prohibido ? 'mal' : undefined)}
        vacio={
          hay
            ? 'Ningún producto coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay productos. Pulsa «Nuevo producto» para registrar el primero.'
        }
        columnas={[
          {
            titulo: 'Producto',
            celda: (p) => (
              <div className="con-sello">
                <Sello nombre={p.nombre} grupo={p.principioActivo} />
                <div>
                  <b>{p.nombre}</b>
                  <small className="tenue">
                    {[p.principioActivo, p.laboratorio, p.registroSanitario]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              </div>
            ),
          },
          {
            titulo: 'Venta',
            celda: (p) => (
              <div className="etiquetas">
                <Etiqueta tono={TONO[p.condicionVenta ?? 'sin_receta']}>
                  {CONDICION[p.condicionVenta ?? 'sin_receta']}
                </Etiqueta>
                {p.esGenerico && <Etiqueta>Genérico</Etiqueta>}
                {!p.productoMaestroId && <Etiqueta>Registrado a mano</Etiqueta>}
                {p.prohibido && <Etiqueta tono="mal">Prohibido</Etiqueta>}
              </div>
            ),
          },
          {
            titulo: 'Presentaciones',
            celda: (p) =>
              p.presentaciones.map((e) => (
                <span className="bloque" key={e.id}>
                  {e.nombre}: <b>{soles(e.precio)}</b>
                </span>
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
      {creando && (
        <Crear
          alCerrar={() => setCreando(false)}
          alCrear={(p, unidades) => {
            setCreando(false);
            setAviso(
              unidades
                ? `${p.nombre} quedó en tu catálogo con ${unidades} unidades. Ya se puede vender.`
                : `${p.nombre} quedó en tu catálogo. Para venderlo, registra su ingreso en «Inventario».`,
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
        obligatorio
        placeholder="Caja x 100"
        value={de.nombre}
        alCambiar={(nombre) => alCambiar({ ...de, nombre })}
      />
      <Campo
        etiqueta="Unidades que trae"
        obligatorio
        inputMode="numeric"
        placeholder="100"
        value={de.factor}
        alCambiar={(factor) => alCambiar({ ...de, factor })}
      />
      <Campo
        etiqueta="Precio (S/)"
        obligatorio
        placeholder="0.00"
        inputMode="decimal"
        value={de.precio}
        alCambiar={(precio) => alCambiar({ ...de, precio })}
      />
      <Campo
        etiqueta="Código de barras"
        placeholder="Opcional"
        value={de.codigoBarras}
        alCambiar={(codigoBarras) => alCambiar({ ...de, codigoBarras })}
      />
    </div>
  );
}

const PROPIO_VACIO = {
  nombre: '',
  condicionVenta: '',
  principioActivo: '',
  concentracion: '',
  laboratorio: '',
  registroSanitario: '',
};
const INGRESO_VACIO = { lote: '', vencimiento: '', cantidad: '', costo: '' };

/**
 * Del catálogo nacional vienen la receta, el IGV y si está prohibido; por eso va primero. Lo que
 * no está ahí se registra a mano, y la API revisa que no sea un prohibido ni un controlado.
 */
function Crear({
  alCerrar,
  alCrear,
}: {
  alCerrar: () => void;
  alCrear: (p: Producto, unidades?: number) => void;
}) {
  const [elegido, setAMano] = useState<boolean>();
  const [texto, setTexto] = useState('');
  const { datos, falla } = useDatos<{ productos: DelMaestro[] }>(
    `catalogo-maestro?buscar=${encodeURIComponent(texto)}`,
    texto ? 200 : 0,
  );
  const [maestro, setMaestro] = useState<DelMaestro>();
  const [propio, setPropio] = useState(PROPIO_VACIO);
  const [presentaciones, setPresentaciones] = useState<Borrador[]>([PRESENTACION_VACIA]);
  const [ingreso, setIngreso] = useState(INGRESO_VACIO);
  // Ya se guardó, pero su primer lote no: al reintentar no se crea dos veces.
  const [creado, setCreado] = useState<Producto>();
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  // Con el catálogo nacional vacío no hay qué buscar: se pasa directo al formulario.
  const sinCatalogo = texto === '' && datos?.productos.length === 0;
  const aMano = elegido ?? sinCatalogo;
  const conIngreso = Object.values(ingreso).some((valor) => valor.trim());
  const de = (campo: keyof typeof PROPIO_VACIO) => ({
    value: propio[campo],
    alCambiar: (valor: string) => setPropio((antes) => ({ ...antes, [campo]: valor })),
  });
  const del = (campo: keyof typeof INGRESO_VACIO) => ({
    value: ingreso[campo],
    alCambiar: (valor: string) => setIngreso((antes) => ({ ...antes, [campo]: valor })),
  });

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!aMano && !maestro) return;
    void ejecutar(async () => {
      const producto =
        creado ??
        (await pedir<Producto>('POST', 'productos', {
          ...(aMano ? { propio } : { productoMaestroId: maestro!.id }),
          presentaciones: presentaciones.map(paraEnviar),
        }));
      if (!conIngreso) return alCrear(producto);
      setCreado(producto);
      try {
        const { stock } = await pedir<{ stock: number }>('POST', 'ingresos', {
          productoId: producto.id,
          lote: ingreso.lote,
          vencimiento: ingreso.vencimiento,
          cantidad: Number(ingreso.cantidad),
          costoUnitario: ingreso.costo.trim().replace(',', '.'),
        });
        alCrear(producto, stock);
      } catch (error) {
        setMensaje(`El producto ya se guardó, pero falta su stock: ${mensajeDe(error)}`);
      }
    });
  }

  return (
    <Dialogo
      ancho
      titulo="Nuevo producto"
      detalle="Agrégalo a tu catálogo con sus precios y, si ya lo tienes en el estante, su primer lote."
      alCerrar={ocupado ? undefined : creado ? () => alCrear(creado) : alCerrar}
    >
      <form onSubmit={enviar}>
        {!maestro && !creado && (
          <div className="caminos" role="group" aria-label="De dónde sale el producto">
            <button type="button" aria-pressed={!aMano} onClick={() => setAMano(false)}>
              <b>Elegir del catálogo nacional</b>
              <small>Para medicamentos. Trae el laboratorio, el registro y la receta.</small>
            </button>
            <button
              type="button"
              aria-pressed={aMano}
              onClick={() => {
                setAMano(true);
                if (!propio.nombre) setPropio({ ...propio, nombre: texto });
              }}
            >
              <b>Registrarlo a mano</b>
              <small>Para lo que no está en el catálogo: tú escribes sus datos.</small>
            </button>
          </div>
        )}
        {!aMano && !maestro && (
          <>
            <Campo
              etiqueta="Buscar en el catálogo nacional"
              placeholder="Ej. ibuprofeno"
              nota="Por nombre, principio activo o registro sanitario. Elige uno de la lista para ponerle precio."
              value={texto}
              alCambiar={setTexto}
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            />
            <Falla mensaje={falla} />
            {datos?.productos.length === 0 && (
              <p className="nota aviso">
                No está en el catálogo nacional. Pulsa «Registrarlo a mano» y escribe sus datos.
              </p>
            )}
            <ul className="opciones compactas del-catalogo">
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
        {maestro && !creado && (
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
        )}
        {creado && (
          <p className="elegido">
            <span>
              <b>{creado.nombre}</b>
              <small>Ya está en tu catálogo</small>
            </span>
          </p>
        )}
        {aMano && !creado && (
          <Seccion titulo="Datos del producto">
            <div className="dos-columnas">
              <Campo
                etiqueta="Nombre del producto"
                obligatorio
                placeholder="Ej. Crema de manos Aloe 60 g"
                {...de('nombre')}
              />
              <Elegir
                etiqueta="Cómo se vende"
                vacia="Elige una"
                opciones={[
                  { valor: 'sin_receta', nombre: 'Sin receta' },
                  { valor: 'receta', nombre: 'Con receta médica' },
                ]}
                {...de('condicionVenta')}
              />
              <Campo etiqueta="Laboratorio o marca" {...de('laboratorio')} />
              <Campo
                etiqueta="Registro sanitario"
                nota="Está impreso en el envase."
                {...de('registroSanitario')}
              />
              <Campo
                etiqueta="Principio activo"
                nota="Solo si es un medicamento."
                {...de('principioActivo')}
              />
              <Campo etiqueta="Concentración" placeholder="Ej. 500 mg" {...de('concentracion')} />
            </div>
            <p className="tenue">
              Se vende con IGV. Los controlados y lo prohibido en boticas no se registran a mano.
            </p>
          </Seccion>
        )}
        {(aMano || maestro) && !creado && (
          <Seccion
            titulo="Cómo lo vendes"
            detalle="Una fila por presentación: la caja entera, el blíster, la tableta suelta. Las unidades son las que trae cada una."
          >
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
          </Seccion>
        )}
        {(aMano || maestro) && (
          <Seccion
            titulo="Primer lote (opcional)"
            detalle="Si ya lo tienes en el estante, cópialo del envase y podrás venderlo de inmediato."
          >
            <div className="cuatro-columnas">
              <Campo etiqueta="Lote" {...del('lote')} />
              <Campo etiqueta="Vencimiento" type="date" {...del('vencimiento')} />
              <Campo etiqueta="Unidades que hay" inputMode="numeric" {...del('cantidad')} />
              <Campo
                etiqueta="Costo por unidad (S/)"
                inputMode="decimal"
                placeholder="0.00"
                {...del('costo')}
              />
            </div>
          </Seccion>
        )}
        <Falla mensaje={mensaje} />
        {(aMano || maestro) && (
          <div className="acciones">
            <button
              type="button"
              className="boton"
              disabled={ocupado}
              onClick={creado ? () => alCrear(creado) : alCerrar}
            >
              {creado ? 'Dejarlo sin stock' : 'Cancelar'}
            </button>
            <button className="boton principal" disabled={ocupado}>
              {creado ? 'Guardar el lote' : 'Crear producto'}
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
      detalle="Precios, presentaciones y cuándo volver a pedirlo."
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <Falla mensaje={falla ?? mensaje} />
      <Aviso>{aviso}</Aviso>
      <Seccion titulo="Presentaciones y precios">
        {producto?.presentaciones.map((p) => (
          <EditarPresentacion
            key={`${p.id}${p.precio}${p.activa}`}
            de={p}
            ocupado={ocupado}
            alGuardar={(cambios, listo) =>
              guardar(
                () => pedir('PATCH', `productos/${id}/presentaciones/${p.id}`, cambios),
                listo,
              )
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
      </Seccion>
      <Seccion titulo="Cuándo volver a pedir">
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
      </Seccion>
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
