import { useEffect, useRef, useState, type FormEvent } from 'react';
import { esCodigo, mensajeDe, sinRespuesta } from '../api';
import { MEDIOS, type Medio } from '../caja/turno';
import { Campo, Falla } from '../Campo';
import type { Comprobante } from '../comprobantes/comprobante';
import { Dialogo } from '../Dialogo';
import { aTexto, centimos, soles } from '../dinero';
import { useAccion } from '../useAccion';
import {
  cobrar,
  consultarCliente,
  registrarCliente,
  type Cliente,
  type Cobro,
  type LineaPedida,
} from './venta';

const REINTENTO_MS = 5_000;

interface Props {
  sedeId: string;
  lineas: LineaPedida[];
  total: string;
  alCerrar: () => void;
  alFallar: (error: unknown) => void;
  alCobrar: (comprobante: Comprobante, vuelto?: string) => void;
}

export function Cobrar({ sedeId, lineas, total, alCerrar, alFallar, alCobrar }: Props) {
  const [tipo, setTipo] = useState<Cobro['tipo']>('03');
  const [medio, setMedio] = useState<Medio>('efectivo');
  const [otro, setOtro] = useState<Medio>();
  const [parte, setParte] = useState('');
  const [recibido, setRecibido] = useState('');
  const [referencia, setReferencia] = useState('');
  const [cliente, setCliente] = useState<Cliente>();
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<string>();
  /** Un cobro que se envió y no se sabe si se hizo. Solo se puede repetir idéntico (D-01). */
  const [incierto, setIncierto] = useState<Cobro>();
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const totalC = centimos(total)!;
  const parteC = otro ? centimos(parte) : 0;
  const enEfectivo =
    medio === 'efectivo' ? totalC - (parteC ?? 0) : otro === 'efectivo' ? (parteC ?? 0) : 0;
  const recibidoC = centimos(recibido);
  const vuelto = recibidoC !== null ? recibidoC - enEfectivo : null;

  async function enviar(cobro: Cobro) {
    setOcupado(true);
    setMensaje(undefined);
    try {
      const comprobante = await cobrar(cobro);
      if (vivo.current)
        alCobrar(comprobante, enEfectivo > 0 && vuelto ? aTexto(vuelto) : undefined);
    } catch (error) {
      if (!vivo.current) return;
      if (sinRespuesta(error)) {
        setIncierto({ ...cobro });
      } else {
        setIncierto(undefined);
        setMensaje(mensajeDe(error));
        alFallar(error);
      }
    } finally {
      if (vivo.current) setOcupado(false);
    }
  }

  // Mientras no haya respuesta, insiste solo con la misma clave: no puede cobrar dos veces.
  useEffect(() => {
    if (!incierto) return;
    const reloj = setTimeout(() => void enviar(incierto), REINTENTO_MS);
    return () => clearTimeout(reloj);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- un intento por cada respuesta perdida
  }, [incierto]);

  function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (otro && (parteC === null || parteC <= 0 || parteC >= totalC)) {
      return setMensaje(`Escribe cuánto paga con ${MEDIOS[otro]}: más de 0 y menos del total`);
    }
    if (recibido.trim() && enEfectivo > 0 && (vuelto === null || vuelto < 0)) {
      return setMensaje(`El efectivo recibido no alcanza: son ${soles(aTexto(enEfectivo))}`);
    }
    if (tipo === '01' && cliente?.tipo_documento !== 'RUC') {
      return setMensaje('Una factura necesita el RUC del cliente');
    }
    const pago = (cual: Medio, monto: number) => ({
      medio: cual,
      monto: aTexto(monto),
      ...(cual !== 'efectivo' && referencia.trim() && { referencia }),
    });
    void enviar({
      sedeId,
      clave: crypto.randomUUID(),
      tipo,
      clienteId: cliente?.id,
      lineas,
      pagos: otro ? [pago(medio, totalC - parteC!), pago(otro, parteC!)] : [pago(medio, totalC)],
    });
  }

  if (incierto) {
    return (
      <Dialogo titulo="Esperando la conexión">
        <p className="nota aviso" role="alert">
          No llegó la respuesta del cobro de {soles(total)}. BoticaPro sigue intentando y no lo
          cobrará dos veces. No cierres esta ventana.
        </p>
        <div className="acciones">
          <button
            className="boton"
            disabled={ocupado}
            onClick={() => {
              setIncierto(undefined);
              setMensaje(
                'No sabemos si se cobró. Antes de volver a cobrar, revisa en Comprobantes si ya aparece',
              );
            }}
          >
            Dejar de intentar
          </button>
          <button
            className="boton principal"
            autoFocus
            disabled={ocupado}
            onClick={() => void enviar(incierto)}
          >
            {ocupado ? 'Intentando…' : 'Intentar ahora'}
          </button>
        </div>
      </Dialogo>
    );
  }

  return (
    <Dialogo titulo="Cobrar" alCerrar={ocupado ? undefined : alCerrar}>
      <p className="por-cobrar">{soles(total)}</p>
      <form onSubmit={confirmar}>
        <div className="dos-columnas">
          <div className="campo">
            <label htmlFor="medio">Forma de pago</label>
            <select
              id="medio"
              value={medio}
              onChange={(e) => {
                const nuevo = e.target.value as Medio;
                setMedio(nuevo);
                if (nuevo === otro) setOtro(undefined);
              }}
            >
              {opcionesDeMedio()}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="otro">Y el resto con</label>
            <select
              id="otro"
              value={otro ?? ''}
              onChange={(e) => setOtro((e.target.value || undefined) as Medio | undefined)}
            >
              <option value="">Nada, un solo pago</option>
              {opcionesDeMedio(medio)}
            </select>
          </div>
        </div>
        {otro && (
          <Campo
            etiqueta={`Cuánto con ${MEDIOS[otro]} (S/)`}
            nota={
              parteC !== null && parteC > 0 && parteC < totalC
                ? `${MEDIOS[medio]}: ${soles(aTexto(totalC - parteC))}`
                : undefined
            }
            inputMode="decimal"
            value={parte}
            alCambiar={setParte}
          />
        )}
        {enEfectivo > 0 && (
          <Campo
            etiqueta="Efectivo que entrega el cliente (opcional)"
            data-foco
            nota={
              vuelto !== null && vuelto >= 0 ? <b>Vuelto: {soles(aTexto(vuelto))}</b> : undefined
            }
            inputMode="decimal"
            value={recibido}
            alCambiar={setRecibido}
          />
        )}
        {(medio !== 'efectivo' || (otro && otro !== 'efectivo')) && (
          <Campo
            etiqueta="Número de operación (opcional)"
            value={referencia}
            alCambiar={setReferencia}
          />
        )}
        <div className="campo">
          <label htmlFor="tipo">Comprobante</label>
          <select id="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Cobro['tipo'])}>
            <option value="03">Boleta</option>
            <option value="01">Factura (con RUC)</option>
          </select>
        </div>
        <ElegirCliente cliente={cliente} alElegir={setCliente} />
        <Falla mensaje={mensaje} />
        <button className="boton principal ancho" disabled={ocupado}>
          {ocupado ? 'Cobrando…' : `Cobrar ${soles(total)}`}
        </button>
      </form>
    </Dialogo>
  );
}

