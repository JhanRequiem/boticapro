import { Aviso, Etiqueta, Indicadores, Titulo, useDatos } from '@boticapro/ui';
import { Falla } from './Campo';
import { nombreDeMedio } from './caja/turno';
import { soles } from './dinero';
import { fechaYHora } from './fechas';
import { puedeEditarInventario } from './permisos';

interface Resumen {
  hoy: { venta: string; comprobantes: number; ticketPromedio: string; margen?: string };
  mes?: { venta: string; comprobantes: number };
  ultimas?: {
    id: string;
    tipo: string;
    numero: string;
    emitidoEn: string;
    clienteNombre: string | null;
    total: string;
    medios: string[];
  }[];
  /** Solo para quien ve el inventario. */
  local?: { productos: number; lotes: number; unidades: number; valorizado?: string } | null;
  pendientes: {
    urgencia: keyof typeof URGENCIAS;
    titulo: string;
    detalle: string;
    vista: string;
  }[];
  avisos: { titulo: string; cuerpo: string }[];
  /** Solo para quien configura la botica. */
  hitos: Record<string, string | null> | null;
}

const URGENCIAS = {
  urgente: ['Urgente', 'mal'],
  esta_semana: ['Esta semana', 'aviso'],
  cuando_pueda: ['Cuando puedas', undefined],
} as const;

