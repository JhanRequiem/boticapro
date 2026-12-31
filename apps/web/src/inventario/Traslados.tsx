import {
  Aviso,
  Campo,
  dia,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  fechaYHora,
  Indicadores,
  pedir,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
  coincide,
  Filtros,
  useFiltros,
} from '@boticapro/ui';
import { useState } from 'react';
import { puedeEditarInventario } from '../permisos';
import { plazo, type Lote } from './Inventario';

interface Traslado {
  id: string;
  guia: string;
  origen: string;
  destino: string;
  entrante: boolean;
  enviadoEn: string;
  enviadoPor: string;
  recibidoEn: string | null;
  recibidoPor: string | null;
  lotes: number;
  unidades: number;
}
interface Guia extends Pick<
  Traslado,
  'id' | 'guia' | 'entrante' | 'enviadoEn' | 'enviadoPor' | 'recibidoEn' | 'recibidoPor'
> {
  empresa: { razonSocial: string; ruc: string };
  origen: { nombre: string; direccion: string };
  destino: { nombre: string; direccion: string };
  items: { producto: string; lote: string; vencimiento: string; unidades: number }[];
}
interface Sede {
  id: string;
  nombre: string;
}

/** Mercadería de una sede a otra: sale al enviarla y entra cuando la reciben (RN-INV-10). */
export function Traslados({ rol }: { rol: string }) {
  const { datos, falla, recargar } = useDatos<{ traslados: Traslado[]; sedes: Sede[] }>(
    'traslados',
  );
  const [creando, setCreando] = useState(false);
  const [abierto, setAbierto] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', estado: '' });
  const estadoDe = (t: Traslado) =>
    t.recibidoEn ? 'recibido' : t.entrante ? 'por_recibir' : 'en_camino';
  const visibles = datos?.traslados.filter(
    (t) =>
      (!filtros.estado || estadoDe(t) === filtros.estado) &&
      coincide(filtros.buscar, t.guia, t.origen, t.destino, t.enviadoPor),
  );
  const edita = puedeEditarInventario(rol);
  const cuantos = (si: (t: Traslado) => boolean) => datos?.traslados.filter(si).length;
  const porRecibir = cuantos((t) => t.entrante && !t.recibidoEn);

  return (
    <>
      <Titulo
        detalle="El lote llega con su mismo número, vencimiento y costo. Mientras viaja no se vende en ninguna sede."
        acciones={
          edita &&
          (datos?.sedes.length ?? 0) > 0 && (
            <button className="boton principal" onClick={() => setCreando(true)}>
              Enviar a otra sede
            </button>
          )
        }
      >
        Traslados entre sedes
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      {datos?.sedes.length === 0 && (
        <p className="nota aviso">
          Solo tienes una sede activa. Abre otra en «Usuarios y sedes» para trasladar mercadería.
        </p>
      )}
      <Indicadores
        de={[
          {
            nombre: 'Por recibir aquí',
            valor: porRecibir,
            tono: porRecibir ? 'aviso' : undefined,
            nota: 'Vienen de otra sede',
            icono: 'inventario',
          },
          {
            nombre: 'Enviados, en camino',
            valor: cuantos((t) => !t.entrante && !t.recibidoEn),
            nota: 'Faltan recibir en destino',
            icono: 'traslados',
          },
        ]}
      />
      <Filtros
        etiqueta="Guía, sede o quien envió"
        ejemplo="Ej. T-00003"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[visibles?.length, 'traslado', 'traslados']}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Estado"
          vacia="Todos"
          value={filtros.estado}
          alCambiar={(estado) => poner({ estado })}
          opciones={[
            { valor: 'por_recibir', nombre: 'Por recibir' },
            { valor: 'en_camino', nombre: 'En camino' },
            { valor: 'recibido', nombre: 'Recibidos' },
          ]}
        />
      </Filtros>
      <Tabla
        titulo="Guías de traslado"
        tono={(t) => (estadoDe(t) === 'por_recibir' ? 'aviso' : undefined)}
        filas={visibles}
        clave={(t) => t.id}
        vacio={
          hay
            ? 'Ningún traslado coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay traslados.'
        }
        columnas={[
          {
            titulo: 'Guía',
            celda: (t) => (
              <>
                <b>{t.guia}</b>
                <small className="tenue">{fechaYHora(t.enviadoEn)}</small>
              </>
            ),
          },
          {
            titulo: 'De',
            celda: (t) => (
              <>
                {t.origen}
                <small className="tenue">{t.enviadoPor}</small>
              </>
            ),
          },
          {
            titulo: 'A',
            celda: (t) => (
              <>
                {t.destino}
                {t.recibidoPor && <small className="tenue">{t.recibidoPor}</small>}
              </>
            ),
          },
          { titulo: 'Lotes', numero: true, celda: (t) => t.lotes },
          { titulo: 'Unidades', numero: true, celda: (t) => t.unidades },
          {
            titulo: 'Estado',
            celda: (t) =>
              t.recibidoEn ? (
                <Etiqueta tono="bien">Recibido</Etiqueta>
              ) : (
                <Etiqueta tono="aviso">{t.entrante ? 'Por recibir' : 'En camino'}</Etiqueta>
              ),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            celda: (t) => (
              <div className="fila-acciones">
                <button
                  className={`boton chico ${edita && t.entrante && !t.recibidoEn ? 'principal' : ''}`}
                  aria-label={`${edita && t.entrante && !t.recibidoEn ? 'Recibir' : 'Ver guía'} ${t.guia}`}
                  onClick={() => setAbierto(t.id)}
                >
                  {edita && t.entrante && !t.recibidoEn ? 'Recibir' : 'Ver guía'}
                </button>
              </div>
            ),
          },
        ]}
      />
      {creando && (
        <Enviar
          sedes={datos!.sedes}
          alCerrar={() => setCreando(false)}
          alEnviar={(guia) => {
            setCreando(false);
            setAbierto(guia.id);
            setAviso(`${guia.guia} salió hacia ${guia.destino.nombre}.`);
            recargar();
          }}
        />
      )}
      {abierto && (
        <VerGuia
          id={abierto}
          edita={edita}
          alCerrar={() => setAbierto(undefined)}
          alRecibir={({ guia }) => {
            setAbierto(undefined);
            setAviso(`${guia} recibido: esos lotes ya están en tu inventario.`);
            recargar();
          }}
        />
      )}
    </>
  );
}

