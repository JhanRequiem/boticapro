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
  Marcar,
  pedir,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { diasDesde, type Cuenta } from './tipos';

interface Lead {
  id: string;
  nombre: string;
  correo: string | null;
  whatsapp: string | null;
  botica: string | null;
  distrito: string | null;
  sedes: number | null;
  sistemaActual: string | null;
  formulario: string;
  etapa: string;
  motivoPerdida: string | null;
  puntaje: number;
  utmSource: string | null;
  utmCampaign: string | null;
  paginaEntrada: string | null;
  consiente: boolean;
  proximoPaso: string | null;
  tenantId: string | null;
  creadoEn: string;
  etapaDesde: string;
  mensaje: string | null;
  recurso: string | null;
  responsable: string | null;
}
interface Ficha extends Lead {
  actividades: { tipo: string; detalle: string; creadoEn: string; operador: string | null }[];
}

const ETAPAS: [string, string][] = [
  ['suscriptor', 'Suscriptor'],
  ['nuevo', 'Nuevo'],
  ['contactado', 'Contactado'],
  ['demo_agendada', 'Demo agendada'],
  ['demo_hecha', 'Demo hecha'],
  ['prueba', 'En prueba'],
  ['propuesta', 'Propuesta'],
  ['ganado', 'Ganado'],
  ['perdido', 'Perdido'],
];
const nombreDe = (etapa: string) => ETAPAS.find(([id]) => id === etapa)?.[1] ?? etapa;
const enSedes = (n: number | null) => n && `${n} ${n === 1 ? 'sede' : 'sedes'}`;
const FORMULARIOS: Record<string, string> = {
  demo: 'Pidió una demo',
  prueba: 'Abrió una prueba',
  recurso: 'Descargó una guía',
  contacto: 'Escribió por el sitio',
  chat: 'WhatsApp',
  prospeccion: 'Prospección',
  canal: 'Gremio o socio',
};
const ACTIVIDADES: Record<string, string> = {
  llamada: 'Llamada',
  whatsapp: 'WhatsApp',
  correo: 'Correo',
  demo: 'Demo',
  nota: 'Nota',
  cambio_etapa: 'Cambio de etapa',
};

