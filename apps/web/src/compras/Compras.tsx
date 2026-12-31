import {
  Aviso,
  Etiqueta,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  type Tono,
  coincide,
  Elegir,
  Filtros,
  useFiltros,
} from '@boticapro/ui';
import { useRef, useState } from 'react';
import { esCodigo, pedir } from '../api';
import { Falla } from '../Campo';
import { aTexto, centimos, soles } from '../dinero';
import { fechaYHora } from '../fechas';
import { useAccion } from '../useAccion';
import { NuevaOrden } from './NuevaOrden';
import { NuevoProveedor, type Proveedor } from './Proveedores';
import { Recibir } from './Recibir';
import { Revisar } from './Revisar';
import { VerOrden } from './VerOrden';

export interface OrdenEnLista {
  id: string;
  numero: string;
  proveedorId: string;
  proveedor: string;
  creadoEn: string;
  estado: EstadoOrden;
  productos: number;
  costoTotal: string;
}
interface RecepcionEnLista {
  id: string;
  documento: string;
  proveedor: string;
  orden: string | null;
  desdeXml: boolean;
  lineas: number;
  enRevision: number;
}
export type EstadoOrden = 'borrador' | 'enviada' | 'parcial' | 'recibida' | 'anulada';
export const ESTADOS_ORDEN: Record<EstadoOrden, [string, Tono?]> = {
  borrador: ['Borrador'],
  enviada: ['Por recibir', 'aviso'],
  parcial: ['Llegó una parte', 'aviso'],
  recibida: ['Recibida', 'bien'],
  anulada: ['Anulada', 'mal'],
};
export interface Llegaron {
  encargosQueLlegaron: { numero: string; producto: string }[];
}

type Ventana =
  | { cual: 'orden' }
  | { cual: 'ver'; id: string }
  | { cual: 'recibir'; ordenId?: string; proveedorId?: string }
  | { cual: 'revisar'; id: string }
  | { cual: 'proveedor'; ruc: string };

