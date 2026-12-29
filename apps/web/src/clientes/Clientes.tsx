import {
  Aviso,
  Campo,
  dia,
  Dialogo,
  Etiqueta,
  esCodigo,
  Falla,
  Indicadores,
  pedir,
  soles,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { Ficha } from './Ficha';

export interface Cliente {
  id: string;
  tipo_documento: string;
  numero_documento: string | null;
  nombre: string;
  telefono: string | null;
  compras: number;
  acumulado: string;
  ultimaCompra: string | null;
  diasSinComprar: number | null;
  limiteCredito?: string;
  saldoCredito?: string;
  /** Solo llega a quien puede ver pacientes. */
  continuo?: boolean;
  aceptaMensajes: boolean;
}

export const haceDias = (dias: number | null) =>
  dias === null ? 'Sin compras' : dias === 0 ? 'Hoy' : dias === 1 ? 'Ayer' : `Hace ${dias} días`;

export function Clientes({ rol }: { rol: string }) {
  const [texto, setTexto] = useState('');
  const { datos, falla, recargar } = useDatos<{
    clientes: Cliente[];
    hayMas: boolean;
    totales: {
      registrados: number;
      continuos: number;
      porCobrarCredito?: string;
      conSaldoCredito?: number;
      ticketPromedio: string;
    };
  }>(`clientes?buscar=${encodeURIComponent(texto)}`, texto ? 250 : 0);
  const [abierto, setAbierto] = useState<string>();
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const totales = datos?.totales;
  const conCredito = datos?.clientes.some(({ saldoCredito }) => saldoCredito !== undefined);

  return (
    <>
      <Titulo
        detalle="Compras, línea de crédito y tratamientos que conviene recordar."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Nuevo cliente
          </button>
        }
      >
        Clientes
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Indicadores
        de={[
          { nombre: 'Clientes registrados', valor: totales?.registrados },
          {
            nombre: 'Tratamiento continuo',
            valor: totales?.continuos,
            nota: 'Vuelven cada mes',
          },
          {
            nombre: 'Crédito por cobrar',
            valor: totales?.porCobrarCredito && soles(totales.porCobrarCredito),
            nota: `${totales?.conSaldoCredito} con saldo`,
            tono: totales?.conSaldoCredito ? 'aviso' : undefined,
          },
          {
            nombre: 'Ticket promedio',
            valor: totales && soles(totales.ticketPromedio),
            nota: 'De las ventas con cliente',
          },
        ]}
      />
      <Campo
        etiqueta="Buscar por nombre o documento completo"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Falla mensaje={falla} />
      <Tabla
        filas={datos?.clientes}
        clave={(c) => c.id}
        vacio={texto ? 'Ningún cliente coincide.' : 'Todavía no hay clientes.'}
        columnas={[
          {
            titulo: 'Cliente',
            celda: (c) => (
              <>
                <b>{c.nombre}</b>
                <small className="tenue">
                  {c.tipo_documento} {c.numero_documento}
                </small>
              </>
            ),
          },
          {
            titulo: 'Tipo',
            celda: (c) => (
              <div className="etiquetas">
                {c.continuo && <Etiqueta tono="bien">Tratamiento continuo</Etiqueta>}
                {!c.continuo && c.compras <= 1 && <Etiqueta tono="aviso">Nuevo</Etiqueta>}
                {c.aceptaMensajes && <Etiqueta>Acepta mensajes</Etiqueta>}
              </div>
            ),
          },
          { titulo: 'Compras', numero: true, celda: (c) => c.compras },
          { titulo: 'Acumulado', numero: true, celda: (c) => soles(c.acumulado) },
          conCredito && {
            titulo: 'Crédito',
            numero: true,
            celda: (c) =>
              Number(c.limiteCredito) > 0 || Number(c.saldoCredito) > 0 ? (
                <>
                  {soles(c.saldoCredito!)}
                  <small className="tenue">de {soles(c.limiteCredito!)}</small>
                </>
              ) : (
                <span className="tenue">Sin línea</span>
              ),
          },
          {
            titulo: 'Última compra',
            celda: (c) => (
              <>
                {c.ultimaCompra ? dia(c.ultimaCompra) : '—'}
                <small className="tenue">{haceDias(c.diasSinComprar)}</small>
              </>
            ),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            celda: (c) => (
              <div className="fila-acciones">
                <button
                  className="boton chico"
                  aria-label={`Ver ficha de ${c.nombre}`}
                  onClick={() => setAbierto(c.id)}
                >
                  Ver ficha
                </button>
              </div>
            ),
          },
        ]}
      />
      {datos?.hayMas && <p className="tenue">Hay más. Busca para acortar la lista.</p>}
      {creando && (
        <NuevoCliente
          alCerrar={() => setCreando(false)}
          alCrear={(id, nombre) => {
            setCreando(false);
            setAviso(
              `${nombre} ya está en tu lista. Completa su teléfono si quiere que le avisen.`,
            );
            setAbierto(id);
            recargar();
          }}
        />
      )}
      {abierto && (
        <Ficha
          id={abierto}
          rol={rol}
          alCerrar={() => {
            setAbierto(undefined);
            recargar();
          }}
        />
      )}
    </>
  );
}

/** Con el documento basta: el nombre lo da la consulta, y si no responde se escribe (RN-CLI-03). */
function NuevoCliente({
  alCerrar,
  alCrear,
}: {
  alCerrar: () => void;
  alCrear: (id: string, nombre: string) => void;
}) {
  const [documento, setDocumento] = useState('');
  const [nombre, setNombre] = useState('');
  const [aMano, setAMano] = useState(false);
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      try {
        const cliente = await pedir<{ id: string; nombre: string }>(
          'POST',
          aMano ? 'clientes' : 'clientes/consulta',
          { documento: documento.trim(), ...(aMano && { nombre }) },
        );
        alCrear(cliente.id, cliente.nombre);
      } catch (error) {
        if (
          esCodigo(error, 'DOCUMENTO_NO_ENCONTRADO') ||
          esCodigo(error, 'CONSULTA_NO_DISPONIBLE')
        ) {
          setAMano(true);
        }
        throw error;
      }
    });
  }
  return (
    <Dialogo titulo="Nuevo cliente" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Campo
          etiqueta="DNI o RUC"
          inputMode="numeric"
          autoFocus
          value={documento}
          alCambiar={setDocumento}
          nota="Buscamos su nombre con el documento."
        />
        {aMano && <Campo etiqueta="Nombre" value={nombre} alCambiar={setNombre} />}
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button type="button" className="boton" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </button>
          <button className="boton principal" disabled={ocupado}>
            {aMano ? 'Guardar' : 'Buscar y guardar'}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