function Enviar({
  sedes,
  alCerrar,
  alEnviar,
}: {
  sedes: Sede[];
  alCerrar: () => void;
  alEnviar: (guia: Guia) => void;
}) {
  const [destinoId, setDestinoId] = useState(sedes.length === 1 ? sedes[0]!.id : '');
  const [texto, setTexto] = useState('');
  const { datos, falla } = useDatos<{ lotes: Lote[]; hayMas: boolean }>(
    `lotes?buscar=${encodeURIComponent(texto)}`,
    texto ? 200 : 0,
  );
  const vigentes = datos?.lotes.filter(({ dias }) => dias >= 0);
  // Se guarda lo escrito aunque se busque otro producto.
  const [salen, setSalen] = useState<Record<string, { lote: Lote; unidades: string }>>({});
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  const elegidos = Object.values(salen).filter(({ unidades }) => unidades.trim());

  return (
    <Dialogo ancho titulo="Enviar a otra sede" alCerrar={ocupado ? undefined : alCerrar}>
      <Elegir
        etiqueta="Sede que recibe"
        vacia="Elige una"
        value={destinoId}
        alCambiar={setDestinoId}
        opciones={sedes.map(({ id, nombre }) => ({ valor: id, nombre }))}
      />
      <Campo
        etiqueta="Buscar por producto o lote"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Falla mensaje={falla} />
      <Tabla
        filas={vigentes?.slice(0, 30)}
        clave={(l) => l.id}
        vacio="No hay lotes vigentes que coincidan."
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
          { titulo: 'Hay', numero: true, celda: (l) => l.stock },
          {
            titulo: 'Se envían',
            celda: (lote) => (
              <input
                className="corto"
                inputMode="numeric"
                placeholder="0"
                aria-label={`Se envían de ${lote.producto}, lote ${lote.lote}`}
                value={salen[lote.id]?.unidades ?? ''}
                onChange={(e) =>
                  setSalen({ ...salen, [lote.id]: { lote, unidades: e.target.value } })
                }
              />
            ),
          },
        ]}
      />
      {vigentes && (vigentes.length > 30 || datos!.hayMas) && (
        <p className="tenue">Hay más. Busca para acortar la lista.</p>
      )}
      {elegidos.length > 0 && (
        <p>
          Se envían:{' '}
          {elegidos
            .map(({ lote, unidades }) => `${unidades} de ${lote.producto} (${lote.lote})`)
            .join(', ')}
          .
        </p>
      )}
      <Falla mensaje={mensaje} />
      <div className="acciones">
        <button className="boton" disabled={ocupado} onClick={alCerrar}>
          Cancelar
        </button>
        <button
          className="boton principal"
          disabled={ocupado || elegidos.length === 0}
          onClick={() => {
            if (!destinoId) return setMensaje('Elige qué sede recibe');
            if (elegidos.some(({ unidades }) => !/^\d+$/.test(unidades.trim()))) {
              return setMensaje('Las cantidades van en unidades enteras');
            }
            void ejecutar(async () =>
              alEnviar(
                await pedir<Guia>('POST', 'traslados', {
                  destinoId,
                  lotes: elegidos.map(({ lote, unidades }) => ({
                    loteId: lote.id,
                    unidades: Number(unidades),
                  })),
                }),
              ),
            );
          }}
        >
          Enviar y hacer la guía
        </button>
      </div>
    </Dialogo>
  );
}

