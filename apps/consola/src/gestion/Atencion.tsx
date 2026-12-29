import {
  Area,
  Aviso,
  Barras,
  Campo,
  dia,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  fechaYHora,
  hoyEnLima,
  Indicadores,
  pedir,
  soles,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';

interface Ticket {
  id: string;
  numero: number;
  asunto: string;
  categoria: string;
  prioridad: string;
  estado: 'abierto' | 'respondido' | 'cerrado';
  creadoEn: string;
  respondidoEn: string | null;
  cuenta: string;
  mensajes: { deBotica: boolean; autor: string; texto: string; creadoEn: string }[];
}
const CATEGORIAS: Record<string, string> = {
  comprobantes: 'Comprobantes',
  inventario: 'Inventario',
  caja: 'Caja',
  cumplimiento: 'Cumplimiento',
  configuracion: 'Configuración',
  otro: 'Otro tema',
};
const PRIORIDADES: Record<string, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const ESTADO = {
  abierto: ['Por responder', 'mal'],
  respondido: ['Respondido', 'bien'],
  cerrado: ['Cerrado', undefined],
} as const;

export function Soporte() {
  const { datos, falla, recargar } = useDatos<{ tickets: Ticket[] }>('tickets');
  const { datos: libro, recargar: releerLibro } = useDatos<{ reclamos: Reclamo[] }>('reclamos');
  const [abierto, setAbierto] = useState<Ticket | Reclamo>();
  const tickets = datos?.tickets ?? [];
  const minutos = tickets
    .filter((t) => t.respondidoEn)
    .map((t) => (Date.parse(t.respondidoEn!) - Date.parse(t.creadoEn)) / 60_000)
    .sort((a, b) => a - b);
  const mediana = minutos[Math.floor(minutos.length / 2)];
  const temas = Object.entries(Object.groupBy(tickets, (t) => t.categoria));
  const cerrar = () => {
    setAbierto(undefined);
    recargar();
    releerLibro();
  };
  return (
    <>
      <Titulo detalle="Lo que piden las boticas. Si el mismo tema se repite en varias, hay que arreglar el producto.">
        Soporte
      </Titulo>
      <Falla mensaje={falla} />
      <Indicadores
        de={[
          {
            nombre: 'Por responder',
            valor: tickets.filter((t) => t.estado === 'abierto').length,
            tono: tickets.some((t) => t.estado === 'abierto') ? 'aviso' : 'bien',
          },
          {
            nombre: 'Primera respuesta',
            valor:
              mediana === undefined
                ? '—'
                : mediana < 90
                  ? `${Math.ceil(mediana)} min`
                  : `${Math.round(mediana / 60)} h`,
            nota: 'La mitad se responde antes',
          },
          {
            nombre: 'Reclamos sin responder',
            valor: libro?.reclamos.filter((r) => !r.respondidoEn).length,
            nota: 'Del Libro de Reclamaciones',
          },
        ]}
      />
      <Tabla
        titulo="Pedidos de ayuda"
        filas={datos?.tickets}
        clave={(t) => t.id}
        vacio="Ninguna botica pidió ayuda."
        columnas={[
          {
            titulo: 'Pedido',
            celda: (t) => (
              <>
                <b>{t.asunto}</b>
                <small className="tenue">
                  {t.numero} · {CATEGORIAS[t.categoria]} · {fechaYHora(t.creadoEn)}
                </small>
              </>
            ),
          },
          { titulo: 'Botica', celda: (t) => t.cuenta },
          { titulo: 'Prioridad', celda: (t) => PRIORIDADES[t.prioridad] },
          {
            titulo: 'Estado',
            celda: (t) => <Etiqueta tono={ESTADO[t.estado][1]}>{ESTADO[t.estado][0]}</Etiqueta>,
          },
          {
            titulo: '',
            celda: (t) => (
              <button
                className="boton chico"
                aria-label={`Abrir el pedido ${t.numero}`}
                onClick={() => setAbierto(t)}
              >
                Abrir
              </button>
            ),
          },
        ]}
      />
      {temas.length > 0 && (
        <section className="tarjeta ancha">
          <h2>Temas más frecuentes</h2>
          <Barras
            de={temas
              .map(([categoria, lista]) => {
                const boticas = new Set(lista!.map((t) => t.cuenta)).size;
                return {
                  nombre: CATEGORIAS[categoria]!,
                  valor: lista!.length,
                  texto: `${lista!.length} en ${boticas} ${boticas === 1 ? 'botica' : 'boticas'}`,
                };
              })
              .sort((a, b) => b.valor - a.valor)}
          />
        </section>
      )}
      <Tabla
        titulo="Libro de Reclamaciones"
        filas={libro?.reclamos}
        clave={(r) => r.id}
        vacio="No hay reclamos."
        columnas={[
          {
            titulo: 'Hoja',
            celda: (r) => (
              <>
                <b>{hojaDe(r)}</b>
                <small className="tenue">{fechaYHora(r.creadoEn)}</small>
              </>
            ),
          },
          { titulo: 'Tipo', celda: (r) => (r.tipo === 'queja' ? 'Queja' : 'Reclamo') },
          { titulo: 'Quién', celda: (r) => r.nombre },
          {
            titulo: 'Estado',
            celda: (r) => (
              <Etiqueta tono={r.respondidoEn ? 'bien' : 'mal'}>
                {r.respondidoEn ? 'Respondido' : 'Por responder'}
              </Etiqueta>
            ),
          },
          {
            titulo: '',
            celda: (r) => (
              <button
                className="boton chico"
                aria-label={`Abrir la hoja ${r.numero}`}
                onClick={() => setAbierto(r)}
              >
                Abrir
              </button>
            ),
          },
        ]}
      />
      {abierto && 'mensajes' in abierto && <Conversacion ticket={abierto} alCerrar={cerrar} />}
      {abierto && 'pedido' in abierto && <Hoja reclamo={abierto} alCerrar={cerrar} />}
    </>
  );
}

interface Reclamo {
  id: string;
  numero: number;
  tipo: string;
  nombre: string;
  documento: string;
  domicilio: string;
  telefono: string | null;
  correo: string;
  apoderado: string | null;
  monto: string | null;
  servicio: string;
  detalle: string;
  pedido: string;
  creadoEn: string;
  respuesta: string | null;
  respondidoEn: string | null;
}
const hojaDe = (r: Reclamo) =>
  `${String(r.numero).padStart(5, '0')}-${fechaYHora(r.creadoEn).slice(6, 10)}`;

function Hoja({ reclamo: r, alCerrar }: { reclamo: Reclamo; alCerrar: () => void }) {
  const [respuesta, setRespuesta] = useState('');
  const { ocupado, mensaje, ejecutar } = useAccion();
  return (
    <Dialogo titulo={`Hoja ${hojaDe(r)}`} ancho alCerrar={ocupado ? undefined : alCerrar}>
      <ul className="lista">
        {(
          [
            ['Persona', `${r.nombre}, documento ${r.documento}`],
            ['Apoderado', r.apoderado],
            ['Domicilio', r.domicilio],
            ['Contacto', [r.correo, r.telefono].filter(Boolean).join(' · ')],
            ['Contrató', [r.servicio, r.monto && soles(r.monto)].filter(Boolean).join(' · ')],
            ['Detalle', r.detalle],
            ['Pide', r.pedido],
            ['Respuesta', r.respuesta],
          ] as const
        )
          .filter(([, valor]) => valor)
          .map(([nombre, valor]) => (
            <li key={nombre}>
              <span>{nombre}</span>
              <b>{valor}</b>
            </li>
          ))}
      </ul>
      {!r.respondidoEn && (
        <>
          <Area etiqueta="Respuesta" rows={4} value={respuesta} alCambiar={setRespuesta} />
          <p className="tenue">
            Queda registrada con tu nombre. Todavía no se envía sola: mándala también a su correo.
          </p>
          <Falla mensaje={mensaje} />
          <div className="acciones">
            <button
              className="boton principal"
              disabled={ocupado}
              onClick={() =>
                void ejecutar(async () => {
                  await pedir('POST', `reclamos/${r.id}/respuesta`, { respuesta });
                  alCerrar();
                })
              }
            >
              Guardar respuesta
            </button>
          </div>
        </>
      )}
    </Dialogo>
  );
}

function Conversacion({ ticket: t, alCerrar }: { ticket: Ticket; alCerrar: () => void }) {
  const [texto, setTexto] = useState('');
  const [prioridad, setPrioridad] = useState(t.prioridad);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const responder = (cerrar: boolean) =>
    ejecutar(async () => {
      await pedir('POST', `tickets/${t.id}/respuesta`, { texto, cerrar });
      alCerrar();
    });
  return (
    <Dialogo titulo={`${t.numero}. ${t.asunto}`} ancho alCerrar={ocupado ? undefined : alCerrar}>
      <p className="tenue">{t.cuenta}</p>
      <ul className="mensajes">
        {t.mensajes.map((m, i) => (
          <li key={i} className={m.deBotica ? '' : 'propio'}>
            <small className="tenue">
              {m.autor} · {fechaYHora(m.creadoEn)}
            </small>
            <p>{m.texto}</p>
          </li>
        ))}
      </ul>
      <Elegir
        etiqueta="Prioridad"
        value={prioridad}
        alCambiar={(nueva) =>
          void ejecutar(async () => {
            await pedir('PUT', `tickets/${t.id}/prioridad`, { prioridad: nueva });
            setPrioridad(nueva);
          })
        }
        opciones={Object.entries(PRIORIDADES).map(([valor, nombre]) => ({ valor, nombre }))}
      />
      <Area etiqueta="Respuesta" value={texto} alCambiar={setTexto} />
      <Falla mensaje={mensaje} />
      <div className="acciones">
        <button
          className="boton"
          disabled={ocupado || !texto.trim()}
          onClick={() => void responder(true)}
        >
          Responder y cerrar
        </button>
        <button
          className="boton principal"
          disabled={ocupado || !texto.trim()}
          onClick={() => void responder(false)}
        >
          Responder
        </button>
      </div>
    </Dialogo>
  );
}

interface Comunicado {
  id: string;
  titulo: string;
  cuerpo: string;
  plan: string | null;
  hasta: string;
  publicadoEn: string;
  retiradoEn: string | null;
  operador: string;
}

export function Comunicados() {
  const { datos, falla, recargar } = useDatos<{ comunicados: Comunicado[] }>('comunicados');
  const [d, setD] = useState({ titulo: '', cuerpo: '', plan: '', hasta: hoyEnLima(15) });
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  function publicar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'comunicados', d);
      setD({ ...d, titulo: '', cuerpo: '' });
      setAviso('Publicado. Las boticas lo ven en su pantalla de inicio.');
      recargar();
    });
  }
  return (
    <>
      <Titulo detalle="Avisos dentro del producto. Salen en la pantalla de inicio de cada botica.">
        Comunicados
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      <form className="tarjeta ancha" onSubmit={publicar}>
        <h2>Comunicado nuevo</h2>
        <Campo etiqueta="Título" value={d.titulo} alCambiar={(titulo) => setD({ ...d, titulo })} />
        <Area etiqueta="Texto" value={d.cuerpo} alCambiar={(cuerpo) => setD({ ...d, cuerpo })} />
        <div className="dos-columnas">
          <Elegir
            etiqueta="Para"
            value={d.plan}
            vacia="Todas las boticas"
            alCambiar={(plan) => setD({ ...d, plan })}
            opciones={[
              { valor: 'botica', nombre: 'Plan Botica' },
              { valor: 'cumplimiento', nombre: 'Plan Botica + Cumplimiento' },
              { valor: 'cadena', nombre: 'Plan Cadena' },
            ]}
          />
          <Campo
            etiqueta="Se muestra hasta"
            type="date"
            min={hoyEnLima()}
            value={d.hasta}
            alCambiar={(hasta) => setD({ ...d, hasta })}
          />
        </div>
        <button className="boton principal" disabled={ocupado}>
          Publicar
        </button>
      </form>
      <Tabla
        titulo="Publicados"
        filas={datos?.comunicados}
        clave={(k) => k.id}
        vacio="Todavía no hay comunicados."
        columnas={[
          {
            titulo: 'Comunicado',
            celda: (k) => (
              <>
                <b>{k.titulo}</b>
                <small className="tenue">{k.cuerpo}</small>
              </>
            ),
          },
          { titulo: 'Para', celda: (k) => k.plan ?? 'Todas' },
          { titulo: 'Hasta', celda: (k) => dia(k.hasta) },
          {
            titulo: 'Estado',
            celda: (k) =>
              k.retiradoEn || k.hasta < hoyEnLima() ? (
                <Etiqueta>Terminó</Etiqueta>
              ) : (
                <button
                  className="boton chico"
                  disabled={ocupado}
                  aria-label={`Retirar ${k.titulo}`}
                  onClick={() =>
                    void ejecutar(async () => {
                      await pedir('POST', `comunicados/${k.id}/retirar`);
                      recargar();
                    })
                  }
                >
                  Retirar
                </button>
              ),
          },
        ]}
      />
    </>
  );
}
