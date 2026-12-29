import {
  Columnas,
  dia,
  Etiqueta,
  Falla,
  Indicadores,
  soles,
  Tabla,
  Titulo,
  useDatos,
  type Tono,
} from '@boticapro/ui';
import { useState } from 'react';
import { ElegirSedes, type Alcance } from './ElegirSedes';

interface Datos {
  hoy: { venta: string; comprobantes: number; ticketPromedio: string; margen: string };
  semana: { venta: string; anterior: string };
  dias: { dia: string; venta: string }[];
  horas: { hora: number; venta: string; comprobantes: number }[];
  sedes: {
    id: string;
    nombre: string;
    activa: boolean;
    hoy: string;
    mes: string;
    margen: string;
    valorizado: string;
    cajaAbierta: boolean;
  }[];
  riesgo: { lotes: number; vencidos: number; valorizado: string };
  arqueos: { nombre: string; cierres: number; conDiferencia: number; diferencia: string }[];
  anomalias: { nivel: 'alta' | 'media' | 'aviso'; titulo: string; detalle: string }[];
}
const NIVELES: Record<string, [string, Tono?]> = {
  alta: ['Alta', 'mal'],
  media: ['Media', 'aviso'],
  aviso: ['Aviso'],
};

/** Lo que pasa cuando el dueño no está. Todo se calcula de ventas, cierres y movimientos. */
export function Panel({ rol, variasSedes }: { rol: string; variasSedes: boolean }) {
  const consolida = rol === 'dueno' && variasSedes;
  const [alcance, setAlcance] = useState<Alcance>(consolida ? 'todas' : 'esta');
  const { datos, falla } = useDatos<Datos>(`panel${alcance === 'todas' ? '?sedes=todas' : ''}`);
  const pico = datos?.horas.reduce<Datos['horas'][number] | undefined>(
    (mayor, h) => (!mayor || Number(h.venta) > Number(mayor.venta) ? h : mayor),
    undefined,
  );

  return (
    <>
      <Titulo
        detalle="Lo que pasa en tu botica cuando no estás."
        acciones={consolida && <ElegirSedes valor={alcance} alCambiar={setAlcance} />}
      >
        Panel del dueño
      </Titulo>
      <Falla mensaje={falla} />
      {!datos && !falla && <p className="tenue">Cargando…</p>}
      {datos && (
        <>
          <Indicadores
            de={[
              {
                nombre: 'Venta de hoy',
                valor: soles(datos.hoy.venta),
                nota: `${datos.hoy.comprobantes} ${datos.hoy.comprobantes === 1 ? 'comprobante' : 'comprobantes'}`,
              },
              { nombre: 'Ticket promedio', valor: soles(datos.hoy.ticketPromedio), nota: 'Hoy' },
              {
                nombre: 'Últimos 7 días cerrados',
                valor: soles(datos.semana.venta),
                ...variacion(datos.semana),
              },
              {
                nombre: 'Margen de hoy',
                valor: soles(datos.hoy.margen),
                nota: 'Sin IGV y al costo del lote que salió',
              },
              {
                nombre: 'En riesgo por vencimiento',
                valor: soles(datos.riesgo.valorizado),
                nota: `${datos.riesgo.vencidos === 1 ? '1 vencido' : `${datos.riesgo.vencidos} vencidos`} y ${datos.riesgo.lotes} por vencer`,
                tono: datos.riesgo.vencidos + datos.riesgo.lotes > 0 ? 'aviso' : undefined,
              },
            ]}
          />
          <div className="dos-tarjetas">
            <section className="tarjeta">
              <h2>Venta de los últimos 7 días</h2>
              <p className="tenue">En soles. Hoy va en otro color porque el día no terminó.</p>
              <Columnas
                nombre="Venta por día"
                de={datos.dias.map(({ dia: cual, venta }, i) => ({
                  nombre: SEMANA[new Date(`${cual}T12:00:00Z`).getUTCDay()]!,
                  detalle: `${dia(cual)}: ${soles(venta)}`,
                  valor: Number(venta),
                  texto: Math.round(Number(venta)).toString(),
                  destacada: i === datos.dias.length - 1,
                }))}
              />
            </section>
            <section className="tarjeta">
              <h2>Lo que se sale de lo normal</h2>
              <p className="tenue">De los últimos 30 días.</p>
              {datos.anomalias.length === 0 ? (
                <p className="vacio">Nada que revisar.</p>
              ) : (
                <ul className="lista pendientes">
                  {datos.anomalias.map(({ nivel, titulo, detalle }) => (
                    <li key={titulo}>
                      <span>
                        <b>{titulo}</b>
                        <small className="tenue bloque">{detalle}</small>
                      </span>
                      <Etiqueta tono={NIVELES[nivel]![1]}>{NIVELES[nivel]![0]}</Etiqueta>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="tarjeta">
              <h2>A qué hora se vende</h2>
              <p className="tenue">
                {pico
                  ? `La hora más fuerte del último mes empieza a las ${pico.hora}:00. Es cuando conviene tener dos personas en caja.`
                  : 'Todavía no hay ventas en el último mes.'}
              </p>
              <Columnas
                nombre="Venta por hora"
                de={datos.horas.map(({ hora, venta }) => ({
                  nombre: `${hora}`,
                  detalle: `De ${hora}:00 a ${hora + 1}:00: ${soles(venta)}`,
                  valor: Number(venta),
                  destacada: hora === pico?.hora,
                }))}
              />
            </section>
            <section className="tarjeta">
              <h2>Diferencias de caja por persona</h2>
              <p className="tenue">
                Una diferencia suelta es un error de vuelto. La misma persona con faltantes todas
                las semanas es otra cosa.
              </p>
              {datos.arqueos.length === 0 ? (
                <p className="vacio">Nadie cerró caja en los últimos 30 días.</p>
              ) : (
                <ul className="lista">
                  {datos.arqueos.map((a) => (
                    <li key={a.nombre}>
                      <span>
                        <b>{a.nombre}</b>
                        <small className="tenue bloque">
                          {a.conDiferencia} de {a.cierres} cierres con diferencia
                        </small>
                      </span>
                      <b>{soles(a.diferencia)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <Tabla
            titulo={alcance === 'todas' ? 'Tus sedes' : 'Esta sede'}
            filas={datos.sedes}
            clave={(s) => s.id}
            vacio="No hay sedes activas."
            columnas={[
              {
                titulo: 'Sede',
                celda: (s) => (
                  <>
                    <b>{s.nombre}</b>
                    {s.activa && datos.sedes.length > 1 && (
                      <small className="tenue">Es donde estás operando</small>
                    )}
                  </>
                ),
              },
              { titulo: 'Hoy', numero: true, celda: (s) => soles(s.hoy) },
              { titulo: 'Últimos 30 días', numero: true, celda: (s) => soles(s.mes) },
              { titulo: 'Margen, 30 días', numero: true, celda: (s) => soles(s.margen) },
              { titulo: 'Inventario al costo', numero: true, celda: (s) => soles(s.valorizado) },
              {
                titulo: 'Caja',
                celda: (s) => (
                  <Etiqueta tono={s.cajaAbierta ? 'bien' : undefined}>
                    {s.cajaAbierta ? 'Abierta' : 'Cerrada'}
                  </Etiqueta>
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
}

const SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function variacion({ venta, anterior }: Datos['semana']): { nota: string; tono?: Tono } {
  if (Number(anterior) <= 0) return { nota: 'Sin semana anterior para comparar' };
  const cambio = Math.round((Number(venta) / Number(anterior) - 1) * 1000) / 10;
  const cuanto = `${Math.abs(cambio)}`.replace('.', ',');
  return cambio >= 0
    ? { nota: `${cuanto} % más que los 7 anteriores`, tono: 'bien' }
    : { nota: `${cuanto} % menos que los 7 anteriores`, tono: 'mal' };
}
