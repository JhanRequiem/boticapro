import {
  Campo,
  dia,
  Etiqueta,
  Falla,
  hoyEnLima,
  Indicadores,
  soles,
  Tabla,
  Titulo,
  useDatos,
  type Tono,
} from '@boticapro/ui';
import { useState } from 'react';
import { nombreDeMedio } from '../caja/turno';
import { descargarExcel, hojaDe } from '../hoja/escribir';
import { ElegirSedes, type Alcance } from './ElegirSedes';

interface Datos {
  desde: string;
  hasta: string;
  resumen: {
    venta: string;
    igv: string;
    costo: string;
    ganancia: string;
    comprobantes: number;
    anulaciones: number;
  };
  productos: {
    producto: string;
    laboratorio: string;
    unidades: number;
    venta: string;
    costo: string;
    ganancia: string;
    porcentaje: number;
    clase: 'A' | 'B' | 'C';
  }[];
  laboratorios: { laboratorio: string; venta: string; ganancia: string }[];
  medios: { medio: string; venta: string }[];
  vendedores: { vendedor: string; comprobantes: number; venta: string; ganancia: string }[];
  clientes: { cliente_nombre: string; compras: number; venta: string }[];
  sedes: { sede: string; venta: string; ganancia: string }[];
  sinMovimiento: {
    producto: string;
    sede: string;
    unidades: number;
    valorizado: string;
    vence: string;
    ultimaVenta: string | null;
  }[];
}
const CLASES: Record<string, Tono | undefined> = { A: 'bien', B: 'aviso' };
const PERIODOS = [
  ['Hoy', () => hoyEnLima()],
  ['7 días', () => hoyEnLima(-6)],
  ['30 días', () => hoyEnLima(-29)],
  ['Este mes', () => `${hoyEnLima().slice(0, 7)}-01`],
] as const;
/** Lo que se lee en pantalla; el Excel lleva todo. */
const EN_PANTALLA = 15;

export function Reportes({ rol, variasSedes }: { rol: string; variasSedes: boolean }) {
  const consolida = rol === 'dueno' && variasSedes;
  const [alcance, setAlcance] = useState<Alcance>(consolida ? 'todas' : 'esta');
  const [desde, setDesde] = useState(hoyEnLima(-29));
  const [hasta, setHasta] = useState(hoyEnLima());
  const { datos, falla } = useDatos<Datos>(
    desde && hasta
      ? `reportes?desde=${desde}&hasta=${hasta}${alcance === 'todas' ? '&sedes=todas' : ''}`
      : null,
  );
  const { resumen } = datos ?? {};
  const margen =
    resumen && Number(resumen.venta) - Number(resumen.igv) > 0
      ? (100 * Number(resumen.ganancia)) / (Number(resumen.venta) - Number(resumen.igv))
      : undefined;

  return (
    <>
      <Titulo
        detalle="Lo que se mira para decidir compras, precios y horarios."
        acciones={
          <>
            {consolida && <ElegirSedes valor={alcance} alCambiar={setAlcance} />}
            <button className="boton principal" disabled={!datos} onClick={() => exportar(datos!)}>
              Exportar a Excel
            </button>
          </>
        }
      >
        Reportes
      </Titulo>
      <div className="dos-columnas filtros">
        <Campo etiqueta="Desde" type="date" max={hasta} value={desde} alCambiar={setDesde} />
        <Campo etiqueta="Hasta" type="date" max={hoyEnLima()} value={hasta} alCambiar={setHasta} />
      </div>
      <div className="pestanas" role="group" aria-label="Periodos">
        {PERIODOS.map(([nombre, inicio]) => {
          const elegido = desde === inicio() && hasta === hoyEnLima();
          return (
            <button
              key={nombre}
              className={`boton chico ${elegido ? 'principal' : ''}`}
              aria-pressed={elegido}
              onClick={() => {
                setDesde(inicio());
                setHasta(hoyEnLima());
              }}
            >
              {nombre}
            </button>
          );
        })}
      </div>
      <Falla mensaje={falla} />
      {resumen && datos && (
        <>
          <Indicadores
            de={[
              {
                nombre: 'Venta',
                valor: soles(resumen.venta),
                nota: `${resumen.comprobantes} comprobantes, ${resumen.anulaciones} anulados`,
              },
              { nombre: 'IGV', valor: soles(resumen.igv), nota: 'Va incluido en la venta' },
              {
                nombre: 'Costo de lo vendido',
                valor: soles(resumen.costo),
                nota: 'Al costo del lote que salió',
              },
              {
                nombre: 'Ganancia bruta',
                valor: soles(resumen.ganancia),
                nota:
                  margen !== undefined &&
                  `${margen.toFixed(1).replace('.', ',')} % de la venta sin IGV`,
                tono: resumen.ganancia.startsWith('-') ? 'mal' : 'bien',
              },
            ]}
          />
          <Tabla
            titulo="Qué productos sostienen la venta (ABC)"
            filas={datos.productos.slice(0, EN_PANTALLA)}
            clave={(p) => p.producto}
            vacio="No hay ventas en este periodo."
            columnas={[
              {
                titulo: 'Producto',
                celda: (p) => (
                  <>
                    <b>{p.producto}</b>
                    <small className="tenue">{p.laboratorio}</small>
                  </>
                ),
              },
              { titulo: 'Unidades', numero: true, celda: (p) => p.unidades },
              { titulo: 'Venta', numero: true, celda: (p) => soles(p.venta) },
              { titulo: 'Ganancia', numero: true, celda: (p) => soles(p.ganancia) },
              { titulo: 'Parte de la venta', celda: (p) => <Parte de={p.porcentaje} /> },
              {
                titulo: 'Clase',
                celda: (p) => <Etiqueta tono={CLASES[p.clase]}>{p.clase}</Etiqueta>,
              },
            ]}
          />
          <p className="tenue">
            Los de clase A hacen el 80 % de la venta: que no falten nunca. Los C juntos hacen el 5
            %.
            {datos.productos.length > EN_PANTALLA &&
              ` Se muestran ${EN_PANTALLA} de ${datos.productos.length}; el Excel los lleva todos.`}
          </p>
          <div className="dos-tarjetas">
            <Reparto
              titulo="Con qué pagan"
              total={resumen.venta}
              filas={datos.medios.map(({ medio, venta }) => ({
                nombre: nombreDeMedio(medio),
                venta,
              }))}
            />
            <Reparto
              titulo="Venta y ganancia por vendedor"
              total={resumen.venta}
              filas={datos.vendedores.map((v) => ({
                nombre: v.vendedor,
                nota: `${v.comprobantes} comprobantes, ganancia ${soles(v.ganancia)}`,
                venta: v.venta,
              }))}
            />
            <Reparto
              titulo="Mejores clientes"
              filas={datos.clientes.slice(0, 8).map((c) => ({
                nombre: c.cliente_nombre,
                nota: `${c.compras} ${c.compras === 1 ? 'compra' : 'compras'}`,
                venta: c.venta,
              }))}
              vacio="Ninguna venta del periodo tiene cliente."
            />
            <Reparto
              titulo="Laboratorios que más dejan"
              total={resumen.venta}
              filas={datos.laboratorios.slice(0, 8).map((l) => ({
                nombre: l.laboratorio,
                nota: `Ganancia ${soles(l.ganancia)}`,
                venta: l.venta,
              }))}
            />
            {datos.sedes.length > 1 && (
              <Reparto
                titulo="Venta por sede"
                total={resumen.venta}
                filas={datos.sedes.map((s) => ({ ...s, nombre: s.sede }))}
              />
            )}
          </div>
          <Tabla
            titulo="Mercadería que no se movió"
            filas={datos.sinMovimiento.slice(0, EN_PANTALLA)}
            clave={(p) => p.producto + p.sede}
            vacio="Todo lo que tenías al empezar el periodo se vendió al menos una vez."
            columnas={[
              {
                titulo: 'Producto',
                celda: (p) => (
                  <>
                    <b>{p.producto}</b>
                    {alcance === 'todas' && <small className="tenue">{p.sede}</small>}
                  </>
                ),
              },
              { titulo: 'Unidades', numero: true, celda: (p) => p.unidades },
              { titulo: 'Dinero detenido', numero: true, celda: (p) => soles(p.valorizado) },
              { titulo: 'Primer vencimiento', celda: (p) => dia(p.vence) },
              {
                titulo: 'Última venta',
                celda: (p) => (p.ultimaVenta ? dia(p.ultimaVenta) : 'Nunca'),
              },
            ]}
          />
        </>
      )}
    </>
  );
}

