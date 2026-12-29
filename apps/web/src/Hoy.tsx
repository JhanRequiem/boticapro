import { Aviso, Etiqueta, Indicadores, Titulo, useDatos } from '@boticapro/ui';
import { Falla } from './Campo';
import { soles } from './dinero';
import { puedeEditarInventario } from './permisos';

interface Resumen {
  hoy: { venta: string; comprobantes: number; ticketPromedio: string; margen?: string };
  pendientes: {
    urgencia: keyof typeof URGENCIAS;
    titulo: string;
    detalle: string;
    vista: string;
  }[];
}

const URGENCIAS = {
  urgente: ['Urgente', 'mal'],
  esta_semana: ['Esta semana', 'aviso'],
  cuando_pueda: ['Cuando puedas', undefined],
} as const;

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
        detalle={empresa}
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
        Hola, {nombre}
      </Titulo>
      <Falla mensaje={falla} />
      {hoy && (
        <Indicadores
          de={[
            {
              nombre: 'Venta de hoy',
              valor: soles(hoy.venta),
              nota: `${hoy.comprobantes} ${hoy.comprobantes === 1 ? 'comprobante' : 'comprobantes'}`,
            },
            {
              nombre: 'Margen de hoy',
              valor: hoy.margen && soles(hoy.margen),
              nota: 'Venta sin IGV menos el costo de cada lote',
              tono: 'bien',
            },
            {
              nombre: 'Ticket promedio',
              valor: soles(hoy.ticketPromedio),
              nota: 'De las ventas de hoy',
            },
          ]}
        />
      )}
      {datos && (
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
      )}
    </>
  );
}
