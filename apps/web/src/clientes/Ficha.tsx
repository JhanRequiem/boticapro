import {
  aTexto,
  Campo,
  centimos,
  dia,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  fechaYHora,
  Indicadores,
  Marcar,
  pedir,
  soles,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { MEDIOS, nombreDeMedio } from '../caja/turno';
import { puedeVerCostos, puedeVerPacientes } from '../permisos';
import { haceDias, type Cliente } from './Clientes';

interface DatosFicha extends Omit<Cliente, 'continuo' | 'aceptaMensajes'> {
  cumpleanos: string | null;
  /** Tapado (`········`) para quien no puede ver pacientes. */
  tratamientos: { id: string; descripcion: string; desde: string; anotadoPor: string }[] | string;
  consentimiento: { desde: string; registradoPor: string } | null;
  ventas: {
    id: string;
    numero: string;
    tipo: string;
    fecha: string;
    sede: string;
    total: string;
  }[];
  abonosCredito?: { id: string; fecha: string; medio: string; monto: string; usuario: string }[];
}

export function Ficha({ id, rol, alCerrar }: { id: string; rol: string; alCerrar: () => void }) {
  const { datos: leida, falla } = useDatos<DatosFicha>(`clientes/${id}`);
  const [cambiada, setCambiada] = useState<DatosFicha>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const [listo, setListo] = useState<string>();
  const f = cambiada ?? leida;

  /** Cada cambio devuelve la ficha como quedó. */
  const guardar = (metodo: 'POST' | 'PATCH', ruta: string, cuerpo: object, aviso: string) =>
    ejecutar(async () => {
      setListo(undefined);
      setCambiada(await pedir<DatosFicha>(metodo, `clientes/${id}${ruta}`, cuerpo));
      setListo(aviso);
    });

  return (
    <Dialogo ancho titulo="Ficha del cliente" alCerrar={ocupado ? undefined : alCerrar}>
      <Falla mensaje={falla} />
      {!f && !falla && <p className="tenue">Cargando…</p>}
      {f && (
        <>
          <h2>{f.nombre}</h2>
          <p className="tenue">
            {f.tipo_documento} {f.numero_documento}
            {f.telefono && ` · ${f.telefono}`}
          </p>
          {listo && (
            <p className="nota bien" role="status">
              {listo}
            </p>
          )}
          <Falla mensaje={mensaje} />

          <Indicadores
            de={[
              { nombre: 'Compras', valor: f.compras, nota: haceDias(f.diasSinComprar) },
              { nombre: 'Acumulado', valor: soles(f.acumulado) },
              {
                nombre: 'Debe',
                valor: f.saldoCredito && soles(f.saldoCredito),
                nota: `De una línea de ${soles(f.limiteCredito ?? '0.00')}`,
                tono: Number(f.saldoCredito) > 0 ? 'aviso' : undefined,
              },
            ]}
          />
          <Seccion titulo="Mensajes">
            <Marcar
              marcado={f.consentimiento !== null}
              alCambiar={(acepta) =>
                void guardar(
                  'POST',
                  '/consentimiento',
                  { acepta },
                  acepta ? 'Quedó registrado que acepta mensajes.' : 'Ya no recibirá mensajes.',
                )
              }
            >
              El cliente dijo que acepta recibir mensajes por WhatsApp
            </Marcar>
            <p className="tenue">
              {f.consentimiento
                ? `Lo registró ${f.consentimiento.registradoPor} el ${fechaYHora(f.consentimiento.desde)}. Se puede retirar cuando el cliente quiera.`
                : 'Sin su permiso solo se le escribe por un encargo suyo o por una deuda (Ley 29733).'}
            </p>
          </Seccion>
          <Tratamientos
            ficha={f}
            edita={puedeVerPacientes(rol)}
            ocupado={ocupado}
            guardar={guardar}
          />
          <Contacto
            key={`${f.telefono} ${f.cumpleanos} ${f.limiteCredito}`}
            ficha={f}
            oculto={!puedeVerPacientes(rol)}
            ocupado={ocupado}
            guardar={guardar}
          />
          {puedeVerCostos(rol) && Number(f.saldoCredito) > 0 && (
            <Abonar key={f.saldoCredito} ficha={f} ocupado={ocupado} guardar={guardar} />
          )}
          {!!f.abonosCredito?.length && (
            <Seccion titulo="Lo que abonó">
              <ul className="lista">
                {f.abonosCredito.map((a) => (
                  <li key={a.id}>
                    <span>
                      {fechaYHora(a.fecha)}{' '}
                      <small className="tenue">
                        {nombreDeMedio(a.medio)}, lo recibió {a.usuario}
                      </small>
                    </span>
                    <b>{soles(a.monto)}</b>
                  </li>
                ))}
              </ul>
            </Seccion>
          )}
          <Seccion titulo="Últimas compras">
            {f.ventas.length === 0 ? (
              <p className="tenue">Todavía no compró con su documento.</p>
            ) : (
              <ul className="lista">
                {f.ventas.map((v) => (
                  <li key={v.id}>
                    <span>
                      <b>{v.numero}</b>{' '}
                      <small className="tenue">
                        {dia(v.fecha)}, {v.sede}
                      </small>{' '}
                      {v.tipo === '07' && <Etiqueta tono="aviso">Nota de crédito</Etiqueta>}
                    </span>
                    <b>{soles(v.tipo === '07' ? `-${v.total}` : v.total)}</b>
                  </li>
                ))}
              </ul>
            )}
          </Seccion>
        </>
      )}
    </Dialogo>
  );
}

type Guardar = (
  metodo: 'POST' | 'PATCH',
  ruta: string,
  cuerpo: object,
  aviso: string,
) => Promise<void>;
interface PropsParte {
  ficha: DatosFicha;
  ocupado: boolean;
  guardar: Guardar;
}

const Seccion = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="parte">
    <h2>{titulo}</h2>
    {children}
  </section>
);

