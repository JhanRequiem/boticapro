import {
  Elegir,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  coincide,
  Filtros,
  useFiltros,
} from '@boticapro/ui';
import { useState } from 'react';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { dia, fechaYHora, hoyEnLima } from '../fechas';
import { puedeDispensar } from '../permisos';
import { TablaBalance, type ProductoControlado } from './Balance';
import { Firmas, Membrete, type Establecimiento } from './Membrete';

interface Asiento {
  producto: string;
  en: string;
  tipo: string;
  cantidad: number;
  saldo: number;
  correlativo: number | null;
  documento: string | null;
  recetaId: string | null;
  numeroReceta: string | null;
  pacienteNombre: string | null;
  pacienteDocumento: string | null;
  adquiriente: string | null;
  prescriptor: string | null;
  colegiatura: string | null;
  usuario: string | null;
}
interface Libro {
  establecimiento: Establecimiento;
  asientos: Asiento[];
  hayMas: boolean;
  saldos: ProductoControlado[];
}
const TIPOS: Record<string, string> = {
  dispensacion: 'Dispensación',
  ingreso_inicial: 'Inventario inicial',
  ingreso_compra: 'Compra',
  devolucion_venta: 'Devolución',
  ajuste_conteo: 'Ajuste por conteo',
  canje_salida: 'Canje',
  baja: 'Baja',
  traslado_salida: 'Traslado: salió',
  traslado_entrada: 'Traslado: entró',
  venta: 'Venta',
};

