import {
  Area,
  Aviso,
  Campo,
  dia,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  fechaYHora,
  Marcar,
  pedir,
  soles,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import type { Operador } from '../App';
import { ESTADOS, hace, HITOS, type Cuenta } from './tipos';

interface Detalle extends Cuenta {
  leads: {
    id: string;
    nombre: string;
    formulario: string;
    utmSource: string | null;
    utmCampaign: string | null;
    paginaEntrada: string | null;
    creadoEn: string;
  }[];
  cobros: { periodo: string; monto: string; estado: string; razon: string | null }[];
}
const PLANES = [
  { valor: 'botica', nombre: 'Botica' },
  { valor: 'cumplimiento', nombre: 'Botica + Cumplimiento' },
  { valor: 'cadena', nombre: 'Cadena' },
];

export function Cuentas({ rol }: { rol: Operador['rol'] }) {
  const { datos, falla, recargar } = useDatos<{ cuentas: Cuenta[] }>('cuentas');
  const [estado, setEstado] = useState('');
  const [abierta, setAbierta] = useState<'nueva' | { ver: string } | { soporte: Cuenta }>();
  const [aviso, setAviso] = useState<string>();
  const puede = (quien: Operador['rol']) => rol === 'administrador' || rol === quien;
  const listo = (texto: string) => {
    setAbierta(undefined);
    setAviso(texto);
    recargar();
  };
  return (
    <>
      <Titulo
        detalle="Cada cuenta es un contribuyente con sus sedes. Aquí se ve cuánto usa el producto, nunca sus datos."
        acciones={
          puede('comercial') && (
            <button className="boton principal" onClick={() => setAbierta('nueva')}>
              Dar de alta una botica
            </button>
          )
        }
      >
        Boticas suscritas
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      <Elegir
        etiqueta="Estado"
        value={estado}
        alCambiar={setEstado}
        vacia="Todos los estados"
        opciones={Object.entries(ESTADOS).map(([valor, [nombre]]) => ({ valor, nombre }))}
      />
      <Tabla
        filas={datos?.cuentas.filter((c) => !estado || c.estado === estado)}
        clave={(c) => c.tenantId}
        vacio="No hay cuentas en ese estado."
        columnas={[
          {
            titulo: 'Botica',
            celda: (c) => (
              <>
                <b>{c.uso.nombre}</b>
                <small className="tenue">RUC {c.uso.ruc}</small>
              </>
            ),
          },
          { titulo: 'Plan', celda: (c) => c.plan },
          { titulo: 'Sedes', numero: true, celda: (c) => c.uso.sedes },
          { titulo: 'Usuarios', numero: true, celda: (c) => c.uso.usuarios },
          {
            titulo: 'Estado',
            celda: (c) => <Etiqueta tono={ESTADOS[c.estado]![1]}>{ESTADOS[c.estado]![0]}</Etiqueta>,
          },
          { titulo: 'Último acceso', celda: (c) => hace(c.uso.ultimoAcceso) },
          {
            titulo: 'Señales',
            celda: (c) => c.senales.map((s) => <small key={s}>{s}</small>),
          },
          { titulo: 'Al mes', numero: true, celda: (c) => soles(c.mensual) },
          {
            titulo: '',
            celda: (c) => (
              <span className="fila-acciones">
                <button
                  className="boton chico"
                  aria-label={`Ver ${c.uso.nombre}`}
                  onClick={() => setAbierta({ ver: c.tenantId })}
                >
                  Ver
                </button>
                {puede('soporte') && (
                  <button
                    className="boton chico"
                    aria-label={`Entrar como soporte a ${c.uso.nombre}`}
                    onClick={() => setAbierta({ soporte: c })}
                  >
                    Soporte
                  </button>
                )}
              </span>
            ),
          },
        ]}
      />
      {abierta === 'nueva' && <Alta alCerrar={() => setAbierta(undefined)} alCrear={listo} />}
      {typeof abierta === 'object' && 'ver' in abierta && (
        <Ver
          id={abierta.ver}
          comercial={puede('comercial')}
          administra={rol === 'administrador'}
          alCerrar={() => setAbierta(undefined)}
          alCambiar={listo}
        />
      )}
      {typeof abierta === 'object' && 'soporte' in abierta && (
        <Soporte cuenta={abierta.soporte} alCerrar={() => setAbierta(undefined)} />
      )}
    </>
  );
}

function Ver({
  id,
  comercial,
  administra,
  alCerrar,
  alCambiar,
}: {
  id: string;
  comercial: boolean;
  administra: boolean;
  alCerrar: () => void;
  alCambiar: (aviso: string) => void;
}) {
  const { datos: c, falla } = useDatos<Detalle>(`cuentas/${id}`);
  const [plan, setPlan] = useState<string>();
  const [estado, setEstado] = useState<string>();
  const [motivo, setMotivo] = useState('');
  const { ocupado, mensaje, ejecutar } = useAccion();
  if (!c) {
    return (
      <Dialogo titulo="Cuenta" alCerrar={alCerrar}>
        <Falla mensaje={falla} />
      </Dialogo>
    );
  }
  return (
    <Dialogo titulo={c.uso.nombre} ancho alCerrar={ocupado ? undefined : alCerrar}>
      <p className="tenue">
        {c.uso.razonSocial} · RUC {c.uso.ruc} · Alta {fechaYHora(c.altaEn)}
        {c.estado === 'prueba' && c.pruebaHasta && ` · Prueba hasta el ${dia(c.pruebaHasta)}`}
      </p>
      <ul className="lista">
        <li>
          <span>Plan</span>
          <b>
            {c.plan}, {soles(c.mensual)} al mes
          </b>
        </li>
        <li>
          <span>Uso</span>
          <b>
            {c.uso.sedes} {c.uso.sedes === 1 ? 'sede' : 'sedes'}, {c.uso.usuarios} usuarios,{' '}
            {c.uso.comprobantesMes} comprobantes este mes
          </b>
        </li>
        <li>
          <span>Cómo llegó</span>
          <b>
            {c.leads[0]
              ? [
                  c.leads[0].utmSource ?? 'Directo',
                  c.leads[0].utmCampaign,
                  c.leads[0].paginaEntrada,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Sin contacto registrado'}
          </b>
        </li>
      </ul>
      <h3>Puesta en marcha</h3>
      <p className="etiquetas">
        {HITOS.map(([hito, nombre]) => (
          <Etiqueta key={hito} tono={c.uso.hitos[hito] ? 'bien' : undefined}>
            {c.uso.hitos[hito] ? '✓ ' : ''}
            {nombre}
          </Etiqueta>
        ))}
      </p>
      {c.cobros.length > 0 && (
        <>
          <h3>Cobros</h3>
          <ul className="lista">
            {c.cobros.map((k) => (
              <li key={k.periodo}>
                <span>
                  {k.periodo.slice(4)}/{k.periodo.slice(0, 4)}
                </span>
                <span>
                  {k.estado} · {soles(k.monto)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Falla mensaje={mensaje} />
      {comercial && (
        <div className="con-accion">
          <Elegir
            etiqueta="Cambiar de plan"
            value={plan ?? c.planCodigo}
            alCambiar={setPlan}
            opciones={PLANES}
          />
          <button
            className="boton"
            disabled={ocupado || !plan || plan === c.planCodigo}
            onClick={() =>
              void ejecutar(async () => {
                await pedir('PUT', `cuentas/${id}/plan`, { plan });
                alCambiar(`${c.uso.nombre} cambió de plan.`);
              })
            }
          >
            Cambiar plan
          </button>
        </div>
      )}
      {administra && (
        <>
          <Elegir
            etiqueta="Cambiar el estado"
            value={estado ?? ''}
            vacia="Elige el estado nuevo"
            alCambiar={setEstado}
            opciones={Object.entries(ESTADOS)
              .filter(([valor]) => valor !== c.estado && valor !== 'morosa')
              .map(([valor, [nombre]]) => ({ valor, nombre }))}
          />
          {estado && (
            <div className="con-accion">
              <Campo etiqueta="Por qué" value={motivo} alCambiar={setMotivo} />
              <button
                className="boton"
                disabled={ocupado}
                onClick={() =>
                  void ejecutar(async () => {
                    await pedir('PUT', `cuentas/${id}/estado`, { estado, motivo });
                    alCambiar(`${c.uso.nombre} quedó ${ESTADOS[estado]![0].toLowerCase()}.`);
                  })
                }
              >
                Cambiar estado
              </button>
            </div>
          )}
        </>
      )}
    </Dialogo>
  );
}

/** Doc 05 §5: motivo, detalle y autorización; la botica lo ve en su bitácora. */
function Soporte({ cuenta, alCerrar }: { cuenta: Cuenta; alCerrar: () => void }) {
  const [d, setD] = useState({
    rol: 'administrador',
    motivo: 'Consulta de la botica',
    detalle: '',
    autorizado: false,
  });
  const [enlace, setEnlace] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      const { pase } = await pedir<{ pase: string }>(
        'POST',
        `cuentas/${cuenta.tenantId}/soporte`,
        d,
      );
      setEnlace(`${import.meta.env.VITE_URL_BOTICA ?? 'http://localhost:5173'}/#soporte=${pase}`);
    });
  }
  if (enlace) {
    return (
      <Dialogo titulo={`Soporte en ${cuenta.uso.nombre}`} alCerrar={alCerrar}>
        <p>
          El acceso está listo. El enlace sirve una sola vez y vence en cinco minutos; la sesión
          dura una hora.
        </p>
        <div className="acciones">
          <a
            className="boton principal"
            href={enlace}
            target="_blank"
            rel="noreferrer"
            onClick={alCerrar}
          >
            Abrir la botica
          </a>
        </div>
      </Dialogo>
    );
  }
  return (
    <Dialogo
      titulo={`Entrar como soporte a ${cuenta.uso.nombre}`}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <p className="nota aviso">
          Entras en solo lectura y sin datos de pacientes. La botica verá tu nombre, el motivo y
          cuánto duró.
        </p>
        <Elegir
          etiqueta="Mirar como"
          value={d.rol}
          alCambiar={(rol) => setD({ ...d, rol })}
          opciones={[
            { valor: 'administrador', nombre: 'Administrador' },
            { valor: 'director_tecnico', nombre: 'Director técnico' },
            { valor: 'quimico_farmaceutico', nombre: 'Químico farmacéutico' },
            { valor: 'cajero', nombre: 'Cajero' },
            { valor: 'dueno', nombre: 'Dueño' },
          ]}
        />
        <Elegir
          etiqueta="Motivo"
          value={d.motivo}
          alCambiar={(motivo) => setD({ ...d, motivo })}
          opciones={[
            'Consulta de la botica',
            'Comprobante rechazado',
            'Puesta en marcha',
            'Error del sistema',
          ].map((valor) => ({ valor, nombre: valor }))}
        />
        <Area
          etiqueta="Qué vas a revisar"
          value={d.detalle}
          alCambiar={(detalle) => setD({ ...d, detalle })}
        />
        <Marcar marcado={d.autorizado} alCambiar={(autorizado) => setD({ ...d, autorizado })}>
          La botica autorizó este acceso
        </Marcar>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Crear acceso
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function Alta({ alCerrar, alCrear }: { alCerrar: () => void; alCrear: (aviso: string) => void }) {
  const [d, setD] = useState<Record<string, string>>({ plan: 'cumplimiento' });
  const { ocupado, mensaje, ejecutar } = useAccion();
  const de = (campo: string) => ({
    value: d[campo] ?? '',
    alCambiar: (valor: string) => setD({ ...d, [campo]: valor }),
  });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'cuentas', d);
      alCrear(
        `${d.razonSocial} quedó en prueba por 14 días, con su sede, sus series y su director técnico.`,
      );
    });
  }
  return (
    <Dialogo titulo="Dar de alta una botica" ancho alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <div className="dos-columnas">
          <Campo etiqueta="RUC" inputMode="numeric" {...de('ruc')} />
          <Campo etiqueta="Razón social" {...de('razonSocial')} />
          <Campo etiqueta="Nombre de la botica (opcional)" {...de('nombreComercial')} />
          <Campo etiqueta="Dirección" {...de('direccion')} />
          <Elegir etiqueta="Plan" opciones={PLANES} {...de('plan')} />
        </div>
        <h3>Director técnico, su primer usuario</h3>
        <div className="dos-columnas">
          <Campo etiqueta="Nombre completo" {...de('nombre')} />
          <Campo etiqueta="DNI" inputMode="numeric" {...de('documento')} />
          <Campo etiqueta="Colegiatura (CQFP)" {...de('colegiatura')} />
          <Campo etiqueta="Correo" type="email" {...de('correo')} />
          <Campo
            etiqueta="Clave inicial"
            type="password"
            autoComplete="new-password"
            nota="Al menos 10 caracteres"
            {...de('clave')}
          />
        </div>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Crear cuenta
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
