import { useEffect, useState, type FormEvent } from 'react';
import { mensajeDe } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { useAccion } from '../useAccion';
import { alternativasDe, encargar, type Alternativas, type Opcion } from './venta';

interface Props {
  opcion: Opcion;
  alCerrar: () => void;
  /** Buscar un equivalente para venderlo. */
  alElegir: (nombre: string) => void;
  alEncargar: (numero: string) => void;
}

export function SinStock({ opcion, alCerrar, alElegir, alEncargar }: Props) {
  const { producto, presentacion } = opcion;
  const [alternativas, setAlternativas] = useState<Alternativas>();
  const [telefono, setTelefono] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();

  useEffect(() => {
    alternativasDe(producto.id).then(setAlternativas, (error: unknown) =>
      setMensaje(mensajeDe(error)),
    );
  }, [producto.id, setMensaje]);

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const cuantas = Number(cantidad);
    if (!Number.isInteger(cuantas) || cuantas < 1) return setMensaje('Escribe cuántas se encargan');
    void ejecutar(async () =>
      alEncargar(
        (
          await encargar({
            productoId: producto.id,
            unidades: cuantas * presentacion.factor,
            telefono,
          })
        ).numero,
      ),
    );
  }

  return (
    <Dialogo titulo="No alcanza el stock" alCerrar={ocupado ? undefined : alCerrar}>
      <p>
        No alcanza para otra «{presentacion.nombre}» de <b>{producto.nombre}</b> en esta sede.
      </p>
      {alternativas && (
        <>
          <h3>En otras sedes</h3>
          {alternativas.sedes.length > 0 ? (
            <ul className="lista">
              {alternativas.sedes.map(({ sede, stock }) => (
                <li key={sede}>
                  {sede} <b>{stock} unidades</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tenue">Tampoco hay.</p>
          )}
          <h3>Mismo principio activo y concentración</h3>
          {alternativas.equivalentes.length > 0 ? (
            <ul className="lista">
              {alternativas.equivalentes.map((e) => (
                <li key={e.productoId}>
                  <span>
                    {e.producto}
                    <small className="tenue">{e.stock} unidades</small>
                  </span>
                  <button className="boton chico" onClick={() => alElegir(e.producto)}>
                    Vender este
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tenue">No hay otro con stock.</p>
          )}
        </>
      )}
      <form onSubmit={enviar}>
        <h3>Dejar un encargo</h3>
        <div className="dos-columnas">
          <Campo
            etiqueta="Teléfono del cliente"
            type="tel"
            value={telefono}
            alCambiar={setTelefono}
          />
          <Campo
            etiqueta={`Cantidad (${presentacion.nombre})`}
            inputMode="numeric"
            value={cantidad}
            alCambiar={setCantidad}
          />
        </div>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button type="button" className="boton" disabled={ocupado} onClick={alCerrar}>
            Cerrar
          </button>
          <button className="boton principal" disabled={ocupado}>
            Registrar encargo
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