function VerGuia({
  id,
  edita,
  alCerrar,
  alRecibir,
}: {
  id: string;
  edita: boolean;
  alCerrar: () => void;
  alRecibir: (guia: Guia) => void;
}) {
  const { datos: guia, falla } = useDatos<Guia>(`traslados/${id}`);
  const { ocupado, mensaje, ejecutar } = useAccion();
  return (
    <Dialogo ancho titulo={`Guía ${guia?.guia ?? ''}`} alCerrar={ocupado ? undefined : alCerrar}>
      <Falla mensaje={falla ?? mensaje} />
      {guia && (
        <>
          <div className="hoja">
            <h1>Traslado interno {guia.guia}</h1>
            <p>
              <b>{guia.empresa.razonSocial}</b> · RUC {guia.empresa.ruc}
            </p>
            <p>
              Sale de <b>{guia.origen.nombre}</b>, {guia.origen.direccion}
            </p>
            <p>
              Va a <b>{guia.destino.nombre}</b>, {guia.destino.direccion}
            </p>
            <p>Enviado el {fechaYHora(guia.enviadoEn)}</p>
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
                {guia.items.map((i) => (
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
              <span>Envía: {guia.enviadoPor}</span>
              <span>Recibe: {guia.recibidoPor ?? ''}</span>
            </div>
            <p className="tenue">
              Documento interno. Para mover la mercadería por la calle, SUNAT pide además la guía de
              remisión electrónica.
            </p>
          </div>
          <div className="acciones">
            <button className="boton" onClick={() => window.print()}>
              Imprimir
            </button>
            {edita && guia.entrante && !guia.recibidoEn && (
              <button
                className="boton principal"
                disabled={ocupado}
                onClick={() =>
                  void ejecutar(async () =>
                    alRecibir(await pedir<Guia>('POST', `traslados/${id}/recibir`)),
                  )
                }
              >
                Recibí todo lo de la guía
              </button>
            )}
          </div>
          {edita && guia.entrante && !guia.recibidoEn && (
            <p className="tenue">
              Si algo llegó roto o de menos, recíbelo igual y regístralo aquí con una baja o un
              conteo: así queda dicho quién y por qué.
            </p>
          )}
        </>
      )}
    </Dialogo>
  );
}