export function Controlados({ rol }: { rol: string }) {
  const [desde, setDesde] = useState(hoyEnLima(-90));
  const [hasta, setHasta] = useState(hoyEnLima());
  const { datos, falla } = useDatos<Libro>(
    desde && hasta ? `controlados/libro?desde=${desde}&hasta=${hasta}` : null,
  );
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', producto: '', que: '' });
  const asientos = datos?.asientos.filter(
    (a) =>
      (!filtros.producto || a.producto === filtros.producto) &&
      (!filtros.que || (filtros.que === 'entra' ? a.cantidad > 0 : a.cantidad < 0)) &&
      coincide(
        filtros.buscar,
        a.correlativo ? String(a.correlativo).padStart(6, '0') : null,
        a.producto,
        a.documento,
        a.pacienteNombre,
        a.pacienteDocumento,
        a.numeroReceta,
        a.prescriptor,
      ),
  );
  const [viendo, setViendo] = useState<'balance' | 'libro'>();
  const saldos = datos?.saldos ?? [];
  const suma = (campo: 'dispensaciones' | 'dispensado' | 'existencias') =>
    saldos.reduce((total, s) => total + s[campo], 0);

  return (
    <>
      <Titulo
        detalle="Cada venta de un controlado se asienta sola al cobrar, con su correlativo. El saldo del libro es lo que hay en los lotes."
        acciones={
          <>
            <button
              className="boton"
              disabled={!datos || datos.hayMas}
              onClick={() => setViendo('libro')}
            >
              Imprimir libro
            </button>
            <button className="boton principal" onClick={() => setViendo('balance')}>
              Balance trimestral
            </button>
          </>
        }
      >
        Productos controlados
      </Titulo>
      {!puedeDispensar(rol) && (
        <p className="nota">Los datos de los pacientes solo los ve quien dispensa.</p>
      )}
      <Falla mensaje={falla} />
      {datos && (
        <Indicadores
          de={[
            {
              nombre: 'Dispensaciones',
              valor: suma('dispensaciones'),
              nota: 'En estas fechas',
              icono: 'controlados',
            },
            {
              nombre: 'Unidades entregadas',
              valor: suma('dispensado'),
              nota: 'A pacientes con receta',
              icono: 'pos',
            },
            {
              nombre: 'Recetas retenidas',
              valor: suma('dispensaciones'),
              nota: 'Una por dispensación',
              icono: 'expediente',
            },
            {
              nombre: 'Unidades en estante',
              valor: suma('existencias'),
              nota: 'En esta sede',
              icono: 'inventario',
            },
          ]}
        />
      )}
      <Tabla
        titulo="Saldos"
        filas={datos?.saldos}
        clave={(s) => s.productoId}
        vacio="No tienes productos controlados en tu catálogo."
        columnas={[
          { titulo: 'Producto', celda: (s) => <b>{s.producto}</b> },
          { titulo: 'Lista', celda: (s) => <span className="etiqueta mal">{s.lista}</span> },
          { titulo: 'Ingresos', numero: true, celda: (s) => s.ingresos },
          { titulo: 'Salidas', numero: true, celda: (s) => s.dispensado + s.otrasSalidas },
          { titulo: 'Saldo', numero: true, celda: (s) => <b>{s.saldoFinal}</b> },
        ]}
      />
      <div className="separado">
        <Filtros
          etiqueta="Paciente, receta, producto o número"
          ejemplo="Ej. 000012"
          texto={filtros.buscar}
          alBuscar={(buscar) => poner({ buscar })}
          hallados={[asientos?.length, 'asiento', 'asientos']}
          hay={hay}
          alLimpiar={limpiar}
        >
          <Campo etiqueta="Desde" type="date" value={desde} alCambiar={setDesde} />
          <Campo etiqueta="Hasta" type="date" value={hasta} alCambiar={setHasta} />
          <Elegir
            etiqueta="Producto"
            vacia="Todos"
            value={filtros.producto}
            alCambiar={(producto) => poner({ producto })}
            opciones={saldos.map((s) => ({ valor: s.producto, nombre: s.producto }))}
          />
          <Elegir
            etiqueta="Movimiento"
            vacia="Todos"
            value={filtros.que}
            alCambiar={(que) => poner({ que })}
            opciones={[
              { valor: 'entra', nombre: 'Ingresos' },
              { valor: 'sale', nombre: 'Salidas' },
            ]}
          />
        </Filtros>
      </div>
      <Tabla
        titulo="Libro de control"
        filas={asientos}
        clave={(a) => `${a.producto}${a.en}${a.tipo}${a.correlativo}${a.documento}`}
        vacio={
          hay
            ? 'Ningún asiento coincide. Cambia o limpia los filtros.'
            : 'Sin asientos en esas fechas.'
        }
        columnas={[
          {
            titulo: 'N.º',
            celda: (a) => <b>{a.correlativo ? String(a.correlativo).padStart(6, '0') : '—'}</b>,
          },
          {
            titulo: 'Fecha',
            celda: (a) => (
              <>
                {fechaYHora(a.en)}
                <small className="tenue">{a.usuario}</small>
              </>
            ),
          },
          {
            titulo: 'Producto',
            celda: (a) => (
              <>
                {a.producto}
                <small className="tenue">
                  {TIPOS[a.tipo]}
                  {a.documento && a.tipo !== 'ingreso_inicial' && ` · ${a.documento}`}
                </small>
              </>
            ),
          },
          {
            titulo: 'Paciente',
            celda: (a) =>
              a.recetaId ? (
                <>
                  {a.pacienteNombre}
                  <small className="tenue">{a.pacienteDocumento}</small>
                </>
              ) : (
                '—'
              ),
          },
          {
            titulo: 'Receta',
            celda: (a) =>
              a.recetaId ? (
                <>
                  {a.numeroReceta}
                  <small className="tenue">
                    {a.prescriptor}, CMP {a.colegiatura}
                  </small>
                </>
              ) : (
                '—'
              ),
          },
          { titulo: 'Entra', numero: true, celda: (a) => (a.cantidad > 0 ? a.cantidad : '') },
          { titulo: 'Sale', numero: true, celda: (a) => (a.cantidad < 0 ? -a.cantidad : '') },
          { titulo: 'Saldo', numero: true, celda: (a) => <b>{a.saldo}</b> },
        ]}
      />
      {datos?.hayMas && (
        <p className="tenue">Hay más. Acorta las fechas para verlo e imprimirlo completo.</p>
      )}
      {viendo === 'balance' && <BalanceTrimestral alCerrar={() => setViendo(undefined)} />}
      {viendo === 'libro' && datos && (
        <Dialogo ancho titulo="Libro de control" alCerrar={() => setViendo(undefined)}>
          <div className="hoja">
            <Membrete titulo="Libro de control" de={datos.establecimiento} />
            <p>
              Del {dia(desde)} al {dia(hasta)}
            </p>
            {saldos.map((s) => (
              <section key={s.productoId}>
                <h2>
                  {s.producto} · Lista {s.lista}
                </h2>
                <table>
                  <thead>
                    <tr>
                      <th>N.º</th>
                      <th>Fecha</th>
                      <th>Detalle</th>
                      <th>Paciente</th>
                      <th>Prescriptor</th>
                      <th className="numero">Entra</th>
                      <th className="numero">Sale</th>
                      <th className="numero">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td colSpan={7}>Saldo anterior</td>
                      <td className="numero">{s.saldoInicial}</td>
                    </tr>
                    {datos.asientos
                      .filter((a) => a.producto === s.producto)
                      .toReversed()
                      .map((a, i) => (
                        <tr key={i}>
                          <td>{a.correlativo}</td>
                          <td>{fechaYHora(a.en)}</td>
                          <td>
                            {TIPOS[a.tipo]} {a.numeroReceta ?? ''}
                          </td>
                          <td>
                            {a.pacienteNombre} {a.pacienteDocumento}
                          </td>
                          <td>
                            {a.prescriptor} {a.colegiatura && `CMP ${a.colegiatura}`}
                          </td>
                          <td className="numero">{a.cantidad > 0 && a.cantidad}</td>
                          <td className="numero">{a.cantidad < 0 && -a.cantidad}</td>
                          <td className="numero">{a.saldo}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </section>
            ))}
            <Firmas de={datos.establecimiento} />
          </div>
          <Imprimir />
        </Dialogo>
      )}
    </>
  );
}

const Imprimir = () => (
  <div className="acciones">
    <button className="boton principal" onClick={() => window.print()}>
      Imprimir en A4
    </button>
  </div>
);

/** Este trimestre y los cinco anteriores, del más reciente al más antiguo. */
function trimestres(): { valor: string; nombre: string }[] {
  const [anio, mes] = hoyEnLima().split('-').map(Number) as [number, number];
  const actual = anio * 4 + Math.floor((mes - 1) / 3);
  return Array.from({ length: 6 }, (_, i) => {
    const cual = actual - i;
    const a = Math.floor(cual / 4);
    const t = (cual % 4) + 1;
    return {
      valor: `${a}-${t}`,
      nombre: `${['Primer', 'Segundo', 'Tercer', 'Cuarto'][t - 1]} trimestre de ${a}`,
    };
  });
}

function BalanceTrimestral({ alCerrar }: { alCerrar: () => void }) {
  const opciones = trimestres();
  const [trimestre, setTrimestre] = useState(opciones[0]!.valor);
  const { datos, falla } = useDatos<{
    establecimiento: Establecimiento;
    desde: string;
    hasta: string;
    productos: ProductoControlado[];
  }>(`controlados/balance?trimestre=${trimestre}`);
  return (
    <Dialogo ancho titulo="Balance trimestral" alCerrar={alCerrar}>
      <Elegir etiqueta="Trimestre" value={trimestre} alCambiar={setTrimestre} opciones={opciones} />
      <Falla mensaje={falla} />
      {datos && (
        <div className="hoja">
          <Membrete titulo="Balance trimestral de controlados" de={datos.establecimiento} />
          <p>
            Del {dia(datos.desde)} al {dia(datos.hasta)}
          </p>
          <TablaBalance productos={datos.productos} />
          <Firmas de={datos.establecimiento} />
        </div>
      )}
      <Imprimir />
    </Dialogo>
  );
}