const enLima = (opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', ...opciones }).format(new Date());

function saludo() {
  const hora = Number(enLima({ hour: '2-digit', hourCycle: 'h23' }));
  return hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
}

/** El día de un vistazo: lo vendido y lo que hay que resolver. */
export function Hoy({
  nombre,
  empresa,
  rol,
  alIr,
}: {
  nombre: string;
  empresa: string;
  rol: string;
  alIr: (vista: string) => void;
}) {
  const { datos, falla } = useDatos<Resumen>('inicio');
  const hoy = datos?.hoy;
  return (
    <>
      <Titulo
        detalle={`${enLima({ weekday: 'long', day: 'numeric', month: 'long' })} · ${empresa}`}
        acciones={
          <>
            <button className="boton principal" onClick={() => alIr('venta')}>
              Nueva venta
            </button>
            {puedeEditarInventario(rol) && (
              <button className="boton" onClick={() => alIr('compras')}>
                Recibir mercadería
              </button>
            )}
          </>
        }
      >
        {saludo()}, {nombre}
      </Titulo>
      <Falla mensaje={falla} />
      {datos?.avisos?.map(({ titulo, cuerpo }) => (
        <p className="nota comunicado" key={titulo}>
          <b>{titulo}</b> {cuerpo}
        </p>
      ))}
      {datos?.hitos && <PrimerosPasos hitos={datos.hitos} alIr={alIr} />}
      {hoy && (
        <Indicadores
          de={[
            {
              nombre: 'Venta de hoy',
              icono: 'dinero',
              valor: soles(hoy.venta),
              nota: `${hoy.comprobantes} ${hoy.comprobantes === 1 ? 'comprobante' : 'comprobantes'}`,
            },
            {
              nombre: 'Margen de hoy',
              icono: 'panel',
              valor: hoy.margen && soles(hoy.margen),
              nota: 'Venta sin IGV menos el costo de cada lote',
              tono: 'bien',
            },
            {
              nombre: 'Ticket promedio',
              icono: 'comprobantes',
              valor: soles(hoy.ticketPromedio),
              nota: 'De las ventas de hoy',
            },
            {
              nombre: 'Venta del mes',
              icono: 'reportes',
              valor: datos.mes && soles(datos.mes.venta),
              nota: `${datos.mes?.comprobantes ?? 0} comprobantes`,
            },
          ]}
        />
      )}
      {datos && (
        <div className="inicio-columnas">
          <section className="tarjeta ancha">
            <h2>Lo que hay que resolver</h2>
            {datos.pendientes.length === 0 ? (
              <Aviso>Todo al día en esta sede.</Aviso>
            ) : (
              <ul className="lista pendientes">
                {datos.pendientes.map(({ urgencia, titulo, detalle, vista }) => (
                  <li key={titulo}>
                    <div>
                      <Etiqueta tono={URGENCIAS[urgencia][1]}>{URGENCIAS[urgencia][0]}</Etiqueta>
                      <b className="bloque">{titulo}</b>
                      <small className="tenue">{detalle}</small>
                    </div>
                    <button
                      className="boton chico"
                      aria-label={`Ir a resolver: ${titulo}`}
                      onClick={() => alIr(vista)}
                    >
                      Ir
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div>
            {!!datos.ultimas?.length && (
              <section className="tarjeta ancha">
                <h2>Últimas ventas</h2>
                <ul className="lista">
                  {datos.ultimas.map((c) => (
                    <li key={c.id}>
                      <div>
                        <b>{c.numero}</b>
                        <small className="tenue">
                          {[
                            fechaYHora(c.emitidoEn),
                            c.tipo === '07'
                              ? 'Nota de crédito'
                              : c.medios.map(nombreDeMedio).join(' + '),
                            c.clienteNombre,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </div>
                      <b className="numero">{soles(c.tipo === '07' ? `-${c.total}` : c.total)}</b>
                    </li>
                  ))}
                </ul>
                <button className="boton enlace" onClick={() => alIr('comprobantes')}>
                  Ver todos los comprobantes
                </button>
              </section>
            )}
            {datos.local && (
              <section className="tarjeta ancha">
                <h2>Estado del local</h2>
                <ul className="lista">
                  {(
                    [
                      ['Productos en catálogo', datos.local.productos],
                      ['Lotes vigentes', datos.local.lotes],
                      ['Unidades en estante', datos.local.unidades],
                      [
                        'Lo que vale tu stock',
                        datos.local.valorizado && soles(datos.local.valorizado),
                      ],
                    ] as const
                  )
                    .filter(([, valor]) => valor !== undefined)
                    .map(([que, valor]) => (
                      <li key={que}>
                        <span>{que}</span>
                        <b className="numero">{valor}</b>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const PASOS: [hito: string, nombre: string, vista: string][] = [
  ['series', 'Cuenta y series de comprobantes', 'config'],
  ['director', 'Director técnico con colegiatura', 'usuarios'],
  ['inventario', 'Inventario inicial con lotes y vencimientos', 'migracion'],
  ['turno', 'Primer turno de caja', 'caja'],
  ['comprobante', 'Primer comprobante', 'venta'],
  ['temperatura', 'Primer registro de temperatura', 'temperatura'],
  ['observatorio', 'Primer archivo del Observatorio', 'observatorio'],
];

/** Lo que falta para operar. Cada paso se marca solo cuando ocurre; al completarse, desaparece. */
function PrimerosPasos({
  hitos,
  alIr,
}: {
  hitos: Record<string, string | null>;
  alIr: (vista: string) => void;
}) {
  // El servidor quita los pasos de lo que el plan no trae.
  const pasos = PASOS.filter(([hito]) => hito in hitos);
  const hechos = pasos.filter(([hito]) => hitos[hito]).length;
  // Con el primer comprobante la botica ya opera: lo demás lo recuerda «Lo que hay que resolver».
  if (hitos.comprobante && hitos.inventario) return null;
  return (
    <section className="tarjeta ancha">
      <h2>
        Primeros pasos <Etiqueta>{`${hechos} de ${pasos.length}`}</Etiqueta>
      </h2>
      <ul className="lista">
        {pasos.map(([hito, nombre, vista]) => (
          <li key={hito}>
            <span>
              <Etiqueta tono={hitos[hito] ? 'bien' : undefined}>
                {hitos[hito] ? 'Listo' : 'Falta'}
              </Etiqueta>{' '}
              {nombre}
            </span>
            {!hitos[hito] && (
              <button
                className="boton chico"
                aria-label={`Ir a: ${nombre}`}
                onClick={() => alIr(vista)}
              >
                Ir
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