const Parte = ({ de }: { de: number }) => (
  <span className="medidor">
    <small>{de.toFixed(1).replace('.', ',')} %</small>
    <i>
      <i style={{ width: `${Math.min(Math.max(de, 0), 100)}%` }} />
    </i>
  </span>
);

function Reparto({
  titulo,
  filas,
  vacio = 'No hay ventas en este periodo.',
  total,
}: {
  titulo: string;
  filas: { nombre: string; nota?: string; venta: string }[];
  vacio?: string;
  /** La venta del periodo, para decir qué parte es cada fila. */
  total?: string;
}) {
  return (
    <Tabla
      titulo={titulo}
      filas={filas}
      clave={(f) => f.nombre}
      vacio={vacio}
      columnas={[
        {
          titulo: 'Nombre',
          celda: (f) => (
            <>
              <b>{f.nombre}</b>
              {f.nota && <small className="tenue">{f.nota}</small>}
            </>
          ),
        },
        { titulo: 'Venta', numero: true, celda: (f) => soles(f.venta) },
        total !== undefined && {
          titulo: 'Parte',
          celda: (f) => (
            <Parte de={Number(total) > 0 ? (100 * Number(f.venta)) / Number(total) : 0} />
          ),
        },
      ]}
    />
  );
}

/** Lo mismo que se ve, completo y con el dinero como número para seguir sumando. */
function exportar(d: Datos) {
  const dinero = ['venta', 'igv', 'costo', 'ganancia', 'valorizado'];
  descargarExcel(`reportes-${d.desde}-a-${d.hasta}`, [
    hojaDe('Resumen', [{ desde: d.desde, hasta: d.hasta, ...d.resumen }], dinero),
    hojaDe('Productos ABC', d.productos, dinero),
    hojaDe(
      'Medios de pago',
      d.medios.map((m) => ({ ...m, medio: nombreDeMedio(m.medio) })),
      dinero,
    ),
    hojaDe('Clientes', d.clientes, dinero),
    hojaDe('Vendedores', d.vendedores, dinero),
    hojaDe('Laboratorios', d.laboratorios, dinero),
    hojaDe('Sedes', d.sedes, dinero),
    hojaDe('Sin movimiento', d.sinMovimiento, dinero),
  ]);
}
