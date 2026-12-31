import {
  Aviso,
  Barras,
  conFiltros,
  Elegir,
  Filtros,
  Indicadores,
  Seccion,
  Sello,
  Tabla,
  Titulo,
  useDatos,
  useFiltros,
} from '@boticapro/ui';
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
  valorizado?: string;
  principioActivo?: string | null;
  estado: 'vencido' | 'por_vencer' | 'vigente';
}

const ESTADOS = {
  vencido: ['Vencido, no se vende', 'mal'],
  por_vencer: ['Por vencer', 'aviso'],
  vigente: ['Vigente', 'bien'],
} as const;

/** Los plazos que entiende `GET /lotes`. */
const PLAZOS = [
  { valor: 'vencidos', nombre: 'Ya vencidos' },
  { valor: 'por_vencer', nombre: 'Por vencer pronto' },
  { valor: 'dias30', nombre: 'De hoy a 30 días' },
  { valor: 'dias90', nombre: 'De 31 a 90 días' },
  { valor: 'dias180', nombre: 'De 91 a 180 días' },
  { valor: 'mas180', nombre: 'Más de 180 días' },
  { valor: 'vigentes', nombre: 'Vigentes' },
];
/** En el orden en que llegan los tramos del resumen. */
const DE_TRAMO = ['vencidos', 'dias30', 'dias90', 'dias180', 'mas180'];

type Ventana = { cual: 'ingreso' | 'conteo' | 'canje' } | { cual: 'kardex' | 'baja'; lote: Lote };

export function Inventario({ rol }: { rol: string }) {
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', vence: '', orden: '' });
  const [aviso, setAviso] = useState<string>();
  const [ventana, setVentana] = useState<Ventana>();
  const {
    datos: lista,
    falla,
    recargar,
  } = useDatos<{ lotes: Lote[]; hayMas: boolean }>(
    conFiltros('lotes', filtros),
    filtros.buscar ? 200 : 0,
  );
  const { datos: resumen, recargar: recargarResumen } = useDatos<Resumen>('inventario/resumen');
  const edita = puedeEditarInventario(rol);
  const conCosto = lista?.lotes.some(({ costoUnitario }) => costoUnitario !== undefined);
  const ver = (vence: string, texto: string) => ({
    texto,
    activo: filtros.vence === vence,
    alPulsar: () => poner({ vence: filtros.vence === vence ? '' : vence }),
  });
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
        detalle="Qué hay en el estante, de qué lote y cuándo vence. Al vender sale primero lo que vence antes."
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
              nota: `Repartidos en ${resumen.lotes} lotes`,
              icono: 'inventario',
            },
            {
              nombre: 'Lotes vencidos',
              valor: resumen.vencidos,
              nota: 'No se pueden vender: sepáralos',
              tono: resumen.vencidos ? 'mal' : undefined,
              icono: 'alerta',
              ver: resumen.vencidos ? ver('vencidos', 'Ver cuáles son') : undefined,
            },
            {
              nombre: 'Lotes por vencer',
              valor: resumen.porVencer,
              nota: `En los próximos ${resumen.umbral ?? 60} días`,
              tono: resumen.porVencer ? 'aviso' : undefined,
              icono: 'reloj',
              ver: resumen.porVencer ? ver('por_vencer', 'Ver cuáles son') : undefined,
            },
            {
              nombre: 'Lo que vale tu stock',
              valor: resumen.valorizado && soles(resumen.valorizado),
              nota: 'Al costo que pagaste',
              icono: 'dinero',
            },
          ]}
        />
      )}
      <Filtros
        etiqueta="Producto o número de lote"
        ejemplo="Ej. amoxicilina o L-1842"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[lista?.lotes.length, 'lote', 'lotes']}
        hayMas={lista?.hayMas}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Cuándo vence"
          vacia="Todos"
          value={filtros.vence}
          alCambiar={(vence) => poner({ vence })}
          opciones={PLAZOS}
        />
        <Elegir
          etiqueta="Ordenar por"
          vacia="Lo que vence antes"
          value={filtros.orden}
          alCambiar={(orden) => poner({ orden })}
          opciones={[
            { valor: 'producto', nombre: 'Nombre del producto' },
            { valor: 'menos_stock', nombre: 'Menos unidades' },
            { valor: 'mas_stock', nombre: 'Más unidades' },
          ]}
        />
      </Filtros>
      <Falla mensaje={falla} />
      <Tabla
        titulo="Lotes en esta sede"
        filas={lista?.lotes}
        tono={(l) =>
          l.estado === 'vencido' ? 'mal' : l.estado === 'por_vencer' ? 'aviso' : undefined
        }
        clave={(l) => l.id}
        vacio={
          hay
            ? 'Ningún lote coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay mercadería. Pulsa «Registrar ingreso» para cargar el primer lote.'
        }
        columnas={[
          {
            titulo: 'Producto',
            celda: (l) => (
              <div className="con-sello">
                <Sello nombre={l.producto} grupo={l.principioActivo} />
                <div>
                  <b>{l.producto}</b>
                  {l.principioActivo && <small className="tenue">{l.principioActivo}</small>}
                </div>
              </div>
            ),
          },
          { titulo: 'Lote', celda: (l) => <span className="junto">{l.lote}</span> },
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
          conCosto && {
            titulo: 'Valorizado',
            numero: true,
            celda: (l) => l.valorizado && soles(l.valorizado),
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
      {resumen && (
        <section className="tarjeta ancha">
          <h2>Cuándo vence tu mercadería</h2>
          <p className="tenue">
            Cuántas unidades vencen en cada plazo, para venderlas o canjearlas a tiempo. Pulsa un
            plazo y la lista de arriba mostrará esos lotes.
          </p>
          <Barras
            de={resumen.tramos.map(({ tramo, unidades }, i) => ({
              nombre: tramo,
              valor: unidades,
              texto: `${unidades}`,
              tono: i === 0 ? 'mal' : i === 1 ? 'aviso' : undefined,
              alPulsar: unidades
                ? () => {
                    poner({ vence: DE_TRAMO[i], buscar: '' });
                    document.querySelector('.buscador')?.scrollIntoView?.({ block: 'start' });
                  }
                : undefined,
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
    <Dialogo
      titulo="Registrar ingreso"
      detalle="Mercadería que entra al estante, con el lote y el vencimiento de su envase."
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <Seccion titulo="Qué producto entra">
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
                obligatorio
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
        </Seccion>
        <Seccion titulo="Lote, cantidad y costo">
          <div className="dos-columnas">
            <Campo
              key={producto?.id}
              etiqueta="Lote"
              obligatorio
              autoFocus={!!producto}
              value={datos.lote}
              alCambiar={cambiar('lote')}
            />
            <Campo
              etiqueta="Vencimiento"
              obligatorio
              type="date"
              nota="Cópialo del envase. Si solo dice mes y año, pon el último día del mes."
              value={datos.vencimiento}
              alCambiar={cambiar('vencimiento')}
            />
            <Campo
              etiqueta="Unidades"
              obligatorio
              inputMode="numeric"
              nota="Tabletas o cápsulas sueltas: una caja de 100 son 100."
              value={datos.cantidad}
              alCambiar={cambiar('cantidad')}
            />
            <Campo
              etiqueta="Costo por unidad (S/)"
              obligatorio
              inputMode="decimal"
              nota="De cada tableta, no de la caja."
              value={datos.costo}
              alCambiar={cambiar('costo')}
            />
          </div>
        </Seccion>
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