export function Compras() {
  const ordenes = useDatos<{ ordenes: OrdenEnLista[] }>('ordenes');
  const recepciones = useDatos<{ recepciones: RecepcionEnLista[] }>('recepciones');
  const { datos: lista, recargar: recargarProveedores } = useDatos<{ proveedores: Proveedor[] }>(
    'proveedores',
  );
  const [ventana, setVentana] = useState<Ventana>();
  const [aviso, setAviso] = useState<string>();
  const archivo = useRef<HTMLInputElement>(null);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const abiertas = ordenes.datos?.ordenes.filter(
    (o) => o.estado === 'enviada' || o.estado === 'parcial',
  );
  const { filtros, poner, limpiar, hay } = useFiltros({
    buscar: '',
    proveedor: '',
    estado: '',
  });
  const visibles = ordenes.datos?.ordenes.filter(
    (o) =>
      (!filtros.proveedor || o.proveedorId === filtros.proveedor) &&
      (!filtros.estado || o.estado === filtros.estado) &&
      coincide(filtros.buscar, o.numero, o.proveedor),
  );
  const nombreElegido = lista?.proveedores.find((p) => p.id === filtros.proveedor)?.razonSocial;
  const recibidas = recepciones.datos?.recepciones.filter(
    (r) =>
      (!nombreElegido || r.proveedor === nombreElegido) &&
      coincide(filtros.buscar, r.documento, r.proveedor, r.orden),
  );
  const cerrar = () => setVentana(undefined);
  const listo = (texto: string) => {
    cerrar();
    setAviso(texto);
    ordenes.recargar();
    recepciones.recargar();
  };

  const importar = (elegido: File) =>
    void ejecutar(async () => {
      setAviso(undefined);
      try {
        const { id } = await pedir<{ id: string }>('POST', 'recepciones/xml', {
          xml: await elegido.text(),
        });
        recepciones.recargar();
        setVentana({ cual: 'revisar', id });
      } catch (error) {
        if (esCodigo(error, 'PROVEEDOR_NO_REGISTRADO')) {
          setVentana({ cual: 'proveedor', ruc: String(error.datos.ruc) });
        }
        throw error;
      }
    });

  return (
    <>
      <Titulo
        detalle="Pide, y al recibir copia el lote y el vencimiento del envase: entra directo al inventario con su costo."
        acciones={
          <>
            <input
              ref={archivo}
              type="file"
              accept=".xml,text/xml"
              hidden
              onChange={(e) => {
                const elegido = e.target.files?.[0];
                e.target.value = ''; // para poder elegir el mismo otra vez
                if (elegido) importar(elegido);
              }}
            />
            <button className="boton" disabled={ocupado} onClick={() => archivo.current?.click()}>
              Importar factura XML
            </button>
            <button className="boton" onClick={() => setVentana({ cual: 'recibir' })}>
              Recibir sin orden
            </button>
            <button className="boton principal" onClick={() => setVentana({ cual: 'orden' })}>
              Nueva orden
            </button>
          </>
        }
      >
        Compras
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={mensaje ?? ordenes.falla ?? recepciones.falla} />
      <Indicadores
        de={[
          {
            nombre: 'Órdenes por recibir',
            valor: abiertas?.length,
            nota: 'La droguería aún no entrega',
            icono: 'proveedores',
          },
          {
            nombre: 'Comprometido',
            valor:
              abiertas &&
              soles(aTexto(abiertas.reduce((suma, o) => suma + centimos(o.costoTotal)!, 0))),
            nota: 'Lo que costarán esas órdenes',
            icono: 'dinero',
          },
          {
            nombre: 'Facturas por revisar',
            valor: recepciones.datos?.recepciones.filter((r) => r.enRevision > 0).length,
            nota: 'Esa mercadería aún no entró',
            icono: 'alerta',
            tono: recepciones.datos?.recepciones.some((r) => r.enRevision > 0)
              ? 'aviso'
              : undefined,
          },
        ]}
      />
      <Filtros
        etiqueta="Número de orden, factura o proveedor"
        ejemplo="Ej. OC-00012"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[visibles?.length, 'orden', 'órdenes']}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Proveedor"
          vacia="Todos"
          value={filtros.proveedor}
          alCambiar={(proveedor) => poner({ proveedor })}
          opciones={(lista?.proveedores ?? []).map((p) => ({
            valor: p.id,
            nombre: p.razonSocial,
          }))}
        />
        <Elegir
          etiqueta="Estado de la orden"
          vacia="Todos"
          value={filtros.estado}
          alCambiar={(estado) => poner({ estado })}
          opciones={Object.entries(ESTADOS_ORDEN).map(([valor, [nombre]]) => ({ valor, nombre }))}
        />
      </Filtros>
      <Tabla
        titulo="Órdenes de compra"
        filas={visibles}
        clave={(o) => o.id}
        vacio={
          hay ? 'Ninguna orden coincide. Cambia o limpia los filtros.' : 'Todavía no hay órdenes.'
        }
        columnas={[
          { titulo: 'Orden', celda: (o) => <b>{o.numero}</b> },
          { titulo: 'Proveedor', celda: (o) => o.proveedor },
          { titulo: 'Fecha', celda: (o) => fechaYHora(o.creadoEn) },
          { titulo: 'Productos', numero: true, celda: (o) => o.productos },
          { titulo: 'Total estimado', numero: true, celda: (o) => soles(o.costoTotal) },
          {
            titulo: 'Estado',
            celda: (o) => (
              <Etiqueta tono={ESTADOS_ORDEN[o.estado][1]}>{ESTADOS_ORDEN[o.estado][0]}</Etiqueta>
            ),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            celda: (o) => (
              <div className="fila-acciones">
                <button
                  className="boton chico"
                  onClick={() => setVentana({ cual: 'ver', id: o.id })}
                >
                  Ver
                </button>
                {(o.estado === 'enviada' || o.estado === 'parcial') && (
                  <button
                    className="boton chico"
                    onClick={() =>
                      setVentana({ cual: 'recibir', ordenId: o.id, proveedorId: o.proveedorId })
                    }
                  >
                    Recibir
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      <Tabla
        titulo="Recepciones"
        tono={(r) => (r.enRevision > 0 ? 'aviso' : undefined)}
        filas={recibidas}
        clave={(r) => r.id}
        vacio={
          hay
            ? 'Ninguna recepción coincide. Cambia o limpia los filtros.'
            : 'Todavía no se recibió mercadería.'
        }
        columnas={[
          {
            titulo: 'Factura o guía',
            celda: (r) => (
              <>
                <b>{r.documento}</b>
                <small className="tenue">{r.desdeXml ? 'Desde XML' : 'A mano'}</small>
              </>
            ),
          },
          { titulo: 'Proveedor', celda: (r) => r.proveedor },
          { titulo: 'Orden', celda: (r) => r.orden ?? '—' },
          { titulo: 'Líneas', numero: true, celda: (r) => r.lineas },
          {
            titulo: 'Estado',
            celda: (r) =>
              r.enRevision > 0 ? (
                <Etiqueta tono="aviso">{r.enRevision} por revisar</Etiqueta>
              ) : (
                <Etiqueta tono="bien">En inventario</Etiqueta>
              ),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (r) => (
              <button
                className="boton chico"
                onClick={() => setVentana({ cual: 'revisar', id: r.id })}
              >
                {r.enRevision > 0 ? 'Revisar' : 'Ver'}
              </button>
            ),
          },
        ]}
      />
      {ventana?.cual === 'orden' && (
        <NuevaOrden proveedores={lista?.proveedores ?? []} alCerrar={cerrar} alCrear={listo} />
      )}
      {ventana?.cual === 'ver' && <VerOrden id={ventana.id} alCerrar={cerrar} alAnular={listo} />}
      {ventana?.cual === 'recibir' && (
        <Recibir
          proveedores={lista?.proveedores ?? []}
          proveedorId={ventana.proveedorId}
          ordenId={ventana.ordenId}
          alCerrar={cerrar}
          alRecibir={listo}
        />
      )}
      {ventana?.cual === 'revisar' && (
        <Revisar id={ventana.id} alCerrar={cerrar} alConfirmar={listo} />
      )}
      {ventana?.cual === 'proveedor' && (
        <NuevoProveedor
          ruc={ventana.ruc}
          alCerrar={cerrar}
          alCrear={(nombre) => {
            recargarProveedores();
            listo(`${nombre} quedó registrado. Ahora vuelve a importar la factura.`);
          }}
        />
      )}
    </>
  );
}

/** «Llegó el encargo E-00004: avísale al cliente». Vacío si no llegó ninguno. */
export const avisoDeEncargos = ({ encargosQueLlegaron: e }: Llegaron) =>
  e.length === 0
    ? ''
    : ` ${e.length === 1 ? 'Llegó el encargo' : 'Llegaron los encargos'} ${e.map(({ numero }) => numero).join(', ')}: avisa al cliente desde «Encargos».`;
