import {
  conFiltros,
  Elegir,
  Etiqueta,
  Filtros,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  useFiltros,
  type Tono,
} from '@boticapro/ui';
import { useState } from 'react';
import { mensajeDe } from '../api';
import { MEDIOS, nombreDeMedio } from '../caja/turno';
import { Campo, Falla } from '../Campo';
import { soles } from '../dinero';
import { fechaYHora } from '../fechas';
import { obtener, type Comprobante, type Lista, type Resumen } from './comprobante';
import { VerComprobante } from './VerComprobante';

const TIPOS = { '01': 'Factura', '03': 'Boleta', '07': 'Nota de crédito' };
const SUNAT: Record<string, [texto: string, tono?: Tono]> = {
  pendiente: ['Por enviar'],
  enviado: ['Enviando'],
  aceptado: ['Aceptado (prueba)', 'bien'],
  observado: ['Observado', 'aviso'],
  rechazado: ['Rechazado', 'mal'],
};

export function Comprobantes() {
  const { filtros, poner, limpiar, hay } = useFiltros({
    buscar: '',
    tipo: '',
    medio: '',
    estado: '',
    desde: '',
    hasta: '',
  });
  const {
    datos: lista,
    falla: noCargo,
    recargar,
  } = useDatos<Lista>(conFiltros('comprobantes', filtros), filtros.buscar ? 200 : 0);
  const [abierto, setAbierto] = useState<{
    comprobante: Comprobante;
    titulo: string;
    anularYa?: boolean;
  }>();
  const [falla, setFalla] = useState<string>();
  const hoy = lista?.hoy;

  const abrir = ({ id, tipo, numero }: Resumen, anularYa?: boolean) =>
    obtener(id).then(
      (comprobante) => {
        setFalla(undefined);
        setAbierto({ comprobante, titulo: `${TIPOS[tipo]} ${numero}`, anularYa });
      },
      (error: unknown) => setFalla(mensajeDe(error)),
    );

  return (
    <>
      <Titulo detalle="Boletas, facturas y notas de crédito de esta sede. Ábrelas para reimprimir el ticket o anular la venta.">
        Comprobantes
      </Titulo>
      {lista && hoy && (
        <Indicadores
          de={[
            {
              nombre: 'Emitidos hoy',
              valor: hoy.ventas,
              nota: 'Boletas y facturas',
              icono: 'comprobantes',
            },
            {
              nombre: 'Venta neta de hoy',
              valor: soles(hoy.neto),
              nota: 'Ya sin lo anulado',
              icono: 'dinero',
              tono: 'bien',
            },
            lista.mes && {
              nombre: 'Emitidos este mes',
              valor: lista.mes.ventas,
              nota: 'Desde el día 1',
              icono: 'reportes',
            },
            lista.mes && {
              nombre: 'Venta neta del mes',
              valor: soles(lista.mes.neto),
              nota: 'Ya sin lo anulado',
              icono: 'dinero',
              tono: 'bien',
            },
            {
              nombre: 'Anulados',
              valor: lista.mes?.anuladas ?? hoy.anuladas,
              nota: `${lista.mes ? 'Este mes' : 'Hoy'}, con nota de crédito`,
              icono: 'alerta',
              tono: (lista.mes ?? hoy).anuladas ? 'aviso' : undefined,
              ver: (lista.mes ?? hoy).anuladas
                ? {
                    texto: 'Ver las notas de crédito',
                    activo: filtros.tipo === '07',
                    alPulsar: () => poner({ tipo: filtros.tipo === '07' ? '' : '07' }),
                  }
                : undefined,
            },
          ]}
        />
      )}
      <Filtros
        etiqueta="Número, cliente o documento"
        ejemplo="Ej. B001-00000123 o Torres"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[lista?.comprobantes.length, 'comprobante', 'comprobantes']}
        hayMas={lista?.hayMas}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Campo
          etiqueta="Desde"
          type="date"
          max={filtros.hasta || undefined}
          value={filtros.desde}
          alCambiar={(desde) => poner({ desde })}
        />
        <Campo
          etiqueta="Hasta"
          type="date"
          min={filtros.desde || undefined}
          value={filtros.hasta}
          alCambiar={(hasta) => poner({ hasta })}
        />
        <Elegir
          etiqueta="Tipo"
          vacia="Todos"
          value={filtros.tipo}
          alCambiar={(tipo) => poner({ tipo })}
          opciones={Object.entries(TIPOS)
            .sort()
            .map(([valor, nombre]) => ({ valor, nombre }))}
        />
        <Elegir
          etiqueta="Pago"
          vacia="Todos"
          value={filtros.medio}
          alCambiar={(medio) => poner({ medio })}
          opciones={[...Object.keys(MEDIOS), 'credito'].map((valor) => ({
            valor,
            nombre: nombreDeMedio(valor),
          }))}
        />
        <Elegir
          etiqueta="Estado"
          vacia="Todos"
          value={filtros.estado}
          alCambiar={(estado) => poner({ estado })}
          opciones={[
            ...Object.entries(SUNAT).map(([valor, [nombre]]) => ({ valor, nombre })),
            { valor: 'anulado', nombre: 'Anulado' },
          ]}
        />
      </Filtros>
      <Falla mensaje={falla ?? noCargo} />
      <Tabla
        titulo="Comprobantes emitidos"
        filas={lista?.comprobantes}
        clave={(c) => c.id}
        tono={(c) => (c.estadoSunat === 'rechazado' ? 'mal' : c.anuladoPor ? 'aviso' : undefined)}
        vacio={
          hay
            ? 'Ningún comprobante coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay ventas en esta sede.'
        }
        columnas={[
          {
            titulo: 'Comprobante',
            celda: (c) => (
              <>
                <b>{c.numero}</b>
                <small className="tenue junto">
                  {TIPOS[c.tipo]} · {fechaYHora(c.emitidoEn)}
                </small>
              </>
            ),
          },
          { titulo: 'Cliente', celda: (c) => c.clienteNombre ?? 'Venta al público' },
          { titulo: 'Productos', numero: true, celda: (c) => c.lineas },
          {
            titulo: 'Pago',
            celda: (c) => c.pagos.map(({ medio }) => nombreDeMedio(medio)).join(' + '),
          },
          {
            titulo: 'Total',
            numero: true,
            celda: (c) => <b>{c.tipo === '07' ? soles(`-${c.total}`) : soles(c.total)}</b>,
          },
          {
            titulo: 'SUNAT',
            celda: (c) => {
              const [estado, tono] = SUNAT[c.estadoSunat] ?? [c.estadoSunat];
              return (
                <div className="etiquetas">
                  <Etiqueta tono={tono}>{estado}</Etiqueta>
                  {c.anuladoPor && <Etiqueta tono="mal">Anulado</Etiqueta>}
                </div>
              );
            },
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (c) => (
              <div className="fila-acciones">
                <button
                  className="boton chico"
                  aria-label={`Ver ${c.numero}`}
                  onClick={() => void abrir(c)}
                >
                  Ver ticket
                </button>
                {c.tipo !== '07' && !c.anuladoPor && (
                  <button
                    className="boton chico"
                    aria-label={`Nota de crédito de ${c.numero}`}
                    onClick={() => void abrir(c, true)}
                  >
                    Nota de crédito
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      {abierto && (
        <VerComprobante
          key={abierto.comprobante.id}
          {...abierto}
          alCerrar={() => setAbierto(undefined)}
          alAnular={(nota) => {
            setAbierto({ comprobante: nota, titulo: `Nota de crédito ${nota.numero}` });
            recargar();
          }}
        />
      )}
    </>
  );
}
