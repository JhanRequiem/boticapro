import {
  Dialogo,
  Etiqueta,
  Falla,
  Indicadores,
  pedir,
  soles,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState } from 'react';
import { haceDias } from './Clientes';

type Nombre = 'recompra' | 'dormidos' | 'cumpleanos' | 'credito';
interface Contacto {
  /** Falta cuando no se puede ver quién es. */
  id?: string;
  nombre: string | null;
  telefono: string | null;
  mensaje: string | null;
  whatsapp: string | null;
  dias: number | null;
  escritoHace: number | null;
  enPausa: boolean;
  cumpleanos?: string;
  saldoCredito?: string;
}
interface Segmento {
  segmento: Nombre;
  escritos: number;
  volvieron: number;
  clientes: Contacto[];
}
const NOMBRES: Record<Nombre, [nombre: string, explica: string]> = {
  recompra: [
    'Recompra',
    'Siguen un tratamiento, aceptan mensajes y llevan 25 días o más sin comprar.',
  ],
  dormidos: ['Clientes dormidos', 'Aceptan mensajes y hace más de 60 días que no vienen.'],
  cumpleanos: ['Cumpleaños del mes', 'Aceptan mensajes y cumplen años este mes.'],
  credito: [
    'Con saldo de crédito',
    'Deben algo. Recordar una deuda no es publicidad: no requiere permiso.',
  ],
};

/** A quién conviene escribirle, calculado de sus compras. Escribe la persona, no el sistema. */
export function Crm() {
  const { datos, falla, recargar } = useDatos<{ segmentos: Segmento[] }>('crm');
  const [cual, setCual] = useState<Nombre>('recompra');
  const [viendo, setViendo] = useState<Contacto>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const elegido = datos?.segmentos.find(({ segmento }) => segmento === cual);
  const reservado = elegido?.clientes.some(({ nombre }) => nombre === null);

  const anotar = (clienteId: string) =>
    void ejecutar(async () => {
      await pedir('POST', 'crm/mensajes', { segmento: cual, clienteId });
      setViendo(undefined);
      recargar();
    });

  return (
    <>
      <Titulo detalle="Se calcula de las compras de cada cliente. Se escribe por WhatsApp, uno por uno, desde el teléfono de la botica.">
        CRM y mensajes
      </Titulo>
      <Falla mensaje={falla ?? mensaje} />
      <Indicadores
        de={(datos?.segmentos ?? []).map(({ segmento, clientes }) => ({
          nombre: NOMBRES[segmento][0],
          valor: clientes.filter(({ enPausa }) => !enPausa).length,
          nota: 'Por escribir',
          icono: 'crm',
          ver: {
            texto: 'Ver quiénes son',
            quitar: 'Los ves abajo',
            activo: cual === segmento,
            alPulsar: () => setCual(segmento),
          },
        }))}
      />
      <div className="pestanas" role="group" aria-label="Segmento">
        {(Object.keys(NOMBRES) as Nombre[]).map((nombre) => (
          <button
            key={nombre}
            className={`boton chico ${cual === nombre ? 'principal' : ''}`}
            aria-pressed={cual === nombre}
            onClick={() => setCual(nombre)}
          >
            {NOMBRES[nombre][0]}
          </button>
        ))}
      </div>
      <p className="tenue">{NOMBRES[cual][1]}</p>
      {elegido && elegido.escritos > 0 && (
        <p className="tenue">
          En los últimos 90 días se le escribió a {elegido.escritos}{' '}
          {elegido.escritos === 1 ? 'cliente' : 'clientes'} por este motivo, y {elegido.volvieron}{' '}
          {elegido.volvieron === 1 ? 'compró' : 'compraron'} en los 15 días siguientes.
        </p>
      )}
      {reservado ? (
        <p className="nota aviso">
          Hay {elegido!.clientes.length} {elegido!.clientes.length === 1 ? 'cliente' : 'clientes'}{' '}
          por contactar.{' '}
          {cual === 'recompra'
            ? 'Quién sigue un tratamiento es un dato de salud: les escribe el químico farmacéutico director técnico.'
            : 'Una sesión de soporte no ve quiénes son.'}
        </p>
      ) : (
        <Tabla
          titulo={NOMBRES[cual][0]}
          filas={elegido?.clientes}
          clave={(c) => c.id!}
          vacio="Nadie en este grupo por ahora."
          columnas={[
            {
              titulo: 'Cliente',
              celda: (c) => (
                <>
                  <b>{c.nombre}</b>
                  <small className="tenue">
                    {c.telefono ?? 'Sin teléfono: complétalo en su ficha'}
                  </small>
                </>
              ),
            },
            cual === 'cumpleanos' && {
              titulo: 'Cumple',
              celda: (c) => c.cumpleanos!.split('-').reverse().join('/'),
            },
            cual === 'credito' && {
              titulo: 'Debe',
              numero: true,
              celda: (c) => soles(c.saldoCredito!),
            },
            { titulo: 'Última compra', celda: (c) => haceDias(c.dias) },
            {
              titulo: 'Último mensaje',
              celda: (c) =>
                c.escritoHace === null ? (
                  <span className="tenue">Ninguno</span>
                ) : (
                  <Etiqueta tono={c.enPausa ? 'bien' : undefined}>
                    {haceDias(c.escritoHace)}
                  </Etiqueta>
                ),
            },
            {
              titulo: <span className="oculto">Acciones</span>,
              celda: (c) => (
                <div className="fila-acciones">
                  <button
                    className={`boton chico ${c.enPausa ? '' : 'principal'}`}
                    aria-label={`Ver mensaje para ${c.nombre}`}
                    onClick={() => setViendo(c)}
                  >
                    Ver mensaje
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}
      {viendo && (
        <Dialogo titulo={`Mensaje para ${viendo.nombre}`} alCerrar={() => setViendo(undefined)}>
          <blockquote className="globo">{viendo.mensaje}</blockquote>
          <p className="tenue">
            El texto no nombra ningún medicamento ni la salud de la persona. Al abrir WhatsApp queda
            anotado que se le escribió, y no se le vuelve a sugerir en 15 días.
          </p>
          <div className="acciones">
            {viendo.whatsapp ? (
              <a
                className="boton principal"
                href={viendo.whatsapp}
                target="_blank"
                rel="noreferrer"
                onClick={() => anotar(viendo.id!)}
              >
                Abrir WhatsApp
              </a>
            ) : (
              <button className="boton" disabled={ocupado} onClick={() => anotar(viendo.id!)}>
                Ya le avisé por otro medio
              </button>
            )}
          </div>
        </Dialogo>
      )}
    </>
  );
}