const opcionesDeMedio = (menos?: Medio) =>
  (Object.keys(MEDIOS) as Medio[])
    .filter((medio) => medio !== menos)
    .map((medio) => (
      <option key={medio} value={medio}>
        {MEDIOS[medio]}
      </option>
    ));

function ElegirCliente({
  cliente,
  alElegir,
}: {
  cliente?: Cliente;
  alElegir: (cliente?: Cliente) => void;
}) {
  const [documento, setDocumento] = useState('');
  const [nombre, setNombre] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();

  const consultar = () =>
    ejecutar(async () => {
      try {
        alElegir(await consultarCliente(documento.trim()));
      } catch (error) {
        const aMano =
          esCodigo(error, 'DOCUMENTO_NO_ENCONTRADO') || esCodigo(error, 'CONSULTA_NO_DISPONIBLE');
        if (aMano) setNombre('');
        throw error;
      }
    });

  if (cliente) {
    return (
      <p className="elegido">
        <span>
          <b>{cliente.nombre}</b>
          {/* El servidor lo enmascara para el cajero, que acaba de escribirlo. */}
          <small className="tenue">
            {cliente.tipo_documento} {documento}
          </small>
        </span>
        <button
          type="button"
          className="boton chico"
          onClick={() => {
            alElegir(undefined);
            setNombre(undefined);
          }}
        >
          Quitar
        </button>
      </p>
    );
  }
  // Enter en estos campos consulta o guarda el cliente; no cobra.
  const alEnter = (accion: () => void) => (evento: React.KeyboardEvent) => {
    if (evento.key !== 'Enter') return;
    evento.preventDefault();
    accion();
  };
  const guardar = () =>
    void ejecutar(async () => alElegir(await registrarCliente(documento.trim(), nombre ?? '')));

  return (
    <>
      <div className="con-accion">
        <Campo
          etiqueta="DNI o RUC del cliente (opcional en boleta)"
          inputMode="numeric"
          value={documento}
          alCambiar={(valor) => {
            setDocumento(valor);
            setNombre(undefined);
          }}
          onKeyDown={documento.trim() ? alEnter(() => void consultar()) : undefined}
        />
        <button
          type="button"
          className="boton"
          disabled={ocupado || !documento.trim()}
          onClick={() => void consultar()}
        >
          Consultar
        </button>
      </div>
      {mensaje && <p className="nota aviso">{mensaje}</p>}
      {nombre !== undefined && (
        <div className="con-accion">
          <Campo
            etiqueta="Nombre o razón social"
            value={nombre}
            alCambiar={setNombre}
            onKeyDown={alEnter(guardar)}
          />
          <button type="button" className="boton" disabled={ocupado} onClick={guardar}>
            Guardar
          </button>
        </div>
      )}
    </>
  );
}
