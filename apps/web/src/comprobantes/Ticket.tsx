import { nombreDeMedio } from '../caja/turno';
import { centimos } from '../dinero';
import { fechaYHora } from '../fechas';
import type { Comprobante } from './comprobante';

const TITULOS = {
  '01': 'FACTURA ELECTRÓNICA',
  '03': 'BOLETA DE VENTA ELECTRÓNICA',
  '07': 'NOTA DE CRÉDITO ELECTRÓNICA',
};

/** El papel de 80 mm. Al imprimir, es lo único que sale (ver `@media print`). */
export function Ticket({ comprobante: c }: { comprobante: Comprobante }) {
  const montos: [string, string][] = [
    ['Op. gravada', c.opGravada],
    ['Op. exonerada', c.opExonerada],
    ['Op. inafecta', c.opInafecta],
  ];
  return (
    <article className="ticket" aria-label={`Ticket ${c.numero}`}>
      <header>
        <b>{c.empresa.razonSocial}</b>
        <span>RUC {c.empresa.ruc}</span>
        <span>{c.sede.nombre}</span>
        <span>{c.sede.direccion}</span>
        {c.directorTecnico && <span>Director técnico: {c.directorTecnico}</span>}
      </header>
      <hr />
      <header>
        <b>{TITULOS[c.tipo]}</b>
        <b>{c.numero}</b>
      </header>
      <hr />
      <dl>
        <dt>Fecha</dt>
        <dd>{fechaYHora(c.emitidoEn)}</dd>
        <dt>Cliente</dt>
        <dd>{c.clienteNombre ?? 'Varios'}</dd>
        {c.clienteDoc && (
          <>
            <dt>{c.clienteDoc.length === 11 ? 'RUC' : 'DNI'}</dt>
            <dd>{c.clienteDoc}</dd>
          </>
        )}
        <dt>Atendió</dt>
        <dd>{c.vendedor}</dd>
        {c.afecta && (
          <>
            <dt>Anula</dt>
            <dd>{c.afecta}</dd>
            <dt>Motivo</dt>
            <dd>{c.motivo}</dd>
          </>
        )}
      </dl>
      <hr />
      {c.items.map((item, i) => (
        <div key={i} className="ticket-item">
          <span>{item.descripcion}</span>
          <dl>
            <dt>
              {item.cantidad} x {item.precioUnitario}
            </dt>
            <dd>{item.total}</dd>
          </dl>
          <small>Lote {item.lotes.map((lote) => lote.numero).join(', ')}</small>
        </div>
      ))}
      <hr />
      <dl>
        {montos
          .filter(([, monto]) => centimos(monto) !== 0)
          .map(([nombre, monto]) => (
            <Fila key={nombre} nombre={nombre} valor={monto} />
          ))}
        <Fila nombre={`IGV ${c.tasaIgv} %`} valor={c.igv} />
      </dl>
      <dl className="ticket-total">
        <Fila nombre="TOTAL S/" valor={c.total} />
      </dl>
      <dl>
        {c.pagos.map((pago, i) => (
          <Fila
            key={i}
            nombre={`${c.tipo === '07' ? 'Devuelto' : 'Pago'} · ${nombreDeMedio(pago.medio)}`}
            valor={pago.monto}
          />
        ))}
      </dl>
      <hr />
      {/* Se quita al conectar un proveedor real de comprobantes (D-03). */}
      <footer>
        <b>DOCUMENTO DE PRUEBA</b>
        <span>No se envió a SUNAT y no tiene valor tributario.</span>
      </footer>
    </article>
  );
}

const Fila = ({ nombre, valor }: { nombre: string; valor: string }) => (
  <>
    <dt>{nombre}</dt>
    <dd>{valor}</dd>
  </>
);
