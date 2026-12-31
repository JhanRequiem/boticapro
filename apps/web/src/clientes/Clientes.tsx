import {
  Aviso,
  Campo,
  conFiltros,
  dia,
  Dialogo,
  Elegir,
  Etiqueta,
  esCodigo,
  Falla,
  Filtros,
  Indicadores,
  pedir,
  soles,
  Seccion,
  Sello,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
  useFiltros,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { puedeVerCostos, puedeVerPacientes } from '../permisos';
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
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', grupo: '' });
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
  }>(conFiltros('clientes', filtros), filtros.buscar ? 250 : 0);
  const [abierto, setAbierto] = useState<string>();
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const totales = datos?.totales;
  const conCredito = datos?.clientes.some(({ saldoCredito }) => saldoCredito !== undefined);

  const ver = (grupo: string, si: unknown) =>
    si
      ? {
          texto: 'Ver quiénes son',
          activo: filtros.grupo === grupo,
          alPulsar: () => poner({ grupo: filtros.grupo === grupo ? '' : grupo }),
        }
      : undefined;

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
          {
            nombre: 'Clientes registrados',
            valor: totales?.registrados,
            nota: 'Con DNI o RUC',
            icono: 'clientes',
          },
          {
            nombre: 'Tratamiento continuo',
            valor: totales?.continuos,
            nota: 'Vuelven cada mes',
            icono: 'listo',
            ver: ver('continuos', puedeVerPacientes(rol) && totales?.continuos),
          },
          {
            nombre: 'Crédito por cobrar',
            valor: totales?.porCobrarCredito && soles(totales.porCobrarCredito),
            nota: `${totales?.conSaldoCredito} con saldo`,
            tono: totales?.conSaldoCredito ? 'aviso' : undefined,
            icono: 'suscripcion',
            ver: ver('credito', totales?.conSaldoCredito),
          },
          {
            nombre: 'Ticket promedio',
            valor: totales && soles(totales.ticketPromedio),
            nota: 'Lo que gasta en cada compra',
            icono: 'dinero',
          },
        ]}
      />
      <Filtros
        etiqueta="Nombre, o DNI o RUC completo"
        ejemplo="Ej. Rosa Quispe o 41235678"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[datos?.clientes.length, 'cliente', 'clientes']}
        hayMas={datos?.hayMas}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Mostrar"
          vacia="Todos los clientes"
          value={filtros.grupo}
          alCambiar={(grupo) => poner({ grupo })}
          opciones={[
            ...(puedeVerPacientes(rol)
              ? [{ valor: 'continuos', nombre: 'Con tratamiento continuo' }]
              : []),
            ...(puedeVerCostos(rol) ? [{ valor: 'credito', nombre: 'Con crédito por pagar' }] : []),
            { valor: 'nuevos', nombre: 'Nuevos: una compra o ninguna' },
            { valor: 'ausentes', nombre: 'No compran hace más de 60 días' },
            { valor: 'mensajes', nombre: 'Aceptan mensajes' },
          ]}
        />
      </Filtros>
      <Falla mensaje={falla} />
      <Tabla
        titulo="Lista de clientes"
        filas={datos?.clientes}
        clave={(c) => c.id}
        vacio={
          hay
            ? 'Ningún cliente coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay clientes. Pulsa «Nuevo cliente» para registrar el primero.'
        }
        columnas={[
          {
            titulo: 'Cliente',
            celda: (c) => (
              <div className="con-sello">
                <Sello nombre={c.nombre} redondo />
                <div>
                  <b>{c.nombre}</b>
                  <small className="tenue">
                    {c.tipo_documento} {c.numero_documento}
                  </small>
                </div>
              </div>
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
    <Dialogo
      titulo="Nuevo cliente"
      detalle="Para darle factura, crédito o recordarle su compra."
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <Seccion titulo="Datos del cliente">
          <Campo
            etiqueta="DNI o RUC"
            obligatorio
            placeholder="8 u 11 dígitos"
            inputMode="numeric"
            autoFocus
            value={documento}
            alCambiar={setDocumento}
            nota="Buscamos su nombre con el documento."
          />
          {aMano && <Campo etiqueta="Nombre" obligatorio value={nombre} alCambiar={setNombre} />}
        </Seccion>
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