/** Dato de salud: solo el químico y el director técnico lo leen y lo escriben (RN-CLI-01). */
function Tratamientos({ ficha, edita, ocupado, guardar }: PropsParte & { edita: boolean }) {
  const [descripcion, setDescripcion] = useState('');
  const { tratamientos } = ficha;
  if (typeof tratamientos === 'string') {
    return (
      <Seccion titulo="Tratamiento continuo">
        <p className="tenue">Es un dato de salud: lo ve el químico farmacéutico.</p>
      </Seccion>
    );
  }
  if (!edita && tratamientos.length === 0) return null;
  return (
    <Seccion titulo="Tratamiento continuo">
      <ul className="lista">
        {tratamientos.map((t) => (
          <li key={t.id}>
            <span>
              <b>{t.descripcion}</b>{' '}
              <small className="tenue">
                Desde {fechaYHora(t.desde).slice(0, 10)}, lo anotó {t.anotadoPor}
              </small>
            </span>
            {edita && (
              <button
                className="boton chico"
                disabled={ocupado}
                aria-label={`Terminó ${t.descripcion}`}
                onClick={() =>
                  void guardar(
                    'POST',
                    `/tratamientos/${t.id}/terminar`,
                    {},
                    'Tratamiento terminado.',
                  )
                }
              >
                Ya terminó
              </button>
            )}
          </li>
        ))}
      </ul>
      {edita && (
        <form
          className="con-accion"
          onSubmit={(e) => {
            e.preventDefault();
            void guardar('POST', '/tratamientos', { descripcion }, 'Tratamiento anotado.').then(
              () => setDescripcion(''),
            );
          }}
        >
          <Campo
            etiqueta="Anotar un tratamiento"
            placeholder="Losartán 50 mg, una al día"
            value={descripcion}
            alCambiar={setDescripcion}
          />
          <button className="boton" disabled={ocupado || !descripcion.trim()}>
            Anotar
          </button>
        </form>
      )}
    </Seccion>
  );
}

const MESES =
  'enero febrero marzo abril mayo junio julio agosto setiembre octubre noviembre diciembre'
    .split(' ')
    .map((nombre, i) => ({ valor: String(i + 1).padStart(2, '0'), nombre }));

function Contacto({ ficha, oculto, ocupado, guardar }: PropsParte & { oculto: boolean }) {
  const [telefono, setTelefono] = useState(ficha.telefono ?? '');
  const [mes, setMes] = useState(ficha.cumpleanos?.slice(0, 2) ?? '');
  const [diaDelMes, setDiaDelMes] = useState(ficha.cumpleanos?.slice(3) ?? '');
  const [limite, setLimite] = useState(ficha.limiteCredito ?? '');

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const cumple = mes || diaDelMes ? `${mes}-${diaDelMes.trim().padStart(2, '0')}` : null;
    void guardar(
      'PATCH',
      '',
      {
        // A quien no lo ve no se le borra por dejarlo vacío.
        ...((!oculto || telefono.trim()) && { telefono: telefono.trim() || null }),
        cumpleanos: cumple,
        ...(ficha.limiteCredito !== undefined && {
          limiteCredito: limite.trim().replace(',', '.'),
        }),
      },
      'Datos guardados.',
    );
  }
  return (
    <Seccion titulo="Datos">
      <form onSubmit={enviar}>
        <div className="dos-columnas">
          <Campo
            etiqueta="Teléfono"
            inputMode="tel"
            value={telefono}
            alCambiar={setTelefono}
            nota={oculto ? 'Tu rol no lo ve. Escríbelo solo para cambiarlo.' : undefined}
          />
          <Elegir
            etiqueta="Mes de cumpleaños"
            vacia="Sin anotar"
            value={mes}
            alCambiar={setMes}
            opciones={MESES}
          />
          <Campo etiqueta="Día" inputMode="numeric" value={diaDelMes} alCambiar={setDiaDelMes} />
          {ficha.limiteCredito !== undefined && (
            <Campo
              etiqueta="Línea de crédito (S/)"
              inputMode="decimal"
              value={limite}
              alCambiar={setLimite}
              nota="Con 0 no se le vende a crédito."
            />
          )}
        </div>
        <div className="acciones">
          <button className="boton" disabled={ocupado}>
            Guardar datos
          </button>
        </div>
      </form>
    </Seccion>
  );
}

function Abonar({ ficha, ocupado, guardar }: PropsParte) {
  const [monto, setMonto] = useState(ficha.saldoCredito!);
  const [medio, setMedio] = useState('efectivo');
  const [referencia, setReferencia] = useState('');
  return (
    <Seccion titulo="Registrar un abono">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const valor = centimos(monto);
          const texto = valor === null ? monto : aTexto(valor);
          void guardar(
            'POST',
            '/abonos',
            { monto: texto, medio, referencia },
            `Abono de ${soles(texto)} registrado. Entró a la caja de esta sede.`,
          );
        }}
      >
        <div className="dos-columnas">
          <Campo etiqueta="Monto (S/)" inputMode="decimal" value={monto} alCambiar={setMonto} />
          <Elegir
            etiqueta="Paga con"
            value={medio}
            alCambiar={setMedio}
            opciones={Object.entries(MEDIOS).map(([valor, nombre]) => ({ valor, nombre }))}
          />
          {medio !== 'efectivo' && (
            <Campo etiqueta="Número de operación" value={referencia} alCambiar={setReferencia} />
          )}
        </div>
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Registrar abono
          </button>
        </div>
      </form>
    </Seccion>
  );
}
