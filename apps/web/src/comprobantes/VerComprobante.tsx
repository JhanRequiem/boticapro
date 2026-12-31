import { useState, type FormEvent } from 'react';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { soles } from '../dinero';
import { useAccion } from '../useAccion';
import { anular, MOTIVOS, type Comprobante } from './comprobante';
import { Ticket } from './Ticket';

interface Props {
  comprobante: Comprobante;
  titulo: string;
  /** Lo que hay que devolver al cliente, recién cobrada la venta. */
  vuelto?: string;
  alCerrar: () => void;
  /** Con esto se ofrece anular. Recibe la nota de crédito ya emitida. */
  alAnular?: (nota: Comprobante) => void;
  /** Abre directo el formulario de anular. */
  anularYa?: boolean;
}

export function VerComprobante({
  comprobante: c,
  titulo,
  vuelto,
  alCerrar,
  alAnular,
  anularYa,
}: Props) {
  const [anulando, setAnulando] = useState(!!anularYa);
  const [motivo, setMotivo] = useState('01');
  const [detalle, setDetalle] = useState('');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  const sePuedeAnular = alAnular && c.tipo !== '07' && !c.anuladoPor;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!detalle.trim()) return setMensaje('Escribe el detalle: queda registrado con tu usuario');
    void ejecutar(async () => alAnular!(await anular(c.id, motivo, detalle)));
  }

  return (
    <Dialogo titulo={titulo} alCerrar={ocupado ? undefined : alCerrar}>
      {vuelto && <p className="por-cobrar">Vuelto: {soles(vuelto)}</p>}
      {c.anuladoPor && <p className="nota aviso">Anulado con la nota {c.anuladoPor}.</p>}
      {c.estadoSunat === 'rechazado' && (
        <p className="nota error">SUNAT lo rechazó. {c.respuestaSunat}</p>
      )}
      {c.margen !== undefined && c.tipo !== '07' && (
        <p className="tenue">
          Costo {soles(c.costo!)} · Margen sin IGV {soles(c.margen)}
        </p>
      )}
      <Ticket comprobante={c} />
      {anulando ? (
        <form onSubmit={enviar}>
          <h2>Anular {c.numero}</h2>
          <p className="tenue">
            Se devuelven {soles(c.total)} al cliente y los productos vuelven a su lote.
          </p>
          <div className="campo">
            <label htmlFor="motivo">Motivo</label>
            <select id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
              {Object.entries(MOTIVOS)
                .sort(([a], [b]) => a.localeCompare(b))
                .filter(([codigo]) => codigo !== '02' || c.tipo === '01')
                .map(([codigo, nombre]) => (
                  <option key={codigo} value={codigo}>
                    {nombre}
                  </option>
                ))}
            </select>
          </div>
          <Campo
            etiqueta="Detalle"
            placeholder="El cliente devolvió la caja cerrada"
            autoFocus
            data-foco
            value={detalle}
            alCambiar={setDetalle}
          />
          <Falla mensaje={mensaje} />
          <div className="acciones">
            <button
              type="button"
              className="boton"
              disabled={ocupado}
              onClick={() => setAnulando(false)}
            >
              No anular
            </button>
            <button className="boton peligro" disabled={ocupado}>
              Emitir nota de crédito
            </button>
          </div>
        </form>
      ) : (
        <div className="acciones">
          {sePuedeAnular && (
            <button className="boton" onClick={() => setAnulando(true)}>
              Anular
            </button>
          )}
          <button className="boton" onClick={() => window.print()}>
            Imprimir
          </button>
          <button className="boton principal" data-foco onClick={alCerrar}>
            Listo
          </button>
        </div>
      )}
    </Dialogo>
  );
}
