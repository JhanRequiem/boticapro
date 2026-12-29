import { useEffect, useState } from 'react';
import { mensajeDe } from '../api';
import { nombreDeMedio } from '../caja/turno';
import { Campo, Falla } from '../Campo';
import { soles } from '../dinero';
import { fechaYHora } from '../fechas';
import { listar, obtener, type Comprobante, type Lista, type Resumen } from './comprobante';
import { VerComprobante } from './VerComprobante';

const TIPOS = { '01': 'Factura', '03': 'Boleta', '07': 'Nota de crédito' };
const SUNAT: Record<string, [texto: string, tono: string]> = {
  pendiente: ['Por enviar', ''],
  enviado: ['Enviando', ''],
  aceptado: ['Aceptado (prueba)', 'bien'],
  observado: ['Observado', 'aviso'],
  rechazado: ['Rechazado', 'mal'],
};

export function Comprobantes() {
  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState<Lista>();
  const [abierto, setAbierto] = useState<{ comprobante: Comprobante; titulo: string }>();
  const [falla, setFalla] = useState<string>();
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(
      () =>
        listar(texto).then(
          (nueva) => {
            if (!vigente) return;
            setLista(nueva);
            setFalla(undefined);
          },
          (error: unknown) => vigente && setFalla(mensajeDe(error)),
        ),
      texto ? 200 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [texto, vez]);

  const abrir = ({ id, tipo, numero }: Resumen) =>
    obtener(id).then(
      (comprobante) => setAbierto({ comprobante, titulo: `${TIPOS[tipo]} ${numero}` }),
      (error: unknown) => setFalla(mensajeDe(error)),
    );

  return (
    <>
      <h1>Comprobantes</h1>
      {lista && (
        <p className="tenue">
          Hoy: {lista.hoy.ventas} {lista.hoy.ventas === 1 ? 'venta' : 'ventas'},{' '}
          {lista.hoy.anuladas} {lista.hoy.anuladas === 1 ? 'anulada' : 'anuladas'}, neto{' '}
          {soles(lista.hoy.neto)}.
        </p>
      )}
      <Campo
        etiqueta="Buscar por número, cliente o documento"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Falla mensaje={falla} />
      {lista?.comprobantes.length === 0 && (
        <p className="vacio">
          {texto ? 'Ningún comprobante coincide.' : 'Todavía no hay ventas en esta sede.'}
        </p>
      )}
      {!!lista?.comprobantes.length && (
        <div className="tarjeta ancha con-desborde">
          <table>
            <thead>
              <tr>
                <th>Comprobante</th>
                <th>Cliente</th>
                <th>Pago</th>
                <th className="numero">Total</th>
                <th>SUNAT</th>
                <th>
                  <span className="oculto">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.comprobantes.map((c) => {
                const [estado, tono] = SUNAT[c.estadoSunat] ?? [c.estadoSunat, ''];
                return (
                  <tr key={c.id}>
                    <td>
                      <b>{c.numero}</b>
                      <small className="tenue">
                        {TIPOS[c.tipo]} · {fechaYHora(c.emitidoEn)}
                      </small>
                    </td>
                    <td>{c.clienteNombre ?? 'Varios'}</td>
                    <td>{c.pagos.map(({ medio }) => nombreDeMedio(medio)).join(' + ')}</td>
                    <td className="numero">
                      {c.tipo === '07' ? soles(`-${c.total}`) : soles(c.total)}
                    </td>
                    <td>
                      <span className={`etiqueta ${tono}`}>{estado}</span>
                      {c.anuladoPor && <span className="etiqueta mal">Anulado</span>}
                    </td>
                    <td className="numero">
                      <button
                        className="boton chico"
                        aria-label={`Ver ${c.numero}`}
                        onClick={() => void abrir(c)}
                      >
                        Ver
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {abierto && (
        <VerComprobante
          key={abierto.comprobante.id}
          {...abierto}
          alCerrar={() => setAbierto(undefined)}
          alAnular={(nota) => {
            setAbierto({ comprobante: nota, titulo: `Nota de crédito ${nota.numero}` });
            setVez(vez + 1);
          }}
        />
      )}
    </>
  );
}
