import {
  Area,
  Aviso,
  Campo,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  fechaYHora,
  pedir,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';

interface Ticket {
  id: string;
  numero: number;
  asunto: string;
  estado: 'abierto' | 'respondido' | 'cerrado';
  creadoEn: string;
  mensajes: { deBotica: boolean; autor: string; texto: string; creadoEn: string }[];
}
const ESTADO = {
  abierto: ['Esperando respuesta', 'aviso'],
  respondido: ['Respondido', 'bien'],
  cerrado: ['Cerrado', undefined],
} as const;
const CATEGORIAS = [
  { valor: 'comprobantes', nombre: 'Boletas y facturas' },
  { valor: 'inventario', nombre: 'Inventario' },
  { valor: 'caja', nombre: 'Caja' },
  { valor: 'cumplimiento', nombre: 'Cumplimiento DIGEMID' },
  { valor: 'configuracion', nombre: 'Configuración' },
  { valor: 'otro', nombre: 'Otra cosa' },
];

export function Ayuda() {
  const { datos, falla, recargar } = useDatos<{ tickets: Ticket[] }>('ayuda');
  const [abriendo, setAbriendo] = useState(false);
  const [aviso, setAviso] = useState<string>();
  return (
    <>
      <Titulo
        detalle="Escríbele al equipo de BoticaPro. La respuesta llega a esta misma pantalla."
        acciones={
          <button className="boton principal" onClick={() => setAbriendo(true)}>
            Pedir ayuda
          </button>
        }
      >
        Ayuda
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      {datos?.tickets.length === 0 && (
        <p className="vacio">Todavía no pediste ayuda. Si algo no sale, cuéntanos.</p>
      )}
      {datos?.tickets.map((t) => (
        <Conversacion key={t.id} ticket={t} alEscribir={recargar} />
      ))}
      {abriendo && (
        <NuevoPedido
          alCerrar={() => setAbriendo(false)}
          alEnviar={() => {
            setAbriendo(false);
            setAviso('Recibimos tu pedido. Te respondemos aquí mismo.');
            recargar();
          }}
        />
      )}
    </>
  );
}

function Conversacion({ ticket: t, alEscribir }: { ticket: Ticket; alEscribir: () => void }) {
  const [texto, setTexto] = useState('');
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'ayuda', { ticketId: t.id, texto });
      setTexto('');
      alEscribir();
    });
  }
  return (
    <details className="tarjeta ancha" open={t.estado === 'respondido'}>
      <summary>
        <b>{t.asunto}</b> <Etiqueta tono={ESTADO[t.estado][1]}>{ESTADO[t.estado][0]}</Etiqueta>
        <small className="tenue">
          Pedido {t.numero} · {fechaYHora(t.creadoEn)}
        </small>
      </summary>
      <ul className="mensajes">
        {t.mensajes.map((m, i) => (
          <li key={i} className={m.deBotica ? 'propio' : ''}>
            <small className="tenue">
              {m.deBotica ? m.autor : `${m.autor} · BoticaPro`} · {fechaYHora(m.creadoEn)}
            </small>
            <p>{m.texto}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={enviar}>
        <Area etiqueta="Responder" value={texto} alCambiar={setTexto} rows={2} />
        <Falla mensaje={mensaje} />
        <button className="boton" disabled={ocupado || !texto.trim()}>
          Enviar
        </button>
      </form>
    </details>
  );
}

function NuevoPedido({ alCerrar, alEnviar }: { alCerrar: () => void; alEnviar: () => void }) {
  const [d, setD] = useState({ asunto: '', categoria: 'comprobantes', texto: '' });
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'ayuda', d);
      alEnviar();
    });
  }
  return (
    <Dialogo titulo="Pedir ayuda" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Elegir
          etiqueta="Sobre qué es"
          value={d.categoria}
          alCambiar={(categoria) => setD({ ...d, categoria })}
          opciones={CATEGORIAS}
        />
        <Campo etiqueta="Asunto" value={d.asunto} alCambiar={(asunto) => setD({ ...d, asunto })} />
        <Area
          etiqueta="Qué pasó"
          rows={5}
          value={d.texto}
          alCambiar={(texto) => setD({ ...d, texto })}
        />
        <p className="tenue">No escribas nombres ni datos de pacientes.</p>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Enviar
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