export function Leads() {
  const { datos, falla, recargar } = useDatos<{
    leads: Lead[];
    fuentes: { fuente: string; campana: string | null; leads: number; ganados: number }[];
    tiempos: { etapa: string; dias: number }[];
  }>('leads');
  const { datos: pendientes, recargar: releerAvisos } = useDatos<{
    avisos: { leadId: string; texto: string }[];
  }>('leads/avisos');
  const [abierta, setAbierta] = useState<'nuevo' | { id: string }>();
  const [aviso, setAviso] = useState<string>();
  const leads = datos?.leads ?? [];
  const motivos = Object.entries(
    Object.groupBy(
      leads.filter((l) => l.etapa === 'perdido'),
      (l) => l.motivoPerdida ?? '',
    ),
  );
  const releer = () => {
    recargar();
    releerAvisos();
  };
  return (
    <>
      <Titulo
        detalle="Todo contacto con su origen: el sitio, una campaña, un gremio o una llamada."
        acciones={
          <button className="boton principal" onClick={() => setAbierta('nuevo')}>
            Registrar contacto
          </button>
        }
      >
        Contactos
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      {!!pendientes?.avisos.length && (
        <section className="nota aviso">
          <b>Te toca atender</b>
          <ul className="lista">
            {pendientes.avisos.map((a) => (
              <li key={a.leadId + a.texto}>
                <span>{a.texto}</span>
                <button
                  className="boton chico"
                  aria-label={`Abrir: ${a.texto}`}
                  onClick={() => setAbierta({ id: a.leadId })}
                >
                  Abrir
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Indicadores
        de={[
          {
            nombre: 'En seguimiento',
            valor: leads.filter((l) => !['ganado', 'perdido', 'suscriptor'].includes(l.etapa))
              .length,
          },
          {
            nombre: 'Llegaron en 30 días',
            valor: leads.filter((l) => diasDesde(l.creadoEn) <= 30).length,
          },
          {
            nombre: 'Ganados',
            valor: leads.filter((l) => l.etapa === 'ganado').length,
            tono: 'bien',
          },
          { nombre: 'Perdidos', valor: leads.filter((l) => l.etapa === 'perdido').length },
        ]}
      />
      <div className="kanban" tabIndex={0} role="group" aria-label="Contactos por etapa">
        {ETAPAS.map(([etapa, nombre]) => {
          const suyos = leads.filter((l) => l.etapa === etapa);
          const dias = datos?.tiempos.find((t) => t.etapa === etapa)?.dias;
          return (
            <section key={etapa}>
              <h2>
                {nombre} <span>{suyos.length}</span>
              </h2>
              {dias !== undefined && <small className="tenue">{dias} días en promedio</small>}
              {suyos.map((l) => (
                <button key={l.id} onClick={() => setAbierta({ id: l.id })}>
                  <b>{l.botica ?? l.nombre}</b>
                  <small>{[l.distrito, enSedes(l.sedes)].filter(Boolean).join(' · ')}</small>
                  <small>{l.utmSource ?? FORMULARIOS[l.formulario]}</small>
                  <small>
                    Puntaje {l.puntaje}
                    {l.proximoPaso && ` · Próximo paso ${dia(l.proximoPaso)}`}
                  </small>
                </button>
              ))}
            </section>
          );
        })}
      </div>
      <div className="dos-columnas">
        <section className="tarjeta ancha">
          <h2>De dónde llegan</h2>
          {datos?.fuentes.length ? (
            <Barras
              de={datos.fuentes.map((f) => ({
                nombre: [f.fuente, f.campana].filter(Boolean).join(' · '),
                valor: f.leads,
                texto: `${f.leads}, ${f.ganados} ${f.ganados === 1 ? 'ganado' : 'ganados'}`,
              }))}
            />
          ) : (
            <p className="tenue">Todavía no hay contactos.</p>
          )}
        </section>
        <section className="tarjeta ancha">
          <h2>Por qué se pierden</h2>
          {motivos.length ? (
            <Barras
              de={motivos.map(([nombre, lista]) => ({
                nombre,
                valor: lista!.length,
                texto: String(lista!.length),
              }))}
            />
          ) : (
            <p className="tenue">Ningún contacto perdido en 60 días.</p>
          )}
        </section>
      </div>
      {abierta === 'nuevo' && (
        <Nuevo
          alCerrar={() => setAbierta(undefined)}
          alCrear={() => {
            setAbierta(undefined);
            setAviso('Contacto registrado.');
            releer();
          }}
        />
      )}
      {typeof abierta === 'object' && (
        <Seguimiento
          key={abierta.id}
          id={abierta.id}
          alCambiar={releer}
          alCerrar={() => {
            setAbierta(undefined);
            releerAvisos();
          }}
        />
      )}
    </>
  );
}

function Seguimiento({
  id,
  alCambiar,
  alCerrar,
}: {
  id: string;
  alCambiar: () => void;
  alCerrar: () => void;
}) {
  const { datos: l, falla, recargar } = useDatos<Ficha>(`leads/${id}`);
  const [etapa, setEtapa] = useState('');
  const [motivo, setMotivo] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [tipo, setTipo] = useState('llamada');
  const [detalle, setDetalle] = useState('');
  const [proximoPaso, setProximoPaso] = useState('');
  const { ocupado, mensaje, ejecutar } = useAccion();
  const { datos: cuentas } = useDatos<{ cuentas: Cuenta[] }>(etapa === 'ganado' ? 'cuentas' : null);
  const listo = () => {
    setEtapa('');
    setDetalle('');
    recargar();
    alCambiar();
  };
  return (
    <Dialogo
      titulo={l?.botica ?? l?.nombre ?? 'Contacto'}
      ancho
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <Falla mensaje={falla ?? mensaje} />
      {l && (
        <>
          <p className="etiquetas">
            <Etiqueta tono="bien">{nombreDe(l.etapa)}</Etiqueta>
            <Etiqueta>Puntaje {l.puntaje}</Etiqueta>
            <Etiqueta tono={l.consiente ? 'bien' : 'aviso'}>
              {l.consiente ? 'Acepta comunicaciones' : 'Solo responder su pedido, sin campañas'}
            </Etiqueta>
          </p>
          <ul className="lista">
            {(
              [
                ['Persona', l.nombre],
                ['Contacto', [l.whatsapp, l.correo].filter(Boolean).join(' · ')],
                [
                  'Botica',
                  [l.distrito, enSedes(l.sedes), l.sistemaActual && `usa ${l.sistemaActual}`]
                    .filter(Boolean)
                    .join(' · '),
                ],
                [
                  'Origen',
                  [
                    FORMULARIOS[l.formulario],
                    l.utmSource,
                    l.utmCampaign,
                    l.paginaEntrada,
                    l.recurso,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ],
                ['Responsable', l.responsable],
                ['Mensaje', l.mensaje],
                ['Se perdió por', l.motivoPerdida],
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
          <div className="con-accion">
            <Elegir
              etiqueta="Mover a"
              value={etapa}
              vacia="Elige la etapa"
              alCambiar={setEtapa}
              opciones={ETAPAS.filter(([valor]) => valor !== l.etapa).map(([valor, nombre]) => ({
                valor,
                nombre,
              }))}
            />
            <button
              className="boton"
              disabled={ocupado || !etapa}
              onClick={() =>
                void ejecutar(async () => {
                  await pedir('PUT', `leads/${id}/etapa`, {
                    etapa,
                    motivo,
                    tenantId: tenantId || l.tenantId,
                  });
                  listo();
                })
              }
            >
              Mover
            </button>
          </div>
          {etapa === 'perdido' && (
            <Campo etiqueta="Por qué se perdió" value={motivo} alCambiar={setMotivo} />
          )}
          {etapa === 'ganado' && (
            <Elegir
              etiqueta="Qué cuenta abrió"
              value={tenantId || (l.tenantId ?? '')}
              vacia="Elige la cuenta"
              alCambiar={setTenantId}
              opciones={(cuentas?.cuentas ?? []).map((c) => ({
                valor: c.tenantId,
                nombre: c.uso.nombre,
              }))}
            />
          )}
          <h3>Anotar lo que pasó</h3>
          <div className="dos-columnas">
            <Elegir
              etiqueta="Qué hiciste"
              value={tipo}
              alCambiar={setTipo}
              opciones={Object.entries(ACTIVIDADES)
                .filter(([valor]) => valor !== 'cambio_etapa')
                .map(([valor, nombre]) => ({ valor, nombre }))}
            />
            <Campo
              etiqueta="Próximo paso (opcional)"
              type="date"
              min={hoyEnLima()}
              value={proximoPaso}
              alCambiar={setProximoPaso}
            />
          </div>
          <Area etiqueta="Detalle" rows={2} value={detalle} alCambiar={setDetalle} />
          <div className="acciones">
            <button
              className="boton principal"
              disabled={ocupado || !detalle.trim()}
              onClick={() =>
                void ejecutar(async () => {
                  await pedir('POST', `leads/${id}/actividades`, { tipo, detalle, proximoPaso });
                  listo();
                })
              }
            >
              Anotar
            </button>
          </div>
          <h3>Historial</h3>
          <ul className="lista">
            {l.actividades.map((a, i) => (
              <li key={i}>
                <span>
                  <b>{ACTIVIDADES[a.tipo]}</b>:{' '}
                  {a.tipo === 'cambio_etapa' ? a.detalle.replace(/^\w+/, nombreDe) : a.detalle}
                  <small className="tenue">
                    {fechaYHora(a.creadoEn)} · {a.operador}
                  </small>
                </span>
              </li>
            ))}
            <li>
              <span>
                <b>Llegó</b>
                <small className="tenue">{fechaYHora(l.creadoEn)}</small>
              </span>
            </li>
          </ul>
        </>
      )}
    </Dialogo>
  );
}

function Nuevo({ alCerrar, alCrear }: { alCerrar: () => void; alCrear: () => void }) {
  const [d, setD] = useState<Record<string, string>>({ formulario: 'prospeccion' });
  const [consiente, setConsiente] = useState(false);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const de = (campo: string) => ({
    value: d[campo] ?? '',
    alCambiar: (valor: string) => setD({ ...d, [campo]: valor }),
  });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'leads', { ...d, consiente });
      alCrear();
    });
  }
  return (
    <Dialogo titulo="Registrar contacto" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Elegir
          etiqueta="Cómo llegó"
          {...de('formulario')}
          opciones={['prospeccion', 'canal', 'chat', 'contacto', 'demo'].map((valor) => ({
            valor,
            nombre: FORMULARIOS[valor]!,
          }))}
        />
        <div className="dos-columnas">
          <Campo etiqueta="Nombre" {...de('nombre')} />
          <Campo etiqueta="Botica" {...de('botica')} />
          <Campo etiqueta="WhatsApp" inputMode="tel" {...de('whatsapp')} />
          <Campo etiqueta="Correo" type="email" {...de('correo')} />
          <Campo etiqueta="Distrito" {...de('distrito')} />
          <Campo etiqueta="Sedes" inputMode="numeric" {...de('sedes')} />
        </div>
        {d.formulario === 'contacto' && <Area etiqueta="Qué pidió" {...de('mensaje')} />}
        <Marcar marcado={consiente} alCambiar={setConsiente}>
          Aceptó recibir comunicaciones
        </Marcar>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Registrar
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
