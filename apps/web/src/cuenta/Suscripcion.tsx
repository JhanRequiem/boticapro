import {
  Aviso,
  Campo,
  dia,
  Dialogo,
  Etiqueta,
  Falla,
  Indicadores,
  mensajeDe,
  pedir,
  soles,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { descargarExcel, hojaDe } from '../hoja/escribir';
import { hoyEnLima } from '../fechas';
import { MODULOS, NOMBRE_DEL_ESTADO } from './nombres';
import { tokenizar } from './pasarela';

interface Plan {
  codigo: string;
  nombre: string;
  precio: string;
  porSede: boolean;
  minSedes: number;
  maxSedes: number | null;
  maxUsuarios: number | null;
  modulos: string[];
}
interface Cuenta {
  plan: string;
  planNombre: string;
  modulos: string[];
  maxSedes: number | null;
  maxUsuarios: number | null;
  estado: string;
  pruebaHasta: string | null;
  tarjeta: { marca: string; ultimos4: string; venceMes: number; venceAnio: number } | null;
  cobros: {
    periodo: string;
    monto: string;
    estado: string;
    razon: string | null;
    proximoIntento: string | null;
  }[];
  planes: Plan[];
  uso: { sedes: number; usuarios: number; comprobantesMes: number };
}

const ESTADO_COBRO = {
  pagado: ['Pagado', 'bien'],
  pendiente: ['Por cobrar', undefined],
  reintento: ['Se reintenta', 'aviso'],
  fallido: ['Rechazado', 'mal'],
} as const;
const mesDe = (periodo: string) => `${periodo.slice(4)}/${periodo.slice(0, 4)}`;
const precioDe = (p: Plan) => `${soles(p.precio)} al mes${p.porSede ? ' por sede' : ''}`;

/** Todo lo de esta pantalla se resuelve sin llamar a nadie. */
const tope = (maximo: number | null) => (maximo ? `De ${maximo} que trae tu plan` : 'Sin tope');

export function Suscripcion({ alCambiar }: { alCambiar: () => Promise<void> }) {
  const { datos: c, falla, recargar } = useDatos<Cuenta>('suscripcion');
  const [aviso, setAviso] = useState<string>();
  const [abierta, setAbierta] = useState<'tarjeta' | Plan>();
  const { ocupado, mensaje, ejecutar } = useAccion();

  async function listo(texto: string) {
    setAbierta(undefined);
    setAviso(texto);
    recargar();
    await alCambiar();
  }

  const exportar = () =>
    ejecutar(async () => {
      const datos = await pedir<Record<string, Record<string, unknown>[]>>(
        'GET',
        'suscripcion/exportar',
      );
      const hojas = Object.entries(datos).map(([nombre, filas]) =>
        hojaDe(nombre, filas, [
          'precio',
          'costoUnitario',
          'igv',
          'total',
          'monto',
          'temperatura',
          'humedad',
        ]),
      );
      descargarExcel(`boticapro-${hoyEnLima()}`, hojas);
      setAviso('Tus datos se descargaron en un Excel, con una hoja por tema.');
    });

  return (
    <>
      <Titulo
        detalle="Tu plan, tus pagos y tus datos."
        acciones={
          <button className="boton" disabled={ocupado || !c} onClick={() => void exportar()}>
            Exportar mis datos
          </button>
        }
      >
        Mi suscripción
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      {c && (
        <>
          <Indicadores
            de={[
              {
                nombre: 'Tu plan',
                valor: c.planNombre,
                nota: NOMBRE_DEL_ESTADO[c.estado]?.[0] ?? c.estado,
              },
              c.estado === 'prueba' && {
                nombre: 'Prueba hasta',
                valor: c.pruebaHasta && dia(c.pruebaHasta),
                nota: c.tarjeta
                  ? 'Después se cobra a tu tarjeta'
                  : 'Registra una tarjeta para seguir',
              },
              { nombre: 'Sedes', valor: c.uso.sedes, nota: tope(c.maxSedes) },
              { nombre: 'Usuarios', valor: c.uso.usuarios, nota: tope(c.maxUsuarios) },
              { nombre: 'Comprobantes del mes', valor: c.uso.comprobantesMes, nota: 'Sin tope' },
            ]}
          />
          <div className="dos-columnas">
            <section className="tarjeta ancha">
              <h2>Medio de pago</h2>
              {c.tarjeta ? (
                <p>
                  <b>
                    {c.tarjeta.marca} terminada en {c.tarjeta.ultimos4}
                  </b>
                  <br />
                  <span className="tenue">
                    Vence {String(c.tarjeta.venceMes).padStart(2, '0')}/{c.tarjeta.venceAnio}
                  </span>
                </p>
              ) : (
                <p className="tenue">Todavía no hay una tarjeta registrada.</p>
              )}
              <p className="tenue">
                BoticaPro no guarda el número de tu tarjeta: solo los cuatro últimos dígitos.
              </p>
              <p className="tenue">
                Se cobra por mes calendario. Para cancelar, escríbenos desde Ayuda.
              </p>
              <button className="boton principal" onClick={() => setAbierta('tarjeta')}>
                {c.tarjeta ? 'Cambiar tarjeta' : 'Registrar tarjeta'}
              </button>
            </section>
            <section className="tarjeta ancha">
              <h2>Lo que incluye tu plan</h2>
              <p className="etiquetas">
                {c.modulos
                  .flatMap((m) => MODULOS[m] ?? [])
                  .map((nombre) => (
                    <Etiqueta key={nombre} tono="bien">
                      {nombre}
                    </Etiqueta>
                  ))}
              </p>
            </section>
          </div>
          <section className="tarjeta ancha">
            <h2>Cambiar de plan</h2>
            <div className="planes">
              {c.planes.map((p) => (
                <article key={p.codigo} aria-current={p.codigo === c.plan || undefined}>
                  <b>{p.nombre}</b>
                  <strong>{precioDe(p)}</strong>
                  <small className="tenue">
                    {p.maxSedes ? `${p.maxSedes} sede` : `Desde ${p.minSedes} sedes`} ·{' '}
                    {p.maxUsuarios ? `hasta ${p.maxUsuarios} usuarios` : 'usuarios sin tope'} ·{' '}
                    {p.modulos.length} módulos
                  </small>
                  {p.codigo === c.plan ? (
                    <Etiqueta tono="bien">Tu plan actual</Etiqueta>
                  ) : (
                    <button className="boton chico" onClick={() => setAbierta(p)}>
                      Elegir {p.nombre}
                    </button>
                  )}
                </article>
              ))}
            </div>
          </section>
          <Tabla
            titulo="Cobros"
            filas={c.cobros}
            clave={(k) => k.periodo}
            vacio="Todavía no hay cobros."
            columnas={[
              { titulo: 'Mes', celda: (k) => mesDe(k.periodo) },
              { titulo: 'Monto', numero: true, celda: (k) => soles(k.monto) },
              {
                titulo: 'Estado',
                celda: (k) => {
                  const [nombre, tono] = ESTADO_COBRO[k.estado as keyof typeof ESTADO_COBRO];
                  return (
                    <>
                      <Etiqueta tono={tono}>{nombre}</Etiqueta>
                      {k.razon && (
                        <small className="tenue">
                          {k.razon}
                          {k.proximoIntento && `. Se vuelve a intentar el ${dia(k.proximoIntento)}`}
                        </small>
                      )}
                    </>
                  );
                },
              },
            ]}
          />
          {abierta === 'tarjeta' && (
            <Tarjeta
              alCerrar={() => setAbierta(undefined)}
              alGuardar={() =>
                listo(
                  c.estado === 'prueba'
                    ? `Tarjeta guardada. El primer cobro es al terminar la prueba, después del ${dia(c.pruebaHasta!)}.`
                    : 'Tarjeta guardada. El próximo cobro se hará con ella.',
                )
              }
            />
          )}
          {abierta && abierta !== 'tarjeta' && (
            <CambiarPlan
              actual={c}
              nuevo={abierta}
              alCerrar={() => setAbierta(undefined)}
              alCambiar={() => listo(`Ahora tienes el plan ${abierta.nombre}.`)}
            />
          )}
        </>
      )}
    </>
  );
}

function Tarjeta({
  alCerrar,
  alGuardar,
}: {
  alCerrar: () => void;
  alGuardar: () => Promise<void>;
}) {
  const [numero, setNumero] = useState('');
  const [vence, setVence] = useState('');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    try {
      const tarjeta = tokenizar(numero, vence);
      void ejecutar(async () => {
        await pedir('POST', 'suscripcion/tarjeta', tarjeta);
        await alGuardar();
      });
    } catch (error) {
      setMensaje(error instanceof Error ? error.message : mensajeDe(error));
    }
  }
  return (
    <Dialogo titulo="Tarjeta para la suscripción" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <p className="nota aviso">
          Es una pasarela de prueba: no cobra. Usa 4242 4242 4242 4242, o 4000 0000 0000 0002 para
          ver un rechazo. No escribas una tarjeta real.
        </p>
        <Campo
          etiqueta="Número de la tarjeta"
          inputMode="numeric"
          autoComplete="off"
          value={numero}
          alCambiar={setNumero}
        />
        <Campo etiqueta="Vence (MM/AA)" autoComplete="off" value={vence} alCambiar={setVence} />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Guardar tarjeta
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function CambiarPlan({
  actual,
  nuevo,
  alCerrar,
  alCambiar,
}: {
  actual: Cuenta;
  nuevo: Plan;
  alCerrar: () => void;
  alCambiar: () => Promise<void>;
}) {
  const { ocupado, mensaje, ejecutar } = useAccion();
  const nombres = (codigos: string[]) => codigos.flatMap((m) => MODULOS[m] ?? []).join(', ');
  const gana = nombres(nuevo.modulos.filter((m) => !actual.modulos.includes(m)));
  const pierde = nombres(actual.modulos.filter((m) => !nuevo.modulos.includes(m)));
  return (
    <Dialogo titulo={`Pasar a ${nuevo.nombre}`} alCerrar={ocupado ? undefined : alCerrar}>
      <p>
        Pagarás <b>{precioDe(nuevo)}</b>
        {nuevo.minSedes > 1 && `, con un mínimo de ${nuevo.minSedes} sedes`}, desde el próximo
        cobro.
      </p>
      {gana && (
        <p className="nota bien">
          <b>Se abre:</b> {gana}.
        </p>
      )}
      {pierde && (
        <p className="nota aviso">
          <b>Se cierra:</b> {pierde}. Lo que registraste ahí no se borra: vuelve si subes de plan y
          lo puedes exportar cuando quieras.
        </p>
      )}
      <Falla mensaje={mensaje} />
      <div className="acciones">
        <button
          className="boton principal"
          disabled={ocupado}
          onClick={() =>
            void ejecutar(async () => {
              await pedir('PUT', 'suscripcion/plan', { plan: nuevo.codigo });
              await alCambiar();
            })
          }
        >
          Cambiar de plan
        </button>
      </div>
    </Dialogo>
  );
}
